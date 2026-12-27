const assert=require('node:assert/strict');
const {test}=require('node:test');

test('the bars of a phone leave after a short way down and come back as soon as the finger turns',async()=>{
 const {barsStep}=await import('../console-shell.js');
 const walk=(from,...ys)=>ys.reduce((at,y)=>barsStep(at,{y,max:5000,free:true}),from),start={y:200,turn:200,down:true,away:false};
 assert.equal(walk(start,210,220).away,false,'a small move is not reading on');
 assert.equal(walk(start,210,220,230).away,true,'down the list they leave');
 assert.equal(walk(start,260,900,898).away,true,'a trembling finger does not call them back');
 assert.equal(walk(start,260,900,895).away,false,'the first pixels up bring them back');
 assert.equal(walk(start,260,900,895,910).away,false,'and they leave again only after a short way down');
});
