// One job per dedicated worker. Use the same pinned ExcelJS as the local importer.
// A file job posts its bytes (transferred); a read job posts plain cells (structured copy).
self.onmessage=async({data:{kind,args}})=>{
 try{
  importScripts('./vendor/exceljs.min.js');
  const {buildExcelTask,readsFile}=await import('./console-excel.js');
  const result=await buildExcelTask(self.ExcelJS,kind,args);
  if(readsFile(kind))return self.postMessage({value:result});
  const bytes=result instanceof ArrayBuffer ? result :
   result.buffer.slice(result.byteOffset,result.byteOffset+result.byteLength);
  self.postMessage({bytes},[bytes]);
 }catch(error){
  self.postMessage({error:error?.message||'تعذّر تجهيز ملف Excel.'});
 }
};
