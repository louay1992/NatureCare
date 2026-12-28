// The slowest answers of a device (console-speed.js): what is kept of them, and that nothing kept names a person or a record.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../console-speed.js');
// An element as describe() reads one.
const element=(tag,attributes={},parent=null)=>{
 const e={tagName:tag.toUpperCase(),classList:(attributes.class||'').split(' ').filter(Boolean),getAttribute:name=>attributes[name]??null,textContent:'رنا الحلبي 0911000080'};
 e.closest=()=>tag==='span'?parent:e;return e;
};

test('a control is told by its kind and what it does, never by a name, a text, a number or an address',async()=>{
 const {describe}=await load();
 assert.equal(describe(element('button',{class:'order-card s-delivered','data-action':'order','data-value':'8f1b-0911000080','aria-label':'الطلب #1042 · رنا'})),'button order');
 assert.equal(describe(element('span',{},element('button',{class:'tab-item is-on'}))),'button .tab-item','what stands in a control is that control');
 assert.equal(describe(element('input',{name:'phone',value:'0911000080',placeholder:'رقم رنا'})),'input phone');
 assert.equal(describe(element('a',{href:'/console?customer=0911000080#orders',class:'nav-item'})),'a .nav-item');
 assert.equal(describe(element('button',{'data-action':'order-0911000080 رنا','class':''})),'button order-');
 for(const nothing of [null,undefined,{},{closest:()=>null}])assert.equal(describe(nothing),'');
});

const shelf=(kept={})=>({getItem:key=>kept[key]??null,setItem:(key,value)=>{kept[key]=String(value);}});
test('the ten slowest places are kept, each once with its slowest time, for thirty days',async()=>{
 const {keepSlow,slowest}=await load(),storage=shelf(),day=n=>Date.parse('2026-12-28T10:00:00Z')-n*864e5,now=day(0);
 keepSlow({route:'orders',control:'button order',ms:199.6},{storage,now});
 assert.deepEqual(slowest({storage,now}),[],'an answer within 200 ms is a good one');
 keepSlow({route:'orders',control:'button order',ms:320.4},{storage,now:day(2)});
 keepSlow({route:'orders',control:'button order',ms:240},{storage,now});
 keepSlow({route:'orders',control:'button order',ms:512},{storage,now});
 assert.deepEqual(slowest({storage,now}),[{route:'orders',control:'button order',ms:512,times:3,day:'2026-12-28'}]);
 for(let i=0;i<14;i++)keepSlow({route:'section-'+'abcdefghijklmn'[i],control:'a .nav-item',ms:600+i*10},{storage,now});
 const list=slowest({storage,now});
 assert.equal(list.length,10);assert.equal(list[0].ms,730);assert.ok(list.every((r,i)=>!i||r.ms<=list[i-1].ms));
 assert.deepEqual(slowest({storage,now:now+31*864e5}),[],'what is older says nothing of today');
});
