// A money column reads straight down: the words of its heading start where its amounts start, at every width of a computer
// screen. In the custody reconciliation they stood up to 118 px apart (finding 15 of the December review).
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const AT='2026-12-20T01:00:00Z';
const run={id:'r1',report_no:32,status:'completed',trigger:'scheduled',attempt:1,requested_at:AT,scheduled_for:AT,as_of:AT,completed_at:AT,version:1,summary:{captains:2,accounts:2,matched:1,difference:1,review:0,issues:1}};
const person=(captain_id,name,source,ledger,shown)=>({captain_id,name,active:true,currency:'ل.س',state:'difference',source_total:source,ledger_total:ledger,operational_total:shown,ledger_gap:'-100',operational_gap:'100',issue_count:1});
const answers={
 admin_custody_audit_status:{configured:true,delayed:false,time:'04:00',timezone:'Asia/Damascus',last_tick_at:AT,daily:{scheduled_for:AT,status:'completed',attempt:1,late:false}},
 admin_custody_audit_runs:{rows:[run],has_more:false},
 admin_custody_audit_report:{run,rows:[person('c1','سامي الحلبي','4750104','4750004','4750104'),person('c2','نور','900','800','900')],total:2,has_more:false},
};
// «إدارة توفّر المنتج»: the pieces each warehouse holds.
const product={id:'a',name:'زيت',price:100,price_usd:1,cost:40,max_order_qty:5,active:true,app_published:true,archived_at:null,tags:[],media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:9,reserved:0}};
const store={id:'w1',name:'مستودع دمشق',on_hand:12500,reserved:7,committed:0,net:12493,is_main:true,captains:[],shared_with:null};
Object.assign(answers,{
 admin_products:[product],admin_catalogue:{products:[product],collections:[],tags:[]},admin_availability_overview:{a:{mode:'auto',state:'available',demand:{}}},
 admin_product_availability:{product_id:'a',name:'زيت',label:{mode:'auto',state:'available'},demand:{watchers_by_province:[]},events:[],can_edit:true,multi_provinces:[],
  decision:{mode:'auto',areas:[],state:'available',revision:0,provinces:[],soon_line:false,product_id:'a',blocked_visibility:'show'}},
 admin_product_stock_scan:{figures:true,main_id:'w1',transit:[],lead_days:3,provinces:[{id:'p1',name:'دمشق',multi:false,units:12493,areas_total:1,areas_covered:1,warehouses:[store]}],warehouses:[store],suggestion:{state:'available',reason:''},checked_at:AT,product_id:'a'},
});

withConsole(async open=>{
 const {page,mode,settle}=await open({viewport:{width:1920,height:1000}});
 mode.fail=route=>route.fulfill(json(200,answers[new URL(route.request().url()).pathname.split('/rpc/')[1]]??[]));
 await page.evaluate(()=>{location.hash='custody-reconciliation';});await settle();
 const apart=[];
 for(const width of [1280,1440,1920,2560]){
  await page.setViewportSize({width,height:1000});
  apart.push(...await page.locator('.ca-table').evaluate((table,width)=>{
   const start=cell=>{const r=document.createRange();r.selectNodeContents(cell);return r.getBoundingClientRect().right;};
   return [...table.tHead.rows[0].cells].flatMap((head,i)=>[...table.tBodies[0].rows].map(row=>Math.round(Math.abs(start(head)-start(row.cells[i])))).filter(px=>px>1).map(px=>width+' '+head.textContent+' '+px+'px'));
  },width));
 }
 assert.deepEqual(apart,[],'every heading starts where its amounts start');
 await page.evaluate(()=>{location.hash='catalogue';});await settle();
 await page.locator('[data-action=avail-open]').first().click();await settle();
 if(await page.locator('[data-action=avail-scan]').count()){await page.locator('[data-action=avail-scan]').click();await settle();}
 const middle=await page.locator('.av-acc .av-wh-table').first().evaluate(table=>{
  const at=cell=>{const r=document.createRange();r.selectNodeContents(cell);const {left,right}=r.getBoundingClientRect();return (left+right)/2;};
  return [...table.tHead.rows[0].cells].slice(1).map((head,i)=>Math.round(Math.abs(at(head)-at(table.tBodies[0].rows[0].cells[i+1])))).filter(px=>px>1);
 });
 assert.deepEqual(middle,[],'the pieces of a warehouse stand under the middle of their headings');
 console.log('console money columns browser: the headings of the custody reconciliation and of a product’s stores stand over their numbers');
}).catch(error=>{console.error(error);process.exit(1);});
