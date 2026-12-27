// Profitability as it is painted: a loss once stood on the green card, and its last line was green (finding 14 of the
// December review). The colours are read from the page, with every style sheet loaded.
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const ROW={id:'p1',name:'سيروم',qty:1,free_qty:0,returned_qty:0,orders:1,revenue:1000,cost:900,unrecovered_cost:0,leadership:0,delivery_support:0,investment:0,expenses:0,margin:1,missing:0};
const answers={
 admin_attention:{at:'2026-12-20T10:00:00Z',items:[{id:'negative',tone:'red',count:2,amount:-23500,route:'rewards'}]},
 admin_profitability_options:{currency:'ل.س',products:[]},
 admin_profitability_report:{schema:1,as_of:'2026-12-20T09:00:00Z',currency:'ل.س',filters:{},offset:0,limit:40,total:3,has_more:false,rows:[-64704,45000,0].map((profit,i)=>({...ROW,id:'p'+i,profit})),
  totals:{...ROW,profit:-64704,products:3},unallocated:5000,costs:[],costs_total:0,orders:[],offers:[],investments:[],coverage:{warnings:[]}},
};

withConsole(async open=>{
 const {page,mode,settle}=await open();
 mode.fail=route=>route.fulfill(json(200,answers[new URL(route.request().url()).pathname.split('/rpc/')[1]]??[]));
 await page.evaluate(()=>{location.hash='profitability';});await settle();
 const painted=await page.locator('.profit-metric:nth-child(3),.profit-final,.profit-products tbody tr').evaluateAll(all=>all.map(e=>{
  const hue=v=>{const [r,g,b]=v.match(/[\d.]+/g).map(Number);return r>g+40?'red':g>r+40?'green':'plain';},amount=e.querySelector('strong bdi,dd bdi,td:nth-child(3) bdi');
  return amount.textContent.replace(/[^\d,-]/g,'')+' '+hue(getComputedStyle(amount).color)+' on '+hue(getComputedStyle(e).backgroundColor);
 }));
 assert.deepEqual(painted,['-64,704 red on plain','-69,704 red on plain','-64,704 red on plain','45,000 green on plain','0 plain on plain'],'a loss is red, a profit green, zero neither');
 // The strip of the home page writes the currency in Arabic after the number: the minus still comes first, on the left.
 await page.evaluate(()=>{location.hash='home';});await page.reload();await page.locator('[data-value=negative]').waitFor();await settle();
 const minus=await page.locator('.work-sales [data-tone=loss] bdi,.attention-row p').evaluateAll(all=>all.filter(e=>/-\d/.test(e.textContent)).map(e=>{
  const text=[...e.childNodes].find(n=>/-\d/.test(n.data)),at=i=>{const r=document.createRange();r.setStart(text,i);r.setEnd(text,i+1);return r.getBoundingClientRect().left;},sign=text.data.search(/-\d/);
  return at(sign)<at(sign+1)?'before':'after';
 }));
 assert.deepEqual(minus,['before','before'],'the minus of the loss and of the negative balances on the home page stands before its number');
 console.log('console profit and loss browser: a loss is red with its minus, a profit green, zero neither');
}).catch(error=>{console.error(error);process.exit(1);});
