const {test}=require('node:test');
const assert=require('node:assert/strict');
const {evaluate}=require('../scripts/claude/merge-ready.cjs');

// The owner's merging rules (CLAUDE.md «Merging») as the merge-ready skill checks them.
const green=()=>({
 pull:{state:'open',merged:false,draft:false,base:'main',mergeable:true},
 runs:[{name:'tests',status:'completed',conclusion:'success'},{name:'gate',status:'completed',conclusion:'skipped'}],
 statuses:[{context:'netlify',state:'success'}],behind:0,migrations:{changed:[],misnumbered:[]},added:[],others:[],handoff:true,
 workflows:[{id:7,workflow:1,event:'pull_request',number:20,name:'Supervisor acceptance',status:'completed',conclusion:'success'}],
});

test('only a green, current, open pull request without conflicts is ready',()=>{
 assert.deepEqual(evaluate(green()),{ready:true,blockers:[],notes:[],passed:3});
 const cases=[
  [f=>{f.pull.state='closed';},/closed/],[f=>{f.pull.draft=true;},/draft/],[f=>{f.pull.base='other';},/targets other/],
  [f=>{f.pull.mergeable=false;},/conflicts/],[f=>{f.pull.mergeable=null;},/not computed/],[f=>{f.behind=2;},/2 commit/],
  [f=>{f.runs[0].conclusion='failure';},/failed: tests/],[f=>{f.runs[0].conclusion='cancelled';},/failed: tests/],
  [f=>{f.runs[0]={name:'tests',status:'in_progress',conclusion:null};},/still running: tests/],
  [f=>{f.statuses[0].state='error';},/failed: netlify/],[f=>{f.runs=[];f.statuses=[];},/no check/],
 ];
 for(const [change,expected] of cases){
  const facts=green();change(facts);const result=evaluate(facts);
  assert.equal(result.ready,false,String(expected));assert.match(result.blockers.join('\n'),expected);
 }
});

test('a workflow run that still waits its turn blocks, though it has no check to show yet',()=>{
 for(const status of ['pending','queued','waiting','in_progress']){
  const facts=green();Object.assign(facts.workflows[0],{status,conclusion:null});const result=evaluate(facts);
  assert.equal(result.ready,false,status);assert.match(result.blockers.join('\n'),/not finished: Supervisor acceptance \(run 7\)/);
 }
});

test('a workflow run that ended without passing blocks, even when none of its jobs began',()=>{
 for(const conclusion of ['cancelled','startup_failure','action_required','failure','timed_out']){
  const facts=green();facts.workflows[0].conclusion=conclusion;const result=evaluate(facts);
  assert.equal(result.ready,false,conclusion);
  assert.match(result.blockers.join('\n'),new RegExp(`did not pass: Supervisor acceptance \\(run 7, ${conclusion}\\)`));
 }
});

test('only the latest run of a workflow on the head counts',()=>{
 const run=(number,conclusion,event='pull_request')=>({...green().workflows[0],id:number,number,event,conclusion});
 assert.equal(evaluate({...green(),workflows:[run(20,'cancelled'),run(21,'success')]}).ready,true);
 assert.equal(evaluate({...green(),workflows:[run(21,'success'),run(20,'cancelled')]}).ready,true);
 assert.equal(evaluate({...green(),workflows:[run(20,'success'),run(21,'cancelled')]}).ready,false);
 assert.equal(evaluate({...green(),workflows:[run(20,'cancelled'),run(21,'success','push')]}).ready,false);
});

const migration=name=>'supabase/migrations/'+name+'.sql';

test('migrations block on a change of main, a bad number or a version another pull request uses',()=>{
 for(const change of [f=>{f.migrations.changed=['x'];},f=>{f.migrations.misnumbered=['x'];},
  f=>{f.added=[migration('20260104000000_mine')];f.others=[{number:9,added:[migration('20260104000000_theirs')]}];}]){
  const facts=green();change(facts);assert.equal(evaluate(facts).ready,false);
 }
});

test('what follows the merge is noted without blocking it',()=>{
 const result=evaluate({...green(),handoff:false,added:[migration('20260104000000_mine')],others:[{number:9,added:[migration('20260103000000_theirs')]}]});
 assert.equal(result.ready,true);
 assert.match(result.notes.join('\n'),/#9 must renumber: 20260103000000/);
 assert.match(result.notes.join('\n'),/apply after the merge: 20260104000000_mine\.sql/);
 assert.match(result.notes.join('\n'),/docs\/handoff/);
});
