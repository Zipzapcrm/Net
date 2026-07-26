/**
 * ZipZap CRM — Database setup
 * Run setupDatabase() once from the Apps Script editor before deploying Code.gs.
 */

const ZIPZAP_SCHEMA = {
  Orders: [
    'Order ID', 'اسم العميل', 'رقم الموبايل', 'اليوم', 'تاريخ المناسبة', 'العنوان',
    'المنتجات (ملخص)', 'إجمالي المنتجات', 'تكلفة النقل', 'الخصم', 'إجمالي الطلب',
    'المدفوع', 'المتبقي', 'تكلفة الموردين', 'الصافي', 'الطلب ملغي؟',
    'تعديل يدوي للحالة (اختياري)', 'حالة الطلب', 'الأيام المتبقية للمناسبة',
    'مرجع الطلب الفريد', 'عدد مرات التعامل', 'بداية الإتاحة', 'نهاية الإتاحة', 'عربون التأمين', 'خصم التأمين للتوالف', 'غرامة التوالف', 'إجمالي التوالف'
  ],
  OrderItems: [
    'مرجع الطلب', 'Order ID', 'اسم العميل', 'المنتج', 'الكمية',
    'شريحة الكمية المطبّقة', 'سعر الوحدة للعميل', 'تكلفة الوحدة', 'إجمالي للعميل',
    'إجمالي التكلفة', 'حالة الإرجاع', 'تاريخ المناسبة', 'حالة الطلب',
    'تنبيه الكمية', 'حالة المعدة بعد الرجوع', 'بداية الإتاحة', 'نهاية الإتاحة'
  ],
  Customers: [
    'Customer ID', 'اسم العميل', 'رقم الموبايل', 'العنوان', 'ملاحظات', 'الحالة', 'تاريخ الإنشاء'
  ],
  Products: [
    'اسم المنتج', 'النوع (ملك/مورد)', 'المورد المرتبط (لو مورد)', 'ملاحظات', 'مؤرشف؟'
  ],
  Inventory: [
    'المنتج', 'الكمية الكلية المملوكة', 'خارج حاليًا (عند عملاء)', 'تحت الصيانة',
    'محجوز', 'متاح الآن في المخزن', 'مؤرشف؟'
  ],
  Suppliers: ['اسم المورد', 'رقم الموبايل', 'بيقدم إيه', 'ملاحظات', 'مؤرشف؟'],
  Pricing: [
    'اسم المنتج', 'من كمية', 'لحد كمية', 'سعر الوحدة للعميل',
    'تكلفة الوحدة علينا (لو مورد - صفر لو ملك)', 'مؤرشف؟'
  ],
  Employees: ['Username', 'Password', 'Role', 'Permissions', 'Active', 'Created At'],
  ActivityLog: ['Timestamp', 'User', 'Action', 'Entity Type', 'Entity Ref'],
  InventoryMovements: ['رقم الحركة', 'التاريخ', 'مرجع الطلب', 'المنتج', 'التصنيف', 'سليم', 'تالف', 'مفقود', 'قيمة التلف/الفقد', 'ملاحظات'],
  ReturnRecords: ['مرجع الطلب', 'التاريخ', 'الحالة', 'إجمالي التوالف', 'خصم التأمين', 'الغرامة', 'تفاصيل'],
  Summary: ['المؤشر', 'القيمة'],
  Settings: ['المفتاح', 'القيمة', 'الوصف']
};

const ZIPZAP_ALIASES = {
  Orders:['الأوردرات','الطلبات'], OrderItems:['بنود الطلبات','تفاصيل الطلبات'], Customers:['العملاء'],
  Products:['المنتجات'], Inventory:['المخزون'], Suppliers:['الموردين'], Pricing:['الأسعار'],
  Employees:['الموظفين','إدارة الموظفين'], ActivityLog:['سجل النشاطات','النشاطات'], InventoryMovements:['حركات المخزون'], ReturnRecords:['سجل الاستلام'], Summary:['ملخص'], Settings:['إعدادات']
};

function setupDatabase() {
  const ss = SpreadsheetApp.getActive();
  const sheets = {};
  Object.keys(ZIPZAP_SCHEMA).forEach(name => sheets[name] = ensureZipZapSheet_(ss, name, ZIPZAP_SCHEMA[name]));
  seedSettings_(sheets.Settings);
  seedAdmin_(sheets.Employees);
  buildSummary_(sheets.Summary, sheets);
  SpreadsheetApp.flush();
  return 'ZipZap database is ready.';
}

function ensureZipZapSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    for (const alias of (ZIPZAP_ALIASES[name] || [])) {
      sheet = ss.getSheetByName(alias);
      if (sheet) break;
    }
  }
  if (!sheet) sheet = ss.insertSheet(name);
  const current = sheet.getLastRow() ? sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getDisplayValues()[0] : [];
  const empty = !current.some(String);
  if (empty) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
  } else {
    headers.forEach((header, index) => {
      if (!current[index]) sheet.getRange(1, index + 1).setValue(header);
    });
  }
  const width = Math.max(sheet.getLastColumn(), headers.length);
  sheet.getRange(1, 1, 1, width)
    .setFontWeight('bold')
    .setBackground('#2C3E50')
    .setFontColor('#FFFFFF')
    .setHorizontalAlignment('center');
  sheet.setFrozenRows(1);
  if (sheet.getFilter()) sheet.getFilter().remove();
  sheet.getDataRange().createFilter();
  sheet.autoResizeColumns(1, width);
  return sheet;
}

function seedSettings_(sheet) {
  if (sheet.getLastRow() > 1) return;
  sheet.getRange(2, 1, 4, 3).setValues([
    ['NEXT_ORDER_ID', 1001, 'رقم الطلب التالي؛ يتم تحديثه من Code.gs'],
    ['COMPANY_NAME', 'ZipZap Rental', 'اسم الشركة في الفواتير'],
    ['CURRENCY', 'ج.م', 'عملة العرض'],
    ['SETUP_VERSION', '1', 'إصدار هيكل قاعدة البيانات']
  ]);
}

function seedAdmin_(sheet) {
  if (sheet.getLastRow() > 1) return;
  const permissions = JSON.stringify({
    dashboard:{view:true,edit:true}, orders:{view:true,edit:true}, customers:{view:true,edit:true},
    products:{view:true,edit:true}, inventory:{view:true,edit:true}, suppliers:{view:true,edit:true},
    pricing:{view:true,edit:true}, reports:{view:true}, employees:{view:true,edit:true}
  });
  // Change this account immediately after the first successful sign-in.
  const defaultPassword = '1234';
  const salt = Utilities.getUuid();
  sheet.appendRow(['admin', salt + ':' + hashPassword_(defaultPassword, salt), 'admin', permissions, 'TRUE', new Date()]);
}

function buildSummary_(sheet, sheets) {
  const ordersName = sheets.Orders.getName().replace(/'/g, "''");
  const inventoryName = sheets.Inventory.getName().replace(/'/g, "''");
  sheet.clearContents();
  sheet.getRange(1, 1, 1, 2).setValues([ZIPZAP_SCHEMA.Summary]);
  sheet.getRange(2, 1, 9, 2).setValues([
    ['عدد الطلبات الكلي', `=COUNTA('${ordersName}'!A2:A)`],
    ['عدد الطلبات الملغاة', `=COUNTIF('${ordersName}'!P2:P,"نعم")`],
    ['إجمالي الطلبات غير الملغاة', `=SUMIF('${ordersName}'!P2:P,"<>نعم",'${ordersName}'!K2:K)`],
    ['إجمالي المدفوع', `=SUMIF('${ordersName}'!P2:P,"<>نعم",'${ordersName}'!L2:L)`],
    ['إجمالي المتبقي', `=SUMIF('${ordersName}'!P2:P,"<>نعم",'${ordersName}'!M2:M)`],
    ['إجمالي الصافي', `=SUMIF('${ordersName}'!P2:P,"<>نعم",'${ordersName}'!O2:O)`],
    ['معدات عند العملاء', `=SUM('${inventoryName}'!C2:C)`],
    ['معدات محجوزة', `=SUM('${inventoryName}'!E2:E)`],
    ['أصناف منخفضة المخزون', `=COUNTIF('${inventoryName}'!F2:F,"<=5")`]
  ]);
  sheet.getRange('B2:B10').setNumberFormat('#,##0.00');
  sheet.setFrozenRows(1);
}
