// What the steps on orders decide without the page (console-order-steps.js, console-captain-choice.js): the walk through the
// orders that wait, what a state can become, and when a reason is asked for. The page itself: console-order-steps-browser.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');

test('the walk brings the oldest order that waits, past the first page, and ends once with those that were left',async()=>{
 const {waitingWalk}=await import('../console-order-steps.js');
 const waits=Array.from({length:52},(_,i)=>({id:'o'+i})),asked=[];
 const walk=waitingWalk(async offset=>{asked.push(offset);return {rows:waits.slice(offset,offset+50),total:waits.length};});
 for(let i=0,from='';i<52;i++){const {id}=await walk.next(from);assert.equal(id,'o'+i);from=id;}
 assert.ok(asked.includes(50),'the second page was read');
 // All were passed by: it says how many are left before this one, and starts again from the oldest.
 assert.deepEqual(await walk.next('o51'),{id:null,left:51});
 assert.equal((await walk.next('')).id,'o0');
 // None waits any more.
 const none=waitingWalk(async()=>({rows:[],total:0}));assert.deepEqual(await none.next('o1'),{id:null,left:0});
});

test('a state offers what the server allows for it, and asks first where money or stock moves for good',async()=>{
 const {statusChoices}=await import('../console-order-steps.js');
 const acts=(o,area)=>statusChoices({captain_id:'c1',order_source:'marketer_app',...o},area).map(c=>c.act+(c.asks?'?':''));
 assert.deepEqual(acts({status:'new',captain_id:null},'سامي'),['assign','choose','cancel:?']);
 assert.deepEqual(acts({status:'new',captain_id:null}),['choose','cancel:?'],'no captain of the area is ready');
 assert.deepEqual(acts({status:'no_answer'}),['status:in_delivery','status:closed','status:other?','postpone?','deliver:?','cancel:?']);
 assert.deepEqual(acts({status:'assigned',order_source:'personal_wallet'})[0],'status:in_delivery?','a personal order takes its stock when it leaves');
 assert.deepEqual(acts({status:'delivered'}),['return:?']);
});

test('a reason is asked for as the server does, and the words of the goods stay short and escaped',async()=>{
 const {needsReason,shortWords,movedNote}=await import('../console-captain-choice.js');
 const order=(captain,source='marketer_app')=>({captain,source});
 assert.equal(needsReason(order(''),'c1','c1'),false,'the captain of the area');
 assert.equal(needsReason(order(''),'c2','c1'),true,'another one');
 assert.equal(needsReason(order('','sales'),'c2','c1'),false,'an order of the sales has no captain of its own');
 assert.equal(needsReason(order('c2'),'c1','c1'),true,'it leaves a captain');
 assert.equal(needsReason(order('c2'),'c2','c1'),false,'he has it already');
 const short=n=>Array.from({length:n},(_,i)=>({product:'<b>'+i,short:i+1})),words=html=>html.replace(/<[^>]*>/g,'');
 // The number stands as in the list of the orders, after its name, whatever the name ends with.
 assert.equal(words(shortWords(short(2))),'&lt;b&gt;0 × 1، &lt;b&gt;1 × 2');
 assert.match(words(shortWords(short(6))),/^&lt;b&gt;0 × 1، &lt;b&gt;1 × 2، و4 منتجات أخرى$/);
 assert.equal(movedNote([{status:'assigned'},{status:'delivered'}]),'');
 assert.match(movedNote([{status:'in_delivery'}]),/من «قيد التوصيل» إلى «مسند»/);
});

test('the window says before the form which orders cannot be postponed, and which appointment is replaced',async()=>{
 const {postponeNotes}=await import('../console-order-steps.js');
 const words=orders=>postponeNotes(orders).replace(/<svg[\s\S]*?<\/svg>/g,'').replace(/<\/p>/g,'\n').replace(/<[^>]*>/g,'').trim().split('\n').filter(Boolean),order=(status,captain='c1')=>({title:'الطلب #1',status,captain});
 assert.deepEqual(words([order('assigned'),order('in_delivery')]),[]);
 assert.deepEqual(words([order('assigned'),order('delivered'),order('cancelled','')]),['انتهى التوصيل في طلبين (تسليم أو إلغاء أو مرتجع)، ولا تأجيل بعده.'],'a cancelled one without a captain is told once');
 assert.deepEqual(words([order('delivered')]),['حالة الطلب «تم التسليم»، ولا تأجيل بعدها.']);
 assert.deepEqual(words([order('new','')]),['الطلب بلا كابتن، ويلزم إسناده قبل التأجيل.']);
});

test('the page of an order offers «تأجيل» while a captain has it, and only then',async()=>{
 const {canPostpone}=await import('../console-order-steps.js');
 for(const status of ['assigned','in_delivery','no_answer','closed','other'])assert.equal(canPostpone({status,captain_id:'c1'}),true,status);
 for(const status of ['delivered','cancelled','returned','rejected'])assert.equal(canPostpone({status,captain_id:'c1'}),false,status);
 assert.equal(canPostpone({status:'new',captain_id:null}),false,'nobody has it yet');
 const {orderSheet}=await import('../console-forms.js');
 const d={areas:[],captains:[],products:[],priceRequests:[]},order={id:'o1',order_no:7,status:'in_delivery',captain_id:'c1',captain:'سامي',order_source:'marketer_app',customer_name:'هدى',customer_phone:'0911111111',total:1,delivery_fee:0};
 const buttons=options=>(orderSheet(order,d,undefined,false,true,options).match(/data-action="order-postpone" data-value="[^"]*"/g)||[]);
 assert.deepEqual(buttons({postpone:true}),['data-action="order-postpone" data-value="o1"'],'once, with the others of the footer');
 assert.deepEqual(buttons({}),[],'a server without the step, or an account that only reads');
});
