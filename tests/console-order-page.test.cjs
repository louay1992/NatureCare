// The order's own page answers a caller in words, and names the action that comes next (console-order-page.js, console-model.js).
// Damascus is three hours ahead.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../console-order-page.js');
const NOW=Date.parse('2026-12-27T09:00:00Z'); // a Sunday, noon in Damascus
const cash={method:'cash',status:'due',delivery_mode:'street'};
const order=(status,more={})=>({id:'o',order_no:7,status,order_source:'marketer_app',captain_id:'c',captain:'سامي',total:367,payment:cash,...more});

test('where the order is and who has it, in every state',async()=>{
 const {orderAnswer}=await load(),where=(status,more)=>orderAnswer(order(status,more),{now:NOW}).where;
 assert.equal(where('new',{captain_id:null,captain:null}),'لم يُسند لكابتن بعد، فلا موعد للتوصيل.');
 assert.equal(where('new'),'أُسند للكابتن سامي، ولم يخرج للتوصيل بعد.');
 assert.equal(where('assigned'),'أُسند للكابتن سامي، ولم يخرج للتوصيل بعد.');
 assert.equal(where('in_delivery'),'خرج للتوصيل مع الكابتن سامي.');
 assert.equal(where('no_answer'),'مع الكابتن سامي، ولم يرد الزبون في آخر محاولة.');
 assert.equal(where('closed'),'مع الكابتن سامي، وموبايل الزبون مغلق.');
 assert.equal(where('other'),'مع الكابتن سامي، والسبب في سجل الطلب.');
 // Postponed to a later day: it did not go out today. Once the appointment passed, it is where its status says.
 const later={deliver_from:'2026-12-28T11:00:00Z',deliver_to:'2026-12-28T14:00:00Z'};
 assert.equal(where('in_delivery',{postponed:later}),'مع الكابتن سامي.');
 assert.equal(where('in_delivery',{postponed:{deliver_from:'2026-12-26T11:00:00Z',deliver_to:'2026-12-26T14:00:00Z'}}),'خرج للتوصيل مع الكابتن سامي.');
 assert.equal(where('in_delivery',{postponed:null}),'خرج للتوصيل مع الكابتن سامي.');
 // Its end: who and when.
 assert.equal(where('delivered',{delivered_at:'2026-12-26T12:00:00Z',status_at:'2026-12-27T08:00:00Z'}),'سلّمه الكابتن سامي أمس الساعة 3.');
 assert.equal(where('delivered',{captain:null,captain_id:null}),'سُلّم الطلب.');
 assert.equal(where('cancelled',{cancelled_by:'captain',status_at:'2026-12-27T07:30:00Z'}),'ألغاه الكابتن اليوم الساعة 10:30، ولن يُوصَّل.');
 assert.equal(where('cancelled',{cancelled_by:'admin'}),'ألغته الإدارة، ولن يُوصَّل.');
 assert.equal(where('cancelled'),'أُلغي الطلب، ولن يُوصَّل.');
 assert.equal(where('returned',{status_at:'2026-12-20T12:00:00Z'}),'أُرجع الطلب في 20 كانون الأول الساعة 3.');
 // A state this console does not know is named by its status alone.
 assert.equal(where('awaiting_stars'),'');
});

test('when it comes: the captain’s plan, the wait for stock, or that nobody said yet',async()=>{
 const {orderAnswer}=await load(),when=(status,more,hold)=>orderAnswer(order(status,more),{now:NOW,hold}).when;
 assert.equal(when('in_delivery',{captain_eta:'2026-12-27T14:00:00Z'}),'الوقت الذي حدّده الكابتن: اليوم الساعة 5.');
 assert.equal(when('assigned',{captain_eta:'2026-12-28T06:00:00Z'}),'الوقت الذي حدّده الكابتن: الغد الساعة 9.');
 assert.equal(when('in_delivery',{captain_eta:'2026-12-26T14:00:00Z'}),'فات الوقت الذي حدّده الكابتن: أمس الساعة 5.');
 assert.equal(when('in_delivery'),'لم يُحدَّد وقت الوصول بعد.');
 assert.equal(when('assigned',{},{eta:null,lines:[]}),'بانتظار توفر المخزون، ولم يُحدَّد موعده بعد.');
 assert.equal(when('in_delivery',{},{eta:null,lines:[]}),'لم يُحدَّد وقت الوصول بعد.','a wait for stock is over once it went out');
 // The appointment has its own words (console-postponed.js); without a captain, at its end and at a carrier there is no time to say.
 assert.equal(when('no_answer',{postponed:{deliver_from:'2026-12-28T11:00:00Z'},captain_eta:'2026-12-27T14:00:00Z'}),'');
 assert.equal(when('new',{captain_id:null,captain:null}),'');
 for(const status of ['delivered','cancelled','returned'])assert.equal(when(status,{captain_eta:'2026-12-27T14:00:00Z'}),'');
 assert.equal(when('in_delivery',{fulfillment_type:'shipping'}),'');
});

test('how much she pays, and how',async()=>{
 const {orderAnswer}=await load(),pays=(status,payment,more)=>orderAnswer(order(status,{payment,...more}),{now:NOW}).pays;
 assert.equal(pays('assigned',cash),'يدفع الزبون 367 ل.س نقدًا عند الاستلام.');
 assert.equal(pays('assigned',{method:'shamcash_cod',status:'due'}),'يدفع الزبون 367 ل.س بشام كاش عند الاستلام.');
 assert.equal(pays('assigned',{method:'shamcash_prepaid',status:'awaiting'}),'يدفع الزبون 367 ل.س مسبقًا بشام كاش، ولم يُؤكَّد الدفع بعد.');
 assert.equal(pays('assigned',{method:'shamcash_prepaid',status:'paid'}),'دفع الزبون 367 ل.س مسبقًا، ولا يدفع شيئًا عند الاستلام.');
 assert.equal(pays('assigned',{method:'cash',tsa_managed:true,status:'awaiting'}),'بانتظار حوالة الزبون إلى الإدارة: 367 ل.س.');
 assert.equal(pays('assigned',{method:'cash',tsa_managed:true,tsa_review:true,status:'awaiting'}),'حوالة الزبون قيد المراجعة: 367 ل.س.');
 assert.equal(pays('in_delivery',{method:'cash',fulfillment:'shipping',status:'due'}),'يدفع الزبون 367 ل.س لشركة الشحن عند الاستلام.');
 // An older answer: no payment, or its fields one by one.
 assert.equal(pays('assigned',undefined),'يدفع الزبون 367 ل.س عند الاستلام.');
 assert.equal(pays('assigned',undefined,{payment_method:'shamcash_cod',payment_status:'due'}),'يدفع الزبون 367 ل.س بشام كاش عند الاستلام.');
 assert.equal(pays('assigned',cash,{total:0}),'لا يدفع الزبون شيئًا عند الاستلام.');
 assert.equal(pays('assigned',cash,{total:null}),'');
 assert.equal(pays('assigned',cash,{order_source:'personal_wallet'}),'لا يدفع المستلم شيئًا، فالثمن من الرصيد المالي.');
 // At its end: what was taken, and nothing for an order that never arrived unless it was paid before.
 assert.equal(pays('delivered',cash),'المبلغ عند التسليم 367 ل.س نقدًا.');
 assert.equal(pays('cancelled',cash),'');
 assert.equal(pays('cancelled',{method:'shamcash_prepaid',status:'paid'}),'دفع الزبون 367 ل.س مسبقًا.');
});

test('the action that comes next for each state',async()=>{
 const {nextAction}=await import('../console-model.js'),next=(status,more)=>{const a=nextAction({order_source:'marketer_app',status,...more});return a&&a.kind+':'+a.param;};
 assert.equal(next('new'),null,'it waits for a captain');
 assert.equal(next('assigned'),'status:in_delivery');
 for(const status of ['in_delivery','no_answer','closed','other'])assert.equal(next(status),'deliver:');
 assert.equal(next('delivered'),'return:');
 assert.equal(next('returned'),'note:');
 assert.equal(next('cancelled'),'restore:');
 assert.equal(next('cancelled',{restore_block:'مضى وقت الاسترجاع'}),'note:');
});

test('a name is text in the answer of the page, never markup',async()=>{
 const {answerBlock}=await load(),html=answerBlock(order('in_delivery',{captain:'<b>سامي</b>',captain_eta:'2026-12-27T14:00:00Z'}));
 assert.ok(html.includes('&lt;b&gt;سامي&lt;/b&gt;')&&!html.includes('<b>سامي'));
});
