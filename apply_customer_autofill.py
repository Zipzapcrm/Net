from pathlib import Path
p = Path(r"C:\Users\Capito\Downloads\Fashion_CRM_V12_Complete (9)\New folder\index.html")
s = p.read_text(encoding='utf-8')
old = '''  <div class="form-row"><div class="form-group"><label class="form-label">274439454a44</label><select class="form-select" id="orderCustomer" required><option value="">272e2a31 39454a44</option></select></div><div class="form-group"><label class="form-label">314245 2744374428</label><input type="number" class="form-input" id="orderId" required></div></div>
  <div class="form-row"><div class="form-group"><label class="form-label">282f274a29 2744252a272d29 / 2744454627332829</label><input type="date" class="form-input" id="orderDate" required onchange="syncOrderAvailabilityDates();updateOrderAvailabilityPreview()"></div><div class="form-group"><label class="form-label">4647274a29 2744252a272d29 / 2744312c4839</label><input type="date" class="form-input" id="orderEndDate" required onchange="updateOrderAvailabilityPreview()"></div><div class="form-group"><label class="form-label">4a4845 2744454627332829</label><select class="form-select" id="orderDay"><option>274433282a</option><option>2744232d2f</option><option>2744272b464a46</option><option>27442b44272b2721</option><option>2744233128392721</option><option>27442e454a33</option><option>27442c453929</option></select></div></div>
  <div class="form-group"><label class="form-label">27443946482746</label><input type="text" class="form-input" id="orderAddress"></div>'''
new = '''  <div class="form-row"><div class="form-group"><label class="form-label">274439454a44</label><select class="form-select" id="orderCustomer" required onchange="fillOrderCustomerDetails()"><option value="">272e2a31 39454a44</option></select></div><div class="form-group"><label class="form-label">314245 2744374428</label><input type="number" class="form-input" id="orderId" required></div></div>
  <div class="form-row"><div class="form-group"><label class="form-label">314245 454828274a44 274445332c44</label><input type="tel" inputmode="tel" class="form-input" id="orderPhone" placeholder="4a2a45 45442447 2a444227264a4b27 39462f 27442d272c29"></div><div class="form-group"><label class="form-label">27443946482746</label><input type="text" class="form-input" id="orderAddress" placeholder="4a2a45 45442447 2a444227264b27 44473027 2744374428"></div></div>
  <div class="form-row"><div class="form-group"><label class="form-label">282f274a29 2744252a272d29 / 2744454627332829</label><input type="date" class="form-input" id="orderDate" required onchange="syncOrderAvailabilityDates();updateOrderAvailabilityPreview()"></div><div class="form-group"><label class="form-label">4647274a29 2744252a272d29 / 2744312c4839</label><input type="date" class="form-input" id="orderEndDate" required onchange="updateOrderAvailabilityPreview()"></div><div class="form-group"><label class="form-label">4a4845 2744454627332829</label><select class="form-select" id="orderDay"><option>274433282a</option><option>2744232d2f</option><option>2744272b464a46</option><option>27442b44272b2721</option><option>2744233128392721</option><option>27442e454a33</option><option>27442c453929</option></select></div></div>'''
if old not in s:
    raise SystemExit('Order form block was not found')
s = s.replace(old, new, 1)
old = '''  async function saveNewOrder(){
    const customerPhone=document.getElementById('orderCustomer').value;
    const customer=CRM_DATA.customers.find(c=>c.phone===customerPhone);
    if(!customer){alert('272e2a31 39454a44');return}'''
new = '''  function fillOrderCustomerDetails(){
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
    if(!customer){alert('272e2a31 39454a44');return}
    const orderPhone=document.getElementById('orderPhone').value.trim() || customer.phone;'''
if old not in s:
    raise SystemExit('Save order anchor was not found')
s = s.replace(old, new, 1)
s = s.replace('''        "314245 2744454828274a44": customer.phone,''', '''        "314245 2744454828274a44": orderPhone,''', 1)
s = s.replace('''const newOrder={order_id:orderId,unique_ref:uniqueRef,customer:{name:customer.name,phone:customer.phone,address:address||customer.address},''', '''const newOrder={order_id:orderId,unique_ref:uniqueRef,customer:{name:customer.name,phone:orderPhone,address:address||customer.address},''', 1)
s = s.replace("document.getElementById('orderCustomer').value='${phone}'", "document.getElementById('orderCustomer').value='${phone}';fillOrderCustomerDetails()", 1)
s = s.replace("if(orderCustomerSelect) orderCustomerSelect.value = phone;", "if(orderCustomerSelect) { orderCustomerSelect.value = phone; fillOrderCustomerDetails(); }", 1)
p.write_text(s, encoding='utf-8')
print('Customer autofill implementation applied.')
