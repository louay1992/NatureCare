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

test('the bars of a phone stand where they may not leave',async()=>{
 const {barsStep}=await import('../console-shell.js');
 const away={y:900,turn:200,down:true,away:true};
 assert.equal(barsStep(away,{y:905,max:5000,free:false}).away,false,'a field in use or an open menu keeps them');
 assert.equal([20,40,60].reduce((at,y)=>barsStep(at,{y,max:5000,free:false}),{y:0,turn:0,down:true,away:false}).away,false,'at the top of the page they stand');
 assert.equal([60,80].reduce((at,y,i)=>barsStep(at,{y,max:5000,free:!!i}),{y:0,turn:0,down:true,away:false}).away,false,'free again, they leave only after a short way of its own');
});

test('a page pulled past its end springs back without calling the bars',async()=>{
 const {barsStep}=await import('../console-shell.js');
 const pull=(at,max,...ys)=>ys.reduce((at,y)=>barsStep(at,{y,max,free:true}),at);
 assert.equal(pull({y:900,turn:200,down:true,away:true},1000,1000,1060,1020,1000).away,true,'past the end and back');
 assert.equal(pull({y:0,turn:0,down:false,away:false},1000,-40,-10,0).away,false,'past the top and back');
});
