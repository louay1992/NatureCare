// What the administration decides one after another: the prices the captains ask for, the cash requests, the memberships and the
// additional teams. Each is told here once: who waits (the oldest first), what a decision needs to know, and what is sent. The way
// through them is console-queue.js. A line of the home page, a list and a row open the same queue.
import {escapeHTML as E,number as N,money as M,date,ago,counted,priceDecision,ORDER_STATES} from './console-model.js';
import {icon,button,badge,pickupFacts,pickupWaits} from './console-views.js';
import {contact,contactLine} from './console-contact.js';
import {wayLink} from './console-way.js';
import {leadershipApi} from './console-leadership-api.js';
import {DECISION_SECTIONS} from './console-state.js';

const fact=(label,value,wide=false)=>value?`<div${wide?' class="wide"':''}><dt>${E(label)}</dt><dd>${value}</dd></div>`:'';
const facts=(rows,extra='')=>`<div class="decision-facts">${extra}<dl class="transfer-facts">${rows.join('')}</dl></div>`;
const person=(name,phone,label)=>name?`${E(name)} ${contact(phone,(label?label+' ':'')+name)}`:'';
const note=(words,mark='shield-check')=>`<p class="info-note">${icon(mark)} ${words}</p>`;
const waited=at=>at?`${E(date(at))} <small>${E(ago(at))}</small>`:'';
// What she wrote with the decision she took.
const answer=(taken,label)=>taken?.values.note?fact(label,E(taken.values.note),true):'';
const oldest=(key,rows)=>[...rows].sort((a,b)=>(Date.parse(a[key])||0)-(Date.parse(b[key])||0));

/**
 * ctx: state, backend, queue (queueWork), canEdit(route), canRead(route), navigate(route), session(), notify, failed(e, words);
 * full(): a full administrator, who alone activates a membership; changed(kind): reads again what a decision changed.
 */
export function createDecisions(ctx){
 const {state,backend,queue}=ctx,teams=leadershipApi(backend);
 const known=r=>state.data.orders.find(o=>o.id===r.order_id);
 // The request with its order as the server has it now. The details name no id, and an order has one request that waits at a time.
 async function pricedOrder(r){
  const order=await backend.orderFull(r.order_id),asked=order?.price_requests?.find(p=>p.status==='pending');
  return asked&&Number(asked.new_total)===Number(r.new_total)?{...r,...asked,id:r.id,status:'pending',order:{...known(r),...order,order_source:order.order_source||order.source||known(r)?.order_source}}:null;
 }
 const less=x=>Number(x.old_total)-Number(x.new_total),byMarketer=x=>x.order.order_source==='marketer_app';
 // Her profit of this order, when the account may see it: what is taken off beyond it the server refuses.
 const profit=x=>{const b=x.order.breakdown;return b?.marketer==null||Number.isNaN(Number(b.marketer))?null:Number(b.marketer);};
 const beyond=x=>byMarketer(x)&&less(x)>0&&profit(x)!=null&&less(x)>profit(x);
 const price={section:DECISION_SECTIONS.price,name:'طلبات تعديل السعر',noun:'طلب',
  async waiting(){
   const rows=state.scoped?(await backend.loadSection('orders')).priceRequests:await backend.priceRequests();
   return oldest('created_at',(rows||[]).filter(r=>r.status==='pending'));
  },
  read:pricedOrder,
  title:x=>{const no=(x.order||known(x))?.order_no;return no?'الطلب #'+no:'طلب تعديل سعر';},
  subtitle:x=>{const o=x.order||known(x);return [o?.customer_name,x.created_at&&'طُلب '+ago(x.created_at)].filter(Boolean).join(' · ');},
  facts(x,taken){
   const o=x.order,off=less(x),mine=profit(x),decision=priceDecision(o,x),items=(o.items||[]).map(i=>`${E(i.name)} × ${N(i.qty)}`).join('، ');
   const state=ORDER_STATES[o.status]?.[0],given=taken?.id==='approve';
   return facts([taken&&!given?fact('الإجمالي',`<b class="amount">${M(x.old_total)}</b> <small>لم يتغير</small>`):'',answer(taken,given?'ملاحظة':'سبب الرفض'),fact('سبب الكابتن',E(x.reason),true),
     taken?byMarketer(x)&&mine!=null&&(!given||off>0)?fact('ربح المسوّقة من الطلب',M(given?mine-off:mine)):'':byMarketer(x)&&off>0&&mine!=null?fact('ربح المسوّقة من الطلب',beyond(x)?M(mine):`${M(mine)} <small>يبقى ${M(mine-off)} بعد الموافقة</small>`):'',
     fact('الزبون',person(o.customer_name,o.customer_phone,'الزبون')),fact('الكابتن',person(o.captain,o.captain_phone,'الكابتن')),
     fact('المسوّقة',person(o.marketer,o.marketer_phone,'المسوّقة')),fact('حالة الطلب',E(state||'')),fact('المنتجات',items,true)],
    taken&&!given?'':`<section class="creq-balance" aria-label="الإجمالي قبل التعديل وبعده"><div><small>${given?'الإجمالي قبل التعديل':'الإجمالي الحالي'}</small><b class="amount">${M(x.old_total)}</b></div><span class="creq-arrow" aria-hidden="true">${icon('arrow-left')}</span><div><small>${given?'الإجمالي الآن':'المطلوب'} · ${off<0?'زيادة':'خصم'} ${M(Math.abs(off))}</small><b class="amount">${M(x.new_total)}</b></div></section>`)
    +`<div class="button-row wrap">${button('فتح الطلب','order',x.order_id,'secondary','package')}</div>`
    +(taken?'':beyond(x)?note(`الخصم ${M(off)} أكبر من ربح المسوّقة من هذا الطلب، فلا يقبل الخادم الموافقة عليه. يمكن رفض التعديل فقط.`,'warning-circle')
     :byMarketer(x)&&off>0&&mine!=null?note('يُخصم الفرق من ربح المسوّقة وحده، ولا يتغير سعر المنتج ولا هامش المشرفة.'):decision.reason?note(E(decision.reason)):'');
  },
  decisions(x){
   const may=priceDecision(x.order,x),off=less(x);
   return [may.approve&&!beyond(x)&&{id:'approve',label:'موافقة على التعديل',icon:'check',confirm:'موافقة',note:'optional',
     step:`يصبح إجمالي الفاتورة ${M(x.new_total)} بدل ${M(x.old_total)}، `+(byMarketer(x)?`ويُخصم ${M(off)} من ربح المسوّقة دون تغيير سعر المنتج.`:'وتُوزَّع الفروق على بنودها.'),done:()=>'اعتُمد تعديل السعر.'},
    {id:'reject',label:'رفض التعديل',tone:'danger',icon:'x',refuses:true,note:'optional',step:`يبقى الإجمالي ${M(x.old_total)}، ويُسجَّل الرفض في سجل الطلب.`,done:()=>'رُفض تعديل السعر.'}].filter(Boolean);
  },
  run:(x,decision,values)=>backend.decidePrice(x.id,decision==='approve',values.note),
 };

 // The captains that may be given a request, from the same answer as the requests; and how many are with one now.
 let carriers=[],away=0,cut=false;
 const pickup={section:DECISION_SECTIONS.pickup,name:'طلبات القبض',noun:'طلب',
  async waiting(){
   const book=await backend.pickups({status:'pending'});if(!Array.isArray(book?.requests))throw Error('تعذّر قراءة طلبات القبض.');
   const open=book.requests.filter(w=>w.status==='pending'),wait=open.filter(pickupWaits);
   carriers=book.captains||[];cut=Number(book.counts?.pending)>open.length;away=open.length-wait.length;return oldest('requested_at',wait);
  },
  // The server gives the newest three hundred: whether older ones wait beyond them.
  cut:()=>cut,
  read:async x=>(await pickup.waiting()).find(w=>w.id===x.id)||null,
  aside:()=>away?`${counted(away,'طلب','آخر')} مع الكباتن الآن، ${away===1?'لا ينتظر':away===2?'لا ينتظران':'لا تنتظر'} قرارًا.`:'',
  record:x=>({kind:'pickup',id:x.id}),
  title:x=>x.recipient_name||x.name,subtitle:x=>['طلب #'+(x.request_no||'—'),'طُلب '+ago(x.requested_at)].join(' · '),
  facts(x,taken){
   const v=taken?.values||{},now=!taken?{}:taken.id==='assign'?{captain_id:v.captain_id,captain:carriers.find(c=>c.id===v.captain_id)?.name||x.captain,stage:null,stage_note:''}
    :{status:taken.id==='paid'?'paid':'rejected',note:v.note||''};
   return `<div class="decision-facts">${pickupFacts({...x,...now})}</div>`;
  },
  decisions:x=>[carriers.length&&{id:'assign',label:x.captain_id?'إعادة الإسناد':'إسناد لكابتن',icon:'truck',confirm:'إسناد',step:'يصل إشعار للكابتن. يسلّم المبلغ فقط إن غطّت عهدته المبلغ الكامل، وتنقص عهدته بالمبلغ الكامل (المدفوع وأجرته).',
    fields:()=>`<label class="field"><span>الكابتن</span><select name="captain_id" required><option value="">اختيار الكابتن</option>${carriers.map(c=>`<option value="${E(c.id)}"${c.id===x.captain_id?' selected':''}>${E(c.name)}</option>`).join('')}</select></label>`,
    check:given=>given.captain_id?'':'يلزم اختيار الكابتن أولًا.',done:(at,given)=>`أُسند الطلب إلى ${carriers.find(c=>c.id===given.captain_id)?.name||'الكابتن'}.`},
   {id:'paid',label:'صرف من المكتب',icon:'wallet',confirm:'تأكيد الصرف',note:'optional',step:`يُسجَّل الطلب مصروفًا: ${M(x.net??x.amount)} نقدًا. المبلغ مخصوم من الرصيد منذ تقديم الطلب.${x.captain?` الطلب مسند إلى الكابتن ${x.captain}: الصرف من المكتب لا يُخصم من عهدته.`:''}`,done:()=>'سُجّل صرف المبلغ.'},
   {id:'reject',label:'رفض الطلب',tone:'danger',icon:'x',refuses:true,note:'required',step:'يُرفض الطلب ويعود المبلغ إلى الرصيد، ويظهر السبب في كشف الحساب.',done:()=>'رُفض طلب القبض وأُعيد المبلغ.'}].filter(Boolean),
  run:(x,decision,values)=>decision==='assign'?backend.earningsAssign(x.id,values.captain_id):backend.earningsWithdrawal(x.id,decision==='paid',values.note),
 };

 const membership={section:DECISION_SECTIONS.membership,allowed:()=>ctx.full(),name:'طلبات الانضمام',noun:'طلب',
  waiting:async()=>oldest('requested_at',((await backend.commerce()).memberships||[]).filter(m=>m.status==='pending')),
  // Her team as it is now goes with the decision: the server refuses it if she was moved meanwhile.
  async read(x){const d=await backend.userDetails('marketer',x.id);return d?.status==='pending'?{...x,...d}:null;},
  title:x=>x.name||'طلب انضمام',subtitle:x=>'طُلب '+ago(x.requested_at),
  facts(x,taken){
   const t=x.team,stopped=t&&!t.active,why=!x.user_id?'لا حساب دخول لهذه العضوية، فلا يمكن تفعيلها.':!t?'لم يُحدَّد لها فريق. يلزم تحديده من حسابها أولًا.':stopped?`الفريق موقوف: يلزم تفعيله، أو نقلها إلى فريق آخر من حسابها، قبل تفعيل العضوية.`:'';
   return facts([fact('المسوّقة',E(x.name)),fact('الموبايل',contactLine(x.phone,'المسوّقة '+(x.name||''))),fact('المحافظة',E(x.province||'')),
     fact('الفريق',t?`${E(t.name)} <bdi>${E(t.code||'')}</bdi>${stopped?' '+badge('موقوف','gray'):''}`:''),fact('المشرفة',t?person(t.supervisor,t.supervisor_phone,'المشرفة'):''),fact('مديرة المبيعات',E(t?.manager||'')),fact('تاريخ الطلب',waited(x.requested_at))])
    +(taken?'':why?note(why,'warning-circle'):note('توافق مشرفة الفريق على الطلب من تطبيقها، ويمكن تفعيله من هنا. ما لا يُفعَّل يبقى بانتظارها.'))
    +`<div class="button-row wrap">${wayLink({route:'staff',page:'marketer',id:x.id},'فتح حسابها',{canRead:ctx.canRead,style:'secondary',icon:'users-three'})}</div>`;
  },
  decisions:x=>x.user_id&&x.team?.active?[{id:'approve',label:'تفعيل العضوية',icon:'check',confirm:'تفعيل العضوية',step:`بعد التفعيل تستطيع المسوّقة العمل ضمن فريق «${x.team.name}».`,done:()=>`فُعّلت عضوية «${x.name}».`}]:[],
  run:x=>backend.rpc('admin_approve_marketer_membership',{p_member:x.id,p_expected_team:x.team.id}),
 };

 const team={section:DECISION_SECTIONS.team,name:'فرق قيد المراجعة',noun:'طلب',
  waiting:async()=>oldest('created_at',await teams.teamRequests('pending')||[]),
  read:async x=>(await team.waiting()).find(q=>q.id===x.id)||null,
  title:x=>`«${x.name}»`,subtitle:x=>[x.supervisor,'طُلب '+ago(x.created_at)].filter(Boolean).join(' · '),
  facts(x,taken){
   const lead=x.pinned||{};
   return facts([answer(taken,taken?.id==='reject'?'ملاحظة الرفض':'ملاحظة للمشرفة'),fact('المشرفة',E(x.supervisor||'')),fact('فريقها الأساسي',x.base_team?`«${E(x.base_team)}»`:''),taken?'':fact('فرقها الفعّالة الآن',E(counted(x.teams||0,'فريق'))),fact('كود الفريق',`<bdi dir="ltr">${E(x.join_code)}</bdi>`),
     fact('هامش المشرفة',`${E(x.margin)}%`),fact('مديرة المبيعات',E(lead.manager_name||'—')),lead.swapped?fact('حصص القيادة','تبادل الحصتين'):'',fact('تاريخ الطلب',waited(x.created_at))])
    +(taken?'':note('قيادة الفريق منسوخة من فريقها الأساسي، ويتحقق منها الخادم ثانيةً عند القرار. لا يعمل كود الفريق قبل القبول.'));
  },
  decisions:x=>[{id:'approve',label:'قبول الفريق',icon:'check',confirm:'قبول وإنشاء الفريق',note:'optional',noteLabel:'ملاحظة للمشرفة (اختيارية)',max:300,step:`يُنشأ الفريق فعّالًا، ويعمل كوده ${x.join_code} فورًا.`,done:()=>`قُبل فريق «${x.name}» وكوده ${x.join_code} يعمل الآن.`},
   {id:'reject',label:'رفض الطلب',tone:'danger',icon:'x',refuses:true,note:'required',noteLabel:'ملاحظة الرفض (مطلوبة)',max:300,step:'لا يُنشأ الفريق، وتصل الملاحظة إلى المشرفة.',done:()=>`رُفض طلب فريق «${x.name}» ووصلت الملاحظة.`}],
  run:(x,decision,values,request)=>teams.decideTeam(x.id,request,decision==='approve',values.note||''),
 };

 const KINDS={price,pickup,membership,team},can=kind=>{const of=KINDS[kind];return !!of&&ctx.canEdit(of.section)&&(of.allowed?.()??true);};
 // One reading after another, however fast she goes: what was decided while one ran is read by the next.
 const due=new Set();let reading=false;
 async function after(kind){
  due.add(kind);if(reading)return;
  reading=true;try{while(due.size){const [next]=due;due.delete(next);await ctx.changed(next);}}finally{reading=false;}
 }
 let opening=0;
 return {can,
  /** What is decided under `kind` and how, for the pass over all of them (console-pass-page.js). */
  def:kind=>({...KINDS[kind],after:()=>after(kind)}),
  reset(){opening++;due.clear();carriers=[];away=0;},
  /**
   * The queue of `kind` at its first, or at the record `id`. True once it is open; false when this account decides none of them,
   * when nothing waits, or when that record waits no more, which is told.
   */
  async open(kind,id=''){
   if(!can(kind))return false;
   const def=KINDS[kind],mine=++opening,session=ctx.session(),here=()=>mine===opening&&session===ctx.session();
   try{
    // A limited account holds one section at a time, and its rights are those of the section it stands on.
    if(state.scoped&&state.route!==def.section&&(!await ctx.navigate(def.section)||!here()))return false;
    const items=await def.waiting();if(!here())return false;
    if(id&&!items.some(x=>x.id===id)){ctx.notify('بُتّ في هذا الطلب أو لم يعد بانتظار القرار.',{kind:'info',key:'link'});void after(kind);return false;}
    if(!items.length){ctx.notify(def.aside?.()?'لا شيء بانتظار القرار. '+def.aside():'لا شيء بانتظار القرار.',{kind:'info',key:'link'});void after(kind);return false;}
    return await queue.open({...def,list:def.waiting,after:()=>after(kind)},items,id);
   }catch(e){if(here())ctx.failed(e,'تعذّر تحميل ما ينتظر القرار. يمكن إعادة المحاولة.');return false;}
  }};
}
