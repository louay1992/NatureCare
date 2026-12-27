// A postponed order says when it goes out, in one text for the whole console (console-postponed.js). Damascus is three hours ahead.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../console-postponed.js');
const NOW=Date.parse('2026-12-27T09:00:00Z'); // a Sunday, noon in Damascus
const at=(day,hour)=>new Date(Date.parse(`2026-12-${day}T00:00:00+03:00`)+hour*36e5).toISOString();
const p=(from,to,more={})=>({id:'f',deliver_from:from,deliver_to:to,confirmed:true,reason:'customer_request',postpone_count:1,version:1,...more});

test('the full order adds the date, the customer’s word, the reason and the times',async()=>{
 const {postponedNote,postponedFlag}=await load();
 const note=postponedNote(p(at(28,14),at(28,17),{confirmed:false,reason:'no_answer',postpone_count:3}),NOW).replace(/<[^>]*>/g,'');
 for(const part of ['مؤجل إلى الغد، من 2 إلى 5','الاثنين، 28 كانون الأول','لم يؤكّده الزبون بعد','لم يرد','أُجّل 3 مرات'])assert.ok(note.includes(part),part+' in '+note);
 assert.ok(postponedNote(p(at(28,14),at(28,17)),NOW).includes('مؤكد مع الزبون'));
 assert.match(postponedNote(p(at(26,14),at(26,17)),NOW),/data-missed/);assert.doesNotMatch(postponedNote(p(at(28,14),at(28,17)),NOW),/data-missed/);
 assert.match(postponedFlag(p(at(28,14),at(28,17)),NOW),/^<span class="flag postponed"/);
});

test('a file keeps the day itself, not «الغد»',async()=>{
 const {postponedCells}=await load();
 assert.deepEqual(postponedCells(p(at(28,14),at(28,17))),['2026-12-28 14:00 – 17:00','مؤكد']);
 assert.deepEqual(postponedCells(p(at(28,14),at(30,17),{confirmed:false})),['2026-12-28 14:00 – 2026-12-30 17:00','مقترح']);
 assert.deepEqual(postponedCells(p(at(28,14),at(28,14))),['2026-12-28 14:00','مؤكد']);
 assert.deepEqual(postponedCells(null),['','']);
});

test('a missed appointment says so, and nothing is said of an order that is not postponed',async()=>{
 const {postponedText,postponedFlag,postponedNote}=await load();
 assert.equal(postponedText(p(at(26,14),at(26,17)),NOW),'فات موعد التأجيل: أمس من 2 إلى 5');
 assert.equal(postponedText(p(at(27,9),at(27,11)),NOW),'فات موعد التأجيل: اليوم من 9 إلى 11');
 assert.equal(postponedText(p(at(27,9),at(27,13)),NOW),'مؤجل إلى اليوم، من 9 إلى 1','not before its end');
 assert.equal(postponedText(p(at(23,14),at(23,17)),NOW),'فات موعد التأجيل: الأربعاء من 2 إلى 5');
 assert.equal(postponedText(p(at(12,14),at(12,17),{confirmed:false}),NOW),'فات موعد التأجيل: 12 كانون الأول من 2 إلى 5');
 // null: not postponed; undefined: a server without the migration.
 for(const none of [null,undefined,{},{deliver_from:'x',deliver_to:null}])for(const say of [postponedText,postponedFlag,postponedNote])assert.equal(say(none,NOW),'');
});

test('today, tomorrow, the weekday inside a week, then the date',async()=>{
 const {postponedText}=await load(),text=(day,more)=>postponedText(p(at(day,14),at(day,17),more),NOW);
 assert.equal(text(27),'مؤجل إلى اليوم، من 2 إلى 5');
 assert.equal(text(28),'مؤجل إلى الغد، من 2 إلى 5');
 assert.equal(text(29),'مؤجل إلى الثلاثاء، من 2 إلى 5');
 assert.equal(text(31),'مؤجل إلى الخميس، من 2 إلى 5');
 assert.equal(postponedText(p('2027-01-02T11:00:00Z','2027-01-02T14:00:00Z'),NOW),'مؤجل إلى السبت، من 2 إلى 5');
 assert.equal(postponedText(p('2027-01-03T11:00:00Z','2027-01-03T14:00:00Z'),NOW),'مؤجل إلى 3 كانون الثاني، من 2 إلى 5','the same weekday a week later is a date');
 assert.equal(text(28,{confirmed:false}),'مؤجل إلى الغد، من 2 إلى 5 · مقترح');
 // The day turns at midnight in Damascus, whatever the browser's zone.
 assert.equal(postponedText(p(at(28,14),at(28,17)),Date.parse('2026-12-27T20:59:00Z')),'مؤجل إلى الغد، من 2 إلى 5');
 assert.equal(postponedText(p(at(28,14),at(28,17)),Date.parse('2026-12-27T21:01:00Z')),'مؤجل إلى اليوم، من 2 إلى 5');
});

test('an hour says which part of the day it is only where it could be taken for the other',async()=>{
 const {postponedText}=await load(),hours=(a,b)=>postponedText(p(at(28,a),at(28,b)),NOW).replace('مؤجل إلى الغد، ','');
 for(const [a,b,text] of [[9,12,'من 9 إلى 12'],[14.5,17,'من 2:30 إلى 5'],[18,21,'من 6 إلى 9 مساءً'],[20,22,'من 8 إلى 10 مساءً'],[7,10,'من 7 صباحًا إلى 10'],[9,21,'من 9 صباحًا إلى 9 مساءً'],[5,7,'من 5 إلى 7 صباحًا'],[1,3,'من 1 إلى 3 ليلًا'],[14,14,'الساعة 2'],[21,21,'الساعة 9 مساءً']])
  assert.equal(hours(a,b),text);
 assert.equal(postponedText(p(at(28,14),at(30,17)),NOW),'مؤجل إلى الغد الساعة 2، حتى الأربعاء الساعة 5');
});
