// Pass only plain report snapshots. The worker has no session, Supabase client or download capability.
// The same builders support browsers without workers. An actual job failure never repeats a download.
import {excelLibrary} from './console-inventory.js';

// Read jobs return plain cells from an uploaded file instead of a new file.
const READS=new Set(['orders-import','inventory-import']);
export const readsFile=kind=>READS.has(kind);

export async function buildExcelTask(Excel, kind, args){
 switch(kind){
  case 'statement': return (await import('./console-financial-export.js')).buildFinancialWorkbook(Excel,...args);
  case 'custody': return (await import('./console-custody-export.js')).buildCustodyWorkbook(Excel,...args);
  case 'inventory': return (await import('./console-inventory.js')).buildInventoryFile(Excel,...args);
  case 'orders': return (await import('./console-orders.js')).buildOrdersFile(Excel,...args);
  case 'profit': return (await import('./console-profitability.js')).buildProfitWorkbook(Excel,...args);
  case 'peer': return (await import('./console-peer-transfers.js')).buildPeerWorkbook(Excel,...args);
  case 'orders-import': return (await import('./console-orders.js')).readImportCells(Excel,...args);
  case 'orders-template': return (await import('./console-orders.js')).buildImportTemplate(Excel,...args);
  case 'telecom': return (await import('./console-telecom-views.js')).buildTelecomWorkbook(Excel,...args);
  case 'inventory-import': return (await import('./console-inventory.js')).readInventoryCells(Excel,...args);
  default: throw Error('نوع التقرير غير صالح.');
 }
}

let tail=Promise.resolve(), revision=0, stop;
const cancelled=()=>Error('أُلغي التصدير لتغيّر الجلسة.');
export function cancelExcelJobs(){
 ++revision;
 stop?.();
 tail=Promise.resolve();
}

function run(kind,args,transfer=[]){
 return new Promise((resolve,reject)=>{
  let worker,timer;
  const finish=(error,result)=>{
   clearTimeout(timer);
   worker?.terminate();
   stop=undefined;
   if(error)reject(error);
   else resolve(result);
  };
  stop=()=>finish(cancelled());
  try{
   worker=new Worker(new URL('./console-excel-worker.js',import.meta.url));
   timer=setTimeout(()=>finish(Error('استغرق تجهيز الملف وقتًا طويلًا. يلزم تضييق الفترة وإعادة المحاولة.')),90000);
   worker.onmessage=({data})=>{
    if(readsFile(kind)&&data?.value&&typeof data.value==='object')finish(null,data.value);
    else if(!readsFile(kind)&&data?.bytes instanceof ArrayBuffer&&data.bytes.byteLength)finish(null,data.bytes);
    else finish(Error(data?.error||(readsFile(kind)?'تعذّرت قراءة الملف.':'تعذّر تجهيز الملف.')));
   };
   worker.onerror=event=>{event.preventDefault();finish(Error('تعذّر تشغيل أداة Excel. يلزم تحديث الصفحة وإعادة المحاولة.'));};
   worker.onmessageerror=()=>finish(Error('تعذّر استلام ملف Excel.'));
   worker.postMessage({kind,args},transfer);
  }catch(e){finish(e);}
 });
}

function queue(kind,args,transfer){
 const current=revision;
 const task=tail.then(async()=>{
  if(current!==revision)throw cancelled();
  const result=typeof Worker==='undefined'
   ?await buildExcelTask(await excelLibrary(),kind,args):await run(kind,args,transfer);
  if(current!==revision)throw cancelled();
  return result;
 });
 tail=task.catch(()=>{});
 return task;
}
export function excelReport(kind,...args){
 if(readsFile(kind))throw Error('نوع التقرير غير صالح.');
 return queue(kind,args,[]);
}
// Read an uploaded workbook in the worker. The buffer moves to the worker and cannot be used again here.
export function excelRead(kind,buffer){
 if(!readsFile(kind))throw Error('نوع الملف غير صالح.');
 return queue(kind,[buffer],[buffer]);
}
