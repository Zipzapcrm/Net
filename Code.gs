/** ZipZap CRM API. Deploy this file with DatabaseSetup.gs in the same bound Apps Script project. */

function doGet(e) {
  try {
    ensureDatabase_();
    return json_({error:'Use POST for authenticated API operations.'});
  } catch (error) { return json_({error:String(error)}); }
}

function doPost(e) {
  try {
    ensureDatabase_();
    const data = JSON.parse((e.postData && e.postData.contents) || '{}');
    if (String(data.action || '') === 'login') return json_(authenticate_(data.username, data.password));
    const auth = requireSession_(data.sessionToken);
    if (auth.error) return json_(auth);
    if (String(data.action || '') === 'getAll') return json_(getAll_(auth.user));
    if (String(data.action || '').indexOf('get') === 0) return json_(getReadAction_(data.action, auth.user));
    return json_(dispatchWrite_(data, auth.user));
  } catch (error) { return json_({error:String(error)}); }
}

function json_(value) {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

function ensureDatabase_() {
  if (!sheet_('Orders')) setupDatabase();
  ensureAvailabilityColumns_();
  ensureDispatchReturnSchema_();
}

function ensureAvailabilityColumns_() {
  ['Orders','OrderItems'].forEach(name=>{const sheet=sheet_(name);if(!sheet)return;const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];['بداية الإتاحة','نهاية الإتاحة'].forEach(header=>{if(headers.indexOf(header)<0){sheet.getRange(1,sheet.getLastColumn()+1).setValue(header).setFontWeight('bold').setBackground('#2C3E50').setFontColor('#FFFFFF');headers.push(header);}});});
}

function getAll_(user) {
  const output = {};
  const map = {orders:['orders','Orders'],orderItems:['orders','OrderItems'],customers:['customers','Customers'],products:['products','Products'],inventory:['inventory','Inventory'],suppliers:['suppliers','Suppliers'],pricing:['pricing','Pricing'],summary:['reports','Summary'],activities:['dashboard','ActivityLog']};
  Object.keys(map).forEach(key => { if (canRead_(user, map[key][0])) output[key] = readRows_(map[key][1]); else output[key] = []; });
  output.employees = canRead_(user, 'employees') ? readRows_('Employees').map(sanitizeEmployee_) : [];
  return output;
}

function getReadAction_(action, user) {
  const map = {getOrders:'Orders',getOrderItems:'OrderItems',getCustomers:'Customers',getProducts:'Products',getInventory:'Inventory',getSuppliers:'Suppliers',getPricing:'Pricing',getSummary:'Summary'};
  if (!map[action]) return {error:'Unknown action: ' + action};
  const area = {Orders:'orders',OrderItems:'orders',Customers:'customers',Products:'products',Inventory:'inventory',Suppliers:'suppliers',Pricing:'pricing',Summary:'reports'}[map[action]];
  if (!canRead_(user, area)) return {error:'You do not have permission to view this data'};
  return readRows_(map[action]);
}

function dispatchWriteBase_(data, user) {
  const action = String(data.action || '');
  if (!canWrite_(user, action, data)) return {error:'You do not have permission for this operation'};
  switch (action) {
    case 'saveOrderWithItems': return saveOrderWithItems_(data.order, data.items);
    case 'updateOrderWithItems': return updateOrderWithItems_(data.order, data.items);
    case 'addOrder': return addRow_('Orders', data.data);
    case 'addOrderItem': return addRow_('OrderItems', data.data);
    case 'upsertCustomer': return upsertCustomer_(data.data);
    case 'addCustomer': return upsertCustomer_(data.data);
    case 'addProduct': return addProduct_(data.data);
    case 'updateProduct': return updateProduct_(data.product, data.data);
    case 'addSupplier': return addSupplier_(data.data);
    case 'saveSupplierWithProducts': return saveSupplierWithProducts_(data.supplier, data.products);
    case 'updateSupplier': return updateSupplier_(data.name, data.data);
    case 'addPricing': return validateAndAddPricing_(data.data);
    case 'addEmployee': return createEmployee_(data.data);
    case 'deactivateEmployee': return deactivateEmployee_(data.username, user);
    case 'addActivity': return addRow_('ActivityLog', data.data);
    case 'updateInventory': return updateInventory_(data.product, data.data);
    case 'updateRow': return updateAllowedRow_(data);
    case 'deleteOrder': return deleteOrder_(data.uniqueRef);
    case 'deleteOrderItems': return deleteOrderItems_(data.uniqueRef);
    case 'deleteRow': return deleteAllowedRow_(data);
    case 'deletePricingTier': return deletePricingTier_(data.product, data.min, data.max);
    case 'updatePricingTier': return updatePricingTier_(data.original, data.data);
    case 'setOrderFulfillmentStatus': return setOrderFulfillmentStatus_(data.uniqueRef, data.status);
    case 'setOrderItemFulfillmentStatus': return setOrderItemFulfillmentStatus_(data.uniqueRef, data.product, data.status);
    case 'recalculateInventory': return recalculateInventory_();
    default: return {error:'Unknown action: ' + action};
  }
}

function hash_(value) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(value), Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}
function hashPassword_(password, salt) { return hash_(String(salt) + ':' + String(password)); }
function sanitizeEmployee_(employee) { const copy=Object.assign({},employee); delete copy.Password; return copy; }
function authenticate_(username, password) {
  const loginKey = 'login:' + hash_(String(username || '').trim().toLowerCase());
  const attempts = Number(CacheService.getScriptCache().get(loginKey) || 0);
  if (attempts >= 5) return {error:'Too many failed attempts. Please wait 15 minutes.'};
  const user=readRows_('Employees').find(e=>String(e.Username).toLowerCase()===String(username||'').trim().toLowerCase()&&String(e.Active||'TRUE').toUpperCase()!=='FALSE');
  if(!user){ CacheService.getScriptCache().put(loginKey,String(attempts+1),900); return {error:'Invalid username or password'}; }
  const stored=String(user.Password||''); const parts=stored.split(':');
  const valid=parts.length===2 ? parts[1]===hashPassword_(password,parts[0]) : stored===hash_(password);
  if(!valid){ CacheService.getScriptCache().put(loginKey,String(attempts+1),900); return {error:'Invalid username or password'}; }
  CacheService.getScriptCache().remove(loginKey);
  if(parts.length!==2) { const salt=Utilities.getUuid(); updateRow_('Employees','Username',user.Username,{Password:salt+':'+hashPassword_(password,salt)}); }
  const token=Utilities.getUuid(); const publicUser=sanitizeEmployee_(user); CacheService.getScriptCache().put('session:'+token,JSON.stringify(publicUser),21600);
  return {success:true,token:token,user:publicUser};
}
function requireSession_(token) { if(!token)return {error:'Authentication required'}; const raw=CacheService.getScriptCache().get('session:'+token); return raw?{user:JSON.parse(raw)}:{error:'Session expired. Please sign in again.'}; }
function canRead_(user, area) { if(user.Role==='admin'||user.role==='admin')return true; const permissions=typeof user.Permissions==='string'?JSON.parse(user.Permissions||'{}'):(user.Permissions||user.permissions||{}); return !!(area&&permissions[area]&&permissions[area].view); }
function canWrite_(user, action, data) {
  if(user.Role==='admin'||user.role==='admin')return true;
  const permissions=typeof user.Permissions==='string'?JSON.parse(user.Permissions||'{}'):(user.Permissions||user.permissions||{});
  const area={saveOrderWithItems:'orders',updateOrderWithItems:'orders',addOrder:'orders',addOrderItem:'orders',deleteOrder:'orders',deleteOrderItems:'orders',setOrderFulfillmentStatus:'orders',setOrderItemFulfillmentStatus:'orders',updateInventory:'inventory',addCustomer:'customers',upsertCustomer:'customers',addProduct:'products',updateProduct:'products',addSupplier:'suppliers',saveSupplierWithProducts:'suppliers',updateSupplier:'suppliers',addPricing:'pricing',deletePricingTier:'pricing',updatePricingTier:'pricing',addEmployee:'employees',deactivateEmployee:'employees',addActivity:'dashboard',recalculateInventory:'inventory'}[action] || (action==='updateRow'||action==='deleteRow' ? ({Orders:'orders',Inventory:'inventory',Customers:'customers',Products:'products',Suppliers:'suppliers'})[data.sheet] : null);
  return !!(area&&permissions[area]&&permissions[area].edit);
}
function createEmployee_(data) { const copy=Object.assign({},data); if(!copy.Password)return {error:'Password is required'}; const salt=Utilities.getUuid(); copy.Password=salt+':'+hashPassword_(copy.Password,salt); return addRow_('Employees',copy); }
function deactivateEmployee_(username, user) { if(String(username).toLowerCase()===String(user.Username||'').toLowerCase())return {error:'You cannot deactivate your own account'}; return updateRow_('Employees','Username',username,{Active:'FALSE'}); }

function readRows_(name) {
  const sheet = sheet_(name); if (!sheet || sheet.getLastRow() < 2) return [];
  const values = sheet.getDataRange().getValues(); const headers = values.shift().map(String);
  const archivedIndex = headers.indexOf('مؤرشف؟');
  return values.filter(row => row.some(v => v !== '') && (archivedIndex < 0 || String(row[archivedIndex]).trim() !== 'نعم')).map(row => {
    const out = {}; headers.forEach((h,i) => { let v=row[i]; if (v instanceof Date) v=Utilities.formatDate(v,Session.getScriptTimeZone(),'yyyy-MM-dd'); out[h]=v; }); return out;
  });
}

function sheet_(name) {
  const aliases = {Orders:['Orders','الأوردرات','الطلبات'],OrderItems:['OrderItems','بنود الطلبات'],Customers:['Customers','العملاء'],Products:['Products','المنتجات'],Inventory:['Inventory','المخزون'],Suppliers:['Suppliers','الموردين'],Pricing:['Pricing','الأسعار'],Employees:['Employees','الموظفين'],ActivityLog:['ActivityLog','سجل النشاطات'],Summary:['Summary','ملخص'],Settings:['Settings','إعدادات']};
  const ss=SpreadsheetApp.getActive(); for (const alias of (aliases[name] || [name])) { const s=ss.getSheetByName(alias); if(s) return s; } return null;
}

function addRow_(name, data) {
  const sheet=sheet_(name); if(!sheet) return {error:'Sheet not found: '+name};
  const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  const lower={}; Object.keys(data||{}).forEach(k=>lower[String(k).trim().toLowerCase()]=data[k]);
  sheet.appendRow(headers.map(h => lower[String(h).trim().toLowerCase()] === undefined ? '' : lower[String(h).trim().toLowerCase()]));
  return {success:true,message:'Saved to '+name};
}

function updateRow_(name,key,value,data) {
  const sheet=sheet_(name); if(!sheet) return {error:'Sheet not found: '+name};
  const headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  const index=headers.findIndex(h=>String(h).trim().toLowerCase()===String(key).trim().toLowerCase()); if(index<0) return {error:'Key column not found'};
  const row=sheet.getDataRange().getValues().findIndex((r,i)=>i>0&&String(r[index]).trim().toLowerCase()===String(value).trim().toLowerCase()); if(row<1) return {error:'Row not found'};
  const lower={};Object.keys(data||{}).forEach(k=>lower[String(k).trim().toLowerCase()]=data[k]);
  headers.forEach((h,i)=>{const v=lower[String(h).trim().toLowerCase()];if(v!==undefined) sheet.getRange(row+1,i+1).setValue(v);});
  return {success:true};
}

function upsertCustomer_(data) {
  const phone=String((data||{})['رقم الموبايل']||'').trim(); if(!phone) return {error:'Customer phone is required'};
  const rows=readRows_('Customers'); return rows.some(r=>String(r['رقم الموبايل']).trim()===phone) ? updateRow_('Customers','رقم الموبايل',phone,data) : addRow_('Customers',data);
}
function addProduct_(data) {
  const name=String((data||{})['اسم المنتج']||'').trim(); if(!name)return {error:'Product name is required'};
  if(readRows_('Products').some(p=>String(p['اسم المنتج']).trim().toLowerCase()===name.toLowerCase()))return {error:'Product already exists'};
  const isOwned=String(data['النوع (ملك/مورد)']).trim()==='ملك';
  const supplier=String(data['المورد المرتبط (لو مورد)']||'').trim();
  if(!isOwned&&(!supplier||!readRows_('Suppliers').some(s=>String(s['اسم المورد']).trim()===supplier)))return {error:'Select an existing supplier for supplier products'};
  const initialStock=Number(data['الكمية المبدئية']||0); if(!Number.isFinite(initialStock)||initialStock<0)return {error:'Invalid initial stock'};
  const result=addRow_('Products',data); if(result.error)return result;
  if(isOwned) addRow_('Inventory',{'المنتج':name,'الكمية الكلية المملوكة':initialStock,'خارج حاليًا (عند عملاء)':0,'تحت الصيانة':0,'محجوز':0,'متاح الآن في المخزن':initialStock,'مؤرشف؟':'لا'});
  return {success:true};
}
function updateProduct_(name,data) {
  const product=readRows_('Products').find(p=>String(p['اسم المنتج']).trim()===String(name).trim()); if(!product)return {error:'Product not found'};
  const oldOwned=String(product['النوع (ملك/مورد)']).trim()==='ملك', newOwned=String(data['النوع (ملك/مورد)']).trim()==='ملك';
  const supplier=String(data['المورد المرتبط (لو مورد)']||'').trim();
  if(!newOwned&&(!supplier||!readRows_('Suppliers').some(s=>String(s['اسم المورد']).trim()===supplier)))return {error:'Select an existing supplier for supplier products'};
  const inventoryExists=readRows_('Inventory').some(r=>String(r['المنتج']).trim()===String(name).trim());
  if(oldOwned!==newOwned&&inventoryExists)return {error:'Cannot change product type after an inventory record exists'};
  return updateRow_('Products','اسم المنتج',name,data);
}

function addSupplier_(data) {
  const name=String((data||{})['اسم المورد']||'').trim();
  if(!name)return {error:'Supplier name is required'};
  if(readRows_('Suppliers').some(s=>String(s['اسم المورد']).trim().toLowerCase()===name.toLowerCase()))return {error:'Supplier already exists'};
  return addRow_('Suppliers',data);
}
function saveSupplierWithProducts_(supplier, products) {
  const name=String((supplier||{})['اسم المورد']||'').trim();
  const productNames=(Array.isArray(products)?products:[]).map(p=>String(p||'').trim()).filter(Boolean);
  const repeated=productNames.find((product,index)=>productNames.findIndex(p=>p.toLowerCase()===product.toLowerCase())!==index);
  if(repeated)return {error:'Duplicate product: '+repeated};
  if(!name)return {error:'Supplier name is required'};
  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if(readRows_('Suppliers').some(s=>String(s['اسم المورد']).trim().toLowerCase()===name.toLowerCase()))return {error:'Supplier already exists'};
    const existing=readRows_('Products').map(p=>String(p['اسم المنتج']).trim().toLowerCase());
    const duplicate=productNames.find(p=>existing.indexOf(p.toLowerCase())>=0); if(duplicate)return {error:'Product already exists: '+duplicate};
    const supplierData=Object.assign({},supplier,{'اسم المورد':name,'بيقدم إيه':productNames.join('، ')});
    const saved=addRow_('Suppliers',supplierData); if(saved.error)return saved;
    for(const product of productNames) { const result=addProduct_({'اسم المنتج':product,'النوع (ملك/مورد)':'مورد','المورد المرتبط (لو مورد)':name,'ملاحظات':''}); if(result.error)return result; }
    return {success:true,products:productNames.length};
  } finally { lock.releaseLock(); }
}
function updateSupplier_(name,data) {
  const current=readRows_('Suppliers').find(s=>String(s['اسم المورد']).trim()===String(name).trim()); if(!current)return {error:'Supplier not found'};
  const nextName=String((data||{})['اسم المورد']||name).trim();
  if(!nextName)return {error:'Supplier name is required'};
  if(nextName!==String(name).trim())return {error:'Supplier name cannot be changed while products are linked'};
  return updateRow_('Suppliers','اسم المورد',name,data);
}
function updateInventory_(product,data) {
  const item=readRows_('Inventory').find(r=>String(r['المنتج']).trim()===String(product).trim()); if(!item)return {error:'Inventory product not found'};
  const total=Number(data['الكمية الكلية المملوكة']), maintenance=Number(data['تحت الصيانة']);
  const occupied=(Number(item['خارج حاليًا (عند عملاء)'])||0)+(Number(item['محجوز'])||0);
  if(!Number.isFinite(total)||!Number.isFinite(maintenance)||total<0||maintenance<0||total<maintenance+occupied)return {error:'Stock cannot be lower than rented, reserved, and maintenance quantities'};
  const result=updateRow_('Inventory','المنتج',product,{'الكمية الكلية المملوكة':total,'تحت الصيانة':maintenance}); if(result.error)return result;
  return recalculateInventory_();
}

function saveOrderWithItems_(order,items) {
  if(!order||!Array.isArray(items)||!items.length) return {error:'Order and items are required'};
  const ref=String(order['مرجع الطلب الفريد']||'').trim(); if(!ref) return {error:'Order reference is required'};
  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  try {
    if(readRows_('Orders').some(r=>String(r['مرجع الطلب الفريد']).trim()===ref)) return {error:'Order reference already exists'};
    if(items.some(i=>!i||!String(i['المنتج']||'').trim()||Number(i['الكمية'])<=0)) return {error:'Invalid order item'};
    const pricing=applyTierPricing_(items); if(pricing.error)return pricing;
    const financials = normalizeOrderFinancials_(order,items); if(financials.error) return financials;
    const availability=validateNewReservation_(items,null,order['بداية الإتاحة']||order['تاريخ المناسبة'],order['نهاية الإتاحة']||order['تاريخ المناسبة']); if(availability.error)return availability;
    addRow_('Orders',order); items.forEach(item=>addRow_('OrderItems',item)); recalculateInventory_();
    bumpNextOrderId_(Number(order['Order ID'])||0); log_('تم حفظ طلب جديد', 'Order', ref); return {success:true,items:items.length};
  } finally { lock.releaseLock(); }
}

function normalizeOrderFinancials_(order, items) {
  const productsTotal = items.reduce((sum,item) => sum + (Number(item['إجمالي للعميل']) || 0), 0);
  const delivery = Number(order['تكلفة النقل']) || 0, discount = Number(order['الخصم']) || 0;
  const total = productsTotal + delivery - discount, paid = Number(order['المدفوع']) || 0;
  if (total < 0 || paid < 0 || paid > total) return {error:'Invalid order totals'};
  const supplierCost = items.reduce((sum,item) => sum + (Number(item['إجمالي التكلفة']) || 0), 0);
  order['إجمالي المنتجات'] = productsTotal; order['إجمالي الطلب'] = total; order['المتبقي'] = total-paid;
  order['تكلفة الموردين'] = supplierCost; order['الصافي'] = total-supplierCost-delivery;
  return {success:true};
}

function applyTierPricing_(items, existingItems) {
  const pricing=readRows_('Pricing');
  const preserved={};
  (existingItems||[]).forEach(item=>{const key=String(item['المنتج']||'').trim()+'|'+Number(item['الكمية']);(preserved[key]||(preserved[key]=[])).push(item);});
  for(const item of items) {
    const product=String(item['المنتج']||'').trim(), qty=Number(item['الكمية']);
    const previous=(preserved[product+'|'+qty]||[]).shift();
    if(previous) {
      const price=Number(previous['سعر الوحدة للعميل']),cost=Number(previous['تكلفة الوحدة']);
      if(!Number.isFinite(price)||price<=0||!Number.isFinite(cost)||cost<0)return {error:'Invalid saved price for '+product};
      item['سعر الوحدة للعميل']=price; item['تكلفة الوحدة']=cost; item['إجمالي للعميل']=qty*price; item['إجمالي التكلفة']=qty*cost;
      continue;
    }
    const tier=pricing.find(p=>String(p['اسم المنتج']).trim()===product&&qty>=Number(p['من كمية'])&&qty<=Number(p['لحد كمية']));
    if(!tier)return {error:'No valid price tier for '+product+' at quantity '+qty};
    const price=Number(tier['سعر الوحدة للعميل']),cost=pricingCost_(tier);
    if(!Number.isFinite(price)||price<=0||!Number.isFinite(cost)||cost<0)return {error:'Invalid price tier for '+product};
    item['سعر الوحدة للعميل']=price; item['تكلفة الوحدة']=cost;
    item['إجمالي للعميل']=qty*price; item['إجمالي التكلفة']=qty*cost;
  }
  return {success:true};
}

function pricingCost_(row) {
  const value=row['تكلفة الوحدة علينا (لو مورد - صفر لو ملك)']!==undefined&&row['تكلفة الوحدة علينا (لو مورد - صفر لو ملك)']!=='' ? row['تكلفة الوحدة علينا (لو مورد - صفر لو ملك)'] : (row['تكلفة الوحدة']!==undefined&&row['تكلفة الوحدة']!=='' ? row['تكلفة الوحدة'] : (row['التكلفة']!==undefined&&row['التكلفة']!=='' ? row['التكلفة'] : row['تكلفة']));
  return Number(value);
}
function setPricingCost_(data, cost) {
  data['تكلفة الوحدة علينا (لو مورد - صفر لو ملك)']=cost;
  data['تكلفة الوحدة']=cost;
  data['التكلفة']=cost;
  data['تكلفة']=cost;
}

function updateOrderWithItems_(order, items) {
  if(!order || !Array.isArray(items) || !items.length) return {error:'Order and items are required'};
  const ref=String(order['مرجع الطلب الفريد']||'').trim(); if(!ref) return {error:'Order reference is required'};
  const lock=LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const existing=readRows_('Orders').find(r=>String(r['مرجع الطلب الفريد']).trim()===ref); if(!existing) return {error:'Order not found'};
    if(items.some(i=>!i||!String(i['المنتج']||'').trim()||Number(i['الكمية'])<=0)) return {error:'Invalid order item'};
    const existingItems=readRows_('OrderItems').filter(i=>String(i['مرجع الطلب الفريد']).trim()===ref);
    const pricing=applyTierPricing_(items, existingItems); if(pricing.error)return pricing;
    const financials=normalizeOrderFinancials_(order,items); if(financials.error)return financials;
    const cancelled=String(existing['الطلب ملغي؟']).trim()==='نعم';
    const returned=String(existing['حالة الطلب']||'').indexOf('الاسترجاع')>=0;
    if(!cancelled&&!returned) { const availability=validateNewReservation_(items, ref,order['بداية الإتاحة']||order['تاريخ المناسبة'],order['نهاية الإتاحة']||order['تاريخ المناسبة']); if(availability.error)return availability; }
    const result=updateRow_('Orders','مرجع الطلب الفريد',ref,order); if(result.error)return result;
    deleteOrderItems_(ref); items.forEach(item=>addRow_('OrderItems',item));
    recalculateInventory_(); log_('تم تعديل طلب وبنوده','Order',ref); return {success:true,items:items.length};
  } finally { lock.releaseLock(); }
}

function updateAllowedRow_(data) {
  const allowed={Orders:'مرجع الطلب الفريد',Inventory:'المنتج'};
  if(allowed[data.sheet]!==data.keyColumn) return {error:'Update target is not allowed'};
  return updateRow_(data.sheet,data.keyColumn,data.keyValue,data.data);
}
function deleteAllowedRow_(data) {
  const allowed={Customers:'رقم الموبايل',Products:'اسم المنتج',Suppliers:'اسم المورد'};
  if(allowed[data.sheet]!==data.keyColumn) return {error:'Delete target is not allowed'};
  const value=String(data.keyValue).trim();
  if(data.sheet==='Customers'&&readRows_('Orders').some(r=>String(r['رقم الموبايل']).trim()===value)) return {error:'Customer has linked orders and cannot be archived'};
  if(data.sheet==='Products'&&(readRows_('OrderItems').some(r=>String(r['المنتج']).trim()===value)||readRows_('Inventory').some(r=>String(r['المنتج']).trim()===value))) return {error:'Product has linked orders or inventory and cannot be archived'};
  if(data.sheet==='Suppliers'&&readRows_('Products').some(r=>String(r['المورد المرتبط (لو مورد)']).trim()===value)) return {error:'Supplier is linked to products and cannot be archived'};
  return archiveRow_(data.sheet,data.keyColumn,data.keyValue);
}
function archiveRow_(name,key,value) {
  const sheet=sheet_(name), headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0];
  if(headers.indexOf('مؤرشف؟')>=0) return updateRow_(name,key,value,{'مؤرشف؟':'نعم'});
  return {error:'This record cannot be archived'};
}

function deleteOrder_(ref) {
  const result=updateRow_('Orders','مرجع الطلب الفريد',ref,{'الطلب ملغي؟':'نعم','حالة الطلب':'ملغي','تعديل يدوي للحالة (اختياري)':'ملغي'});
  if(result.error)return result;
  const items=sheet_('OrderItems'), headers=items.getRange(1,1,1,items.getLastColumn()).getDisplayValues()[0], refCol=headers.indexOf('مرجع الطلب'), statusCol=headers.indexOf('حالة الإرجاع');
  items.getDataRange().getValues().forEach((row,i)=>{if(i&&String(row[refCol]).trim()===String(ref).trim())items.getRange(i+1,statusCol+1).setValue('رجع المخزن');});
  recalculateInventory_();log_('إلغاء طلب','Order',ref);return {success:true};
}
function deleteOrderItems_(ref) {
  const sheet=sheet_('OrderItems'), headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0], col=headers.indexOf('مرجع الطلب'); if(col<0)return {error:'Reference column not found'};
  const values=sheet.getDataRange().getValues(); let count=0; for(let i=values.length-1;i>=1;i--) if(String(values[i][col]).trim()===String(ref).trim()){sheet.deleteRow(i+1);count++;} return {success:true,deleted:count};
}

function setOrderFulfillmentStatus_(ref,status) {
  if(['عند العميل','رجع المخزن'].indexOf(status)<0) return {error:'Invalid fulfillment status'};
  const lock=LockService.getScriptLock();lock.waitLock(30000);try {
    if(status==='عند العميل'){const check=validateAvailability_(ref);if(check.error)return check;}
    const sheet=sheet_('OrderItems'), headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0], refCol=headers.indexOf('مرجع الطلب'), statusCol=headers.indexOf('حالة الإرجاع');
    const rows=sheet.getDataRange().getValues();let count=0;rows.forEach((row,i)=>{if(i&&String(row[refCol]).trim()===String(ref).trim()){sheet.getRange(i+1,statusCol+1).setValue(status);count++;}});if(!count)return {error:'Order items not found'};
    updateRow_('Orders','مرجع الطلب الفريد',ref,{'حالة الطلب':status==='عند العميل'?'عند العميل':'تم الاسترجاع','تعديل يدوي للحالة (اختياري)':status==='عند العميل'?'عند العميل':'تم الاسترجاع'});recalculateInventory_();log_(status,'Order',ref);return {success:true};
  } finally {lock.releaseLock();}
}
function setOrderItemFulfillmentStatus_(ref,product,status) {
  if(['محجوز','عند العميل','رجع المخزن'].indexOf(status)<0)return {error:'Invalid fulfillment status'};
  const lock=LockService.getScriptLock();lock.waitLock(30000);try {
    if(status!=='رجع المخزن'){const availability=validateItemAvailability_(ref,product,status);if(availability.error)return availability;}
    const sheet=sheet_('OrderItems'),headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0],refCol=headers.indexOf('مرجع الطلب'),productCol=headers.indexOf('المنتج'),statusCol=headers.indexOf('حالة الإرجاع');
    const rows=sheet.getDataRange().getValues();let count=0;rows.forEach((row,i)=>{if(i&&String(row[refCol]).trim()===String(ref).trim()&&String(row[productCol]).trim()===String(product).trim()){sheet.getRange(i+1,statusCol+1).setValue(status);count++;}});if(!count)return {error:'Order item not found'};
    recalculateInventory_();updateOrderFulfillmentSummary_(ref);log_(status,'OrderItem',ref+' / '+product);return {success:true};
  } finally {lock.releaseLock();}
}
function validateItemAvailability_(ref, product, nextStatus) {
  const stock=inventoryMap_();
  readRows_('OrderItems').forEach(i=>{const p=String(i['المنتج']).trim();if(!stock[p])return;const q=Number(i['الكمية'])||0;let s=String(i['حالة الإرجاع']).trim();if(String(i['مرجع الطلب']).trim()===String(ref).trim()&&p===String(product).trim())s=nextStatus;if(s==='عند العميل')stock[p].rented+=q;else if(s==='محجوز')stock[p].reserved+=q;});
  for(const p in stock)if(stock[p].rented+stock[p].reserved>stock[p].total-stock[p].maintenance)return {error:'Insufficient stock for '+p};
  return {success:true};
}
function updateOrderFulfillmentSummary_(ref) {
  const items=readRows_('OrderItems').filter(i=>String(i['مرجع الطلب']).trim()===String(ref).trim());
  const statuses=items.map(i=>String(i['حالة الإرجاع']).trim());let status='محجوز';
  if(statuses.length&&statuses.every(s=>s==='رجع المخزن'))status='تم الاسترجاع';
  else if(statuses.some(s=>s==='عند العميل')&&statuses.some(s=>s==='رجع المخزن'))status='استرجاع جزئي';
  else if(statuses.some(s=>s==='عند العميل'))status='عند العميل';
  updateRow_('Orders','مرجع الطلب الفريد',ref,{'حالة الطلب':status,'تعديل يدوي للحالة (اختياري)':status});
}

function inventoryMap_() {
  const rows=readRows_('Inventory'), map={};rows.forEach(r=>map[String(r['المنتج']).trim()]={total:Number(r['الكمية الكلية المملوكة'])||0,maintenance:Number(r['تحت الصيانة'])||0,rented:0,reserved:0});return map;
}
function validateAvailability_(ref) {
  const stock=inventoryMap_(); readRows_('OrderItems').forEach(i=>{const p=String(i['المنتج']).trim();if(!stock[p])return;const qty=Number(i['الكمية'])||0;const status=String(i['حالة الإرجاع']).trim();if(status==='عند العميل')stock[p].rented+=qty;else if(status==='محجوز')stock[p].reserved+=qty;});
  for(const p in stock)if(stock[p].rented+stock[p].reserved>stock[p].total-stock[p].maintenance)return {error:'Insufficient stock for '+p};return {success:true};
}
function datesOverlap_(startA,endA,startB,endB) { return String(startA)<=String(endB)&&String(startB)<=String(endA); }
function validateNewReservation_(items, excludedRef, startDate, endDate) {
  const start=String(startDate||'').slice(0,10), end=String(endDate||start).slice(0,10); if(!start||!end||end<start)return {error:'Invalid availability date range'};
  const stock=inventoryMap_(), orders={};readRows_('Orders').forEach(o=>orders[String(o['مرجع الطلب الفريد']).trim()]=o);
  readRows_('OrderItems').forEach(i=>{const ref=String(i['مرجع الطلب']).trim();if(excludedRef&&ref===String(excludedRef).trim())return;const order=orders[ref]||{},cancelled=String(order['الطلب ملغي؟']).trim()==='نعم';if(cancelled)return;const status=String(i['حالة الإرجاع']).trim();if(status==='رجع المخزن')return;const itemStart=String(i['بداية الإتاحة']||order['بداية الإتاحة']||i['تاريخ المناسبة']||order['تاريخ المناسبة']||'').slice(0,10),itemEnd=String(i['نهاية الإتاحة']||order['نهاية الإتاحة']||itemStart).slice(0,10);if(!datesOverlap_(start,end,itemStart,itemEnd))return;const product=String(i['المنتج']).trim();if(stock[product])stock[product].reserved+=(Number(i['الكمية'])||0);});
  items.forEach(i=>{const product=String(i['المنتج']).trim();if(stock[product])stock[product].reserved+=(Number(i['الكمية'])||0);});
  for(const product in stock)if(stock[product].reserved>stock[product].total-stock[product].maintenance)return {error:'Insufficient stock for '+product+' in the selected period'};return {success:true};
}
function recalculateInventory_() {
  const stock=inventoryMap_();readRows_('OrderItems').forEach(i=>{const p=String(i['المنتج']).trim();if(!stock[p])return;const q=Number(i['الكمية'])||0;const s=String(i['حالة الإرجاع']).trim();if(s==='عند العميل')stock[p].rented+=q;else if(s==='محجوز')stock[p].reserved+=q;});
  const sheet=sheet_('Inventory'), headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0], rows=sheet.getDataRange().getValues();rows.forEach((row,i)=>{if(!i)return;const x=stock[String(row[0]).trim()];if(!x)return;sheet.getRange(i+1,headers.indexOf('خارج حاليًا (عند عملاء)')+1).setValue(x.rented);sheet.getRange(i+1,headers.indexOf('محجوز')+1).setValue(x.reserved);sheet.getRange(i+1,headers.indexOf('متاح الآن في المخزن')+1).setValue(Math.max(0,x.total-x.maintenance-x.rented-x.reserved));});return {success:true};
}

function validateAndAddPricing_(data) {
  const product=String((data||{})['اسم المنتج']||'').trim(), min=Number(data['من كمية']), max=Number(data['لحد كمية']);
  const price=Number(data['سعر الوحدة للعميل']), cost=pricingCost_(data);
  const productRow=readRows_('Products').find(r=>String(r['اسم المنتج']).trim()===product);
  if(!productRow)return {error:'Product not found'};
  if(!product||min<1||max<min||!Number.isFinite(price)||price<=0||!Number.isFinite(cost)||cost<0)return {error:'Invalid price tier'};
  setPricingCost_(data,String(productRow['النوع (ملك/مورد)']).trim()==='ملك'?0:cost);
  const overlap=readRows_('Pricing').some(r=>String(r['اسم المنتج']).trim()===product&&min<=Number(r['لحد كمية'])&&max>=Number(r['من كمية']));
  return overlap?{error:'Price tier overlaps an existing range'}:addRow_('Pricing',data);
}
function deletePricingTier_(product,min,max) { return deleteExactPricing_(product,min,max); }
function updatePricingTier_(original,data) {
  const sheet=sheet_('Pricing'),headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0],rows=sheet.getDataRange().getValues(),p=headers.indexOf('اسم المنتج'),a=headers.indexOf('من كمية'),b=headers.indexOf('لحد كمية');
  const rowIndex=rows.findIndex((r,i)=>i&&String(r[p]).trim()===String(original.product).trim()&&Number(r[a])===Number(original.min)&&Number(r[b])===Number(original.max));if(rowIndex<1)return {error:'Price tier not found'};
  const product=String(data['اسم المنتج']||'').trim(),min=Number(data['من كمية']),max=Number(data['لحد كمية']),price=Number(data['سعر الوحدة للعميل']),cost=pricingCost_(data);
  const productRow=readRows_('Products').find(r=>String(r['اسم المنتج']).trim()===product);
  if(!productRow)return {error:'Product not found'};
  if(!product||min<1||max<min||!Number.isFinite(price)||price<=0||!Number.isFinite(cost)||cost<0)return {error:'Invalid price tier'};
  setPricingCost_(data,String(productRow['النوع (ملك/مورد)']).trim()==='ملك'?0:cost);
  const overlaps=rows.some((r,i)=>i&&i!==rowIndex&&String(r[p]).trim()===product&&min<=Number(r[b])&&max>=Number(r[a]));if(overlaps)return {error:'Price tier overlaps an existing range'};
  const lower={};Object.keys(data).forEach(k=>lower[String(k).trim().toLowerCase()]=data[k]);lower['من كمية']=min;lower['لحد كمية']=max;
  headers.forEach((h,i)=>{const v=lower[String(h).trim().toLowerCase()];if(v!==undefined)sheet.getRange(rowIndex+1,i+1).setValue(v);});return {success:true};
}
function deleteExactPricing_(product,min,max) { const sheet=sheet_('Pricing'),headers=sheet.getRange(1,1,1,sheet.getLastColumn()).getDisplayValues()[0],rows=sheet.getDataRange().getValues(),p=headers.indexOf('اسم المنتج'),a=headers.indexOf('من كمية'),b=headers.indexOf('لحد كمية');for(let i=rows.length-1;i>=1;i--)if(String(rows[i][p]).trim()===String(product).trim()&&Number(rows[i][a])===Number(min)&&Number(rows[i][b])===Number(max)){sheet.deleteRow(i+1);return {success:true};}return {error:'Price tier not found'}; }
function log_(action,type,ref) { addRow_('ActivityLog',{Timestamp:new Date(),User:'system',Action:action,'Entity Type':type,'Entity Ref':ref}); }
function bumpNextOrderId_(id) { const s=sheet_('Settings'),rows=s.getDataRange().getValues();for(let i=1;i<rows.length;i++)if(rows[i][0]==='NEXT_ORDER_ID'&&Number(rows[i][1])<=id)s.getRange(i+1,2).setValue(id+1); }


// Dispatch & Return workflow (idempotent, lock protected).
function ensureDispatchReturnSchema_(){ensureCols_('Orders',['عربون التأمين','خصم التأمين للتوالف','غرامة التوالف','إجمالي التوالف']);ensureCols_('OrderItems',['كمية سليمة','كمية تالفة','كمية مفقودة','قيمة التالف/المفقود','تمت المعالجة؟']);ensureSheet_('InventoryMovements',['رقم الحركة','التاريخ','مرجع الطلب','المنتج','التصنيف','سليم','تالف','مفقود','قيمة التلف/الفقد','ملاحظات']);ensureSheet_('ReturnRecords',['مرجع الطلب','التاريخ','الحالة','إجمالي التوالف','خصم التأمين','الغرامة','تفاصيل']);}
function ensureCols_(n,cs){const s=sheet_(n);if(!s)return;let h=s.getRange(1,1,1,s.getLastColumn()).getDisplayValues()[0];cs.forEach(c=>{if(h.indexOf(c)<0){s.getRange(1,h.length+1).setValue(c);h.push(c);}})}
function ensureSheet_(n,h){if(!sheet_(n)){const s=SpreadsheetApp.getActive().insertSheet(n);s.getRange(1,1,1,h.length).setValues([h]);s.setFrozenRows(1);}else ensureCols_(n,h);}
function dispatchOrder_(ref){const o=readRows_('Orders').find(x=>String(x['مرجع الطلب الفريد']).trim()===String(ref).trim());if(!o)return {error:'Order not found'};if(String(o['حالة الطلب']).indexOf('الاسترجاع')>=0)return {error:'Order already returned'};return setOrderFulfillmentStatus_(ref,'عند العميل');}
function returned_(ref){return readRows_('ReturnRecords').some(x=>String(x['مرجع الطلب']).trim()===String(ref).trim()&&String(x['الحالة'])==='مكتمل');}
function updateReturnItem_(ref,p,d){const s=sheet_('OrderItems'),h=s.getRange(1,1,1,s.getLastColumn()).getDisplayValues()[0],rs=s.getDataRange().getValues(),a=h.indexOf('مرجع الطلب'),b=h.indexOf('المنتج');rs.forEach((r,i)=>{if(i&&String(r[a]).trim()===String(ref).trim()&&String(r[b]).trim()===p){h.forEach((x,j)=>{if(d[x]!==undefined)s.getRange(i+1,j+1).setValue(d[x]);});}});}
function processOrderReturn_(ref,lines){const lock=LockService.getScriptLock();lock.waitLock(30000);try{if(returned_(ref))return {error:'Return was already processed for this order'};const o=readRows_('Orders').find(x=>String(x['مرجع الطلب الفريد']).trim()===String(ref).trim()),items=readRows_('OrderItems').filter(x=>String(x['مرجع الطلب']).trim()===String(ref).trim());if(!o||!items.length)return {error:'Order or items not found'};if(items.some(x=>String(x['حالة الإرجاع'])!=='عند العميل'))return {error:'Order must be dispatched before return'};let total=0,seen={};for(const l of lines||[]){const p=String(l.product||'').trim(),it=items.find(x=>String(x['المنتج']).trim()===p),a=Number(l.safe),b=Number(l.damaged),c=Number(l.missing);if(!it||seen[p]||![a,b,c].every(Number.isInteger)||a<0||b<0||c<0||a+b+c!==Number(it['الكمية']))return {error:'Invalid return quantities for '+p};seen[p]=true;const value=(b+c)*(Number(it['سعر الوحدة للعميل'])||0);total+=value;updateReturnItem_(ref,p,{'حالة الإرجاع':'رجع المخزن','حالة المعدة بعد الرجوع':b||c?'تالف/مفقود':'سليم','كمية سليمة':a,'كمية تالفة':b,'كمية مفقودة':c,'قيمة التالف/المفقود':value,'تمت المعالجة؟':'نعم'});const inv=readRows_('Inventory').find(x=>String(x['المنتج']).trim()===p);if(inv&&(b+c))updateRow_('Inventory','المنتج',p,{'تحت الصيانة':(Number(inv['تحت الصيانة'])||0)+b+c});addRow_('InventoryMovements',{'رقم الحركة':Utilities.getUuid(),'التاريخ':new Date(),'مرجع الطلب':ref,'المنتج':p,'التصنيف':b||c?'صيانة / توالف':'استلام سليم','سليم':a,'تالف':b,'مفقود':c,'قيمة التلف/الفقد':value,'ملاحظات':'استلام شحنة'});}if(Object.keys(seen).length!==items.length)return {error:'All products must be received'};const dep=Math.max(0,Number(o['عربون التأمين'])||0),ded=Math.min(dep,total),pen=total-ded,old=Number(o['إجمالي الطلب'])||0,paid=Number(o['المدفوع'])||0;updateRow_('Orders','مرجع الطلب الفريد',ref,{'حالة الطلب':'تم الاسترجاع','تعديل يدوي للحالة (اختياري)':'تم الاسترجاع','إجمالي التوالف':total,'خصم التأمين للتوالف':ded,'غرامة التوالف':pen,'إجمالي الطلب':old+pen,'المتبقي':Math.max(0,old+pen-paid)});addRow_('ReturnRecords',{'مرجع الطلب':ref,'التاريخ':new Date(),'الحالة':'مكتمل','إجمالي التوالف':total,'خصم التأمين':ded,'الغرامة':pen,'تفاصيل':JSON.stringify(lines)});recalculateInventory_();log_('استلام شحنة وتسجيل توالف','Order',ref);return {success:true,damageTotal:total,securityDeduction:ded,penalty:pen};}finally{lock.releaseLock();}}

// API extensions for dispatch / return.
function dispatchWrite_(data,user){if(data.action==='dispatchOrder'||data.action==='processOrderReturn'){if(!canWrite_(user,'setOrderFulfillmentStatus',data))return {error:'You do not have permission for this operation'};return data.action==='dispatchOrder'?dispatchOrder_(data.uniqueRef):processOrderReturn_(data.uniqueRef,data.lines);}return dispatchWriteBase_(data,user);}
