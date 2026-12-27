// The order beside its list on the desktop, and the console from the keyboard:
// node tests/console-order-pane-browser.cjs
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,live,DESK}=require('./console-live-harness.cjs');
const balances=()=>{window.balances=[1,2].map(n=>({captain_id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:n===1?'سامي':'نور',balance:1000*n,shipping_balance:0,delivered_total:5000*n,paid_total:4000*n}));};

describe('the order beside its list, and the keyboard',{concurrency:4},()=>{
test('every heading stands over its own cells, with and without an open record',async t=>{
 /** The start and end of each heading and of the first row's cell in the same column; null where it does not show. */
 const columns=page=>page.locator('#page .wt-table').evaluate(table=>{
  const box=cell=>{const r=cell?.getClientRects()[0];return r?[Math.round(r.right),Math.round(r.left)]:null;};
  return [...table.tHead.rows[0].cells].sort((a,b)=>a.dataset.wtCol-b.dataset.wtCol).map(th=>[th.textContent.trim(),box(th),box(table.tBodies[0].querySelector(`[data-wt-col="${th.dataset.wtCol}"]`))]);
 });
 for(const [route,opener] of [['orders','[data-row-order] [data-action="order"]'],['transfers','[data-action="transfer-view"]'],['finance','[data-action="finance-captain"]']]){
  const page=await open(t,route,{setup:balances});
  await page.locator('#page .wt-table '+opener).first().waitFor();
  for(const opened of [false,true]){
   if(opened){await page.locator('#page .wt-table '+opener).first().click();await page.locator('#sheet.docked').waitFor();}
   const all=await columns(page);
   for(const [name,head,cell] of all)assert.deepEqual(head,cell,`${route}, ${opened?'record open':'list alone'}: «${name}»`);
   assert.ok(all.filter(c=>c[1]).length>=3,route+' keeps its main columns');
  }
 }
});
});
