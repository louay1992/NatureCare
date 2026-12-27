const test=require('node:test');
const assert=require('node:assert/strict');

test('sorting: the first press on the names of the teams sorts them from the first letter',async()=>{
 const {nextSort}=await import('../console-sort.js');
 assert.equal(nextSort('teams','','name'),'name_asc');
});

test('sorting: the second press turns it round, and the third gives the list back as it was',async()=>{
 const {nextSort}=await import('../console-sort.js');
 assert.equal(nextSort('teams','name_asc','name'),'name_desc');
 assert.equal(nextSort('teams','name_desc','name'),'');
});
