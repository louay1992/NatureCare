// One way of writing amounts, dates and counts in the whole console (console-format.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const format=()=>import('../console-format.js');

test('a number has grouped Latin digits, and zero has no sign',async()=>{
 const {number}=await format();
 assert.deepEqual([159960,0,-0,-0.001].map(v=>number(v)),['159,960','0','0','0']);
});

test('the minus of a loss stays before its number in Arabic text',async()=>{
 const {number}=await format();
 assert.equal(number(-14704),'\u2066-14,704\u2069');
});

test('an amount is the number, then the currency, in one piece',async()=>{
 const {amount}=await format();
 assert.equal(amount(-14704),'<bdi class="nc-amount" dir="rtl">\u2066-14,704\u2069 ل.س</bdi>');
});

test('a percentage keeps its minus before it',async()=>{
 const {percent}=await format();
 assert.deepEqual([12.34,-0.01,-2.5].map(v=>percent(v)),['12.3%','0%','\u2066-2.5%\u2069']);
});

test('a percentage of too small a base is a dash that says why',async()=>{
 const {share}=await format();
 assert.match(share(-2940.8,{base:40,least:1000,why:'المبيعات قليلة جدًا'}),/title="المبيعات قليلة جدًا"[^>]*>—</);
});
