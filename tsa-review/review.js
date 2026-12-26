// No auth/session/network. All entries disappear on reload.
import {createTsa,glyph} from '../console-tsa.js';
const $=s=>document.querySelector(s);
$('#paths').innerHTML=[
 ['deposit','الإيداع من محفظة المسوّقة','marketer','deposit'],
 ['captain','تسديد عهدة الكابتن','captain-app','captain'],
 ['sale','دفع طلب البيع مقدّماً','marketer','sale'],
 ['sale','دفع الزبون عند التسليم','captain-app','sale']
].map(([icon,title,app,path])=>`<a href="/${app}/?tsa-review=${path}">${glyph(icon)}${title}${glyph('next')}</a>`).join('');
$('#theme').onclick=()=>{
 const dark=document.documentElement.dataset.tr!=='dark';
 document.documentElement.dataset.tr=dark?'dark':'light';
 $('#theme').textContent=dark?'الوضع الفاتح':'الوضع الداكن';
};
let current;
function boot(){
 current?.destroy();
 const at=min=>new Date(Date.now()+min*60000).toISOString();
 const wallet='TEST-ONLY-NOT-A-WALLET';
 const data={wallet,enabled:true,auto_limit:5000,last_ok:at(0),unmatched:[]};
 const rows=[
  ['sale','طلب الزبونة · دمشق',12500,'review','4821','verify'],
  ['captain','كابتن تجريبي',8000,'pending','4822'],
  ['deposit','مسوّقة تجريبية',5000,'paid','4823'],
  ['deposit','مسوّقة تجريبية ثانية',12500,'review','4824','other_tx']
 ].map(([kind,party,amount,status,ref,reason],n)=>{
  const tx=n===3?'761800':String(761800+n);
  return {id:ref,ref,kind,party,amount,status,reason,code:'NC-TEST-00'+n,senders:[],tx:status==='paid'?tx:null,
   claim:n===3?tx:null,created_at:at(-9-n*17),expires_at:at(120),paid_at:status==='paid'?at(-7):null,
   receipt:status==='paid'?{requested_amount:amount,amount:4800}:null,
   matches:status==='pending'?[]:[{amount:n===2?4800:amount,currency:'SYP',sender:'TEST-SENDER-ONLY-000'+n,tx,happened_at:at(-5-n*9),exact:n!==3,blank:false}]};
 });
 const backend={async rpc(_, {p_action:a,p_input:p}){
  await new Promise(resolve=>setTimeout(resolve,340));
  const i=rows.find(x=>x.id===p.id);
  if(a==='approve'){
   if(!i?.matches.some(m=>m.exact&&m.tx===p.tx)||rows.some(x=>x.tx===p.tx))throw Error('العملية غير متاحة للاعتماد');
   Object.assign(i,{status:'paid',paid_at:at(0),tx:p.tx,reason:null});
  }
  if(a==='reject')Object.assign(i,{status:'cancelled',reason:'rejected'});
  if(a==='sender'||a==='revoke'){
   i.senders=i.senders.filter(s=>s.sender!==p.sender);
   if(a==='sender')i.senders.push({sender:p.sender,personal:p.personal});
  }
  if(a==='configure'){
   if(!p.enabled&&rows.some(x=>['pending','review'].includes(x.status)))throw Error('راجع الدفعات المفتوحة قبل إيقاف المتابعة');
   Object.assign(data,{enabled:p.enabled,auto_limit:p.auto_limit});
  }
  if(a==='refresh')data.last_ok=at(0);
  for(const r of rows)for(const m of r.matches)m.used=rows.some(x=>x.tx===m.tx);
  const items=rows.filter(r=>(!p.status||p.status===r.status)&&(!p.kind||p.kind===r.kind)&&
    (!p.search||[r.tx,r.code,r.ref,r.claim,...r.matches.map(m=>m.tx)].includes(p.search)));
  return {...data,items,ready:data.enabled,pending:rows.filter(r=>r.status==='pending').length,
   review:rows.filter(r=>r.status==='review').length,paid:rows.reduce((s,x)=>s+(x.tx?x.receipt?.amount??x.amount:0),0)};
 }};
 current=createTsa({backend,verifyOwner:async()=>true});
 $('#inbox').replaceChildren(current.root);
 void current.reload();
}
$('#again').onclick=boot;
boot();
