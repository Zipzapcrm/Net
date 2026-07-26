const fs=require('fs');
const p='C:\\Users\\Capito\\Downloads\\Fashion_CRM_V12_Complete (9)\\New folder\\index.html';
let s=fs.readFileSync(p,'utf8');
function replaceOnce(regex, replacement, label){ if(!regex.test(s)) throw new Error(label+' was not found'); s=s.replace(regex,replacement); }
replaceOnce(/<select class="form-select" id="orderCustomer" required>(<option value="">اختر عميل<\/option>)<\/select>/, '<select class="form-select" id="orderCustomer" required onchange="fillOrderCustomerDetails()">$1</select>', 'customer selector');
replaceOnce(/<div class="form-group"><label class="form-label">العنوان<\/label><input type="text" class="form-input" id="orderAddress"><\/div>/, '<div class="form-row"><div class="form-group"><label class="form-label">رقم موبايل المسجل</label><input type="tel" inputmode="tel" class="form-input" id="orderPhone" placeholder="يتم ملؤه تلقائياً عند الاختيار"></div><div class="form-group"><label class="form-label">العنوان</label><input type="text" class="form-input" id="orderAddress" placeholder="يتم ملؤه تلقائياً لهذا الطلب"></div></div>', 'address input');
const saveReplacement=`function fillOrderCustomerDetails(){
  const selectedPhone=document.getElementById('orderCustomer')?.value;
  const customer=CRM_DATA.customers.find(c=>c.phone===selectedPhone);
  const phoneInput=document.getElementById('orderPhone');
  const addressInput=document.getElementById('orderAddress');
  if(!customer){ if(phoneInput) phoneInput.value=''; if(addressInput) addressInput.value=''; return; }
  if(phoneInput) phoneInput.value=customer.phone||'';
  if(addressInput) addressInput.value=customer.address||'';
}

async function saveNewOrder(){
  const customerPhone=document.getElementById('orderCustomer').value;
  const customer=CRM_DATA.customers.find(c=>c.phone===customerPhone);
  if(!customer){alert('اختر عميل');return}
  const orderPhone=document.getElementById('orderPhone').value.trim() || customer.phone;`;
replaceOnce(/async function saveNewOrder\(\)\{\r?\n  const customerPhone=document\.getElementById\('orderCustomer'\)\.value;\r?\n  const customer=CRM_DATA\.customers\.find\(c=>c\.phone===customerPhone\);\r?\n  if\(!customer\)\{alert\('اختر عميل'\);return\}/, saveReplacement, 'save order anchor');
replaceOnce(/("اسم العميل": customer\.name,\r?\n\s*"رقم الموبايل": )customer\.phone,/, '$1orderPhone,', 'order mobile payload');
replaceOnce(/const newOrder=\{order_id:orderId,unique_ref:uniqueRef,customer:\{name:customer\.name,phone:customer\.phone,address:address\|\|customer\.address\},/, 'const newOrder={order_id:orderId,unique_ref:uniqueRef,customer:{name:customer.name,phone:orderPhone,address:address||customer.address},', 'local order construction');
s=s.replace("document.getElementById('orderCustomer').value='${phone}'", "document.getElementById('orderCustomer').value='${phone}';fillOrderCustomerDetails()");
s=s.replace("if(orderCustomerSelect) orderCustomerSelect.value = phone;", "if(orderCustomerSelect) { orderCustomerSelect.value = phone; fillOrderCustomerDetails(); }");
fs.writeFileSync(p,s,'utf8');
console.log('Customer autofill implementation applied.');
