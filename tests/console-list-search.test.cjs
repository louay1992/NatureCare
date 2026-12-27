// The lists the browser filters itself find what the server's searches find (console-search.js): the questions the two share are
// in support/search-cases.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {FORMS,NUMBERS,TEXTS,PHONES}=require('./support/search-cases.cjs');
const load=()=>import('../console-search.js');

test('a text and a number have the same one form as on the server',async()=>{
 const {fold,searchNumber}=await load();
 for(const [text,form] of FORMS)assert.equal(fold(text)||null,form,String(text));
 for(const [typed,number] of NUMBERS)assert.equal(searchNumber(typed),number,String(typed));
});

test('nothing typed takes every row, and several values are one row',async()=>{
 const {matches,searcher,searchable}=await load();
 for(const typed of ['','  ','\u200f',null,undefined])assert.ok(matches(typed,'هبة'),String(typed));
 assert.ok(matches('دمشق المزة','دمشق','المزة'));assert.ok(!matches('هبة','',null,undefined));
 const row=searchable('زيت الأرغان',null,'0933000005'),ask=searcher('الارغان');
 assert.ok(ask(row));assert.ok(!ask.all);assert.ok(searcher(' ').all);
});
