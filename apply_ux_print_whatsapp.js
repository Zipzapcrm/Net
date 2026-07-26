const fs=require('fs');
const p='C:/Users/Capito/Downloads/Fashion_CRM_V12_Complete (9)/New folder/index.html';
let s=fs.readFileSync(p,'utf8');
const marker='\n</script>\n</body>';
if(!s.includes(marker)) throw new Error('Insertion marker not found');
const addon=String.raw`

/* UX: thermal printing and WhatsApp quick actions (safe DOM/text handling) */
function orderActionDisabled(order, kind){
  if(!order) return 'الطلب غير متاح';
  if(kind==='whatsapp' && !normalizeWhatsAppPhone(order.customer&&order.customer.phone)) return 'لا يوجد رقم هاتف عميل صالح';
  if((kind==='invoice'||kind==='stock') && (!Array.isArray(order.items)||!order.items.length)) return 'لا توجد أصناف للطباعة';
  return '';
}
function normalizeWhatsAppPhone(raw){
  let phone=String(raw||'').trim().replace(/[\s\-()]/g,'').replace(/^\+/, '');
  if(phone.startsWith('00')) phone=phone.slice(2);
  if(/^01[0-9]{9}$/.test(phone)) phone='20'+phone.slice(1);
  else if(/^1[0-9]{9}$/.test(phone)) phone='20'+phone;
  return /^\d{8,15}$/.test(phone)?phone:'';
}
function safeMoney(v){const n=Number(v);return Number.isFinite(n)?n.toLocaleString('ar-EG')+' ج.م':'غير متاح';}
function safeStatus(order){const labels={pending:'معلق',confirmed:'مؤكد',completed:'تم التنفيذ',overdue:'متأخر',cancelled:'ملغي',at_client:'عند العميل',returned:'تم الاسترجاع'};return labels[(order.status||{}).main]||'غير محدد';}
function formatOrderDetails(order, includeMoney){
 const lines=(order.items||[]).map(i=>includeMoney?`- ${String(i.product||'')} × ${Number(i.qty)||0}: ${safeMoney(i.total)}`:`- ${String(i.product||'')} × ${Number(i.qty)||0}`);
 return lines.join('\n')||'- لا توجد أصناف';
}
function whatsappMessage(order, template){
 const customer=String(order.customer?.name||'عميلنا'); const base=`مرحباً ${customer}،\nطلبك رقم #${String(order.order_id||order.unique_ref||'-')} بتاريخ ${String(order.event_date||'-')}.`;
 const finance=`إجمالي الفاتورة: ${safeMoney(order.financials?.total)}\nالمدفوع: ${safeMoney(order.financials?.paid)}\nالمتبقي: ${safeMoney(order.financials?.remaining)}`;
 const items=formatOrderDetails(order,true);
 if(template==='balance') return `${base}\n\nنذكركم بأن المتبقي المستحق هو: ${safeMoney(order.financials?.remaining)}.\n${finance}\n\nتفاصيل الأصناف:\n${items}\nشكراً لكم.`;
 if(template==='pickup') return `${base}\n\nنرجو تجهيز المعدات للاستلام في الموعد المتفق عليه.\nحالة الشحنة: ${safeStatus(order)}\nالأصناف:\n${formatOrderDetails(order,false)}\n\nشكراً لتعاونكم.`;
 return `${base}\n\nتم تأكيد الحجز بنجاح.\nتفاصيل الأصناف:\n${items}\n\n${finance}\nشكراً لاختياركم ZipZap.`;
}
const WHATSAPP_TEMPLATES={confirmation:{label:'تأكيد حجز',description:'تأكيد الطلب مع الأصناف وملخص الفاتورة.'},balance:{label:'تذكير بالمتبقي',description:'تذكير العميل بالمبلغ المستحق مع الملخص المالي.'},pickup:{label:'استلام المعدات',description:'طلب تجهيز المعدات للاستلام دون عرض الأسعار.'}};
function ensureWhatsAppModal(){
 if(document.getElementById('whatsAppOrderModal'))return;
 const overlay=document.createElement('div');overlay.id='whatsAppOrderModal';overlay.className='modal-overlay';
 overlay.innerHTML='<div class="modal" style="max-width:560px"><div class="modal-header"><h3 class="modal-title"><i class="fab fa-whatsapp"></i> إرسال رسالة واتساب</h3><button class="modal-close" type="button">&times;</button></div><div class="modal-body"><p id="waOrderTarget" style="margin-bottom:12px"></p><div class="form-group"><label class="form-label" for="waTemplate">قالب الرسالة</label><select id="waTemplate" class="form-select"><option value="confirmation">تأكيد حجز</option><option value="balance">تذكير بالمتبقي</option><option value="pickup">استلام المعدات</option></select><small id="waTemplateDescription" style="color:var(--gray);display:block;margin-top:7px"></small></div><div class="form-group"><label class="form-label">معاينة الرسالة</label><pre id="waMessagePreview" style="white-space:pre-wrap;word-break:break-word;background:var(--light);padding:12px;border-radius:8px;font-family:Cairo,Arial;margin:0"></pre></div></div><div class="modal-footer"><button class="btn btn-secondary" type="button">إلغاء</button><button id="waOpenButton" class="btn btn-success" type="button" style="background:#25d366;border-color:#25d366"><i class="fab fa-whatsapp"></i> فتح واتساب</button></div></div>';
 document.body.appendChild(overlay);
 const close=()=>closeModal('whatsAppOrderModal'); overlay.querySelector('.modal-close').onclick=close;overlay.querySelector('.btn-secondary').onclick=close;
 document.getElementById('waTemplate').onchange=updateWhatsAppPreview;document.getElementById('waOpenButton').onclick=openWhatsAppForSelectedOrder;
}
function openWhatsAppComposer(ref){
 const order=CRM_DATA.orders.find(o=>o.unique_ref===ref);if(!order)return;
 const phone=normalizeWhatsAppPhone(order.customer?.phone);if(!phone){alert('لا يمكن إرسال واتساب: رقم هاتف العميل غير موجود أو غير صالح. أضف رقماً دولياً أو رقم موبايل مصرياً صحيحاً أولاً.');return;}
 ensureWhatsAppModal();window.whatsAppOrderRef=ref;document.getElementById('waOrderTarget').textContent=`العميل: ${order.customer?.name||'-'} — الرقم: +${phone} — الطلب #${order.order_id||'-'}`;document.getElementById('waTemplate').value='confirmation';updateWhatsAppPreview();openModal('whatsAppOrderModal');
}
function updateWhatsAppPreview(){const order=CRM_DATA.orders.find(o=>o.unique_ref===window.whatsAppOrderRef);const key=document.getElementById('waTemplate').value;document.getElementById('waTemplateDescription').textContent=WHATSAPP_TEMPLATES[key].description;document.getElementById('waMessagePreview').textContent=order?whatsappMessage(order,key):'لا توجد بيانات طلب.';}
function openWhatsAppForSelectedOrder(){const order=CRM_DATA.orders.find(o=>o.unique_ref===window.whatsAppOrderRef);const phone=normalizeWhatsAppPhone(order?.customer?.phone);if(!order||!phone){alert('لا يمكن فتح واتساب لأن رقم هاتف العميل غير صالح.');return;}const text=whatsappMessage(order,document.getElementById('waTemplate').value);const popup=window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`,'_blank','noopener');if(!popup)alert('تعذر فتح واتساب. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مرة أخرى.');else {closeModal('whatsAppOrderModal');logActivity('فتح واتساب للطلب #'+order.order_id+' بالقالب '+WHATSAPP_TEMPLATES[document.getElementById('waTemplate').value].label);}}
function thermalDocument(order, type){
 const title=type==='invoice'?'فاتورة عميل':'بيان حركة مخزن';const rows=(order.items||[]).map(i=>type==='invoice'?`<tr><td>${esc(i.product)}</td><td>${esc(i.qty)}</td><td>${esc(safeMoney(i.unit_price))}</td><td>${esc(safeMoney(i.total))}</td></tr>`:`<tr><td>${esc(i.product)}</td><td>${esc(i.qty)}</td></tr>`).join('')||'<tr><td colspan="4">لا توجد أصناف</td></tr>';
 const columns=type==='invoice'?'<tr><th>الصنف</th><th>ك</th><th>سعر</th><th>إجمالي</th></tr>':'<tr><th>الصنف</th><th>الكمية</th></tr>';
 const finance=type==='invoice'?`<section class="totals"><div><span>إجمالي المنتجات</span><b>${esc(safeMoney(order.financials?.products))}</b></div><div><span>النقل</span><b>${esc(safeMoney(order.financials?.delivery))}</b></div><div><span>الخصم</span><b>${esc(safeMoney(order.financials?.discount))}</b></div><div class="grand"><span>الإجمالي</span><b>${esc(safeMoney(order.financials?.total))}</b></div><div><span>المدفوع</span><b>${esc(safeMoney(order.financials?.paid))}</b></div><div><span>المتبقي</span><b>${esc(safeMoney(order.financials?.remaining))}</b></div></section>`:'';
 return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${esc(title)} #${esc(order.order_id)}</title><style>@page{size:80mm auto;margin:3mm}*{box-sizing:border-box}body{width:74mm;margin:0 auto;font-family:Cairo,Arial,sans-serif;font-size:11px;color:#000}.center{text-align:center}.rule{border-top:1px dashed #000;margin:7px 0}h1{font-size:16px;margin:0 0 3px}h2{font-size:13px;margin:3px 0}p{margin:3px 0}table{width:100%;border-collapse:collapse;margin:7px 0}th,td{padding:4px 2px;border-bottom:1px dashed #777;text-align:right;vertical-align:top}th{font-weight:700}.totals div{display:flex;justify-content:space-between;padding:3px 0}.totals .grand{font-size:13px;border-top:1px solid #000;margin-top:3px;padding-top:5px}.note{font-size:10px;margin-top:10px}@media print{body{width:74mm}.no-print{display:none!important}}</style></head><body><header class="center"><h1>ZipZap Rental</h1><p>نظام إدارة وتأجير المناسبات</p><div class="rule"></div><h2>${esc(title)}</h2><p>طلب رقم: #${esc(order.order_id||'-')}</p></header><p><b>العميل:</b> ${esc(order.customer?.name||'-')}</p><p><b>الهاتف:</b> ${esc(order.customer?.phone||'-')}</p><p><b>التاريخ:</b> ${esc(order.event_date||'-')} ${esc(order.event_day||'')}</p>${type==='stock'?`<p><b>حالة الشحنة:</b> ${esc(safeStatus(order))}</p>`:''}<div class="rule"></div><table><thead>${columns}</thead><tbody>${rows}</tbody></table>${finance}<div class="rule"></div><p class="center note">${type==='invoice'?'شكراً لتعاملكم معنا':'مستند حركة داخلي للتجهيز / الخروج / الاستلام'}</p><script>window.onload=function(){window.print();setTimeout(function(){window.close()},500)}<\/script></body></html>`;
}
function openThermalPrint(ref,type){const order=CRM_DATA.orders.find(o=>o.unique_ref===ref);if(!order){alert('لم يتم العثور على الطلب.');return;}if(!order.items?.length){alert('لا يمكن الطباعة لأن الطلب لا يحتوي على أصناف.');return;}const win=window.open('','_blank','width=420,height=650,noopener');if(!win){alert('تعذر فتح نافذة الطباعة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مرة أخرى.');return;}win.document.open();win.document.write(thermalDocument(order,type));win.document.close();logActivity('طباعة '+(type==='invoice'?'فاتورة حرارية':'بيان حركة مخزن')+' للطلب #'+order.order_id);}
function printInvoice(ref){openThermalPrint(ref,'invoice');}
function printStockMovement(ref){openThermalPrint(ref,'stock');}
function sendInvoiceWhatsApp(ref){openWhatsAppComposer(ref);}
function quickActionButton(order,kind,icon,label,handler,color){const b=document.createElement('button'),reason=orderActionDisabled(order,kind);b.type='button';b.className='btn '+color+' edit-action';b.style.cssText='padding:6px 9px;font-size:12px;white-space:nowrap';b.innerHTML='<i class="'+icon+'"></i> '+label;b.title=reason||label;b.disabled=!!reason;b.setAttribute('aria-label',label+(reason?' — '+reason:''));if(reason){b.style.opacity='.5';b.style.cursor='not-allowed';}else b.addEventListener('click',()=>handler(order.unique_ref));return b;}
const renderOrdersWithWorkflow=renderOrders;renderOrders=function(){renderOrdersWithWorkflow();document.querySelectorAll('#ordersTableBody tr').forEach((row,index)=>{const order=CRM_DATA.orders[index],actions=row.lastElementChild?.querySelector('div');if(!order||!actions||actions.querySelector('[data-print-whatsapp-actions]'))return;const group=document.createElement('span');group.dataset.printWhatsappActions='1';group.style.cssText='display:flex;gap:5px;flex-wrap:wrap';group.append(quickActionButton(order,'whatsapp','fab fa-whatsapp','واتساب',openWhatsAppComposer,'btn-success'),quickActionButton(order,'invoice','fas fa-receipt','فاتورة',printInvoice,'btn-primary'),quickActionButton(order,'stock','fas fa-boxes','بيان مخزن',printStockMovement,'btn-secondary'));actions.appendChild(group);});};
function runCommunicationPrintChecks(){const sample={unique_ref:'1-test',order_id:1,customer:{name:'عميل <اختبار>',phone:'01012345678'},event_date:'2026-07-24',event_day:'الخميس',items:[{product:'كرسي <b>',qty:2,unit_price:100,total:200}],financials:{products:200,delivery:10,discount:0,total:210,paid:100,remaining:110},status:{main:'at_client'}};const urls=['confirmation','balance','pickup'].map(k=>'https://wa.me/'+normalizeWhatsAppPhone(sample.customer.phone)+'?text='+encodeURIComponent(whatsappMessage(sample,k)));const invoice=thermalDocument(sample,'invoice'),stock=thermalDocument(sample,'stock');return {passed:urls.every(u=>u.startsWith('https://wa.me/201012345678?text='))&&invoice.includes('@page{size:80mm')&&stock.includes('بيان حركة مخزن')&&!stock.includes('سعر الوحدة'),templates:urls.length,invalidPhone:normalizeWhatsAppPhone('abc')==='',invoiceThermal:invoice.includes('فاتورة عميل'),stockNoPrices:!stock.includes('سعر الوحدة')};}
`;
s=s.replace(marker,addon+marker);
fs.writeFileSync(p,s,'utf8');
console.log('UX addon inserted');
