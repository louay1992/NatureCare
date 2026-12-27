// What a call to a customer ends with (console-followup-result.js): the ready appointments, the next call, and what is sent.
// Damascus is three hours ahead, all year.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../console-followup-result.js');
const NOON=Date.parse('2026-12-27T09:00:00Z'); // a Sunday

test('the ready appointments are the next ones that can still be agreed, tomorrow morning first of them chosen',async()=>{
 const {readyAppointments}=await load(),said=(now,f)=>readyAppointments(now,f).map(c=>[c.label,c.day,c.from,c.to,c.chosen]);
 assert.deepEqual(said(NOON),[['اليوم من 4 إلى 7','2026-12-27','16:00','19:00',false],['غدًا من 10 إلى 1','2026-12-28','10:00','13:00',true],
  ['غدًا من 4 إلى 7','2026-12-28','16:00','19:00',false],['الثلاثاء من 10 إلى 1','2026-12-29','10:00','13:00',false]]);
 // In the evening nothing is left of the day; after midnight in Damascus the day itself has changed.
 assert.deepEqual(said(Date.parse('2026-12-27T17:00:00Z')).map(c=>c[0]),['غدًا من 10 إلى 1','غدًا من 4 إلى 7','الثلاثاء من 10 إلى 1','الثلاثاء من 4 إلى 7']);
 assert.deepEqual(said(Date.parse('2026-12-27T21:30:00Z')).map(c=>c.slice(0,2))[0],['اليوم من 10 إلى 1','2026-12-28']);
});

test('a time the customer asked for herself comes first, while it is still ahead',async()=>{
 const {readyAppointments}=await load();
 const asked=readyAppointments(NOON,{suits_from:'2026-12-28T14:00:00Z',suits_to:'2026-12-28T16:30:00Z'});
 assert.deepEqual([asked.length,asked[0].label,asked[0].day,asked[0].from,asked[0].to,asked[0].chosen],[4,'كما طلب الزبون: غدًا من 5 إلى 7:30','2026-12-28','17:00','19:30',true]);
 assert.equal(asked.filter(c=>c.chosen).length,1);
 assert.equal(readyAppointments(NOON,{suits_from:'2026-12-27T08:00:00Z',suits_to:'2026-12-27T10:00:00Z'})[0].label,'اليوم من 4 إلى 7');
});

const postponed=more=>({id:'f',kind:'postpone',due_at:'2026-12-27T08:00:00Z',deliver_from:'2026-12-28T11:00:00Z',deliver_to:'2026-12-28T14:00:00Z',...more});
test('the next call can be chosen only where the server takes one',async()=>{
 const {nextCalls}=await load(),said=(f,now=NOON)=>nextCalls(f,now).map(([key,label])=>key+' '+label);
 // Tomorrow from 2 to 5, and the captain has had his reminder.
 assert.deepEqual(said(postponed()),[' بعد ساعة','120 بعد ساعتين','180 بعد 3 ساعات','morning غدًا الساعة 10','at وقت آخر']);
 // His own reminder is still ahead: it stays unless another is chosen.
 assert.deepEqual(said(postponed({due_at:'2026-12-28T10:00:00Z'}))[0],' كما هو: الغد الساعة 1');
 assert.equal(said(postponed({due_at:'2026-12-28T10:00:00Z'}))[1],'60 بعد ساعة');
 // The window opens in two and a half hours: only what comes before it.
 assert.deepEqual(said(postponed({deliver_from:'2026-12-27T11:30:00Z'})),[' بعد ساعة','120 بعد ساعتين','at وقت آخر']);
 // It opens within the hour, or it is open: there is nothing to choose.
 for(const from of ['2026-12-27T09:40:00Z','2026-12-27T09:00:00Z','2026-12-26T09:00:00Z'])assert.deepEqual(said(postponed({deliver_from:from})),[],from);
 assert.deepEqual(said({id:'c',kind:'call',due_at:'2026-12-27T08:00:00Z'}),[' بعد ساعة','120 بعد ساعتين','180 بعد 3 ساعات','morning غدًا الساعة 10','at وقت آخر']);
});

test('what is sent: the note trimmed, the appointment and the next call as moments in Damascus',async()=>{
 const {resultArgs}=await load(),args=(kind,values,f=postponed())=>resultArgs(kind,values,f,NOON);
 assert.deepEqual(args('confirmed',{note:'  تفضّل العصر '}),{args:{p_note:'تفضّل العصر'}});
 assert.deepEqual(args('confirmed',{note:' '}),{args:{p_note:null}});
 // Fields of another result are not sent with it.
 assert.deepEqual(args('confirmed',{day:'2026-12-28',from:'10:00',to:'13:00',next:'120'}),{args:{p_note:null}});
 assert.deepEqual(args('rescheduled',{day:'2026-12-28',from:'10:00',to:'13:00'}),{args:{p_note:null,p_deliver_from:'2026-12-28T07:00:00.000Z',p_deliver_to:'2026-12-28T10:00:00.000Z'}});
 assert.deepEqual(args('no_answer',{next:''}),{args:{p_note:null}});
 assert.deepEqual(args('no_answer',{next:'120'}),{args:{p_note:null,p_remind_at:'2026-12-27T11:00:00.000Z'}});
 assert.deepEqual(args('no_answer',{next:'morning'}),{args:{p_note:null,p_remind_at:'2026-12-28T07:00:00.000Z'}});
 assert.deepEqual(args('no_answer',{next:'at',at:'2026-12-27T18:30'}),{args:{p_note:null,p_remind_at:'2026-12-27T15:30:00.000Z'}});
});

test('a wrong time is said under its own field, before anything is sent',async()=>{
 const {resultArgs}=await load(),wrong=(kind,values,f=postponed())=>resultArgs(kind,values,f,NOON).wrong;
 assert.deepEqual(wrong('rescheduled',{day:'',from:'10:00',to:''}),{day:'المطلوب تاريخ كامل.',to:'المطلوب وقت كامل.'});
 assert.deepEqual(wrong('rescheduled',{day:'2026-12-27',from:'11:00',to:'13:00'}),{from:'مضى هذا الوقت. يلزم موعد لاحق.'});
 assert.deepEqual(wrong('rescheduled',{day:'2026-12-26',from:'11:00',to:'13:00'}),{day:'مضى هذا اليوم. يلزم موعد لاحق.'});
 assert.deepEqual(wrong('rescheduled',{day:'2026-12-28',from:'13:00',to:'10:00'}),{to:'نهاية الفترة قبل بدايتها.'});
 assert.deepEqual(wrong('rescheduled',{day:'2027-03-01',from:'10:00',to:'13:00'}),{day:'أبعد موعد مسموح بعد 60 يومًا.'});
 assert.deepEqual(wrong('no_answer',{next:'at',at:''}),{at:'المطلوب تاريخ ووقت كاملان.'});
 assert.deepEqual(wrong('no_answer',{next:'at',at:'2026-12-27T11:00'}),{at:'مضى هذا الوقت. يلزم وقت لاحق.'});
 assert.deepEqual(wrong('no_answer',{next:'at',at:'2026-12-28T15:00'}),{at:'يلزم أن يسبق بداية فترة التوصيل.'});
 assert.deepEqual(wrong('no_answer',{next:'at',at:'2027-02-10T15:00'},{kind:'call',due_at:null}),{at:'أبعد موعد مسموح بعد 30 يومًا.'});
});

test('what a refusal of the server asks for',async()=>{
 const {refusal}=await load(),said=message=>refusal({code:'PT409',message});
 assert.deepEqual(['تغيّرت المتابعة على جهاز آخر؛ حدّث الصفحة','أُغلقت هذه المتابعة؛ حدّث الصفحة','حالة الطلب لا تسمح بهذا الإجراء','المتابعة غير موجودة','انتهت فترة التوصيل؛ حدد موعدًا جديدًا','بدأت فترة التوصيل؛ سجّل النتيجة دون موعد اتصال، أو حدد موعدًا جديدًا','غير مسموح',''].map(said),
  ['changed','closed','closed','closed','over','begun','','']);
});

test('what is said of a result',async()=>{
 const {resultSaid,windowWords}=await load(),was=postponed({order_no:101}),now=more=>({...was,...more});
 assert.equal(resultSaid('confirmed',was,now(),NOON),'تأكد موعد الطلب #101: '+windowWords(was)+'.');
 assert.equal(resultSaid('confirmed',{...was,kind:'call'},now(),NOON),'تأكد الموعد وأُغلق تذكير الاتصال للطلب #101.');
 assert.equal(resultSaid('no_answer',was,now({due_at:'2026-12-27T10:00:00Z'}),NOON),'سُجّل «لم يرد» للطلب #101. الاتصال التالي: اليوم الساعة 1.');
 // Once the window is open it stays due: there is no next call to say.
 assert.equal(resultSaid('no_answer',was,now({due_at:'2026-12-27T08:00:00Z'}),NOON),'سُجّل «لم يرد» للطلب #101.');
});
