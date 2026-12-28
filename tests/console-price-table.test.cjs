// «تعديل الأسعار»: what the price table reads, computes and sends (console-product-prices.js), without a page. The table
// itself is driven by tests/console-price-table-browser.cjs.
const {test}=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-product-prices.js');

test('a price is read as people write it, and what is not one says why',async()=>{
 const {readPrice}=await load(),value=(text,key='price')=>readPrice(text,key).value;
 for(const [text,n] of [['1500',1500],['1,500',1500],['١٬٥٠٠',1500],['۱۵۰۰',1500],['١٢٫٥',12.5],['12.50',12.5],[' 1 500 ل.س ',1500],['ل.س 1,500.',1500],['\u20661,500\u2069',1500],['0',0]])assert.equal(value(text),n,text);
 assert.equal(value('$12.5','price_usd'),12.5);assert.equal(value('20%','profit_cap'),20);assert.equal(value('٢٠٪','profit_cap'),20);
 assert.equal(value('','price_usd'),null);assert.equal(value('','profit_cap'),null);
 const problem=(text,key='price')=>{const r=readPrice(text,key);assert.equal('value' in r,false,text);return r.problem;};
 assert.equal(problem(''),'هذا الحقل مطلوب.');assert.equal(problem('','cost'),'هذا الحقل مطلوب.');
 // A comma that does not separate thousands could be a decimal one: it is asked about, never guessed.
 for(const text of ['ألف','12,5','1,50,000','12-5'])assert.match(problem(text),/المطلوب رقم/);
 assert.match(problem('12.505'),/خانتان/);assert.match(problem('-5'),/أقل رقم مسموح 0/);assert.match(problem('10000000000'),/9,999,999,999\.99/);
 assert.match(problem('1001','profit_cap'),/1,000/);
});

const product=(id,more)=>({id,name:'منتج '+id,price:1000,price_usd:null,cost:400,cost_usd:null,manual_prices:true,marketer_profit_cap:20,app_published:true,media:[],...more});

test('ticked products become one line for each price: options join their product, and the rest wait for the next table',async()=>{
 const {priceLines}=await load();
 const products=[product('a',{name:'صابون · ورد',family_name:'صابون',option_value:'ورد'}),product('b',{family_id:'a',option_value:'ليمون'}),product('c'),product('d',{pack_of:'c',pack_size:12,manual_prices:false,price_usd:2})];
 const {lines,rest}=priceLines(products,['b','c','d']);
 assert.deepEqual(lines.map(l=>[l.id,l.name,l.options]),[['a','صابون',2],['c','منتج c',0],['d','منتج d',0]]);
 assert.deepEqual(rest,[]);
 assert.deepEqual(lines[2].base,{price:1000,price_usd:2,cost:400,cost_usd:null,fx:true,profit_cap:20});
 assert.deepEqual([lines[1].boxed,lines[2].pack],[12,12]);
 const many=Array.from({length:103},(_,i)=>product('p'+i)),first=priceLines(many,many.map(p=>p.id));
 assert.equal(first.lines.length,100);assert.deepEqual(first.rest,['p100','p101','p102']);
});

test('only what changed goes to the server, with the price that was read',async()=>{
 const {priceLines,settle,priceItem}=await load();
 const [line,auto]=priceLines([product('a'),product('b',{manual_prices:false,price_usd:2,price:200})],['a','b']).lines;
 assert.equal(priceItem(line,100),null);
 line.text={price:'1,000',cost:'٥٠٠'};
 assert.deepEqual(priceItem(line,100),{id:'a',was:{price:1000,cost:400},set:{cost:500}});
 // An automatic pound price follows its dollar price and is never sent; typing it takes the automatic off with it.
 auto.text={price_usd:'2.5'};
 assert.deepEqual(priceItem(auto,100),{id:'b',was:{price:200,price_usd:2},set:{price_usd:2.5}});
 assert.equal(settle(auto,100).now.price,250);assert.deepEqual(settle(auto,100).changed,['price','price_usd']);
 auto.text={price:'300'};auto.fx=false;
 assert.deepEqual(priceItem(auto,100),{id:'b',was:{price:200,fx:true},set:{price:300,fx:false}});
 // An automatic price needs its dollar price.
 auto.text={price_usd:''};auto.fx=true;
 assert.match(settle(auto,100).problems.price_usd,/الحساب الآلي/);
 // A product that is on the application keeps its ceiling.
 line.text={profit_cap:''};assert.match(settle(line,100).problems.profit_cap,/المنشور/);
 line.published=false;assert.deepEqual(priceItem(line,100).set,{profit_cap:null});
});

test('a price that loses money, or that an offer or the profit tiers change, is told at its cell',async()=>{
 const {priceLines,settle,cautions}=await load();
 const lines=priceLines([product('a'),product('b',{offer:{title:'عرض الصيف',discount_type:'amount',discount_value:300}}),product('c',{offer:{title:'نصف',discount_type:'percent',discount_value:50}})],['a','b','c']).lines;
 const said=(line,text,more)=>{line.text=text;return cautions(line,settle(line,100),more);};
 assert.deepEqual(said(lines[0],{price:'1200'}),{});
 assert.match(said(lines[0],{price:'350'}).price,/أقل من التكلفة بـ 50 ل\.س/);
 // The cell that was typed says it.
 assert.match(said(lines[0],{cost:'1500'}).cost,/أقل من التكلفة|التكلفة أعلى/);
 assert.match(said(lines[1],{price:'600',cost:'100'}).price||'',/^$/);
 assert.match(said(lines[1],{price:'600'}).price,/«عرض الصيف».*300 ل\.س.*أقل من التكلفة/);
 assert.match(said(lines[1],{price:'300',cost:'100'}).price,/«عرض الصيف».*يتوقف/);
 assert.match(said(lines[2],{price:'700'}).price,/350 ل\.س/);
 const tier={tiers:{enabled:true,product_ids:['a'],bands:[{until:null,rate:5}]},settings:{supervisor_min:0,supervisor_max:0}};
 assert.match(said(lines[0],{profit_cap:'30'},tier).profit_cap,/شرائح الربح.*50 ل\.س/);
 assert.deepEqual(said(lines[0],{profit_cap:'30'},{tiers:{...tier.tiers,product_ids:[]}}),{});
});

test('a column of a spreadsheet fills the cells below, and a table the cells beside them too',async()=>{
 const {priceLines,pasteCells}=await load();
 const lines=priceLines([product('a'),product('b',{manual_prices:false,price_usd:2}),product('c')],['a','b','c']).lines;
 assert.deepEqual(pasteCells(lines,0,'price','1,100\r\n1200\n1300\n1400\n'),{cells:[{id:'a',key:'price',text:'1,100'},{id:'c',key:'price',text:'1300'}],auto:1,over:1});
 assert.deepEqual(pasteCells(lines,1,'cost','5\t2\n6\t3\t9\t1').cells,[{id:'b',key:'cost',text:'5'},{id:'b',key:'cost_usd',text:'2'},{id:'c',key:'cost',text:'6'},{id:'c',key:'cost_usd',text:'3'},{id:'c',key:'profit_cap',text:'9'}]);
 // One value is typed where the cursor is, by the browser itself.
 assert.equal(pasteCells(lines,0,'price','1,100'),null);assert.equal(pasteCells(lines,0,'price','1,100\n'),null);
});

test('a change by percent or amount starts from the present price, rounds, and says whom it leaves out',async()=>{
 const {priceLines,adjustPrices}=await load();
 const lines=priceLines([product('a',{price:1050}),product('b',{manual_prices:false,price_usd:2,price:200}),product('c',{price:450}),product('d',{price:3})],['a','b','c','d']).lines;
 lines[0].text={price:'5'};
 const up=adjustPrices(lines,{key:'price',down:false,percent:true,by:10,step:50});
 assert.deepEqual(up.cells,[{id:'a',key:'price',value:1150,old:1050},{id:'c',key:'price',value:500,old:450}]);
 assert.deepEqual([up.auto,up.none,up.same],[1,0,1]);
 const down=adjustPrices(lines,{key:'price',down:true,percent:false,by:100,step:0});
 assert.deepEqual(down.cells.map(c=>c.value),[950,350]);assert.equal(down.low,1);
 assert.equal(adjustPrices(lines,{key:'price_usd',down:false,percent:true,by:3,step:0}).cells[0].value,2.06);
 assert.equal(adjustPrices(lines,{key:'price_usd',down:false,percent:true,by:3,step:0}).none,3);
 // A ceiling never passes what it may be.
 assert.equal(adjustPrices(lines,{key:'profit_cap',down:false,percent:false,by:985,step:0}).low,4);
});

test('the answer keeps what was refused with its reason at its cell, and takes a newer price as the present one',async()=>{
 const {priceLines,takeAnswer}=await load();
 const lines=priceLines([product('a'),product('b'),product('c'),product('d')],['a','b','c','d']).lines;
 lines[0].text={price:'1100'};lines[1].text={price:'1200'};lines[2].text={price:'1300'};lines[3].text={profit_cap:'900'};
 const current={price:1250,price_usd:null,cost:450,cost_usd:null,fx:false,profit_cap:20};
 const r=takeAnswer(lines,{results:[{id:'a',state:'ready',changes:[{field:'price',old:1000,new:1100}]},
  {id:'b',state:'refused',reason:'تغيّر سعر المنتج بعد فتح الجدول؛ يلزم تحديثه قبل الحفظ',current},
  {id:'c',state:'already',changes:[],current:{...current,price:1300,cost:400}},{id:'d',state:'refused',reason:'سقف إضافة المسوّقة من 0 إلى 1000٪',current:{...current,price:1000,cost:400}}]});
 assert.deepEqual([r.good.map(l=>l.id),r.refused.map(l=>l.id),r.same.map(l=>l.id)],[['a'],['b','d'],['c']]);
 // What was typed stays; the present price is the newer one, and the cell says that it moved.
 assert.equal(lines[1].base.price,1250);assert.deepEqual(lines[1].text,{price:'1200'});assert.deepEqual(lines[1].moved,{price:1000,cost:400});
 assert.equal(lines[1].refused.key,'price');assert.equal(lines[3].refused.key,'profit_cap');
 assert.equal(lines[2].base.price,1300);assert.deepEqual(lines[2].text,{});
});
