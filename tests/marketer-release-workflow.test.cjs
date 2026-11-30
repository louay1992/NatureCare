const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

// Execute the actual pre-signing shell step against API fixtures, including the
// observed stale server-side index. No signing key or network access is used.
const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/marketer-release.yml'),'utf8');
const block=workflow.split('      - name: Identify a successful main build with successful Android installation checks\n')[1]
  .split('      - name: Retrieve the tested candidate\n')[0];
const shell=block.split('        run: |\n')[1].split('\n').map(l=>l.replace(/^          /,'')).join('\n');
const commit='a'.repeat(40);
const valid={id:42,path:'.github/workflows/marketer-android-install.yml',head_branch:'main',status:'completed',
  conclusion:'success',display_title:'Check connected marketer APK from build 100'};
function runStep(runs,build={head_branch:'main',conclusion:'success',path:'.github/workflows/marketer-apk.yml',head_sha:commit}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-release-lookup-'));
  try {
    fs.writeFileSync(path.join(dir,'api.json'),JSON.stringify({build,runs}));
    fs.writeFileSync(path.join(dir,'gh'),`#!/usr/bin/env node
const fs=require('node:fs');
const f=JSON.parse(fs.readFileSync(process.env.FIXTURE,'utf8'));
const url=process.argv[3]||'';
if(url.endsWith('/actions/runs/100')) console.log(JSON.stringify(f.build));
else if(url.includes('/actions/workflows/marketer-android-install.yml/runs')) {
  // Like the observed API, the filtered index omits the newest successful run.
  console.log(JSON.stringify({workflow_runs:/[?&](branch|status)=/.test(url)?[]:f.runs}));
} else process.exit(9);
`,{mode:0o700});
    const output=path.join(dir,'output');
    const result=spawnSync('bash',['-c',shell],{encoding:'utf8',env:{...process.env,PATH:dir+path.delimiter+process.env.PATH,
      FIXTURE:path.join(dir,'api.json'),BUILD_RUN:'100',GITHUB_REPOSITORY:'owner/repo',GITHUB_OUTPUT:output}});
    return {...result,output:fs.existsSync(output)?fs.readFileSync(output,'utf8'):''};
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
test('signing finds the successful installation despite a stale branch/status index',()=>{
  const result=runStep([
    {...valid,id:1,conclusion:'failure'}, {...valid,id:2,head_branch:'other'},
    {...valid,id:3,status:'in_progress'}, {...valid,id:4,path:'.github/workflows/other.yml'},
    {...valid,id:5,display_title:'Check connected marketer APK from build 99'}, valid
  ]);
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.output,`commit=${commit}\ninstall_run=42\n`);
});
test('signing refuses installation records that are failed, pending or from another source',()=>{
  for(const invalid of [{...valid,conclusion:'failure'},{...valid,status:'in_progress'},
    {...valid,head_branch:'other'},{...valid,path:'.github/workflows/other.yml'},
    {...valid,display_title:'Check connected marketer APK from build 99'}]) {
    const result=runStep([invalid]);
    assert.notEqual(result.status,0);
    assert.equal(result.output,'');
  }
});
test('signing still refuses a build that is not a successful main candidate',()=>{
  for(const build of [{head_branch:'other',conclusion:'success',path:'.github/workflows/marketer-apk.yml',head_sha:commit},
    {head_branch:'main',conclusion:'failure',path:'.github/workflows/marketer-apk.yml',head_sha:commit}]) {
    const result=runStep([valid],build);
    assert.notEqual(result.status,0);
    assert.equal(result.output,'');
  }
});
