const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

// The type check after an edit, with a stand-in compiler that reports one error for the marketer app only.
const hook=path.resolve(__dirname,'../scripts/claude/hook-typecheck.cjs');

test('an edit reports the type errors of the apps it can break and stays silent otherwise',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nc-types-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 for(const app of ['captain','marketer']){
  const bin=path.join(root,'apps',app,'node_modules/typescript/bin');fs.mkdirSync(bin,{recursive:true});
  fs.writeFileSync(path.join(bin,'tsc'),app==='marketer'?"console.log('src/a.ts(1,1): error TS2322: wrong');process.exitCode=2;":'');
 }
 fs.mkdirSync(path.join(root,'apps/customer'));
 const run=file=>{
  const result=spawnSync(process.execPath,[hook],{encoding:'utf8',env:{...process.env,CLAUDE_PROJECT_DIR:root,CLAUDE_CODE_REMOTE:''},
   input:JSON.stringify({cwd:root,tool_name:'Edit',tool_input:{file_path:path.join(root,file)}})});
  assert.equal(result.status,0,result.stderr);
  return result.stdout?JSON.parse(result.stdout).hookSpecificOutput.additionalContext:'';
 };
 assert.match(run('apps/marketer/src/a.ts'),/apps\/marketer: 1 type error.*TS2322/s);
 assert.match(run('packages/naturecare-ui/src/b.tsx'),/apps\/marketer: 1 type error.*apps\/customer: types not checked/s);
 for(const file of ['apps/captain/src/a.ts','apps/marketer/app.json','console-app.js'])assert.equal(run(file),'',file);
});
