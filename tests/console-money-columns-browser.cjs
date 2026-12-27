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
 console.log('console money columns browser: the headings of the custody reconciliation stand over their amounts from 1280 to 2560');
}).catch(error=>{console.error(error);process.exit(1);});
