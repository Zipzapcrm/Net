from pathlib import Path
p=Path(r'C:\Users\Capito\Downloads\Fashion_CRM_V12_Complete (9)\New folder\DatabaseSetup.gs')
s=p.read_text(encoding='utf-8')
s=s.replace("'مرجع الطلب الفريد', 'عدد مرات التعامل', 'بداية الإتاحة', 'نهاية الإتاحة'", "'مرجع الطلب الفريد', 'عدد مرات التعامل', 'بداية الإتاحة', 'نهاية الإتاحة', 'عربون التأمين', 'خصم التأمين للتوالف', 'غرامة التوالف', 'إجمالي التوالف'")
s=s.replace("  ActivityLog: ['Timestamp', 'User', 'Action', 'Entity Type', 'Entity Ref'],", "  ActivityLog: ['Timestamp', 'User', 'Action', 'Entity Type', 'Entity Ref'],\n  InventoryMovements: ['رقم الحركة', 'التاريخ', 'مرجع الطلب', 'المنتج', 'التصنيف', 'سليم', 'تالف', 'مفقود', 'قيمة التلف/الفقد', 'ملاحظات'],\n  ReturnRecords: ['مرجع الطلب', 'التاريخ', 'الحالة', 'إجمالي التوالف', 'خصم التأمين', 'الغرامة', 'تفاصيل'],")
s=s.replace("Employees:['الموظفين','إدارة الموظفين'], ActivityLog:['سجل النشاطات','النشاطات'], Summary", "Employees:['الموظفين','إدارة الموظفين'], ActivityLog:['سجل النشاطات','النشاطات'], InventoryMovements:['حركات المخزون'], ReturnRecords:['سجل الاستلام'], Summary")
p.write_text(s,encoding='utf-8')

p=Path(r'C:\Users\Capito\Downloads\Fashion_CRM_V12_Complete (9)\New folder\Code.gs')
s=p.read_text(encoding='utf-8')
# insert migration call
s=s.replace("  ensureAvailabilityColumns_();", "  ensureAvailabilityColumns_();\n  ensureDispatchReturnSchema_();",1)
# append robust implementation (function declarations later override)
s += r'''

/** Dispatch & Return workflow migration and transactional handlers. */
function ensureDispatchReturnSchema_() {
  ensureColumns_('Orders',['عربون التأمين','خصم التأمين للتوالف','غرامة التوالف','إجمالي التوالف']);
  ensureColumns_('OrderItems',['كمية سليمة','كمية تالفة','كمية مفقودة','قيمة التالف/المفقود','تمت المعالجة؟']);
  ensureColumns_('Inventory',['تحت الصيانة']);
  ensureSheetSchema_('InventoryMovements',['رقم الحركة','التاريخ','مرجع الطلب','المنتج','التصنيف','سليم','تالف','مفقود','قيمة التلف/الفقد','ملاحظات']);
  ensureSheetSchema_('ReturnRecords',['مرجع الطلب','التاريخ','الحالة','إجمالي التوالف','خصم التأمين','الغرامة','تفاصيل']);
}
function ensureColumns_(name, columns) { const s=sheet_(name); if(!s)return; let h=s.getRange(1,1,1,s.getLastColumn()).getDisplayValues()[0]; columns.forEach(c=>{if(h.indexOf(c)<0){s.getRange(1,h.length+1).setValue(c);h.push(c);}}); }
function ensureSheetSchema_(name, headers) { let s=sheet_(name); if(!s){s=SpreadsheetApp.getActive().insertSheet(name);s.getRange(1,1,1,headers.length).setValues([headers]);s.setFrozenRows(1);} else ensureColumns_(name,headers); }
function appendMovement_(data) { data['رقم الحركة']=Utilities.getUuid(); data['التاريخ']=new Date(); return addRow_('InventoryMovements',data); }
function returnAlreadyProcessed_(ref) { return readRows_('ReturnRecords').some(r=>String(r['مرجع الطلب']).trim()===String(ref).trim()&&String(r['الحالة']).trim()==='مكتمل'); }
function dispatchOrder_(ref) {
  const order=readRows_('Orders').find(o=>String(o['مرجع الطلب الفريد']).trim()===String(ref).trim());
  if(!order)return {error:'Order not found'};
  if(String(order['الطلب ملغي؟']).trim()==='نعم')return {error:'Cannot dispatch a cancelled order'};
  if(returnAlreadyProcessed_(ref))return {error:'This order has already been returned'};
  const statuses=readRows_('OrderItems').filter(i=>String(i['مرجع الطلب']).trim()===String(ref).trim()).map(i=>String(i['حالة الإرجاع']).trim());
  if(!statuses.length)return {error:'Order items not found'};
  if(statuses.every(s=>s==='عند العميل'))return {error:'Shipment has already been dispatched'};
  return setOrderFulfillmentStatus_(ref,'عند العميل');
}
function processOrderReturn_(ref, lines) {
  if(!Array.isArray(lines)||!lines.length)return {error:'Return lines are required'};
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try {
    if(returnAlreadyProcessed_(ref))return {error:'Return was already processed for this order'};
    const order=readRows_('Orders').find(o=>String(o['مرجع الطلب الفريد']).trim()===String(ref).trim()); if(!order)return {error:'Order not found'};
    const items=readRows_('OrderItems').filter(i=>String(i['مرجع الطلب']).trim()===String(ref).trim());
    if(!items.length)return {error:'Order items not found'};
    if(items.some(i=>String(i['حالة الإرجاع']).trim()!=='عند العميل'))return {error:'All order items must be dispatched before receiving the shipment'};
    const byProduct={};items.forEach(i=>{const key=String(i['المنتج']).trim();if(byProduct[key])byProduct[key].qty+=Number(i['الكمية'])||0;else byProduct[key]={row:i,qty:Number(i['الكمية'])||0};});
    const received={}; let damageTotal=0;
    for(const line of lines){const product=String(line.product||'').trim(), safe=Number(line.safe), damaged=Number(line.damaged), missing=Number(line.missing);const source=byProduct[product];
      if(!source||received[product])return {error:'Invalid or duplicate product in return: '+product};
      if(![safe,damaged,missing].every(Number.isFinite)||safe<0||damaged<0||missing<0||!Number.isInteger(safe)||!Number.isInteger(damaged)||!Number.isInteger(missing))return {error:'Return quantities must be non-negative whole numbers'};
      if(safe+damaged+missing!==source.qty)return {error:'Return quantities must equal rented quantity for '+product};
      received[product]=true;const unitValue=Number(source.row['سعر الوحدة للعميل'])||0;const damageValue=(damaged+missing)*unitValue;damageTotal+=damageValue;
      const itemUpdate={'حالة الإرجاع':'رجع المخزن','حالة المعدة بعد الرجوع':damaged||missing?'تالف/مفقود':'سليم','كمية سليمة':safe,'كمية تالفة':damaged,'كمية مفقودة':missing,'قيمة التالف/المفقود':damageValue,'تمت المعالجة؟':'نعم'};
      updateOrderItemByProduct_(ref,product,itemUpdate);
      const inv=readRows_('Inventory').find(r=>String(r['المنتج']).trim()===product);
      if(inv && (damaged+missing)>0){const maintenance=(Number(inv['تحت الصيانة'])||0)+damaged+missing; updateRow_('Inventory','المنتج',product,{'تحت الصيانة':maintenance});}
      appendMovement_({'مرجع الطلب':ref,'المنتج':product,'التصنيف':damaged||missing?'صيانة / توالف':'استلام سليم','سليم':safe,'تالف':damaged,'مفقود':missing,'قيمة التلف/الفقد':damageValue,'ملاحظات':'استلام شحنة'});
    }
    if(Object.keys(received).length!==Object.keys(byProduct).length)return {error:'All order products must be included in the return'};
    const deposit=Math.max(0,Number(order['عربون التأمين'])||0), securityDeduction=Math.min(deposit,damageTotal), penalty=Math.max(0,damageTotal-securityDeduction);
    const oldTotal=Number(order['إجمالي الطلب'])||0, oldPaid=Number(order['المدفوع'])||0;
    updateRow_('Orders','مرجع الطلب الفريد',ref,{'حالة الطلب':'تم الاسترجاع','تعديل يدوي للحالة (اختياري)':'تم الاسترجاع','خصم التأمين للتوالف':securityDeduction,'غرامة التوالف':penalty,'إجمالي التوالف':damageTotal,'إجمالي الطلب':oldTotal+penalty,'المتبقي':Math.max(0,oldTotal+penalty-oldPaid)});
    addRow_('ReturnRecords',{'مرجع الطلب':ref,'التاريخ':new Date(),'الحالة':'مكتمل','إجمالي التوالف':damageTotal,'خصم التأمين':securityDeduction,'الغرامة':penalty,'تفاصيل':JSON.stringify(lines)});
    recalculateInventory_();log_('استلام شحنة وتسجيل توالف','Order',ref);
    return {success:true,damageTotal:damageTotal,securityDeduction:securityDeduction,penalty:penalty};
  } finally {lock.releaseLock();}
}
function updateOrderItemByProduct_(ref,product,data) { const s=sheet_('OrderItems'),h=s.getRange(1,1,1,s.getLastColumn()).getDisplayValues()[0],refI=h.indexOf('مرجع الطلب'),prodI=h.indexOf('المنتج'),rows=s.getDataRange().getValues();let found=false;rows.forEach((r,i)=>{if(i&&String(r[refI]).trim()===String(ref).trim()&&String(r[prodI]).trim()===String(product).trim()){const lower={};Object.keys(data).forEach(k=>lower[k.toLowerCase()]=data[k]);h.forEach((head,col)=>{if(lower[String(head).toLowerCase()]!==undefined)s.getRange(i+1,col+1).setValue(lower[String(head).toLowerCase()]);});found=true;}});return found?{success:true}:{error:'Order item not found'}; }

// Override dispatcher to expose workflow actions through the authenticated API.
function dispatchWrite_(data,user) { const action=String(data.action||''); if(!canWrite_(user,action,data))return {error:'You do not have permission for this operation'}; switch(action){case 'dispatchOrder':return dispatchOrder_(data.uniqueRef);case 'processOrderReturn':return processOrderReturn_(data.uniqueRef,data.lines);case 'saveOrderWithItems':return saveOrderWithItems_(data.order,data.items);case 'updateOrderWithItems':return updateOrderWithItems_(data.order,data.items);case 'addOrder':return addRow_('Orders',data.data);case 'addOrderItem':return addRow_('OrderItems',data.data);case 'upsertCustomer':case 'addCustomer':return upsertCustomer_(data.data);case 'addProduct':return addProduct_(data.data);case 'updateProduct':return updateProduct_(data.product,data.data);case 'addSupplier':return addSupplier_(data.data);case 'saveSupplierWithProducts':return saveSupplierWithProducts_(data.supplier,data.products);case 'updateSupplier':return updateSupplier_(data.name,data.data);case 'addPricing':return validateAndAddPricing_(data.data);case 'addEmployee':return createEmployee_(data.data);case 'deactivateEmployee':return deactivateEmployee_(data.username,user);case 'addActivity':return addRow_('ActivityLog',data.data);case 'updateInventory':return updateInventory_(data.product,data.data);case 'updateRow':return updateAllowedRow_(data);case 'deleteOrder':return deleteOrder_(data.uniqueRef);case 'deleteOrderItems':return deleteOrderItems_(data.uniqueRef);case 'deleteRow':return deleteAllowedRow_(data);case 'deletePricingTier':return deletePricingTier_(data.product,data.min,data.max);case 'updatePricingTier':return updatePricingTier_(data.original,data.data);case 'setOrderFulfillmentStatus':return setOrderFulfillmentStatus_(data.uniqueRef,data.status);case 'setOrderItemFulfillmentStatus':return setOrderItemFulfillmentStatus_(data.uniqueRef,data.product,data.status);case 'recalculateInventory':return recalculateInventory_();default:return {error:'Unknown action: '+action};} }
function canWrite_(user,action,data) { if(user.Role==='admin'||user.role==='admin')return true;const permissions=typeof user.Permissions==='string'?JSON.parse(user.Permissions||'{}'):(user.Permissions||user.permissions||{});const area={dispatchOrder:'orders',processOrderReturn:'orders',saveOrderWithItems:'orders',updateOrderWithItems:'orders',addOrder:'orders',addOrderItem:'orders',deleteOrder:'orders',deleteOrderItems:'orders',setOrderFulfillmentStatus:'orders',setOrderItemFulfillmentStatus:'orders',updateInventory:'inventory',addCustomer:'customers',upsertCustomer:'customers',addProduct:'products',updateProduct:'products',addSupplier:'suppliers',saveSupplierWithProducts:'suppliers',updateSupplier:'suppliers',addPricing:'pricing',deletePricingTier:'pricing',updatePricingTier:'pricing',addEmployee:'employees',deactivateEmployee:'employees',addActivity:'dashboard',recalculateInventory:'inventory'}[action]||(action==='updateRow'||action==='deleteRow'?({Orders:'orders',Inventory:'inventory',Customers:'customers',Products:'products',Suppliers:'suppliers'})[data.sheet]:null);return !!(area&&permissions[area]&&permissions[area].edit); }
'''
p.write_text(s,encoding='utf-8')
