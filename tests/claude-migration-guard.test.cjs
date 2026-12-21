const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');

// The Claude Code hook that keeps docs/working-rules.ar.md section 3: a migration on main never changes, and a new one
// is numbered above the last. Each test drives the hook as Claude Code does (JSON on stdin) in a throwaway repository.
const hook=path.resolve(__dirname,'../scripts/claude/hook-guard.cjs');

function repository(t){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'nc-guard-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 const origin=path.join(base,'origin.git'),dir=path.join(base,'work');
 const git=(...args)=>execFileSync('git',args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 execFileSync('git',['init','-q','--bare','-b','main',origin]);
 execFileSync('git',['init','-q','-b','main',dir]);
 git('config','user.email','test@example.test');git('config','user.name','Test');git('config','commit.gpgsign','false');
 git('remote','add','origin',origin);
 const write=(file,text)=>{const full=path.join(dir,file);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,text);};
 const commit=message=>{git('add','-A');git('commit','-q','-m',message);};
 write('supabase/migrations/20260101000000_first.sql','select 1;\n');
 write('supabase/migrations/20260102000000_second.sql','select 2;\n');
 write('docs/handoff/README.ar.md','log\n');
 commit('base');git('push','-q','origin','main');git('fetch','-q','origin');git('checkout','-q','-b','work');
 const run=(tool_name,tool_input)=>{
  const result=spawnSync(process.execPath,[hook],{cwd:dir,encoding:'utf8',
   input:JSON.stringify({hook_event_name:'PreToolUse',cwd:dir,tool_name,tool_input})});
  assert.equal(result.status,0,result.stderr);
  const output=result.stdout.trim()?JSON.parse(result.stdout).hookSpecificOutput:{};
  return {decision:output.permissionDecision??'none',text:output.permissionDecisionReason??output.additionalContext??''};
 };
 return {dir,git,write,commit,run,file:name=>path.join(dir,'supabase/migrations',name)};
}

test('editing a migration that is on main is denied',t=>{
 const repo=repository(t);
 for(const tool of ['Edit','Write']){
  const answer=repo.run(tool,{file_path:repo.file('20260101000000_first.sql')});
  assert.equal(answer.decision,'deny');assert.match(answer.text,/20260101000000_first\.sql/);
 }
});

test('a new migration needs a real time, a plain name and a number above the last one on main',t=>{
 const repo=repository(t);
 for(const name of ['next.sql','20261399000000_next.sql','20260103000000_Next-One.sql','20260101120000_between.sql','20260102000000_same.sql']){
  assert.equal(repo.run('Write',{file_path:repo.file(name)}).decision,'deny',name);
 }
 assert.deepEqual(repo.run('Write',{file_path:repo.file('20260103000000_next.sql')}),{decision:'none',text:''});
});

test('an unmerged migration stays editable and its version cannot be taken twice',t=>{
 const repo=repository(t);
 repo.write('supabase/migrations/20260103000000_mine.sql','select 3;\n');
 assert.deepEqual(repo.run('Edit',{file_path:repo.file('20260103000000_mine.sql')}),{decision:'none',text:''});
 assert.equal(repo.run('Write',{file_path:repo.file('20260103000000_other.sql')}).decision,'deny');
});

test('a commit or push that edits, removes or renames a migration of main asks the owner',t=>{
 const first='supabase/migrations/20260101000000_first.sql';
 for(const change of [repo=>repo.write(first,'changed\n'),repo=>repo.git('rm','-q',first),
  repo=>repo.git('mv',first,'supabase/migrations/20260104000000_first.sql')]){
  const repo=repository(t);change(repo);
  for(const command of ['git status && ls','git log --grep=commit','git stash push']){
   assert.equal(repo.run('Bash',{command}).decision,'none',command);
  }
  for(const command of ['git add -A && git commit -m x','git -c a.b=c push -u origin work']){
   const answer=repo.run('Bash',{command});
   assert.equal(answer.decision,'ask',command);assert.match(answer.text,/20260101000000_first\.sql/);
  }
 }
});

test('a branch behind main or merging main changes nothing, and its own number must then be above the new last one',t=>{
 const repo=repository(t);
 repo.write('docs/x.md','x\n');repo.commit('work');
 repo.git('checkout','-q','main');repo.write('supabase/migrations/20260103000000_third.sql','select 3;\n');repo.commit('third');
 repo.git('push','-q','origin','main');repo.git('checkout','-q','work');
 assert.deepEqual(repo.run('Bash',{command:'git push'}),{decision:'none',text:''});
 repo.git('merge','--no-commit','--no-ff','origin/main');
 assert.deepEqual(repo.run('Bash',{command:'git commit --no-edit'}),{decision:'none',text:''});
 repo.write('supabase/migrations/20260102120000_late.sql','select 4;\n');
 assert.equal(repo.run('Bash',{command:'git commit --no-edit'}).decision,'deny');
});

test('merging a pull request without a handoff entry is stopped once per head as a reminder',t=>{
 const repo=repository(t),merge={command:'gh api -X PUT repos/louay1992/NatureCare/pulls/7/merge -f merge_method=merge'};
 const push=file=>{repo.write(file,'x\n');repo.commit(file);repo.git('push','-q','origin','HEAD:refs/pull/7/head');};
 push('docs/x.md');
 const first=repo.run('Bash',merge);
 assert.equal(first.decision,'deny');assert.match(first.text,/docs\/handoff/);
 assert.deepEqual(repo.run('Bash',merge),{decision:'none',text:''});
 push('docs/y.md');assert.equal(repo.run('Bash',merge).decision,'deny');
 push('docs/handoff/2026-01-03-0000-claude-x.ar.md');assert.deepEqual(repo.run('Bash',merge),{decision:'none',text:''});
});

test('a merge reads the pull request itself: a bad migration is denied and an unreadable one asks',t=>{
 const repo=repository(t),tool='mcp__github__merge_pull_request',input={owner:'louay1992',repo:'NatureCare',pullNumber:8};
 repo.write('docs/handoff/2026-01-03-0000-claude-x.ar.md','x\n');
 repo.write('supabase/migrations/20260101120000_between.sql','select 3;\n');repo.commit('bad');
 repo.git('push','-q','origin','HEAD:refs/pull/8/head');repo.git('checkout','-q','main');
 assert.equal(repo.run(tool,input).decision,'deny');
 assert.equal(repo.run(tool,{...input,pullNumber:99}).decision,'ask');
 assert.equal(repo.run(tool,{...input,repo:'other'}).decision,'none');
});
