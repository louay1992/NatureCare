// The reply to a captain's question that also changes his order (console-decision-reply.js): what may be chosen, the line he will
// read, what is sent and what came of it. The shapes and the words are those of 20261231090000_decision_resolve.sql.
const path=require('node:path'),{pathToFileURL}=require('node:url'),{test}=require('node:test'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),load=()=>import(pathToFileURL(path.join(root,'console-decision-reply.js')).href);
const NOW=Date.parse('2026-12-28T09:00:00Z');
const question=(reason,order={},more={})=>({id:'d1',order_id:'o1',order_no:4127,reason,status:'open',note:'الزبونة غيّرت رأيها.',captain:'مازن',customer:'رنا',total:250000,
 order:order&&{address:'دمشق، المزة، شارع المدرسة',map_url:'https://maps.app.goo.gl/x',door:null,can_change:true,why:null,appointment:null,
  price:{total:250000,profit:45000,lowest:205000,only_down:true,can_change:true,why:null,asked:null},...order},...more});
const price=more=>({price:{...question('price').order.price,...more}});

test('the choices suit the question, and a change is offered only while the order can be changed',async()=>{
 const {choicesOf}=await load(),of=d=>choicesOf(d).list;
 assert.deepEqual(of(question('address')),['address','reply']);
 assert.deepEqual(of(question('price')),['price','keep_price']);
 assert.deepEqual(of(question('refused')),['postpone','cancel','reply']);
 for(const reason of ['products','damaged','other'])assert.deepEqual(of(question(reason)),['reply'],reason);
 const over={can_change:false,why:'سُلّم الطلب، فلا يتغيّر. يمكن الرد فقط'};
 for(const reason of ['address','price','refused'])assert.deepEqual(choicesOf(question(reason,{...over,price:{...question('price').order.price,...over}})),{list:['reply'],why:over.why},reason);
 // The amount alone may be fixed: it stays, or he is only answered.
 const fixed='أكّد الزبون مبلغ هذا الطلب، فلا يُعدَّل';
 assert.deepEqual(choicesOf(question('price',price({can_change:false,why:fixed}))),{list:['keep_price','reply'],why:fixed});
 // Without the right to change orders the amount may still be kept, unless his own request for another one waits: that decides it.
 const none={can_change:false,why:'لا صلاحية لتعديل الطلبات. يمكن الرد فقط'};
 assert.deepEqual(of(question('price',{...none,...price(none)})),['keep_price','reply']);
 assert.deepEqual(of(question('price',{...none,...price({...none,asked:200000})})),['reply']);
 assert.deepEqual(of(question('price',null)),['keep_price','reply'],'an account that does not read the orders');
 assert.deepEqual(of(question('address',null)),['reply']);
});

test('the line is the one the server writes',async()=>{
 const {lineOf}=await load(),line=(d,act,v={})=>lineOf(d,act,v);
 assert.equal(line(question('price'),'keep_price'),'يبقى المبلغ 250,000 ل.س.');
 assert.equal(line(question('price'),'price',{total:'205,000'}),'المبلغ الجديد 205,000 ل.س.');
 assert.equal(line(question('price',price({total:120,lowest:90,profit:30})),'price',{total:'92.5'}),'المبلغ الجديد 92.50 ل.س.');
 assert.equal(line(question('price'),'price',{total:'170000'}),'','one that will be refused has no line');
 const address=' دمشق، المزة، البناء الثاني\n';
 assert.equal(line(question('address'),'address',{address,map:'drop'}),'العنوان الجديد: دمشق، المزة، البناء الثاني\nحُذف رابط الموقع القديم.');
 assert.equal(line(question('address'),'address',{address,map:'keep'}),'العنوان الجديد: دمشق، المزة، البناء الثاني\nرابط الموقع القديم باقٍ.');
 assert.equal(line(question('address',{map_url:null,door:'الجلاء، بناء 4'}),'address',{address}),'العنوان الجديد: دمشق، المزة، البناء الثاني\nعنوان باب المنزل القديم باقٍ: الجلاء، بناء 4.');
 const same='دمشق، المزة، شارع المدرسة';
 assert.equal(line(question('address',{door:'الجلاء، بناء 4'}),'address',{address:same,map:'drop'}),'العنوان كما هو: دمشق، المزة، شارع المدرسة\nحُذف رابط الموقع القديم.');
 assert.equal(line(question('address'),'address',{address:same,map:'keep'}),'');
 const when={day:'2026-12-29',from:'10:00',to:'18:00'};
 assert.equal(line(question('refused'),'postpone',when),'أُجّل التوصيل إلى الثلاثاء 29 كانون الأول من 10:00 إلى 18:00.');
 assert.equal(line(question('refused'),'postpone',{...when,agreed:true}),'أُجّل التوصيل إلى الثلاثاء 29 كانون الأول من 10:00 إلى 18:00.\nوافق الزبون على الموعد.');
 assert.equal(line(question('refused',{appointment:{deliver_from:'2026-12-29T07:00:00+00:00',deliver_to:'2026-12-29T15:00:00+00:00',confirmed:false}}),'postpone',{...when,agreed:true}),'تأكد موعد التوصيل: الثلاثاء 29 كانون الأول من 10:00 إلى 18:00.\nوافق الزبون على الموعد.');
 // The name of the server's own list, not the browser's «الاثنين».
 assert.match(line(question('refused'),'postpone',{...when,day:'2027-01-04'}),/إلى الإثنين 4 كانون الثاني من/);
 assert.equal(line(question('refused'),'cancel',{reason:' الزبونة غيّرت رأيها. '}),'أُلغي الطلب. السبب: الزبونة غيّرت رأيها.');
 assert.equal(line(question('refused'),'reply',{note:'نعم'}),'');
});

test('every month is named as the server names it',async()=>{
 const {whenWords}=await load(),names=['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'],days=['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
 for(let m=0;m<12;m++){
  const from=new Date(Date.UTC(2027,m,9,7)),to=new Date(Date.UTC(2027,m,9,15));
  assert.equal(whenWords(from.toISOString(),to.toISOString()),`${days[from.getUTCDay()]} 9 ${names[m]} من 10:00 إلى 18:00`);
 }
 assert.equal(whenWords('2026-12-29T07:00:00Z','2026-12-30T07:00:00Z'),'الثلاثاء 29 كانون الأول من 10:00 إلى الأربعاء 30 كانون الأول 10:00');
});

test('what a new amount takes from the profit is said to the cent, or not at all',async()=>{
 const {priceOf}=await load(),of=(total,more)=>priceOf(question('price',price(more)),total);
 assert.deepEqual(of('205000'),{total:205000,state:'ok',takes:45000,all:true});
 assert.deepEqual(of('٢٣٠٬٠٠٠'),{total:230000,state:'ok',takes:20000,all:false});
 assert.deepEqual(of('170,000'),{total:170000,state:'low',takes:80000,all:false});
 assert.equal(of('250000').state,'same');assert.equal(of('260000').state,'high');
 for(const text of ['','  ','مئة','-5'])assert.equal(of(text).state,'empty',text);
 // The fee of a shipping company changes on the way down: no number.
 assert.deepEqual(of('205000',{lowest:200000}),{total:205000,state:'ok',takes:null,all:false});
 assert.deepEqual(of('260000',{profit:null,lowest:5000,only_down:false}),{total:260000,state:'ok',takes:undefined,all:false},'no marketer, no profit, and it may go up');
});

test('what is sent, and what is asked for before it',async()=>{
 const {replyArgs}=await load(),args=(d,act,v)=>replyArgs(d,act,v,NOW);
 assert.deepEqual(args(question('price'),'price',{total:'205,000',note:' لا أقل. '}),{data:{total:205000},note:'لا أقل.'});
 assert.deepEqual(args(question('price'),'keep_price',{note:''}),{data:{},note:null});
 assert.deepEqual(args(question('address'),'address',{address:' البناء الثاني ',map:'drop'}),{data:{address:'البناء الثاني',map:'drop'},note:null});
 assert.deepEqual(args(question('address',{map_url:null}),'address',{address:'البناء الثاني'}),{data:{address:'البناء الثاني'},note:null});
 const when={day:'2026-12-29',from:'10:00',to:'18:00',cause:'customer_request'};
 assert.deepEqual(args(question('refused'),'postpone',when),{data:{deliver_from:'2026-12-29T07:00:00.000Z',deliver_to:'2026-12-29T15:00:00.000Z',reason:'customer_request'},note:null});
 assert.equal(args(question('refused'),'postpone',{...when,agreed:true}).data.confirmed,true);
 assert.deepEqual(args(question('refused'),'cancel',{reason:' غيّرت رأيها '}),{data:{reason:'غيّرت رأيها'},note:null});
 assert.deepEqual(args(question('other'),'reply',{note:' نعم '}),{data:{},note:'نعم'});
 const wrong=(...x)=>Object.keys(args(...x).wrong);
 assert.deepEqual(wrong(question('other'),'reply',{note:' '}),['note']);
 assert.deepEqual(wrong(question('price'),'price',{total:''}),['total']);assert.deepEqual(wrong(question('price'),'price',{total:'170000'}),['total']);
 assert.deepEqual(wrong(question('address'),'address',{address:'',map:'keep'}),['address']);assert.deepEqual(wrong(question('address'),'address',{address:'دمشق، المزة، شارع المدرسة',map:'keep'}),['address']);
 assert.deepEqual(wrong(question('refused'),'cancel',{reason:''}),['reason']);assert.deepEqual(wrong(question('refused'),'postpone',{...when,to:'09:00'}),['to']);
 assert.deepEqual(wrong(question('price'),'keep_price',{note:'ا'.repeat(401)}),['note'],'the note under a line is shorter than a reply');
 assert.equal(args(question('other'),'reply',{note:'ا'.repeat(401)}).note.length,401);
});

test('what was done is read from the answer, and an answer of somebody else from its refusal',async()=>{
 const {doneOf,answeredBefore}=await load();
 assert.deepEqual(doneOf({action:'address',line:'…',change:{address_before:'أ',address:'ب',map:'drop',map_url:null,door:'الجلاء'}}),{title:'صُحّح العنوان وأُرسل الرد إلى الكابتن',
  rows:[['رابط الموقع القديم','حُذف'],['العنوان الجديد','ب','wide'],['عنوان باب المنزل القديم باقٍ','الجلاء','wide']]});
 assert.equal(doneOf({action:'address',line:'…',change:{address_before:'أ',address:'أ',map:'drop',map_url:null,door:null}}).title,'حُذف رابط الموقع وأُرسل الرد إلى الكابتن');
 assert.deepEqual(doneOf({action:'price',line:'المبلغ الجديد 205,000 ل.س.',change:{total_before:250000,total:205000}}),{title:'عُدّل المبلغ وأُرسل الرد إلى الكابتن',rows:[['المبلغ قبل التعديل','250,000 ل.س'],['المبلغ الجديد','205,000 ل.س']]});
 assert.equal(doneOf({action:'keep_price',line:'…',change:{total:250000}}).title,'بقي المبلغ كما هو وأُرسل الرد إلى الكابتن');
 const when={deliver_from:'2026-12-29T07:00:00+00:00',deliver_to:'2026-12-29T15:00:00+00:00',remind_at:'2026-12-29T06:00:00+00:00'};
 assert.deepEqual(doneOf({action:'postpone',line:'أُجّل…',change:{...when,confirmed:false}}),{title:'أُجّل الطلب وأُرسل الرد إلى الكابتن',rows:[['موعد التوصيل','الثلاثاء 29 كانون الأول من 10:00 إلى 18:00','wide'],['موافقة الزبون','لم تُؤكَّد بعد']]});
 assert.equal(doneOf({action:'postpone',line:'تأكد موعد التوصيل: …',change:{...when,confirmed:true}}).title,'تأكد الموعد وأُرسل الرد إلى الكابتن');
 assert.deepEqual(doneOf({action:'cancel',line:'…',change:{reason:'غيّرت رأيها'}}),{title:'أُلغي الطلب وأُرسل الرد إلى الكابتن',rows:[['سبب الإلغاء','غيّرت رأيها','wide']]});
 assert.deepEqual(doneOf({action:'reply',line:null,change:null}),{title:'أُرسل الرد إلى الكابتن',rows:[]});
 const details={status:'closed',answered_by:'لمى',answered_at:'2026-12-27T20:59:12Z',answer:'نعم',action:null};
 assert.deepEqual(answeredBefore({code:'PT409',message:'سبق الرد من لمى: نعم',details:JSON.stringify(details)}),details);
 for(const e of [{code:'PT409',message:'سُلّم الطلب',details:null},{code:'PT409',details:'not json'},{code:'PT403',details:JSON.stringify(details)}])assert.equal(answeredBefore(e),null);
});
