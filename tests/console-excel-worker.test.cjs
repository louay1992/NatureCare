// Admin console, Excel off the main thread. Reading an import file (unzip, XML, every cell) is the long part, so the
// Excel worker reads it and posts plain cell arrays; the console only checks those cells against its own data.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const Excel=require('exceljs');

const root=path.join(__dirname,'..');

// The worker file itself, run with a stand-in `self`: importScripts loads the same pinned ExcelJS as the browser.
async function worker(kind,args){
 const source=fs.readFileSync(path.join(root,'console-excel-worker.js'),'utf8')
  .replace("'./console-excel.js'",JSON.stringify(pathToFileURL(path.join(root,'console-excel.js')).href));
 const self={};
 const posted=new Promise(resolve=>{self.postMessage=(data,transfer=[])=>resolve({data,transfer});});
 new Function('self','importScripts',source)(self,()=>{self.ExcelJS=Excel;});
 await self.onmessage({data:{kind,args}});
 const {data,transfer}=await posted;
 assert.equal(data.error,undefined,'the worker job succeeds');
 return {data,transfer};
}

test('the worker reads an orders import into plain cells the console checks as before',async()=>{
 const {IMPORT_COLUMNS,parseImport,parseImportCells}=await import('../console-orders.js');
 const book=new Excel.Workbook(),sheet=book.addWorksheet('استيراد الطلبات');
 sheet.addRow(IMPORT_COLUMNS);
 sheet.addRow(['A1',{richText:[{text:'زبون'},{text:' أول'}]},'+963 933 100 100','المزة، بناء 3','دمشق','المزة','ورد',2,'','','']);
 sheet.addRow(['A1','','','','','','زيت',{formula:'1+1',result:2},'','','']);
 const buffer=await book.xlsx.writeBuffer();
 const d={provinces:[{id:'p1',name:'دمشق'}],areas:[{id:'a1',province_id:'p1',name:'المزة'}],products:[{id:'x1',name:'ورد'},{id:'x2',name:'زيت'}]};
 const {data,transfer}=await worker('orders-import',[buffer]);
 assert.deepEqual(transfer,[],'plain cells are posted as a structured copy');
 assert.deepEqual(structuredClone(data.value),data.value,'only plain values cross to the page');
 assert.deepEqual(parseImportCells(data.value,d),await parseImport(Excel,buffer,d));
});

// ---- The old main-thread orders parse, verbatim, as the oracle for a large file ----
const IMPORT_COLUMNS=['مرجع الطلب','اسم الزبون','هاتف الزبون','العنوان','المحافظة','المنطقة','المنتج','الكمية','ربح المسوّقة للقطعة','موبايل المسوّقة','ملاحظة'];
const IMPORT_LIMIT=300;
const cellText=v=>v==null?'':typeof v==='object'?(v.text??v.result??(v.richText?v.richText.map(r=>r.text).join(''):'')):String(v);
const norm=v=>cellText(v).replace(/\s+/g,' ').trim();
const digitsOnly=v=>norm(v).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^\d+]/g,'').replace(/^\+?963/,'0');
async function legacyParseImport(Excel,buffer,d){
 const book=new Excel.Workbook();await book.xlsx.load(buffer);
 const sheet=book.getWorksheet('استيراد الطلبات')||book.worksheets[0];
 if(!sheet||IMPORT_COLUMNS.some((h,i)=>norm(sheet.getCell(1,i+1).value)!==h))throw Error('يلزم استخدام قالب الاستيراد من هذه اللوحة دون تغيير عناوين الأعمدة.');
 const byName=(rows,name)=>rows.find(r=>r.name.trim().toLowerCase()===name.toLowerCase());
 const groups=new Map();
 sheet.eachRow((row,index)=>{
  if(index===1)return;
  const v=IMPORT_COLUMNS.map((_,i)=>norm(row.getCell(i+1).value));
  if(v.every(x=>!x))return;
  const ref=v[0]||'سطر '+index;
  if(!groups.has(ref))groups.set(ref,{ref,rows:[],errors:[],lines:[]});
  const g=groups.get(ref);g.rows.push(index);
  const head=!g.customer;
  if(head){g.customer={name:v[1],phone:digitsOnly(v[2]),address:v[3],note:v[10]};g.provinceName=v[4];g.areaName=v[5];g.memberPhone=digitsOnly(v[9]);}
  const product=byName(d.products,v[6]),qty=Number(v[7]),profit=v[8]===''?0:Number(v[8]);
  if(!product)g.errors.push('السطر '+index+': المنتج «'+v[6]+'» غير معروف');
  if(!Number.isInteger(qty)||qty<1||qty>1000)g.errors.push('السطر '+index+': الكمية عدد صحيح من 1 إلى 1000');
  if(!Number.isFinite(profit)||profit<0)g.errors.push('السطر '+index+': ربح المسوّقة رقم موجب أو صفر');
  if(product){const same=g.lines.find(l=>l.product_id===product.id);if(same)same.qty+=qty;else g.lines.push({product_id:product.id,name:product.name,qty,profit});}
 });
 const orders=[...groups.values()];
 if(!orders.length)throw Error('الملف لا يحوي طلبات.');
 if(orders.length>IMPORT_LIMIT)throw Error('الحد الأقصى '+IMPORT_LIMIT+' طلب في الملف الواحد؛ يلزم تقسيم الملف.');
 for(const g of orders){
  const c=g.customer;
  if(!c.name)g.errors.push('اسم الزبون مطلوب');
  if(!/^0\d{8,12}$/.test(c.phone))g.errors.push('موبايل الزبون غير صالح');
  if(c.address.length<3)g.errors.push('العنوان مطلوب (3 أحرف على الأقل)');
  const province=byName(d.provinces.filter(p=>p.active!==false),g.provinceName);
  const area=province&&byName(d.areas.filter(a=>a.province_id===province.id&&a.active!==false),g.areaName);
  if(!province)g.errors.push('المحافظة «'+g.provinceName+'» غير معروفة');else if(!area)g.errors.push('المنطقة «'+g.areaName+'» غير موجودة في '+province.name);
  g.province=province?.id;g.area=area?.id;g.areaLabel=area?area.name+' · '+province.name:'';
  if(g.memberPhone&&!/^09\d{8}$/.test(g.memberPhone))g.errors.push('موبايل المسوّقة غير صالح');
  if(!g.memberPhone)for(const l of g.lines)if(l.profit)g.errors.push('ربح المسوّقة يُكتب فقط مع موبايل المسوّقة');
 }
 return orders;
}
const outcome=async run=>{try{return {value:await run()};}catch(e){return {error:e.message};}};
const random=(seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;})(20261219);
const pick=list=>list[Math.floor(random()*list.length)];
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');

// Synthetic console data: 5,200 products with repeated, padded and mixed-case names, inactive places.
function consoleData(){
 const provinces=[{id:'p1',name:'دمشق'},{id:'p2',name:'حلب'},{id:'p3',name:'حمص',active:false},{id:'p4',name:' Latakia '}];
 const areas=[{id:'a1',province_id:'p1',name:'المزة'},{id:'a2',province_id:'p1',name:'الميدان'},{id:'a3',province_id:'p2',name:'الجميلية'},
  {id:'a4',province_id:'p1',name:'كفرسوسة',active:false},{id:'a5',province_id:'p4',name:'Center'},{id:'a6',province_id:'p2',name:'المزة'}];
 const products=Array.from({length:5200},(_,i)=>({id:uuid(i+1),name:'منتج '+(i+1)}));
 products.push({id:uuid(9001),name:'Rose Oil'},{id:uuid(9002),name:' rose oil '},{id:uuid(9003),name:'صابون الغار'});
 return {provinces,areas,products};
}
// Rich text, links and text-valued formulas; a numeric formula result is left out because the old parse threw on it.
async function ordersFile(d,{rows=5000,refs=230,header=IMPORT_COLUMNS}={}){
 const book=new Excel.Workbook(),sheet=book.addWorksheet('استيراد الطلبات');
 sheet.addRow(header);
 const names=[...d.products.slice(0,40).map(p=>p.name),'ROSE OIL','  Rose   Oil ','صابون الغار','منتج غير موجود','منتج 5200','منتج 4999'];
 for(let r=0;r<rows;r++){
  const ref=r%97===0?'':'R'+(r%refs);
  const phone=pick(['0933100100','+963 933 200 200','٠٩٣٣٣٠٠٣٠٠','0933','',{richText:[{text:'0944'},{text:'000111'}]}]);
  const name=pick(['زبون أول','  زبون   ثان ','',{richText:[{text:'زبون'},{text:' غني'}]},{text:'زبون رابط',hyperlink:'mailto:x@example.invalid'}]);
  const qty=pick([1,2,'3',0,1.5,1001,'',{formula:'"2"',result:'2'},'٣']);
  const profit=pick(['','',1.5,'-1','abc',0]);
  sheet.addRow([ref,name,phone,pick(['المزة، بناء 3','عن','',' الحي   الشارع ']),pick(['دمشق','حلب','حمص','latakia','طرطوس','']),
   pick(['المزة','الميدان','الجميلية','كفرسوسة','center','المريخ']),pick(names),qty,profit,pick(['','','0900000202','0912','٠٩٠٠٠٠٠٣٠٣']),pick(['','اتصل قبل الوصول',null])]);
  if(r===2500)sheet.addRow([]);
 }
 for(let i=1;i<=Math.min(rows,10);i++)sheet.addRow(['OK'+i,'زبون جاهز','0933100100','المزة، بناء 3','دمشق','المزة',i%2?'Rose Oil':'منتج '+i,i,'','','']);
 return book.xlsx.writeBuffer();
}

test('a 5,000-row orders import read in the worker checks exactly like the old main-thread parse',async()=>{
 const {parseImportCells,parseImport}=await import('../console-orders.js');
 const d=consoleData(),buffer=await ordersFile(d);
 const expected=await legacyParseImport(Excel,buffer,d);
 assert.ok(expected.length>280&&expected.length<=IMPORT_LIMIT,'the file comes close to the import limit');
 assert.ok(expected.some(o=>o.errors.length)&&expected.some(o=>!o.errors.length),'the file has both ready and refused orders');
 const {data}=await worker('orders-import',[buffer]);
 assert.equal(data.value.rows.length,5010,'every sheet row with a value crosses as plain cells');
 assert.deepEqual(parseImportCells(data.value,d),expected);
 assert.deepEqual(await parseImport(Excel,buffer,d),expected,'the one-call parse keeps working without a worker');
});

test('every refused orders file gives the same message as before, and a numeric formula no longer breaks the import',async()=>{
 const {parseImportCells}=await import('../console-orders.js');
 const d=consoleData();
 const otherSheet=new Excel.Workbook(),first=otherSheet.addWorksheet('ورقة');
 first.addRow(IMPORT_COLUMNS);first.addRow(['X1','زبون','0933100100','المزة، بناء 3','دمشق','المزة','Rose Oil',2,'','','']);
 const files={
  headers:await ordersFile(d,{rows:4,header:IMPORT_COLUMNS.map((h,i)=>i===3?'عنوان':h)}),
  tooMany:await ordersFile(d,{rows:400,refs:301}),
  empty:await ordersFile(d,{rows:0}),
  otherSheet:await otherSheet.xlsx.writeBuffer(),
  noSheet:await new Excel.Workbook().xlsx.writeBuffer()
 };
 for(const [name,buffer] of Object.entries(files)){
  const before=await outcome(()=>legacyParseImport(Excel,buffer,d));
  const {data}=await worker('orders-import',[buffer]);
  assert.deepEqual(await outcome(async()=>parseImportCells(data.value,d)),before,name);
 }
 const formula=new Excel.Workbook(),sheet=formula.addWorksheet('استيراد الطلبات');
 sheet.addRow(IMPORT_COLUMNS);sheet.addRow(['F1','زبون','0933100100','المزة، بناء 3','دمشق','المزة','Rose Oil',{formula:'1+1',result:2},'','','']);
 const bytes=await formula.xlsx.writeBuffer();
 assert.match((await outcome(()=>legacyParseImport(Excel,bytes,d))).error,/not a function/,'the old parse threw on a numeric formula');
 const [order]=parseImportCells((await worker('orders-import',[bytes])).data.value,d);
 assert.deepEqual([order.errors,order.lines],[[],[{product_id:uuid(9001),name:'Rose Oil',qty:2,profit:0}]]);
});

// ---- The old main-thread stocktake parse, verbatim, as the oracle ----
const STOCK_HEADERS=['معرّف المستودع','المستودع','معرّف المنتج','المنتج','الموجود عند التصدير','المحجوز','المتاح','الكمية بعد الجرد'];
async function legacyInventoryChanges(Excel,buffer,warehouseId,rows){
 const book=new Excel.Workbook();
 await book.xlsx.load(buffer);
 const sheet=book.getWorksheet('جرد المستودع');
 if(!sheet||STOCK_HEADERS.some((name,i)=>sheet.getCell(1,i+1).value!==name))throw Error('يلزم استخدام ملف الجرد المصدّر من هذه اللوحة وتعديل عمود «الكمية بعد الجرد».');
 const known=new Map(rows.map(r=>[r.product_id,r])),seen=new Set(),changes=[];
 const validQty=n=>Number.isInteger(n)&&n>=0&&n<=2147483647;
 sheet.eachRow((row,index)=>{
  if(index===1)return;
  const fail=message=>{throw Error('السطر '+index+' · '+message);};
  if(row.getCell(1).value!==warehouseId)fail('الملف يخص مستودعًا آخر.');
  const id=row.getCell(3).value,product=known.get(id);
  if(!product||seen.has(id))fail('معرّف المنتج مكرر أو غير معروف.');
  seen.add(id);
  const expected=row.getCell(5).value,qty=row.getCell(8).value;
  if(!validQty(expected)||!validQty(qty))fail('يلزم إدخال الكمية كعدد صحيح موجب أو صفر.');
  if(expected===qty)return;
  if(expected!==product.qty)fail('تغيّر مخزون '+product.name+' منذ التصدير. يلزم تصدير ملف جديد.');
  if(qty<product.reserved)fail('الكمية أقل من المحجوز للمنتج '+product.name+'.');
  changes.push({product_id:id,expected,qty,name:product.name});
 });
 return changes;
}
async function stockFile(warehouse,rows,edit){
 const {buildInventoryFile}=await import('../console-inventory.js');
 const bytes=await buildInventoryFile(Excel,warehouse,rows);
 if(!edit)return bytes;
 const book=new Excel.Workbook();await book.xlsx.load(bytes);
 edit(book.getWorksheet('جرد المستودع'));
 return book.xlsx.writeBuffer();
}

test('a 5,000-row stocktake read in the worker gives exactly the old changes and refusals',async()=>{
 const {inventoryChangesFromCells,inventoryChanges}=await import('../console-inventory.js');
 const warehouse={id:uuid(77),name:'المستودع الرئيسي'};
 const rows=Array.from({length:5000},(_,i)=>({product_id:uuid(i+1),name:'منتج '+(i+1),qty:20+i%7,reserved:i%5}));
 const changed=await stockFile(warehouse,rows,sheet=>{for(let r=2;r<=5001;r+=3)sheet.getCell(r,8).value=Number(sheet.getCell(r,8).value)+(r%2?1:-1);});
 const cases={
  unchanged:[await stockFile(warehouse,rows),warehouse.id,rows],
  changed:[changed,warehouse.id,rows],
  otherWarehouse:[changed,uuid(78),rows],
  stale:[changed,warehouse.id,rows.map((r,i)=>i===3?{...r,qty:r.qty+1}:r)],
  belowReserved:[await stockFile(warehouse,rows,s=>{s.getCell(4000,8).value=0;}),warehouse.id,rows],
  blank:[await stockFile(warehouse,rows,s=>{s.getCell(9,8).value=null;}),warehouse.id,rows],
  formula:[await stockFile(warehouse,rows,s=>{s.getCell(9,8).value={formula:'1+1',result:2};}),warehouse.id,rows],
  formulaWarehouse:[await stockFile(warehouse,rows,s=>{s.getCell(12,1).value={formula:'A2',result:warehouse.id};}),warehouse.id,rows],
  duplicate:[await stockFile(warehouse,rows,s=>{s.getCell(30,3).value=uuid(1);}),warehouse.id,rows],
  unknown:[await stockFile(warehouse,rows,s=>{s.getCell(31,3).value=uuid(99999);}),warehouse.id,rows],
  headers:[await stockFile(warehouse,rows,s=>{s.getCell(1,8).value='الكمية';}),warehouse.id,rows]
 };
 for(const [name,[buffer,id,known]] of Object.entries(cases)){
  const before=await outcome(()=>legacyInventoryChanges(Excel,buffer,id,known));
  if(name==='changed')assert.equal(before.value.length,1667,'the oracle sees every changed line');
  const {data,transfer}=await worker('inventory-import',[buffer]);
  assert.deepEqual(transfer,[]);
  assert.deepEqual(structuredClone(data.value),data.value,name+': only plain values cross to the page');
  assert.deepEqual(await outcome(async()=>inventoryChangesFromCells(data.value,id,known)),before,name);
  assert.deepEqual(await outcome(()=>inventoryChanges(Excel,buffer,id,known)),before,name+': the one-call parse keeps working');
 }
});
