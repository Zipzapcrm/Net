const fs=require('fs'),vm=require('vm');
const s=fs.readFileSync('index.html','utf8');
const required=['id="orderPhone"','onchange="fillOrderCustomerDetails()"','function fillOrderCustomerDetails()',"const orderPhone=document.getElementById('orderPhone').value.trim() || customer.phone;",'"رقم الموبايل": orderPhone','phone:orderPhone'];
for(const x of required){ if(!s.includes(x)) throw new Error('Missing: '+x); }
const start=s.indexOf('<script>');
const end=s.lastIndexOf('</script>');
if(start<0 || end<0) throw new Error('Main script block not found');
const script=s.slice(start+'<script>'.length,end);
new vm.Script(script);
console.log('PASS: customer autofill markers found and embedded JavaScript parses successfully.');
