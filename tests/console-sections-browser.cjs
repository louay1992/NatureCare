// Sections of the console measured as they are drawn, with every style sheet loaded: two sections once shared class names,
// and the open Sham Cash deposit lost its shape on a phone (finding 12 of the December review).
const assert=require('node:assert/strict');
const {withConsole,json}=require('./console-real-client.cjs');

const AT='2026-12-20T09:00:00Z';
const transfer={tx:'761800',amount:120000,currency:'SYP',happened_at:AT,sender:'a1b2c3d4e5f60718293a4b5c6d7e8f90',blank:true,exact:false,used:false,reason:'no_code'};
const deposit={id:'d1',kind:'deposit',party:'نور الهدى عبد الرحمن',status:'review',reason:'verify',amount:120000,code:'NC7K2',ref:'1042',created_at:AT,expires_at:AT,matches:[transfer],senders:[]};
const answers={
 owner_has_strong_session:true,
 owner_tsa:{items:[deposit],paid:0,review:1,pending:0,ready:true,enabled:true,links:[],unmatched:[],last_ok:AT,auto_limit:0,wallet:'123456789'},
};

withConsole(async open=>{
 const {page,mode,settle}=await open({viewport:{width:390,height:844}});
 mode.fail=route=>route.fulfill(json(200,answers[new URL(route.request().url()).pathname.split('/rpc/')[1]]??[]));
 await page.evaluate(()=>{location.hash='tsa';});await settle();
 await page.locator('.tr-row>summary').click();
 const [name,summary,form]=await page.evaluate(()=>['.tr-person','summary','.tr-expanded'].map(s=>{const {top,bottom,width}=document.querySelector('.tr-row[open] '+s).getBoundingClientRect();return {top,bottom,width};}));
 assert.ok(name.width>150&&summary.width>300&&form.top>=summary.bottom-1,'the open deposit keeps its row above the approval form: '+JSON.stringify({name,summary,form}));
 console.log('console sections browser: the open Sham Cash deposit keeps its shape on a phone');
}).catch(error=>{console.error(error);process.exit(1);});
