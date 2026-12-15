// Pass only plain report snapshots. The worker has no session, Supabase client or download capability.
// The same builders support browsers without workers. An actual job failure never repeats a download.
import {excelLibrary} from './console-inventory.js';

export async function buildExcelTask(Excel, kind, args){
 switch(kind){
  case 'statement': return (await import('./console-financial-export.js')).buildFinancialWorkbook(Excel,...args);
  case 'custody': return (await import('./console-custody-export.js')).buildCustodyWorkbook(Excel,...args);
  case 'inventory': return (await import('./console-inventory.js')).buildInventoryFile(Excel,...args);
  case 'orders': return (await import('./console-orders.js')).buildOrdersFile(Excel,...args);
  case 'profit': return (await import('./console-profitability.js')).buildProfitWorkbook(Excel,...args);
  case 'peer': return (await import('./console-peer-transfers.js')).buildPeerWorkbook(Excel,...args);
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

function run(kind,args){
 return new Promise((resolve,reject)=>{
  let worker,timer;
  const finish=(error,bytes)=>{
   clearTimeout(timer);
   worker?.terminate();
   stop=undefined;
   if(error)reject(error);
   else resolve(bytes);
  };
  stop=()=>finish(cancelled());
  try{
   worker=new Worker(new URL('./console-excel-worker.js',import.meta.url));
   timer=setTimeout(()=>finish(Error('استغرق تجهيز الملف وقتاً طويلاً. ضيّق الفترة وأعد المحاولة.')),90000);
   worker.onmessage=({data})=>{
    if(data?.bytes instanceof ArrayBuffer&&data.bytes.byteLength)finish(null,data.bytes);
    else finish(Error(data?.error||'تعذّر تجهيز الملف.'));
   };
   worker.onerror=event=>{event.preventDefault();finish(Error('تعذّر تشغيل أداة Excel. حدّث الصفحة وأعد المحاولة.'));};
   worker.onmessageerror=()=>finish(Error('تعذّر استلام ملف Excel.'));
   worker.postMessage({kind,args});
  }catch(e){finish(e);}
 });
}

export function excelReport(kind,...args){
 const current=revision;
 const task=tail.then(async()=>{
  if(current!==revision)throw cancelled();
  const bytes=typeof Worker==='undefined'
   ?await buildExcelTask(await excelLibrary(),kind,args):await run(kind,args);
  if(current!==revision)throw cancelled();
  return bytes;
 });
 tail=task.catch(()=>{});
 return task;
}
