const {test}=require('node:test');
const assert=require('node:assert/strict');

test('a choice is told from a ready set, and against what the account has',async()=>{
 const {setLevels,setOf,edits,changes,customNote,accessPreview,grantedRoutes}=await import('../console-access-sets.js');
 for(const set of ['orders','stock','money'])assert.equal(setOf(setLevels(set)),set);
 const mine=setLevels('stock');mine.set('invoices','read');mine.delete('transfers');mine.set('orders','read');
 assert.equal(setOf(mine),'');assert.equal(edits(setLevels('stock'),mine),3);
 assert.deepEqual(changes(setLevels('stock'),mine),{lost:['transfers'],less:['invoices'],gained:['orders']});
 assert.deepEqual([customNote('stock',0),customNote('stock',1),customNote('stock',2),customNote('account',3)],['بدأت من «المستودع»','بدأت من «المستودع» مع تعديل واحد','بدأت من «المستودع» مع تعديلين','بدأت من صلاحياته الحالية مع 3 تعديلات']);
 const view=(levels,before)=>accessPreview({levels,before,routes:grantedRoutes(levels)}).replace(/<svg.*?<\/svg>/gs,'');
 assert.match(view(mine,mine),/لا تغيير عن صلاحياته الحالية/);
 // The name of a person is written, never run.
 assert.doesNotMatch(accessPreview({levels:mine,routes:grantedRoutes(mine),name:'<img src=x>'}),/<img/);
});
