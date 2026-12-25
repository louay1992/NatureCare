"use strict";
const el=id=>document.getElementById(id);
const pop=el("pop"), ack=el("ack"), duration=10000;
const timerFmt=new Intl.NumberFormat("ar-EG");
const flows=["شحن رصيد المسوّقة","تسديد دفعة الكابتن","دفع طلب البيع"];
const copyTxt=["انسخي","انسخ","انسخ"];
let current=null, seq=0,frame=0,paused=false;
const icons=(node,icon)=>node.querySelector('use').getAttribute("href")!=="#"+icon&&node.querySelector("use").setAttribute("href","#"+icon);
const setText=(node,v)=>{if(node.textContent!==v)node.textContent=v};
function freshCode(){
 const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b=crypto.getRandomValues(new Uint8Array(6));
 return "NC-"+Array.from(b,v=>chars[v%chars.length]).join("");
}
function ready(s){return !!(s&&s===current&&s.copied&&s.elapsed>=duration&&pop.open&&s.code===el("code").value&&!document.hidden&&!paused)}
function display(){
 const s=current;if(!s||!pop.open)return;
 const left=Math.max(0,duration-s.elapsed), done=left===0, enable=ready(s);
 const n=Math.ceil(left/1000);
 setText(el('time'),done?'اكتمل الوقت':n===2?'تبقّت ثانيتان':n===1?'تبقّت ثانية':'تبقّى '+timerFmt.format(n)+' ثوانٍ');
 el('waitState').classList.toggle('ok',done);icons(el('waitState'),done?'check':'clock');
 el('copyState').classList.toggle('ok',s.copied);icons(el('copyState'),s.copied?'check':'copy');
 setText(el('copyLabel'),s.copied?'تم النسخ':'بانتظار النسخ');
 el('fill').style.transform='scaleX('+Math.min(1,s.elapsed/duration)+')';
 const txt=s.manual&&!s.copied?'يُعتمد النسخ عند لصق الرمز نفسه هنا.':enable?'اكتمل الوقت وتم نسخ الرمز.':done&&!s.copied?copyTxt[s.mode]+' رمز الدفع لتفعيل زر «فهمت».':s.copied?'تم نسخ الرمز. بانتظار انتهاء الوقت.':'يتفعّل زر «فهمت» بعد ١٠ ثوانٍ ونسخ الرمز.';
 setText(el('hint'),txt);
 ack.disabled=!enable;icons(ack,enable?'ok':'lock');
}
function accrue(now){
 if(current&&current.last!==null){current.elapsed=Math.min(duration,current.elapsed+Math.max(0,now-current.last));current.last=now}
}
function tick(){
 if(!current||!pop.open||paused||document.hidden)return;
 const now=performance.now();
 if(current.last===null)current.last=now;else accrue(now);
 display();if(current.elapsed<duration)frame=requestAnimationFrame(tick);
}
function freeze(){if(!current||!pop.open)return;paused=true;cancelAnimationFrame(frame);current.last=null;ack.disabled=true}
function resume(){if(!current||!pop.open||document.hidden)return;paused=false;current.last=null;cancelAnimationFrame(frame);frame=requestAnimationFrame(tick)}
document.addEventListener("visibilitychange",()=>document.hidden?freeze():resume());
window.addEventListener("pagehide",freeze);window.addEventListener("pageshow",resume);
document.addEventListener("freeze",freeze);document.addEventListener("resume",resume);
function layoutCopy(button,success=false){
 button.disabled=false;button.classList.toggle("done",success);icons(button,success?"check":"copy");
 button.querySelector('span').textContent=success?"نُسخ":button===el("again")?"نسخ الرمز":"نسخ";
 button.closest(".token").classList.toggle("copied",success);
}
function show(mode){
 if(pop.open)return;
 current={mode,code:freshCode(),elapsed:0,last:null,copied:false,seq:++seq};
 presentDemo(mode===1?'capDemo':fromWallet?'walletView':'start');
 el("role").textContent=flows[mode]+(mode===1?" · "+pretty(cap.amount):"")+(mode===0&&shamAmount?" · "+money(shamAmount):"");
 el("instruction").innerHTML=mode===0?'انسخي <strong>رمز الدفع</strong> وضعيه في خانة <strong>الملاحظات</strong> عند التحويل عبر شام كاش. عند وصول الحوالة مع الرمز، سنتحقّق منها تلقائياً دون طلب رقم العملية.':'انسخ <strong>رمز الدفع</strong> وضعه في خانة <strong>الملاحظات</strong> عند التحويل عبر شام كاش. عند وصول الحوالة مع الرمز، سنتحقّق منها تلقائياً دون طلب رقم العملية.';
 el("code").value=current.code;ack.disabled=true;closeManual();
 el('againbox').querySelector('.feedback').hidden=true;
 layoutCopy(el("copyBtn"));paused=document.hidden;
 pop.showModal();pop.scrollTop=0;display();resume();
}
function cancel(){
 if(!pop.open)return;
 const mode=current.mode;cancelAnimationFrame(frame);current=null;pop.close();ack.disabled=true;
 if(mode===1){el('capAction').focus();return}
 if(mode===0&&fromWallet&&drafts.sham){startForm('sham');showing('savedNote',false);return}
 (fromWallet?el('deposit'):document.querySelector('[data-mode="'+mode+'"]')).focus({preventScroll:true});
}
el("back").onclick=cancel;
pop.addEventListener("cancel",e=>{e.preventDefault();cancel()});
function closeManual(){
 if(current)current.manual=false;
 el("manual").hidden=true;
 el('error').hidden=true;
 el('pasteProof').value='';
 el('pasteProof').removeAttribute('aria-invalid');
}
function openManual(s){
 if(!s||current!==s||!pop.open)return;
 s.manual=true;
 el("guide").textContent=s.mode===0?
 "اضغطي مطوّلاً على الرمز واختاري «نسخ»، ثم الصقيه هنا للتأكيد.":
 "اضغط مطوّلاً على الرمز واختر «نسخ»، ثم الصقه هنا للتأكيد.";
 el("pasteProof").placeholder=s.mode===0?'الصقي الرمز هنا':'الصق الرمز هنا';
 el('manual').hidden=false;
 el('error').hidden=true;
 el('copyBtn').querySelector("span").textContent='إعادة النسخ';
 display();
}
function selectBox(box){
 box.focus({preventScroll:true});
 box.select();
 box.setSelectionRange(0,box.value.length);
}
for(const box of [el('code'),el('againCode')]){
 box.addEventListener('click',()=>selectBox(box));
}
function legacyCopy(box,code){
 if(!box||box.value!==code||typeof document.execCommand!=='function')return false;
 let eventSeen=false;
 function onCopy(e){
  if(e.isTrusted&&document.activeElement===box&&box.selectionStart===0&&box.selectionEnd===code.length&&box.value===code){
   if(e.clipboardData){e.clipboardData.setData('text/plain',code);e.preventDefault()}
   eventSeen=true;
  }
 }
 try{
  selectBox(box);
  document.addEventListener('copy',onCopy,true);
  return document.execCommand('copy')===true&&eventSeen;
 }catch{return false}
 finally{document.removeEventListener('copy',onCopy,true)}
}
function confirmCopy(s){
 if(current!==s||!pop.open||s.code!==el('code').value)return;
 s.copyRun=(s.copyRun||0)+1;
 s.copied=true;
 closeManual();
 layoutCopy(el('copyBtn'),true);
 display();
 if(!ack.disabled)ack.focus({preventScroll:true});
}
const proof=el('pasteProof');
function proofError(text){
 proof.value='';
 proof.setAttribute('aria-invalid','true');
 el('error').textContent=text;
 el('error').hidden=false;
}
function verifyPaste(value){
 const s=current;
 proof.value='';
 if(!s||!pop.open||!s.manual)return;
 if(value.trim()!==s.code){proofError('الرمز الملصق لا يطابق الرمز الظاهر. أعد نسخ الرمز كاملاً.');return}
 proof.blur();confirmCopy(s);
}
proof.addEventListener('paste',e=>{
 if(!e.isTrusted){e.preventDefault();return}
 if(!e.clipboardData)return;
 e.preventDefault();
 verifyPaste(e.clipboardData.getData('text/plain'));
});
proof.addEventListener('beforeinput',e=>{
 if(!e.inputType.startsWith("delete")&&e.inputType!=='insertFromPaste'){
  e.preventDefault();proofError('استخدم خيار «لصق» لتأكيد النسخ.');
 }
});
proof.addEventListener('input',e=>{
 if(e.isTrusted&&e.inputType==='insertFromPaste')verifyPaste(proof.value);
 else if(proof.value)proofError('استخدم خيار «لصق» لتأكيد النسخ.');
});
proof.addEventListener('drop',e=>e.preventDefault());
async function copyToken(button){
 const s=current,gate=button===el('copyBtn');
 if(!s||button.disabled||gate!==pop.open)return;
 const box=el(gate?'code':'againCode');
 if(box.value!==s.code)return;
 const err=button.closest('.token').querySelector('.feedback');
 const attempt=s.copyRun=(s.copyRun||0)+1;
 const valid=()=>current===s&&gate===pop.open&&s.copyRun===attempt&&box.value===s.code;
 err.hidden=true;button.disabled=true;
 if(gate){s.copied=false;display()}
 let success=false;
 let expiry;
 const local=location.protocol==='content:'||!window.isSecureContext;
 if(local)success=legacyCopy(box,s.code);
 if(!success){
  try{
   if(typeof navigator.clipboard?.writeText==='function'){
    const writing=navigator.clipboard.writeText(s.code);
    if(writing&&typeof writing.then==='function'){
     success=await Promise.race([writing.then(()=>true),new Promise(resolve=>{expiry=setTimeout(()=>resolve(false),2700)})]);
    }
   }
  }catch{success=false}
  finally{clearTimeout(expiry)}
 }
 if(!valid())return;
 if(!success&&!local)success=legacyCopy(box,s.code);
 if(!valid())return;
 layoutCopy(button,success);
 if(gate){
  if(success){confirmCopy(s);if(document.activeElement===box)button.focus({preventScroll:true})}
  else {openManual(s);selectBox(box)}
 }else if(success){
  button.focus({preventScroll:true});
  setTimeout(()=>{if(valid())layoutCopy(button)},1600);
 }else{
  err.hidden=false;err.textContent='للنسخ اليدوي، اضغط مطوّلاً على الرمز واختر «نسخ».';
  selectBox(box);
 }
}
el("copyBtn").onclick=()=>copyToken(el("copyBtn"));
el("again").onclick=()=>copyToken(el("again"));
function view(stage){
 const s=current;
 if(!s||pop.open||!s.copied||s.elapsed<duration)return;
 s.stage=stage;
 const wait=stage==='wait',missing=stage==='missing',matched=stage==='matched',review=stage==='review';
 const data={
  wait:['بانتظار الحوالة','تتم المطابقة تلقائياً من رمز الدفع في الملاحظات. إذا حوّلت المبلغ، لا تُعد التحويل.','clock'],
  missing:['نسيت رمز الدفع؟','إذا حوّلت المبلغ من دون الرمز، يلزم رقم العملية للبحث عن حوالتك. لا تُعد التحويل.','note'],
  matched:['تطابق الرمز تجريبياً','استخرج النظام رقم العملية من سجل الوارد في هذه المحاكاة، دون الحاجة إلى إدخاله.','check'],
  review:['متابعة الحوالة','أُدخل رقم تجريبي للبحث. عند غياب الرمز يلزم التحقق من صلة الحوالة بطلبك قبل اعتمادها.','clock']
 }[stage];
 el('success').textContent=data[0];el('summary').textContent=data[1];
 icons(el('stateIcon'),data[2]);el('stateIcon').classList.toggle('warn',missing||review);
 el('routeName').textContent=flows[s.mode]+(s.mode===1?' · '+pretty(cap.amount):'')+(s.mode===0&&shamAmount?' · '+money(shamAmount):'');
 el('againbox').hidden=!wait;el('events').hidden=!wait;
 el('txform').hidden=!missing;el('watch').hidden=!missing;
 el('statusHelp').hidden=wait||missing;
 if(matched)el('statusHelp').textContent=['بعد المطابقة الكاملة يُضاف الإيداع إلى رصيد المسوّقة مرة واحدة.','بعد التحقق من المحفظة والعهدة تُخصم الدفعة مرة واحدة.','بعد سداد كامل قيمة الطلب للإدارة يصبح المطلوب تحصيله عند التسليم صفراً.'][s.mode];

 if(review)el('statusHelp').textContent='لم يُرسل الرقم لأي جهة. لا يُعتمد أي مبلغ بناءً على الرقم وحده.';
 if(missing)el('entryhelp').textContent=s.mode===0?'الرقم المظلّل مثال فقط. للتجربة هنا، اكتبي أرقاماً افتراضية دون استخدام إيصال حقيقي.':'الرقم المظلّل مثال فقط. للتجربة هنا، اكتب أرقاماً افتراضية دون استخدام إيصال حقيقي.';
 if(matched&&s.mode===0)demoShamDeposit(s);
 puts('reopen',s.mode===1?'العودة إلى دفعاتي':'تجربة رمز جديد');
 if(s.mode===1){
  if(matched){applyExample();puts('statusHelp',cap.state==='done'?'تمت المطابقة. المتبقي من '+sideName()+' '+pretty(cap.left):'هذه الدفعة بحاجة للمراجعة.')}
  if(review){cap.state='manual';renderCap();puts('statusHelp','يلزم إثبات أن الحوالة تخصّ دفعتك قبل الخصم. لم يُرسل الرقم لأي جهة.')}
 }
 el('receipt').value='';el('verify').disabled=true;el('txerr').hidden=true;
 el('receipt').removeAttribute('aria-invalid');
 el('success').focus({preventScroll:true});window.scrollTo(0,0);
}
function receiptDigits(){
 return el('receipt').value.trim().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
}
function validNumber(){
 const digits=receiptDigits(),ok=/^[0-9]{1,60}$/.test(digits);
 el('verify').disabled=!ok;el('txerr').hidden=ok||!digits;
 el('receipt').setAttribute('aria-invalid',String(!!digits&&!ok));return ok;
}
el('receipt').addEventListener('input',validNumber);
el('txform').onsubmit=e=>{
 e.preventDefault();
 if(current?.stage==='missing'&&validNumber())view('review');
};
el('forgot').onclick=()=>view('missing');
el('watch').onclick=()=>view('wait');
el('simulate').onclick=()=>view('matched');
ack.onclick=()=>{
 const s=current;
 if(!ready(s)||ack.disabled)return;
 cancelAnimationFrame(frame);pop.close();ack.disabled=true;if(s.mode===0)delete drafts.sham;
 if(s.mode===1){cap.state='external';cap.demonstration=s;renderCap()}
 presentDemo('after');
 el('againCode').value=s.code;layoutCopy(el("again"));el("againbox").querySelector(".feedback").hidden=true;
 view('wait');
};
el('reopen').onclick=()=>{if(current?.mode===1){switchPreview('capDemo');return}if(current?.mode===0){gotoDemo('walletView');walletTab(false);startForm('sham')}else show(current.mode)};
let fromWallet=false;
function presentDemo(which){
 for(const id of ['start','walletView','after','investDemo','capDemo'])el(id).hidden=which!==id;
 el('demoNavi').hidden=!['walletView','investDemo','capDemo'].includes(which);
 document.querySelectorAll('[data-go]').forEach(tab=>tab.setAttribute('aria-pressed',String(tab.dataset.go===which)));
 el('toWall').hidden=which==='walletView';el('more').hidden=which!=='walletView';
 window.scrollTo(0,0);
}
function gotoDemo(which){
 if(pop.open||el('zoom').open)return;
 current=null;fromWallet=false;el('receipt').value='';
 presentDemo(which);
 (which==='start'?document.querySelector('.person'):el('mask')).focus({preventScroll:true});
}
function walletTab(pickup){
 el('ledger').hidden=pickup;el('pickups').hidden=!pickup;showMenu(false,false);
 el('ledgerTab').setAttribute('aria-pressed',String(!pickup));el('pickupTab').setAttribute('aria-pressed',String(pickup));
}
el('ledgerTab').onclick=()=>walletTab(false);
el('pickupTab').onclick=()=>walletTab(true);

el('mask').onclick=()=>{
 const hide=el('mask').getAttribute('aria-pressed')!=='true';
 el('mask').setAttribute('aria-pressed',String(hide));
 el('mask').setAttribute('aria-label',hide?'إظهار المبالغ':'إخفاء المبالغ');
 el('slash').style.display=hide?'':'none';
 document.querySelectorAll('[data-value]').forEach(n=>n.textContent=hide?'••••':n.dataset.value);
};
el('more').onclick=()=>gotoDemo('start');
el('toWall').onclick=()=>gotoDemo('walletView');
el('choose').onclick=()=>gotoDemo('start');
document.querySelectorAll('.person').forEach(btn=>btn.onclick=()=>{
 if(btn.dataset.mode==='0'){gotoDemo('walletView');walletTab(false);startForm('sham');return}
 if(btn.dataset.mode==='1'){switchPreview('capDemo');return}fromWallet=false;show(+btn.dataset.mode)
});
function openReceipt(){
 if(pop.open)return;
 const zoom=el('zoom');zoom.showModal();zoom.scrollTop=0;
}
el('largeImg').src=el('mockImage').src;
el('inlineReceipt').onclick=el('example').onclick=openReceipt;
el('closeImage').onclick=()=>el('zoom').close();
el('zoom').onclick=e=>{if(e.target===el('zoom')){
 const r=e.currentTarget.getBoundingClientRect();
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.currentTarget.close();
}};
const card=document.querySelector('.moneycard'), comp=el('composer'), paper=el('paper'), picker=el('placesD');
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const anim=(n,frames,opts)=>!reduced()&&n.animate?n.animate(frames,{duration:300,easing:'cubic-bezier(.2,.8,.2,1)',...opts}):null;
const hasMenu=()=>card.classList.contains('unfold');
function showMenu(open,focus=true){
 if(!open&&!hasMenu())return;
 const trigger=el('deposit'),ways=el('ways'),c=card.getBoundingClientRect(),r=trigger.getBoundingClientRect();
 card.style.setProperty('--x',(r.left+r.width/2-c.left)+'px');card.style.setProperty('--y',(r.top+r.height/2-c.top)+'px');
 card.classList.toggle('unfold',open);
 trigger.setAttribute('aria-expanded',String(open));
 if(!open)trigger.parentElement.inert=false;ways.inert=!open;
 if(!open){trigger.inert=false;if(focus)trigger.focus({preventScroll:true})}
 ways.setAttribute('aria-hidden',String(!open));
 for(const x of card.children)if(x!==ways)x.inert=open;
 if(open){
  requestAnimationFrame(()=>{if(hasMenu())el('sham').focus({preventScroll:true})});
 }else if(focus)trigger.focus({preventScroll:true});
}
el('deposit').onclick=()=>showMenu(true);
el('dismiss').onclick=()=>showMenu(false);
document.addEventListener('pointerdown',e=>{if(hasMenu()&&!card.contains(e.target))showMenu(false,false)});
document.addEventListener('focusin',e=>{if(hasMenu()&&!card.contains(e.target))showMenu(false,false)});
document.addEventListener('keydown',e=>{
 if(hasMenu()&&e.key==='Escape'){e.preventDefault();showMenu(false)}
 if(hasMenu()&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();el(document.activeElement===el('sham')?'courier':'sham').focus()}
});
const puts=(id,v)=>{el(id).textContent=v},showing=(id,yes)=>{el(id).hidden=!yes};
const maskOn=()=>el('mask').getAttribute('aria-pressed')==='true';
let balance=8500;const printNum=n=>n.toLocaleString('en-US',{maximumFractionDigits:2}),money=n=>n==null?'—':maskOn()?'••••':'\u2066'+printNum(n)+'\u2069 ل.س';
const dataPhone=s=>s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
function phoneNum(s){return dataPhone(s).replace(/[\s()-]/g,'').replace(/^(?:\+|00)?9630?/,'0')}
const channels={sham:'إيداع عبر شام كاش',courier:'إيداع عبر مندوب توصيل',pickup:'طلب قبض جديد'};
const sheetSteps=['delivery','amount','review','pending'];
const isCash=()=>method!=='sham',taking=()=>method==='pickup';
let method='sham',stage='',drafts={},pending={},editing=false,work={},locked=false,epoch=0,region='',referenceNo=100,shamAmount=null;
const blank=()=>({name:'سارة أحمد',place:'',alt:false,phone:'',note:'',value:'',step:isCash()?'delivery':'amount'});
const fee=()=>0;
const typed=()=>work.value?Number(work.value):0;
const net=()=>Math.round((typed()-fee())*100)/100;
const after=()=>Math.round((balance+(taking()?-typed():net()))*100)/100;
const cashRangeOK=()=>method!=="courier"||(typed()>=1000&&typed()<=1000000);
const correctAmount=()=>cashRangeOK()&&Number.isFinite(typed())&&typed()>fee()&&(!taking()||(typed()>=1000&&typed()<=balance));
const correctPlace=()=>!!work.place&&work.name.trim().length>=2&&(!work.alt||/^09[0-9]{8}$/.test(phoneNum(work.phone)));
const netLabel=()=>taking()?'صافي ما تستلمينه':'صافي ما يُضاف إلى رصيدك';
const futureLabel=()=>taking()?'المتاح بعد الطلب':'الرصيد المالي بعد اعتماد الإيداع';
function turnCard(useOpenMenu){
 if(reduced()||!paper.animate)return;
 const r=card.getBoundingClientRect(),t=comp.getBoundingClientRect(),x=r.x+r.width/2-t.x-t.width/2,y=r.y+r.height/2-t.y-t.height/2;
 const scaled='perspective(1200px) translate('+x+'px,'+y+'px) scale('+r.width/t.width+','+r.height/t.height+')';
 const front=card.cloneNode(true);
 front.querySelectorAll('[id]').forEach(n=>{n.classList.add('clone-'+n.id);n.removeAttribute('id')});
 if(useOpenMenu)front.classList.add('unfold');
 else front.querySelector('.clone-ways').remove();
 front.classList.add('frontcopy');
 front.inert=true;front.setAttribute('aria-hidden','true');
 Object.assign(front.style,{position:'absolute',top:(r.y-t.y)+'px',left:(r.x-t.x)+'px',width:r.width+'px',height:r.height+'px',pointerEvents:'none',zIndex:5});
 comp.appendChild(front);
 const turn=anim(front,[{transform:'perspective(1200px) rotateY(0)'},{transform:'perspective(1200px) rotateY(-90deg) scale(1.05)'}],{duration:222,easing:'cubic-bezier(.5,0,.8,.63)'});
 turn.finished.then(()=>front.remove(),()=>front.remove());
 anim(paper,[{transform:scaled+' rotateY(90deg)'},{transform:'perspective(1200px) translate(0,0) scale(1) rotateY(0deg)'}],{duration:285,delay:217,fill:'backwards',easing:'cubic-bezier(.19,.82,.22,1)'});
}
function startForm(kind){
 if(comp.open||pop.open)return;
 method=kind;locked=false;editing=false;epoch++;
 for(const id of ['stripSum','roller','heroBalance'])freeDrum(id);
 const old=drafts[kind];work={...(pending[kind]||old||blank())};
 const first=pending[kind]?'pending':work.step;
 const useOpenMenu=hasMenu();showMenu(false,false);
 updateFields();
 comp.showModal();
 draw(first,!!old&&!pending[kind]);
 if(el('investDemo').hidden)turnCard(useOpenMenu);else anim(paper,[{opacity:.3,transform:'translateY(18px)'},{opacity:1,transform:'none'}],{duration:250});
}
function updateFields(){
 el('who').value=work.name;el('noteD').value=work.note;el('phoneD').value=work.phone;el('amountD').value=grouped(work.value);
 puts('whoLabel',taking()?'اسم المستلم':'اسم المودِعة');
 puts('locationValue',work.place||'اختاري منطقة التسليم');
 togglePhone(work.alt,false);
}
function closeForm(keep=true){
 if(!comp.open)return;
 if(keep&&!editing&&!pending[method]&&stage!=='pending'&&JSON.stringify(work)!==JSON.stringify(blank()))drafts[method]={...work};
 epoch++;locked=false;stopReels();comp.close();paper.classList.remove('typing');el('hideKb').hidden=true;
 for(const n of comp.querySelectorAll('.moneycard'))n.remove();
 syncPending();
 if(!el('investDemo').hidden){if(pending.courier)panelAt(false);el(pending.courier?'invRequests':'investNew').focus({preventScroll:true});return}
 const back=taking()?el('newPickup'):el('deposit');back.focus({preventScroll:true});
 anim(card,[{transform:'perspective(1100px) rotateY(-12deg) scale(.93)',opacity:.78},{transform:'none',opacity:1}],{duration:290});
}
el('courier').onclick=()=>startForm('courier');
el('sham').onclick=()=>startForm('sham');
el('newPickup').onclick=()=>startForm('pickup');
el('pendingRow').onclick=()=>startForm('courier');
el('closeForm').onclick=()=>{if(!locked)closeForm()};
function goBack(){
 if(locked)return;
 if(paper.classList.contains('typing')){document.activeElement?.blur();return}
 if(stage==='review')draw('amount');
 else if(stage==='amount'&&isCash())draw('delivery');
 else closeForm();
}
el('previous').onclick=goBack;
comp.addEventListener('cancel',e=>{e.preventDefault();goBack()});
el('resetDraft').onclick=()=>{delete drafts[method];work=blank();updateFields();draw(work.step)};
function draw(next,restored=false){
 const prev=stage;stage=next;work.step=next;locked=false;lastClick=0;drag=null;slider.classList.remove('dragging');
 const rec=next==='pending',del=next==='delivery',amt=next==='amount',rev=next==='review';
 paper.classList.toggle('depositAmount',amt&&!taking());
 paper.classList.remove('typing','moneyFocus','compactAmount','moneyShort','moneyTiny','moneyFlat','narrowEntry');showing('hideKb',false);
 puts('formTitle',rec?(taking()?'متابعة طلب القبض':'متابعة الإيداع'):editing?(taking()?'تعديل طلب القبض':'تعديل طلب الإيداع'):channels[method]);
 showing('previous',rev||amt&&isCash());showing('heroD',del);showing('savedNote',restored);
 for(const step of sheetSteps)showing(step+'Step',step===next);
 showing('stepRail',!rec);showing('nextD',!rev||editing);showing('dragD',rev&&!editing);
 el('footD').classList.toggle('floating',rev&&!editing);
 const rail=el('stepRail'),steps=isCash()?['بيانات التسليم','المبلغ','التأكيد']:['المبلغ','التأكيد'];
 const index=del?0:amt?steps.length-2:steps.length-1;
 rail.replaceChildren();rail.setAttribute('aria-label','الخطوة '+(index+1)+' من '+steps.length+'، '+steps[index]);
 steps.forEach((s,i)=>{
  const item=document.createElement('div');item.className='stepDot '+(i===index?'active':i<index?'past':'');
  if(i===index)item.setAttribute('aria-current','step');
  const label=document.createElement('span'),number=document.createElement('b');
  label.textContent=s;number.textContent=i<index?'✓':String(i+1);item.append(number,label);rail.append(item);
 });
 puts('stripStep',steps[index]+' · '+(index+1)+' / '+steps.length);
 puts('nextD',del?'متابعة إلى المبلغ':amt?'مراجعة وتأكيد':rec?'العودة إلى المحفظة':'حفظ التعديل');
 puts('swipeText',taking()?'اسحبي لإرسال الطلب':isCash()?'اسحبي لإرسال الطلب':'اسحبي لعرض رمز الدفع');
 el('slideD').setAttribute('aria-label',el('swipeText').textContent+'، أو اضغطي مرتين');
 showing('slideHelp',false);showing('confirmCancel',false);moveKnob(0);
 if(del)updateDelivery();
 if(amt){
  prepareAmount();
  if(taking()){puts('destLabel','منطقة التسليم');puts('destVal',work.place);showing('editWhere',true)}
  refreshAmount();
 }
 if(rev){showing('editDelivery',isCash());drawSummary(el('receiptD'));puts('termsD',taking()?'يُحجز المبلغ حتى تسليم النقد. هذه معاينة فقط.':isCash()?'سيبقى رصيدك كما هو إلى أن يستلم المندوب النقد ويُعتمد الإيداع. هذه معاينة فقط.':'الخطوة التالية تعرض رمز الدفع التجريبي. لا تحوّلي أي مبلغ حقيقي.')}
 if(rec){
  puts('pendingTitle',work.cancelled?'أُلغي الطلب التجريبي':'بانتظار المندوب');
  puts('pendingBody',work.cancelled?'لم يتغيّر رصيدك.':taking()?'طلب قبض تجريبي دون حجز أو صرف فعلي.':'طلب إيداع تجريبي. لم يُضف المبلغ إلى رصيدك.');
  drawSummary(el('pendingTable'),true);showing('pendingActions',!work.cancelled);
 }
 if(rev||rec)el('nextD').disabled=false;
 el('drawerScroll').scrollTop=0;el('formTitle').focus({preventScroll:true});
 anim(el(next+'Step'),[{opacity:0,transform:'translateX('+(sheetSteps.indexOf(prev)>sheetSteps.indexOf(next)?14:-14)+'px)'},{opacity:1,transform:'none'}],{duration:260});
}
function togglePhone(alt,focus=true){
 work.alt=alt;showing('phoneSaved',!alt);showing('phoneAlt',alt);
 if(alt&&focus)el('phoneD').focus();
 if(stage==='delivery')updateDelivery();
}
el('changePhone').onclick=()=>togglePhone(true);el('accountPhone').onclick=()=>togglePhone(false);
function updateDelivery(){
 puts('heroCap',correctAmount()?futureLabel():'رصيدك المتاح');
 const heroN=correctAmount()?after():balance;
 setDrum('heroBalance',heroN,el('heroCap').textContent);
 setDrum('stripSum',heroN,el('heroCap').textContent);puts('hAmount',money(correctAmount()?typed():null));puts('hFee',money(fee()));puts('hNet',money(correctAmount()?net():null));
 showing('whoErr',work.name.length>0&&work.name.trim().length<2);
 showing('phoneErr',work.alt&&work.phone.length>0&&!/^09[0-9]{8}$/.test(phoneNum(work.phone)));
 el('nextD').disabled=!correctPlace();
}
for(const [id,key] of [['who','name'],['phoneD','phone'],['noteD','note']]){
 el(id).oninput=()=>{work[key]=el(id).value;updateDelivery()};
}
el('who').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el('areaBtn').click()}};
el('phoneD').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();el('noteD').focus()}};
const areas={'دمشق':['المزة','الفحامة','كفرسوسة','الميدان','المالكي','برزة','دمر'],'ريف دمشق':['قدسيا','جرمانا','داريا','صحنايا','ضاحية قدسيا'],'حلب':['الفرقان','الجميلية','الشهباء'],'حمص':['الوعر','الحمراء'],'اللاذقية':['الشيخ ضاهر','المشروع السابع']};
const normalize=s=>s.normalize('NFKD').replace(/[\u064b-\u065f]/g,'').replace(/ة/g,'ه').trim();
function showPlaces(){
 const list=el('placeList'),q=normalize(el('areaSearch').value);list.replaceChildren();
 showing('placesBack',!!region);puts('placesTitle',region||(taking()?'أين تستلمين المبلغ؟':'أين تسلّمين المبلغ؟'));
 const caption=t=>{const x=document.createElement('h3');x.textContent=t;list.append(x)};
 const option=(name,meta,fn,isSelected=false)=>{
  const b=document.createElement('button'),l=document.createElement('span'),s=document.createElement('small');
  b.className='placeOption'+(isSelected?' chosen':'');l.textContent=name;s.textContent=meta;
  b.append(l,s);b.onclick=fn;list.append(b)
 };
 const area=(p,a,tag=p)=>{
  const value=p+' · '+a;
  option(a,tag,()=>{
   work.place=value;puts('locationValue',value);updateDelivery();
   picker.close();el('areaBtn').focus({preventScroll:true});
   anim(el('areaBtn'),[{transform:'scale(.98)'},{transform:'scale(1.015)'},{transform:'none'}],{duration:340});
  },value===work.place);
 };
 if(!q&&!region){
  caption('اقتراحات');area('دمشق','المزة','منطقتك المحفوظة');area('ريف دمشق','قدسيا','سابقاً');
  caption('المحافظات');
  for(const p of Object.keys(areas))option(p,areas[p].length+' مناطق  ‹',()=>{region=p;showPlaces()});
 }else{
  for(const [p,aa] of Object.entries(areas))if(!region||region===p)for(const a of aa)if(normalize(a+' '+p).includes(q))area(p,a);
  if(!list.children.length)caption('لا توجد نتائج مطابقة في العينة.');
 }
 list.scrollTop=0;anim(list,[{opacity:.3,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:200});
}
el('areaBtn').onclick=()=>{region='';el('areaSearch').value='';showPlaces();picker.showModal();anim(picker,[{transform:'translateY(38%)',opacity:0},{transform:'none',opacity:1}],{duration:305})};
el('areaSearch').oninput=showPlaces;
el('xPlaces').onclick=()=>picker.close();
el('placesBack').onclick=()=>{region='';el('areaSearch').value='';showPlaces()};
picker.oncancel=e=>{if(region){e.preventDefault();el('placesBack').click()}};
function grouped(s){let [head,dec]=s.split('.');return head.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(dec!=null?'.'+dec:'')}
function simplify(s){
 const x=dataPhone(s).replace(/٫/g,'.').replace(/[^0-9.]/g,'').split('.');
 return (x[0].replace(/^0+(?=\d)/,'').slice(0,10)||(x.length>1?'0':''))+(x.length>1?'.'+x.slice(1).join('').slice(0,2):'');
}
// Display-only wheels. The input, calculations and submitted amount never read a frame.
const rolling=new Map();
const wrapWheel=x=>((x%10)+10)%10;
const amountText=n=>printNum(Math.round(n*100)/100);
const prefersStill=window.matchMedia('(prefers-reduced-motion: reduce)');
function freeDrum(id){
 const old=rolling.get(id);
 if(old){cancelAnimationFrame(old.frame);rolling.delete(id)}
 const host=el(id);host.removeAttribute('aria-label');host.removeAttribute('role');
 host.removeAttribute('data-total');host.removeAttribute('data-spinning');host.replaceChildren();
}
function rollParts(s){
 const [whole,dec]=s.split('.'),parts=[];
 let place=whole.replace(/,/g,'').length-1;
 for(const char of whole){
  if(char===',')parts.push({key:'c'+place,char});
  else {parts.push({key:'p'+place,place,char});place--}
 }
 if(dec){parts.push({key:'.',char:'.'});[...dec].forEach((char,i)=>parts.push({key:'f'+i,place:-1-i,char}))}
 return parts;
}
function makePart(d){
 const node=document.createElement('i');
 if(d.place===undefined){node.className='gapGlyph';node.textContent=d.char;return {node}}
 node.className='drumSlot';
 const tape=document.createElement('b');tape.className='drumTape';
 for(let i=0;i<21;i++){const glyph=document.createElement('i');glyph.textContent=i%10;tape.append(glyph)}
 node.append(tape);
 return {node,tape,at:0,goal:null,run:null}
}
function paintSlot(w,at){
 w.at=at;
 w.tape.style.transform='translate3d(0,'+(-100*at)+'%,0)';
}
function settleOrSample(w,now,stop=false){
 const r=w.run;
 if(!r)return;
 const t=(now-r.start)/r.ms;
 if(stop||t>=1){
  w.run=null;paintSlot(w,w.goal);return;
 }
 if(t<=0)return;
 const ease=1-Math.pow(1-t,3);
 paintSlot(w,r.from+(r.to-r.from)*ease);
}
function tickReels(state,now,stop=false){
 let busy=false;
 for(const w of state.slots.values()){
  if(!w.run)continue;
  settleOrSample(w,now,stop||prefersStill.matches||document.hidden);
  if(w.run)busy=true;
 }
 state.host.dataset.spinning=busy?'yes':'no';
 if(busy)state.frame=requestAnimationFrame(t=>tickReels(state,t));
}
function fitDrum(state){
 const {host,band}=state;
 if(!host.clientWidth)return;
 const max=host.clientWidth-4;
 const sz=parseFloat(getComputedStyle(host).fontSize);
 const px=Math.min(sz,Math.floor(max/state.units*10)/10);
 band.style.fontSize=Math.max(9,px)+'px';
}
function setDrum(id,n,label){
 const host=el(id);
 if(maskOn()||n==null){
  freeDrum(id);host.textContent=maskOn()?'••••':'—';return;
 }
 const value=Math.round(Math.max(0,n)*100)/100,str=amountText(value),now=performance.now();
 let state=rolling.get(id);
 if(!state){
  const band=document.createElement('span');band.className='drumBand';band.dir='ltr';band.setAttribute('aria-hidden','true');
  const unit=document.createElement('small');unit.className='pumpUnit';unit.textContent='ل.س';unit.dir='rtl';
  band.append(unit);host.replaceChildren(band);
  state={host,band,unit,slots:new Map(),value:null,frame:0};rolling.set(id,state);
 }
 host.setAttribute('role','img');host.setAttribute('aria-label',label+' '+str+' ليرة سورية');host.dataset.total=str;
 if(state.value===value){fitDrum(state);return}
 const moving=state.value!==null&&!prefersStill.matches&&!document.hidden;
 const dir=state.value==null||value>=state.value?1:-1;
 const parts=rollParts(str),old=state.slots,newSlots=new Map();
 cancelAnimationFrame(state.frame);
 state.units=1.95;
 for(const d of parts){
  const prev=old.get(d.key),w=prev||makePart(d);
  newSlots.set(d.key,w);
  state.units+=w.tape ? .91 : .32;
  if(!w.tape)continue;
  const goal=Number(d.char);
  if(w.goal===goal&&moving)continue;
  if(w.run)settleOrSample(w,now);
  w.goal=goal;w.run=null;
  if(!moving){paintSlot(w,goal);continue}
  const start=prev?wrapWheel(w.at):0;
  const sign=dir,dist=wrapWheel(sign*(goal-start));
  if(dist<1e-5||dist>9.99999){paintSlot(w,goal);continue}
  const from=sign>0?start:10+start;
  const ms=Math.min(320,220+dist*11),delay=prev&&Math.abs(start-Math.round(start))>1e-5?0:Math.min(80,Math.max(d.place,0)*20);
  w.run={from,to:from+sign*dist,start:now+delay,ms};paintSlot(w,from);
 }
 for(const [k,w] of old)if(!newSlots.has(k))w.node.remove();
 let mark=state.unit;
 for(const [k,w] of [...newSlots].reverse()){
  if(w.node.nextSibling!==mark)state.band.insertBefore(w.node,mark);
  if(moving&&!old.has(k))anim(w.node,[{opacity:0,transform:'scaleX(.55)'},{opacity:1,transform:'none'}],{duration:150});
  mark=w.node;
 }
 state.value=value;state.slots=newSlots;fitDrum(state);tickReels(state,now);
}
function stopReels(){
 for(const state of rolling.values()){cancelAnimationFrame(state.frame);tickReels(state,performance.now(),true)}
}
prefersStill.addEventListener?.('change',()=>{if(prefersStill.matches)stopReels()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopReels()});
window.addEventListener('resize',()=>{for(const state of rolling.values())fitDrum(state)});
if(window.ResizeObserver){
 const sizes=new ResizeObserver(entries=>{
  for(const entry of entries){const state=rolling.get(entry.target.id);if(state)fitDrum(state)}
 });
 for(const id of ['roller','stripSum','heroBalance'])sizes.observe(el(id));
}
function prepareAmount(){
 const take=taking();
 paper.classList.toggle('depositAmount',!take);
 showing('dest',take);
 const extras=el('cashExtras'),dial=el('cashDial');
 extras.replaceChildren();dial.replaceChildren();
 if(take){
  extras.append(el('withdrawExtras').content.cloneNode(true));dial.append(el('withdrawDial').content.cloneNode(true));
  puts('netLab',netLabel());
 }
 puts('amountLabel',take?'المبلغ بالليرة السورية':'المبلغ المطلوب إيداعه');
 el('amountD').setAttribute('aria-describedby',take?'warnAmount feeMessage':'warnAmount');
 showing('cashExtras',take);showing('cashDial',take);
}
function refreshAmount(){
 let problem='';
 if(work.value&&typed()<=0)problem='أدخلي مبلغاً أكبر من صفر.';
 else if(work.value&&!cashRangeOK())problem='حدود الإيداع النقدي في المعاينة من 1,000 إلى 1,000,000 ل.س.';
 else if(taking()&&typed()>balance)problem=maskOn()?'أكثر من المتاح':'أكثر من المتاح بـ '+money((typed()*100-balance*100)/100);
 else if(taking()&&typed()>0&&typed()<1000)problem='أقل من الحد الأدنى للقبض (1,000 ل.س).';
 puts('warnAmount',problem);showing('warnAmount',!!problem);
 el('amountD').setAttribute('aria-invalid',String(!!problem));el('nextD').disabled=!correctAmount();
 el('amountD').classList.toggle('longAmount',!taking()&&el('amountD').value.length>12);
 const target=Math.max(0,after()),lab=typed()?futureLabel():'رصيدك المتاح';
 puts('counterLab',lab);puts('counterBase',maskOn()||!taking()?'':'الرصيد الحالي '+money(balance));
 setDrum('roller',target,lab);
 if(!taking()){
  freeDrum('stripSum');
  return;
 }
 setDrum('stripSum',target,lab);
 puts('netAmt',money(correctAmount()?net():null));
 el('barD').style.width=(maskOn()?0:Math.min(100,Math.max(0,100-typed()/balance*100)))+'%';
 document.querySelectorAll('[data-pct]').forEach(n=>{n.setAttribute('aria-pressed',String(typed()===choice(+n.dataset.pct)));n.disabled=maskOn()||choice(+n.dataset.pct)===0});
}
function choice(percent){return percent===100?balance:Math.floor(balance*percent/100000)*1000}
el('amountD').oninput=e=>{
 const x=e.target,pos=x.selectionStart,old=x.value;
 const left=simplify(old.slice(0,pos));work.value=simplify(old);x.value=grouped(work.value);
 const caret=grouped(left).length;x.setSelectionRange(caret,caret);refreshAmount();fitAmount();
};
el('cashExtras').onclick=e=>{
 const n=e.target.closest('button[data-pct]');
 if(!taking()||stage!=='amount'||!n||n.disabled)return;
 work.value=String(choice(+n.dataset.pct));el('amountD').value=grouped(work.value);refreshAmount();
};
el('amountD').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();if(correctAmount())draw('review')}};
el('editDelivery').onclick=el('editWhere').onclick=()=>draw('delivery');
el('editSum').onclick=()=>draw('amount');
function drawSummary(table,tracking=false){
 table.replaceChildren();
 const add=(k,v,cls='readRow',ltr=false)=>{
  const div=document.createElement('div'),lab=document.createElement('span'),val=document.createElement('b');
  lab.textContent=k;val.textContent=v;if(ltr)val.dir='ltr';div.className=cls;div.append(lab,val);table.append(div);
 };
 if(tracking)add('رقم الطلب التجريبي',work.ref);
 if(!taking()){add('طريقة الإيداع',isCash()?'مندوب توصيل':'شام كاش');add('وجهة الإيداع','الرصيد المالي')}
 if(isCash()){
  add(taking()?'المستلم':'المودِعة',work.name.trim());
  add('رقم التواصل',work.alt?phoneNum(work.phone):'09•• ••• •••','readRow',true);add('منطقة التسليم',work.place);
  if(work.note.trim())add('ملاحظة التسليم',work.note.trim());
 }
 add(taking()?'المبلغ المطلوب':'مبلغ الإيداع',money(typed()),'readRow moneyLine');
 add(taking()?'أجرة توصيل القبض':'أجرة الإيداع التجريبية',money(fee()));
 add(netLabel(),money(net()),'netD');
 if(!work.cancelled)add(taking()?futureLabel():'الرصيد المالي بعد الاعتماد',money(after()));
}
function syncPending(){
 renderRequests();
 showing('pendingRow',!!pending.courier);
 puts('newPickup',pending.pickup?'متابعة طلب القبض':'طلب قبض جديد');showing('pickupNone',!pending.pickup);
 el('courier').title=pending.courier?'متابعة الطلب التجريبي المعلّق':'إيداع عبر مندوب توصيل';
}
function submitDemo(){
 if(locked||stage!=='review'||!correctAmount()||isCash()&&!correctPlace())return;
 locked=true;const e=++epoch;
 moveKnob(1);showing('slideHelp',false);
 setTimeout(()=>{
  if(epoch!==e||!comp.open)return;
  locked=false;
  if(method==='sham'){
   shamAmount=typed();drafts.sham={...work};closeForm(false);fromWallet=true;show(0);return;
  }
  work.ref=work.ref||(taking()?'P-':'NC-DEP-')+(++referenceNo);
  pending[method]={...work};delete drafts[method];editing=false;
  syncPending();draw('pending');
 },reduced()?0:290);
}
el('nextD').onclick=()=>{
 if(locked)return;
 if(stage==='delivery'&&correctPlace())draw('amount');
 else if(stage==='amount'&&correctAmount())draw('review');
 else if(stage==='pending')closeForm(false);
 else if(stage==='review'&&editing)submitDemo();
};
el('editPending').onclick=()=>{editing=true;draw('delivery')};
el('cancelPending').onclick=()=>{showing('confirmCancel',true);showing('pendingActions',false);el('keep').focus()};
el('keep').onclick=()=>{showing('confirmCancel',false);showing('pendingActions',true);el('cancelPending').focus()};
el('yesCancel').onclick=()=>{delete pending[method];work.cancelled=true;syncPending();draw('pending')};
const slider=el('slideD');
let drag=null,lastClick=0,ignoreClick=false;
function moveKnob(v){slider.style.setProperty('--offset',-Math.max(0,slider.clientWidth-56)*v+'px');slider.style.setProperty('--f',String(v))}
slider.onpointerdown=e=>{
 if(locked||e.button!==0||drag||!e.isPrimary)return;
 const box=slider.getBoundingClientRect();
 ignoreClick=false;
 if(e.clientX<box.right-66)return;
 drag={id:e.pointerId,x:e.clientX,travel:Math.max(1,box.width-56),f:0};
 slider.setPointerCapture(e.pointerId);slider.classList.add('dragging')
};
slider.onpointermove=e=>{
 if(!drag||e.pointerId!==drag.id)return;
 drag.f=Math.max(0,Math.min(1,(drag.x-e.clientX)/drag.travel));
 if(drag.f>.05)ignoreClick=true;
 moveKnob(drag.f);
};
function finish(e){
 if(!drag||drag.id!==e.pointerId)return;
 const v=drag.f;drag=null;slider.classList.remove('dragging');
 if(e.type==='pointerup'&&v>=.83)submitDemo();else moveKnob(0);
}
slider.onpointerup=slider.onpointercancel=slider.onlostpointercapture=finish;
slider.onclick=e=>{
 if(locked)return;
 if(e.detail===0){submitDemo();return}
 if(ignoreClick){ignoreClick=false;return}
 const now=performance.now();
 if(lastClick&&now-lastClick<520){lastClick=0;submitDemo()}else{lastClick=now;showing('slideHelp',true);const at=epoch;setTimeout(()=>{if(at===epoch)showing('slideHelp',false)},2200)}
};
const viewport=window.visualViewport;
const screenKeyboard=navigator.virtualKeyboard;
function availableBox(){
 let top=Math.max(0,viewport?.offsetTop||0),left=Math.max(0,viewport?.offsetLeft||0);
 let width=Math.min(viewport?.width||innerWidth,innerWidth-left);
 let height=Math.min(viewport?.height||innerHeight,innerHeight-top);
 const kb=screenKeyboard?.boundingRect;
 if(kb?.height>0 && kb.width>0 && kb.right>left && kb.left<left+width && kb.top<top+height && kb.bottom>top){
  // Some keyboards overlay the viewport. Fit above or below a reported floating keyboard.
  const above=kb.top-top,below=top+height-kb.bottom;
  if(below>above){top=kb.bottom;height=below}else height=above;
 }
 return {top:Math.ceil(top),left:Math.ceil(left),width:Math.floor(left+width)-Math.ceil(left),height:Math.floor(top+height)-Math.ceil(top)};
}
function anchorDialog(node,box,maxWidth,maxHeight){
 const w=Math.min(box.width,maxWidth),h=Math.min(box.height,maxHeight);
 const px=(prop,value)=>{const unit=Math.floor(value)+'px';if(node.style.getPropertyValue(prop)!==unit)node.style.setProperty(prop,unit)};
 px('--usable-top',box.top+(box.height-h)/2);px('--usable-left',box.left+(box.width-w)/2);
 px('--usable-width',w);px('--usable-height',h);
 node.classList.add('inView');
}
let pressingAction=false,fitRequest=0;
paper.addEventListener('pointerdown',e=>{pressingAction=!!e.target.closest('button')},true);
function releaseAction(){if(pressingAction)window.setTimeout(()=>{pressingAction=false;mobileBar()},70)}
document.addEventListener('pointerup',releaseAction,true);
document.addEventListener('pointercancel',releaseAction,true);
function mobileBar(){
 const box=availableBox(),h=box.height,w=box.width,active=document.activeElement;
 if(h<1||w<1)return;
 if(pop.open){
  const checking=active===proof&&(h<innerHeight-4||h<510);
  pop.classList.toggle('pasteMode',checking);
  if(checking || h<innerHeight-4)anchorDialog(pop,box,446,780);
  else pop.classList.remove('inView');
 }
 if(!comp.open)return;
 anchorDialog(comp,box,494,880);
 if(pressingAction&&!['INPUT','TEXTAREA'].includes(active?.tagName))return;
 const typing=paper.contains(active)&&['INPUT','TEXTAREA'].includes(active.tagName)
  &&(window.matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0||h<690||h<innerHeight-4);
 const edit=typing&&stage==='amount'&&active===el('amountD')&&(!taking()||h<360);
 paper.classList.toggle('typing',typing);showing('hideKb',typing);
 paper.classList.toggle('compactAmount',edit&&h<550);
 paper.classList.toggle('moneyFocus',edit);
 if(!edit&&stage==='amount')setText(el('counterLab'),typed()?futureLabel():'رصيدك المتاح');
 paper.classList.toggle('narrowEntry',edit&&w<355);
 paper.classList.toggle('moneyShort',edit&&h<360);
 paper.classList.toggle('moneyTiny',edit&&h<276);
 paper.classList.toggle('moneyFlat',edit&&h<178);
 if(!typing)return;
 if(edit){
  if(h<88||w<175){active.blur();return}
  // Keep the balance and editor in the same usable rectangle, including after viewport panning.
  el('drawerScroll').scrollTop=0;
  fitAmount();
 }else{
  requestAnimationFrame(()=>{if(active===document.activeElement&&paper.contains(active))active.scrollIntoView({block:'nearest'})});
 }
}
function fitAmount(){
 if(!paper.classList.contains('moneyFocus')||!comp.open)return;
 const drawer=el('drawerScroll');
 const visible=()=>{
  const area=drawer.getBoundingClientRect();
  const amount=el('amountD').getBoundingClientRect(),counter=el('roller').getBoundingClientRect();
  return counter.height>0&&amount.height>0&&Math.min(counter.top,amount.top)>=area.top-.5&&Math.max(counter.bottom,amount.bottom)<=area.bottom+.5;
 };
 for(const name of ['compactAmount','moneyShort','moneyTiny','moneyFlat']){
  if(visible())break;
  paper.classList.add(name);
 }
 const caption=el('counterLab');
 const minimal=paper.classList.contains('moneyFlat')&&paper.classList.contains('narrowEntry');
 const title=minimal?(typed()?(taking()?'المتبقي':'المتوقّع'):'الرصيد'):(typed()?futureLabel():'رصيدك المتاح');
 if(caption.textContent!==title)caption.textContent=title;
 const state=rolling.get('roller');if(state)fitDrum(state);
}
function schedulePosition(){
 cancelAnimationFrame(fitRequest);
 fitRequest=requestAnimationFrame(mobileBar);
}
function positionNow(){mobileBar();schedulePosition()}
paper.addEventListener('focusin',positionNow);
paper.addEventListener('focusout',schedulePosition);
pop.addEventListener('focusin',positionNow);
pop.addEventListener('focusout',schedulePosition);
viewport?.addEventListener('resize',positionNow);
viewport?.addEventListener('scroll',positionNow);
screenKeyboard?.addEventListener('geometrychange',positionNow);
window.addEventListener('resize',positionNow);
window.addEventListener('orientationchange',schedulePosition);
window.addEventListener('pageshow',schedulePosition);
if(window.ResizeObserver){
 const watchAmount=new ResizeObserver(()=>{if(paper.classList.contains('moneyFocus'))fitAmount()});
 watchAmount.observe(el('amountField'));watchAmount.observe(el('drawerScroll'));
}
el('hideKb').onclick=()=>{el('formTitle').focus({preventScroll:true});mobileBar()};

// An isolated walk-through with fake amounts. No wallet address, credential or API is used.
const cap={own:true,linked:false,scope:'delivery',delivery:50000,shipping:12000,state:'new',amount:0,demonstration:null};
const depositHistory=[];
const pretty=n=>'\u2066'+printNum(n)+'\u2069 ل.س';
const sideName=()=>cap.scope==='delivery'?'رصيد التوصيل':'رصيد الشحن';
function switchPreview(which){
 if(pop.open||comp.open||el('zoom').open)return;
 showMenu(false,false);current=null;fromWallet=false;el('receipt').value='';
 if(which==='walletView')walletTab(false);
 presentDemo(which);
 renderRequests();
 anim(el(which),[{opacity:.25,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:225});
}
document.querySelectorAll('[data-go]').forEach(t=>t.onclick=()=>switchPreview(t.dataset.go));
function panelAt(choices){
 for(const [id,button,visible] of [['investWays','investNew',choices],['investRecords','invRequests',!choices]]){
  showing(id,visible);el(button).setAttribute('aria-expanded',String(visible));
  if(visible)anim(el(id),[{opacity:0,transform:'translateY(-8px)'},{opacity:1,transform:'none'}],{duration:240});
 }
}
el('investNew').onclick=()=>panelAt(true);
el('invRequests').onclick=()=>{renderRequests();panelAt(false)};
el('invCash').onclick=el('invResume').onclick=()=>startForm('courier');
el('invSham').onclick=()=>startForm('sham');
function renderRequests(){
 const req=pending.courier,entry=document.querySelector('.avail [data-value]');
 entry.dataset.value=printNum(balance);entry.textContent=maskOn()?'••••':entry.dataset.value;
 puts('finFromInv',money(balance));
 showing('invEmpty',!req&&!depositHistory.length);
 showing('invResume',!!req);showing('driverCash',!!req);
 if(req){
  puts('invResume',req.ref+' · بانتظار المندوب · '+money(Number(req.value)));
  puts('driverNo',req.ref);puts('driverTotal',pretty(Number(req.value)));
  puts('driverNote','استلام نقدي لإيداع في الرصيد المالي. عند التأكيد يزيد المبلغ في عهدتك.');
 }
 const past=el('invDone');past.replaceChildren();
 document.querySelectorAll('.cashSettled').forEach(n=>n.remove());
 for(const done of depositHistory){
  const label=(done.sham?'شام كاش · ':'')+done.ref+' · أُضيف إلى الرصيد المالي · '+money(done.sum);
  const a=document.createElement('p');a.textContent=label;past.prepend(a);
  const b=document.createElement('div');b.className='movement cashSettled';b.textContent=(done.sham?'':'إيداع عبر مندوب · ')+label;
  el('pendingRow').after(b);
 }
}
el('collectCash').onclick=()=>{
 const req=pending.courier;
 if(!req||req.cancelled||depositHistory.some(d=>d.ref===req.ref))return;
 const sum=Math.round(Number(req.value)*100)/100;
 if(!(sum>0))return;
 depositHistory.push({ref:req.ref,sum});balance=Math.round((balance+sum)*100)/100;
 cap.delivery=Math.round((cap.delivery+sum)*100)/100;
 delete pending.courier;delete drafts.courier;
 syncPending();renderCap();panelAt(false);
 puts('cashOutcome','تم استلام '+pretty(sum)+' للطلب '+req.ref+' في المحاكاة. زادت العهدة وأُضيف المبلغ للرصيد المالي.');
 showing('cashOutcome',true);
};
function capValid(){
 const n=Number(el('capAmt').value.replace(/,/g,''));
 const bad=!Number.isFinite(n)||n<=0||n>cap[cap.scope];
 const v=el('capAmt').value;
 showing('capErr',!!v&&bad);
 puts('capErr',n>cap[cap.scope]?'المبلغ أكبر من المتاح في العهدة المختارة.':'أدخل مبلغاً أكبر من صفر.');
 el('capSubmit').disabled=bad;return !bad;
}
function capInfo(a,b){
 const row=document.createElement('div'),lab=document.createElement('span'),val=document.createElement('strong');
 lab.textContent=a;val.textContent=b;row.className='capInfo';row.append(lab,val);el('capDetails').append(row);
}
function renderCap(){
 showing('capLink',!cap.linked);
 showing('capEntry',cap.linked&&cap.state==='new');showing('capReview',cap.state!=='new');
 for(const [id,checked] of [['mine',cap.own],['other',!cap.own],['localBal',cap.scope==='delivery'],['shipBal',cap.scope==='shipping']])el(id).setAttribute('aria-pressed',String(checked));
 el('localBal').querySelector('small').textContent=pretty(cap.delivery);
 el('shipBal').querySelector('small').textContent=pretty(cap.shipping);
 puts('capTip',cap.own?'حوّل من محفظتك المرتبطة فقط بعد تسجيل الدفعة. ما في داعي لرمز أو رقم عملية.':'انسخ رمز الدفعة وضعه في الملاحظات. إذا نسيت الرمز، أدخل رقم العملية للتحقّق. لن تُربط هذه المحفظة بحسابك.');
 capValid();
 if(cap.state==='new')return;
 const review=cap.state==='review',waiting=cap.state==='wait',done=cap.state==='done',otherWait=cap.state==='external',manual=cap.state==='manual';
 puts('capTitle',review?'مراجعة الدفعة':done?'تمت مطابقة الدفعة التجريبية':manual?'قيد المراجعة':'بانتظار الحوالة');
 el('capDetails').replaceChildren();
 capInfo('مصدر التحويل',cap.own?'محفظتي •• 4821':'محفظة أخرى');
 capInfo('يُخصم من',sideName());capInfo('قيمة الدفعة',pretty(cap.amount));
 capInfo(done?'الرصيد بعد الخصم':'المتبقي المتوقع',pretty(done?cap.left:Math.round((cap[cap.scope]-cap.amount)*100)/100));
 puts('capText',review?(cap.own?'تأكد من المبلغ والعهدة. بعد تسجيل الدفعة، نطابق عنوان محفظتك والمبلغ ووقت التحويل.':'سنجهّز رمزاً لهذه الدفعة فقط. لا حاجة لتسجيل عنوان المحفظة الأخرى.'):(done?'خُصمت الدفعة مرّة واحدة في هذه المعاينة.':manual?'يلزم إثبات ارتباط الحوالة بالدفعة. لم يتغيّر رصيد العهدة. لا تُعد التحويل.':'المطابقة قيد الانتظار. لا تُعد التحويل.'));
 showing('capEdit',review);
 puts('capAction',review?(cap.own?'تسجيل الدفعة وانتظار التحويل':'عرض رمز الدفعة'):waiting?'محاكاة وصول حوالة مطابقة من محفظتي':otherWait?'متابعة حوالتي':'العودة إلى دفعاتي');
 el('capAction').disabled=manual;
 if(manual)puts('capAction','بانتظار تدقيق الدفعة');
}
function applyExample(){
 if(!['wait','external'].includes(cap.state)||!cap.amount)return;
 if(cap[cap.scope]<cap.amount){cap.state='manual';renderCap();return}
 cap.left=Math.round((cap[cap.scope]-cap.amount)*100)/100;
 cap[cap.scope]=cap.left;cap.state='done';renderCap();
}
el('connectSample').onclick=()=>{cap.linked=true;renderCap()};
el('mine').onclick=()=>{cap.own=true;renderCap()};
el('other').onclick=()=>{cap.own=false;renderCap()};
el('localBal').onclick=()=>{cap.scope='delivery';renderCap()};
el('shipBal').onclick=()=>{cap.scope='shipping';renderCap()};
el('useAll').onclick=()=>{el('capAmt').value=printNum(cap[cap.scope]);capValid()};
el('capAmt').oninput=e=>{const x=e.target;x.value=grouped(simplify(x.value));capValid()};
el('capAmt').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.target.blur()}};
el('capSubmit').onclick=()=>{
 if(!cap.linked||!capValid()||cap.state!=='new')return;
 cap.amount=Number(el('capAmt').value.replace(/,/g,''));cap.state='review';renderCap();el('capTitle').focus();
};
el('capAction').onclick=()=>{
 if(cap.state==='review'){
  if(cap.own){cap.state='wait';renderCap()}
  else{fromWallet=false;show(1)}
 }else if(cap.state==='wait')applyExample();
 else if(cap.state==='external'&&cap.demonstration){
  current=cap.demonstration;presentDemo('after');el('againCode').value=current.code;
  layoutCopy(el("again"));view('wait');
 }else if(cap.state==='done'){
  cap.amount=0;cap.state='new';cap.demonstration=null;el('capAmt').value='';cap.own=true;renderCap();
 }
};
el('capEdit').onclick=()=>{cap.state='new';renderCap()};
el('mask').addEventListener('click',renderRequests);
renderRequests();renderCap();

function demoShamDeposit(s){
 if(!s||s.credited||s.mode!==0||!shamAmount)return;
 s.credited=true;
 balance=Math.round((balance+shamAmount)*100)/100;
 depositHistory.push({ref:'NC-SC-'+(++referenceNo),sum:shamAmount,sham:true});
 renderRequests();
 puts('statusHelp','أُضيفت الدفعة التجريبية إلى رصيدك المالي مرة واحدة. الرصيد الآن '+money(balance));
}

presentDemo('walletView');
