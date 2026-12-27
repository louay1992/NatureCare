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

test('a name and a phone are found however they are typed',async()=>{
 const {matches}=await load();
 for(const [typed,text,found] of TEXTS)assert.equal(matches(typed,text),found,`«${typed}» in «${text}»`);
 for(const [typed,phone,found] of PHONES)assert.equal(matches(typed,'هبة قاسم',phone),found,`«${typed}» in ${phone}`);
 // The browser holds the row itself, so a phone kept with spaces or dashes is found too.
 for(const phone of ['+963 933 000 005','0933-000-005','٠٩٣٣٠٠٠٠٠٥'])for(const typed of ['0933000005','+963933000005','933000005','0933000'])assert.ok(matches(typed,phone),`«${typed}» in ${phone}`);
});

test('«#5» is the record of that number alone; a bare 5 is found anywhere, as before',async()=>{
 const {matches}=await load(),found=typed=>[5,'#5','EX-5',50,'#1250','شقة #5'].filter(v=>matches(typed,v));
 assert.deepEqual(found('#5'),[5,'#5','EX-5','شقة #5']);
 for(const typed of ['# ٥','#05'])assert.deepEqual(found(typed),[5,'#5','EX-5'],typed);
 assert.equal(found('5').length,6);
 assert.ok(matches('#1250','#1250','هبة'));assert.ok(!matches('#125','#1250','هبة'));
});

test('nothing typed takes every row, and several values are one row',async()=>{
 const {matches,searcher,searchable}=await load();
 for(const typed of ['','  ','\u200f',null,undefined])assert.ok(matches(typed,'هبة'),String(typed));
 assert.ok(matches('دمشق المزة','دمشق','المزة'));assert.ok(!matches('هبة','',null,undefined));
 const row=searchable('زيت الأرغان',null,'0933000005'),ask=searcher('الارغان');
 assert.ok(ask(row));assert.ok(!ask.all);assert.ok(searcher(' ').all);
});

test('the server is asked with the text as it was typed, and an older one once more in the form it knows',async()=>{
 const {askAsTyped,plainTyped}=await load();
 for(const [typed,plain] of [['#٥','5'],['+963 933 000 005','0933000005'],['٠٩٣٣-٠٠','093300'],[' زيت ٥٠ ','زيت 50'],['هبه','هبه'],['','']])assert.equal(plainTyped(typed),plain,typed);
 const asked=async(typed,knows)=>{const calls=[];const answer=await askAsTyped(typed,async text=>{calls.push(text);return {rows:knows.includes(text)?[text]:[]};});return [calls,answer.rows];};
 assert.deepEqual(await asked('#5',['#5','5']),[['#5'],['#5']]);
 assert.deepEqual(await asked('#5',['5']),[['#5','5'],['5']]);
 assert.deepEqual(await asked('هبه',[]),[['هبه'],[]]);
 assert.deepEqual((await askAsTyped('٥',async()=>({total:3,rows:[]}))).total,3);
});
