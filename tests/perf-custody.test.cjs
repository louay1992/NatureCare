const fs=require('node:fs'),vm=require("node:vm"),test=require('node:test'),assert=require('node:assert/strict');
const get=(p,a=1,b=1e7)=>fs.readFileSync(p,'utf8').split('\n').slice(a-1,b).join('\n');
async function custody(n,issues,compact){
let counts={},download,m={report:{run:{status:"completed"}},selected:'report1'};
let ctx=vm.createContext({m,epoch:1,exportRead:0,paint(){},AUDIT_STATES:{},auditReference:()=>0,auditNumber:()=>1,downloadCustodyExcel:async(data)=>{download=[data.rows.length,data.issues.length,data.postings.length]},URL:{createObjectURL:()=>''},document:{createElement:()=>({click(){}})},setTimeout(){},backend:{rpc:async(k,p)=>{counts[k]=(counts[k]||0)+1;
if(k.endsWith('_report'))return {run:{id:'report1',status:"completed"},rows:Array.from({length:Math.min(30,n-p.p_offset)},(_,i)=>({captain_id:'c'+(i+p.p_offset),currency:'SYP',issue_count:issues})),total:n,has_more:n>p.p_offset+30};
if(k.endsWith('_issues'))return {person:{captain_id:p.p_captain,currency:p.p_currency},rows:Array.from({length:issues},(_,i)=>({key:'i'+i,entry_count:1}))};
return {issue:{key:p.p_key},postings:[{id:1}]};}}});
if(compact)ctx.backend.custodyExportPage=async p=>{
 counts.packed=(counts.packed||0)+1;
 const result=await ctx.backend.rpc('mock_report',p); delete counts.mock_report;
 for(const row of result.rows)row.issues=Array.from({length:issues},(_,i)=>({key:'i'+i,entry_count:1,postings:[{id:1}]}));
 return result;
};
let code=get('console-custody-reconciliation.js');
await vm.runInContext(code.slice(code.indexOf('async function exportData'),code.indexOf('function submit(',code.indexOf('async function exportData')))+"\nexportData('excel')",ctx);return {counts,download,error:m.exportError}}

test('custody export checks all rows, issues and evidence in both modes', async()=>{
 for(const n of [30,31,60]){
  const old=await custody(n,2,false), packed=await custody(n,2,true);
  assert.equal(packed.error,'');
  assert.deepEqual(old.download,[n,2*n,2*n]);
  assert.deepEqual(packed.download,old.download);
  assert.equal(Object.values(old.counts).reduce((a,b)=>a+b),Math.ceil(n/30)+3*n);
  assert.deepEqual(packed.counts,{packed:Math.ceil(n/30)});
 }
});
