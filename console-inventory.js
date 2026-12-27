const headers=['معرّف المستودع','المستودع','معرّف المنتج','المنتج','الموجود عند التصدير','المحجوز','المتاح','الكمية بعد الجرد'];
const sheetName='جرد المستودع';
let libraryPromise;
export function excelLibrary(){
 if(!libraryPromise)libraryPromise=new Promise((resolve,reject)=>{
  const script=document.createElement('script');
  script.src=new URL('./vendor/exceljs.min.js',import.meta.url).href;
  script.onload=()=>resolve(window.ExcelJS);
  script.onerror=()=>{libraryPromise=null;reject(Error('تعذّر تحميل أداة Excel. يمكن إعادة المحاولة.'));};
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
// Cells cross from the Excel worker as plain values. A formula, rich text, link or date stays unequal to every id and
// quantity, as the cell object was, so the checks below refuse it exactly as they did.
const plain=v=>v==null?null:typeof v==='object'?{}:v;
// Read the stocktake into plain cells: the header row and, per sheet row, its number and the four columns checked.
export async function readInventoryCells(Excel,buffer){
 const book=new Excel.Workbook();
 await book.xlsx.load(buffer);
 const sheet=book.getWorksheet(sheetName);
 if(!sheet)return {headers:null,rows:[]};
 const head=headers.map((_,i)=>plain(sheet.getCell(1,i+1).value)),rows=[];
 sheet.eachRow((row,index)=>{if(index>1)rows.push([index,...[1,3,5,8].map(c=>plain(row.getCell(c).value))]);});
 return {headers:head,rows};
}
export function inventoryChangesFromCells(cells,warehouseId,rows){
 if(!cells.headers||headers.some((name,i)=>cells.headers[i]!==name))throw Error('يلزم استخدام ملف الجرد المصدّر من هذه اللوحة وتعديل عمود «الكمية بعد الجرد».');
 const known=new Map(rows.map(r=>[r.product_id,r])),seen=new Set(),changes=[];
 const validQty=n=>Number.isInteger(n)&&n>=0&&n<=2147483647;
 for(const [index,warehouse,id,expected,qty] of cells.rows){
  const fail=message=>{throw Error('السطر '+index+' · '+message);};
  if(warehouse!==warehouseId)fail('الملف يخص مستودعًا آخر.');
  const product=known.get(id);
  if(!product||seen.has(id))fail('معرّف المنتج مكرر أو غير معروف.');
  seen.add(id);
  if(!validQty(expected)||!validQty(qty))fail('يلزم إدخال الكمية كعدد صحيح موجب أو صفر.');
  if(expected===qty)continue;
  if(expected!==product.qty)fail('تغيّر مخزون '+product.name+' منذ التصدير. يلزم تصدير ملف جديد.');
  if(qty<product.reserved)fail('الكمية أقل من المحجوز للمنتج '+product.name+'.');
  changes.push({product_id:id,expected,qty,name:product.name});
 }
 return changes;
}
export async function inventoryChanges(Excel,buffer,warehouseId,rows){
 return inventoryChangesFromCells(await readInventoryCells(Excel,buffer),warehouseId,rows);
}
