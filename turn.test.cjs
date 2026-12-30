'use strict';
// No network, Git subprocess, token or repository writes. Every GitHub/Git response is synthetic.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {turn} = require('./turn.cjs');
const base='1'.repeat(40), head='2'.repeat(40), previous='3'.repeat(40), first='4'.repeat(40), second='5'.repeat(40);
const branch = 'codex/example', lane='coordination/ci';
function mock({pr=42,remote=previous}={}) {
  const item = {owner:'chatgpt',id:'P1.1',session:'session-1',pr,branch,base,head,state:'proposed',
    approvals:{claude:'P1.1',chatgpt:'P1.1'},title:'الأولوية',metadata:{priority:1}};
  const env = {
    blob:first, item, remote, gitCalls:[], calls:[], writes:[], busy:null, main:base,
    queue:{protocol:'NC-CI/1',frozen:false,revision:8,handshake:{round:'R1',chatgpt:'R1',claude:'R1',echo:'R1'},transport:{confirmed:'R1'},history:[],active:null,plan:[item]},
    run:{id:123,run_attempt:1,event:'pull_request',status:'completed',conclusion:'failure',pull_requests:[{number:42}],head_sha:head,head_branch:branch},
    git(...args) {
      env.gitCalls.push(args);
      if (args[0]==='merge-base') { if (env.notAncestor) throw Error('not ancestor'); return ''; }
      return {branch,'rev-parse':head,status:env.dirty?' M file':''}[args[0]];
    },
    api(route,body) {
      env.calls.push(route);
      if (body) {
        env.writes.push({route,body});
        assert.equal(route,'/contents/QUEUE.md');
        assert.equal(body.branch,lane);
        assert.equal(body.sha,env.blob);
        assert.match(body.message,/\[skip netlify\]/);
        if(env.conflict) throw Error('409');
        const text=Buffer.from(body.content,'base64').toString('utf8');
        assert.ok(text.startsWith('Header\n') && text.endsWith('\nTail\n'));
        env.queue = JSON.parse(text.split('\n').slice(2,-3).join('\n'));
        env.blob=second;
        if(env.lost) throw Error('timeout');
        if(env.changed) env.queue.active.session='other';
        return {content:{sha:second}};
      }
      if(route==='/contents/QUEUE.md?ref=coordination%2Fci') {
        const text='Header\n\x60\x60\x60json\n'+JSON.stringify(env.queue)+'\n\x60\x60\x60\nTail\n'+(env.extra||'');
        return {type:'file',sha:env.blob,encoding:'base64',size:Buffer.byteLength(text),content:Buffer.from(text).toString('base64')};
      }
      if(route.startsWith('/pulls?')) {
        const name = new URLSearchParams(route.split('?')[1]).get('head');
        if(name==='louay1992:'+lane) return env.metaPR?[{number:99}]:[];
        assert.equal(name,'louay1992:'+branch);
        return (pr===null && !env.open)?[]:[{number:pr||99,state:'open',base:{ref:'main',sha:base},head:{
          ref:branch,sha:env.remote,repo:{full_name:'louay1992/NatureCare'}}}];
      }
      if(route==='/git/matching-refs/heads/'+branch)
        return env.remote?[{ref:'refs/heads/'+branch,object:{sha:env.remote}}]:[];
      if(route==='/git/ref/heads/main') {
        if(env.race) env.blob=second;
        return {object:{sha:env.main}};
      }
      if(route==='/compare/'+base+'...'+head+'?per_page=1') return {status:'ahead',behind_by:env.behind?1:0};
      if(route==='/actions/runs/123') return env.run;
      if(route.startsWith('/actions/runs?status=')) {
        const state = new URLSearchParams(route.split('?')[1]).get('status');
        if(env.unknown) return {};
        return env.busy===state ? {total_count:101,workflow_runs:[{event:'pull_request',status:state}]} : {total_count:0,workflow_runs:[]};
      }
      throw Error('Unexpected request '+route);
    },
    invoke(command,action='push',override={}) {
      const args=[command,action,'chatgpt','session-1','P1.1',branch,pr===null?'-':String(pr),base,head,env.blob];
      if(action==='retry') args.push('123');
      return turn(Object.assign(args,override),env.api,env.git);
    }
  };
  return env;
}
test('preflight reads only, reserve moves one item with CAS, check reads the new blob',()=>{
  const e=mock();
  e.queue.plan.push({...e.item,id:'P2',approvals:{chatgpt:null,claude:null}});
  assert.equal(e.invoke('preflight').result,'eligible');
  assert.equal(e.writes.length,0);
  assert.throws(()=>e.invoke('check'));
  assert.equal(e.invoke('reserve').blob,second);
  assert.deepEqual(e.queue.plan.map(i=>i.id),['P2']);
  assert.equal(e.queue.revision,9);
  assert.equal(e.queue.active.state,'reserved');
  assert.match(e.queue.active.reservedAt,/T\d\d:\d\d:\d\d[+]03:00$/);
  assert.deepEqual(e.queue.active.metadata,{priority:1});
  assert.throws(()=>e.invoke('reserve'));
  assert.throws(()=>e.invoke('check','push',{9:first}));
  assert.equal(e.invoke('check').result,'checked');
  assert.equal(e.writes.length,1);
});
for (const status of ['requested','waiting','pending','queued','in_progress']) {
  test('blocks any '+status+' run even on a different or old head',()=>{
    const e=mock();
    e.busy=status;
    assert.throws(()=>e.invoke('reserve'),/busy/);
    assert.equal(e.writes.length,0);
    e.busy=null;
    e.invoke('reserve');
    e.busy=status;
    assert.throws(()=>e.invoke('check'),/busy/);
  });
}
for(const [name,mutate] of Object.entries({
  frozen:e=>e.queue.frozen=true, protocol:e=>e.queue.protocol='NC-CI/2',
  echo:e=>e.queue.handshake.echo=null, transport:e=>e.queue.transport.confirmed=null,
  replay:e=>e.queue.history.push({id:'P1.1'}), reused:e=>e.queue.history.push({session:'session-1'}),
  stale:e=>e.queue.handshake.claude='R0', missing:e=>e.queue.handshake.chatgpt=null,
  round:e=>e.queue.handshake={round:'',claude:'',chatgpt:''},
  occupied:e=>e.queue.active={...e.item,state:'running'}, approvals:e=>e.item.approvals.claude='P1.0',
  order:e=>e.queue.plan.unshift({...e.item,id:'P0'}), duplicate:e=>e.queue.plan.push(e.item),
  owner:e=>e.item.owner='claude', session:e=>e.item.session='other', pr:e=>e.item.pr=7,
  branch:e=>e.item.branch='codex/different', base:e=>e.main=previous, head:e=>e.item.head=previous,
  queue:e=>e.race=true, dirty:e=>e.dirty=true, ancestry:e=>e.notAncestor=true,
  metadata:e=>e.metaPR=true, unreadable:e=>e.unknown=true, json:e=>e.extra='\x60\x60\x60json\n{}\n\x60\x60\x60\n'
})) test('blocks '+name+' before writing',()=>{
  const e=mock();mutate(e);
  assert.throws(()=>e.invoke('reserve'));
  assert.equal(e.writes.length,0);
});
test('CAS conflict, lost receipt or changed reservation never lead to a second write',()=>{
  for(const key of ['conflict','lost','changed']) {
    const e=mock();e[key]=true;
    assert.throws(()=>e.invoke('reserve'));
    assert.equal(e.writes.length,1);
  }
});
test('check refuses stale lease, duplicate push, wrong session and changed remote',()=>{
  const e=mock();e.invoke('reserve');
  assert.throws(()=>e.invoke('check','push',{3:'other'}));
  e.remote=first;
  assert.throws(()=>e.invoke('check'),/advanced/);
  e.remote=head;
  assert.throws(()=>e.invoke('check'),/Already pushed/);
  e.remote=previous;
  e.queue.handshake={round:'R2',chatgpt:'R2',claude:'R2',echo:'R2'};e.queue.transport.confirmed='R2';
  assert.throws(()=>e.invoke('check'),/previous round/);
});
test('one new branch can be pushed then opened at the exact approved head',()=>{
  const e=mock({pr:null,remote:null});
  e.invoke('reserve');e.invoke('check');
  assert.throws(()=>e.invoke('check','draft'));
  e.remote=head;
  e.invoke('check','draft');
  assert.throws(()=>e.invoke('check','push'));
  e.open=true;
  assert.throws(()=>e.invoke('check','draft'));
});
test('draft-only reservation checks an existing branch and main ancestry',()=>{
  const e=mock({pr:null,remote:head});
  e.invoke('reserve','draft');e.invoke('check','draft');
  e.behind=true;
  assert.throws(()=>e.invoke('check','draft'));
});
test('retry pins the PR, run, failing result, head and attempt',()=>{
  const e=mock({remote:head});
  e.invoke('reserve','retry');e.invoke('check','retry');
  for(const bad of [{id:124},{event:'push'},{head_sha:first},{status:'queued'},{conclusion:'success'},
    {run_attempt:2},{pull_requests:[{number:44}]}]) {
    const saved=e.run;e.run={...saved,...bad};assert.throws(()=>e.invoke('check','retry'));e.run=saved;
  }
  assert.equal(e.writes.length,1);
});
test('malformed targets and commands are rejected before contacting GitHub',()=>{
  for(const override of [{0:'release'},{1:'merge'},{2:'other'},{5:'main'},{5:'coordination/ci'},{5:'claude/work'},{5:'codex/../bad'},{6:'0'},{8:'abcd'},{9:''}]){
    const e=mock();assert.throws(()=>e.invoke('reserve','push',override));assert.deepEqual(e.calls,[]);
  }
});
