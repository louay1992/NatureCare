// A money result says a loss in red with the minus sign, a profit in green and zero in neither, in every report.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const model=import('../console-model.js');

test('the tone of a money result follows its sign, and what is not known has none',async()=>{
 const {resultTone}=await model;
 assert.deepEqual([-64704,'-0.5',0,-0,'0',45000,'0.25',null,undefined,'','—'].map(resultTone),['loss','loss','even','even','even','gain','gain','','','','']);
});

test('the profit of today on the home page carries its tone',async()=>{
 const {revenueStrip}=await import('../console-daily-home.js');
 const tone=(profit,missing=0)=>revenueStrip({totals:{qty:1,revenue:1,profit,missing},currency:'ل.س'}).match(/data-tone="(\w*)">ربح بعد التكاليف/)?.[1];
 assert.deepEqual([tone(-14704),tone(900),tone(0),tone(900,1)],['loss','gain','even','']);
});
