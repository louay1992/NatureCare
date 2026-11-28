const headers=['معرّف المستودع','المستودع','معرّف المنتج','المنتج','الموجود عند التصدير','المحجوز','المتاح','الكمية بعد الجرد'];
const sheetName='جرد المستودع';
let libraryPromise;
export function excelLibrary(){
 if(!libraryPromise)libraryPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src='/vendor/exceljs.min.js';
  script.onload=()=>resolve(window.ExcelJS);
  script.onerror=()=>{libraryPromise=null;reject(Error('تعذر تحميل أداة Excel. أعد المحاولة.'));};
  document.head.append(script);
 });
 return libraryPromise;
}
export async function buildInventoryFile(Excel,warehouse,rows){
 const book=new Excel.Workbook();
 const sheet=book.addWorksheet(sheetName,{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
 sheet.columns=headers.map((header,i)=>({header,width:[40,25,40,32,22,16,16,22][i]}));
 sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
 sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF216349'}};
 for(const r of rows)sheet.addRow([warehouse.id,warehouse.name,r.product_id,r.name,r.qty,Number(r.reserved),r.qty-r.reserved,r.qty]);
 return book.xlsx.writeBuffer();
}
export async function inventoryChanges(Excel,buffer,warehouseId,rows){
 const book=new Excel.Workbook();
 await book.xlsx.load(buffer);
 const sheet=book.getWorksheet(sheetName);
 if(!sheet||headers.some((name,i)=>sheet.getCell(1,i+1).value!==name))throw Error('استخدم ملف الجرد المصدّر من هذه اللوحة وعدّل عمود «الكمية بعد الجرد».');
 const known=new Map(rows.map(r=>[r.product_id,r])),seen=new Set(),changes=[];
 const validQty=n=>Number.isInteger(n)&&n>=0&&n<=2147483647;
 sheet.eachRow((row,index)=>{
  if(index===1)return;
  const fail=message=>{throw Error('السطر '+index+' · '+message);};
  if(row.getCell(1).value!==warehouseId)fail('الملف يخص مستودعاً آخر.');
  const id=row.getCell(3).value,product=known.get(id);
  if(!product||seen.has(id))fail('معرّف المنتج مكرر أو غير معروف.');
  seen.add(id);
  const expected=row.getCell(5).value,qty=row.getCell(8).value;
  if(!validQty(expected)||!validQty(qty))fail('أدخل الكمية كعدد صحيح موجب أو صفر.');
  if(expected===qty)return;
  if(expected!==product.qty)fail('تغيّر مخزون '+product.name+' منذ التصدير. صدّر ملفاً جديداً.');
  if(qty<product.reserved)fail('الكمية أقل من المحجوز للمنتج '+product.name+'.');
  changes.push({product_id:id,expected,qty,name:product.name});
 });
 return changes;
}
