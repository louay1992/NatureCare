const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');

// The migration check every pull request runs on GitHub (.github/workflows/migration-check.yml). The rules themselves are
// scripts/claude/migrations.cjs, shared with the Claude Code guard and merge-ready; these tests prove what the check does
// with them. Each one drives the script as the workflow does, in a throwaway clone.
const script=path.resolve(__dirname,'../scripts/ci/migration-check.cjs');
const migration=name=>`supabase/migrations/${name}`;

function repository(t){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'nc-migration-check-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const origin=path.join(base,'origin.git'),dir=path.join(base,'work');
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 execFileSync('git',['init','-q','--bare','-b','main',origin]);
 execFileSync('git',['init','-q','-b','main',dir]);
 git('config','user.email','test@example.test');git('config','user.name','Test');git('config','commit.gpgsign','false');
 git('remote','add','origin',origin);
 const write=(file,text)=>{const full=path.join(dir,file);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,text);};
 const commit=message=>{git('add','-A');git('commit','-q','-m',message);return git('rev-parse','HEAD');};
 write(migration('20260101000000_first.sql'),'select 1;\n');
 write(migration('20260102000000_second.sql'),'select 2;\n');
 commit('base');git('push','-q','origin','main');git('fetch','-q','origin');git('checkout','-q','-b','work');
 const run=(args,env={})=>{
  const summary=path.join(base,'summary');fs.rmSync(summary,{force:true});
  const result=spawnSync(process.execPath,[script,...args],{cwd:dir,encoding:'utf8',env:{...process.env,GITHUB_STEP_SUMMARY:summary,...env}});
  return {code:result.status,text:result.stdout+result.stderr,summary:fs.existsSync(summary)?fs.readFileSync(summary,'utf8'):''};
 };
 return {base,dir,git,write,commit,run};
}

test('a pull request passes with no migration, and with new ones numbered above the last on main',t=>{
 const repo=repository(t);
 repo.write('docs/x.md','x\n');
 assert.equal(repo.run([repo.commit('docs')]).code,0);
 repo.write(migration('20260103000000_third.sql'),'select 3;\n');repo.write(migration('20260103000100_fourth.sql'),'select 4;\n');
 const answer=repo.run([repo.commit('two migrations')]);
 assert.equal(answer.code,0,answer.text);assert.match(answer.summary,/20260102000000/);
});

test('editing, deleting or renaming a merged migration fails and names it',t=>{
 const first=migration('20260101000000_first.sql');
 for(const [change,how] of [[repo=>repo.write(first,'select 9;\n'),'edited'],[repo=>repo.git('rm','-q',first),'removed or renamed'],
  [repo=>repo.git('mv',first,migration('20260103000000_first.sql')),'removed or renamed']]){
  const repo=repository(t);change(repo);
  const answer=repo.run([repo.commit(how)]);
  assert.equal(answer.code,1,answer.text);
  assert.match(answer.text,/^::error/m);assert.ok(answer.summary.includes(`20260101000000_first.sql (${how})`),answer.summary);
 }
});

test('a number that main already uses fails',t=>{
 const repo=repository(t);
 repo.write(migration('20260102000000_twin.sql'),'select 3;\n');
 const answer=repo.run([repo.commit('twin')]);
 assert.equal(answer.code,1,answer.text);assert.match(answer.summary,/20260102000000_second\.sql already has this version/);
});

test('an impossible date fails',t=>{
 const repo=repository(t);
 repo.write(migration('20260230000000_february.sql'),'select 3;\n');
 const answer=repo.run([repo.commit('february')]);
 assert.equal(answer.code,1,answer.text);assert.match(answer.summary,/20260230000000 is not a real date/);
});

test('a name that is not a number and lowercase words fails',t=>{
 const repo=repository(t);
 repo.write(migration('20260103000000_Next-One.sql'),'select 3;\n');
 const answer=repo.run([repo.commit('name')]);
 assert.equal(answer.code,1,answer.text);assert.match(answer.summary,/20260103000000_Next-One\.sql: the name must be/);
});

test('a number between two of main fails',t=>{
 const repo=repository(t);
 repo.write(migration('20260101120000_between.sql'),'select 3;\n');
 const answer=repo.run([repo.commit('between')]);
 assert.equal(answer.code,1,answer.text);assert.match(answer.summary,/20260101120000_between\.sql: not above 20260102000000/);
});

test('one number used twice in the same pull request fails',t=>{
 const repo=repository(t);
 repo.write(migration('20260103000000_a.sql'),'select 3;\n');repo.write(migration('20260103000000_b.sql'),'select 4;\n');
 const answer=repo.run([repo.commit('twice')]);
 assert.equal(answer.code,1,answer.text);assert.match(answer.summary,/20260103000000_b\.sql: 20260103000000_a\.sql already has this version/);
});

test('main is read again at every run, so a number that main took meanwhile fails without a new push',t=>{
 const repo=repository(t);
 repo.write(migration('20260103000000_mine.sql'),'select 3;\n');
 const head=repo.commit('mine');
 assert.equal(repo.run([head]).code,0);
 // Another clone merges a later migration: this one still has the old origin/main.
 const other=path.join(repo.base,'other'),git=(...args)=>execFileSync('git',args,{cwd:other,stdio:'ignore'});
 execFileSync('git',['clone','-q',path.join(repo.base,'origin.git'),other]);
 fs.writeFileSync(path.join(other,migration('20260104000000_theirs.sql')),'select 4;\n');
 git('add','-A');git('-c','user.email=o@example.test','-c','user.name=Other','commit','-q','-m','theirs');git('push','-q','origin','HEAD:main');
 const answer=repo.run([head]);
 assert.equal(answer.code,1,answer.text);assert.match(answer.summary,/not above 20260104000000/);
});

test('what cannot be read fails with its own exit code and never passes',t=>{
 const repo=repository(t),answer=repo.run(['0'.repeat(40)]);
 assert.equal(answer.code,2,answer.text);assert.match(answer.text,/^::error.*could not be read/m);
});

test('after a merge into main, only an open pull request it made wrong has its passed check run again',t=>{
 const repo=repository(t);
 const pull=(number,file)=>{
  repo.git('checkout','-q','-B',`p${number}`,'origin/main');repo.write(file,`select ${number};\n`);
  const sha=repo.commit(file);repo.git('push','-q','origin',`HEAD:refs/pull/${number}/head`);return {number,head:{sha}};
 };
 const pulls=[pull(7,migration('20260103000000_seven.sql')),pull(8,migration('20260105000000_eight.sql')),pull(9,'docs/nine.md')];
 repo.git('checkout','-q','-B','main','origin/main');repo.write(migration('20260104000000_merged.sql'),'select 5;\n');
 repo.commit('merged');repo.git('push','-q','origin','main');
 // A stand-in for gh: it lists the pull requests, gives each head one passed run, and writes down what it is asked to run.
 const bin=path.join(repo.base,'bin'),asked=path.join(repo.base,'asked');fs.mkdirSync(bin);
 fs.writeFileSync(path.join(bin,'gh'),`#!/usr/bin/env node
const pulls=${JSON.stringify(pulls)},args=process.argv.slice(2),route=args.find(a=>a.startsWith('repos/'));
if(args.includes('POST')) require('node:fs').appendFileSync(${JSON.stringify(asked)},route+'\\n');
else if(/^repos\\/o\\/r\\/pulls\\?/.test(route)) console.log(JSON.stringify(pulls));
else { const sha=/head_sha=([0-9a-f]{40})/.exec(route)[1];
 console.log(JSON.stringify({workflow_runs:[{id:100+pulls.find(p=>p.head.sha===sha).number,status:'completed',conclusion:'success'}]})); }
`,{mode:0o755});
 const answer=repo.run(['--open'],{PATH:`${bin}${path.delimiter}${process.env.PATH}`,GITHUB_REPOSITORY:'o/r'});
 assert.equal(answer.code,0,answer.text);
 assert.deepEqual(fs.readFileSync(asked,'utf8').trim().split('\n'),['repos/o/r/actions/runs/107/rerun']);
 assert.match(answer.summary,/#7/);
});

test('the workflow runs on every pull request, with no secret, no database and read access only',()=>{
 const yml=fs.readFileSync(path.resolve(__dirname,'../.github/workflows/migration-check.yml'),'utf8').replace(/^\s*#.*$/gm,'');
 assert.match(yml,/\n  pull_request:\n  push:\n/,'no branch or paths filter on pull requests');
 assert.doesNotMatch(yml,/pull_request_target|secrets\.|supabase (?:db|link|login)|psql|SUPABASE_/i);
 assert.match(yml,/\npermissions:\n  contents: read\n/);
 const job=yml.slice(yml.indexOf('\n  migrations:\n'),yml.indexOf('\n  open-pull-requests:\n'));
 assert.doesNotMatch(job,/write|GH_TOKEN/);
});
