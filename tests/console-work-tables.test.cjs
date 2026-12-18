const test = require('node:test');
const assert = require('node:assert/strict');
const tables = import('../console-daily-tables.js');

test('restoring columns protects identity, actions, required status and current schema',async()=>{
  const {normalizeColumns}=await tables;
  const spec={key:'staff-marketer',count:8,end:1,required:[4]};
  const untrusted={order:[6,5,4,0,6,'3',7,-1],hidden:[0,1,1,2,4,7,9,{}]};
  const result=normalizeColumns(spec,untrusted);
  assert.deepEqual(result,{key:spec.key,order:[6,5,4,1,2,3],hidden:[1,2]});
  assert.deepEqual(normalizeColumns(spec,result),result);
  assert.deepEqual(normalizeColumns({key:'catalogue',count:12,start:3,end:1,group:[3,4,5,6]},null).order,[3,7,8,9,10]);
});
test('captain search separates credit and debt, preserves cents and does not invent a missing amount',async()=>{
  const {financeSubtotal}=await tables;
  const html=financeSubtotal([{balance:'-100.12'},{balance:0.01},{balance:0.02}]);
  assert.match(html,/0\.03 ل\.س/);
  assert.match(html,/100\.12 ل\.س/);
  assert.equal(financeSubtotal([{balance:null}]),'');
});
test('staff page money uses visible role and page only, refuses stale data',async()=>{
  const {staffSubtotal}=await tables;
  const users={role:'marketer',result:{role:'marketer',total:120,rows:[{balance:30},{balance:-10}]}};
  assert.match(staffSubtotal(users),/هذه الصفحة فقط.*20 ل\.س/s);
  for (const change of [{loading:true},{role:'captain'},{error:'load failed'}])
    assert.equal(staffSubtotal({...users,...change}),'');
});
