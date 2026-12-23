// node --experimental-strip-types tests/stock-benchmark.ts
// Same search and grouping path as the stock screen's offline/legacy fallback.
// Measures computation, not typing debounce, network, rendering or a physical device.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { localStockPage, STOCK_PAGE, type StockFilters } from "../src/domain/stock.ts";
import type { Stock } from "../src/domain/types.ts";

const catalogue = Array.from({length:5200},(_,i):Stock=>({
  product_id:"p"+i, products:{name:["شامبو العناية بالشعر","معجون العناية بالأسنان","غسول البشرة","زيت طبيعي"][i%4]+" "+i},
  barcode:String(6291000000000+i),category:"تصنيف "+(i%65),qty:i%19,reserved:i%5,
}));
const runs=40, target=200;
const cases:{name:string;filters:StockFilters;count:number}[]=[
  {name:"category-directory",filters:{state:"all"},count:5200},
  {name:"broad-name",filters:{search:"العناية"},count:2600},
  {name:"exact-name",filters:{search:"زيت طبيعي 5199"},count:1},
  {name:"western-barcode",filters:{search:"6291000005199"},count:1},
  {name:"arabic-barcode",filters:{search:"٦٢٩١٠٠٠٠٠٥١٩٩"},count:1},
  {name:"category-name",filters:{category:"تصنيف 21",search:"البشرة"},count:20},
  {name:"reserved-groups",filters:{state:"reserved",grouped:true},count:4160},
  {name:"empty",filters:{search:"غير موجود"},count:0},
];
const times=cases.map(()=>[] as number[]);
for(let round=-4;round<runs;round++){
  for(const [index,sample] of cases.entries()){
    const start=performance.now();
    const page=localStockPage(catalogue,3,sample.filters);
    const elapsed=performance.now()-start;
    assert.equal(page.total,sample.count,sample.name);
    assert.equal(page.categories.length,65,sample.name);
    assert.equal(page.rows.length,Math.min(STOCK_PAGE,page.total),sample.name);
    if(sample.filters.grouped)assert.equal(page.groups?.reduce((sum,g)=>sum+g.total,0),sample.count);
    if(sample.count===1)assert.equal(page.rows[0].product_id,"p5199");
    if(round>=0)times[index].push(elapsed);
  }
}
function p95(samples:number[]){
  return [...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1];
}
const results=cases.map(({name},i)=>({name,p95ms:Number(p95(times[i]).toFixed(2))}));
console.log(JSON.stringify({runtime:process.version,path:"localStockPage",products:catalogue.length,
  runsPerCase:runs,p95ms:Number(p95(times.flat()).toFixed(2)),targetMs:target,results},null,2));
for(const [i,sample] of cases.entries())assert.ok(p95(times[i])<=target,sample.name+" p95 > "+target+"ms");
