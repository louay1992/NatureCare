const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

// Run the actual workflow preflight against paginated API fixtures, with no network or emulator.
const workflow=fs.readFileSync(path.join(__dirname,'../.github/workflows/marketer-android-install.yml'),'utf8');
const block=workflow.split('      - name: Identify the completed build and candidate\n')[1].split('\n  install:\n')[0];
const shell=block.split('        run: |\n')[1].split('\n').map(l=>l.replace(/^          /,'')).join('\n');
const commit='a'.repeat(40);
const build={id:100,path:'.github/workflows/marketer-apk.yml',head_branch:'main',head_sha:commit,
  head_repository:{full_name:'louay1992/NatureCare'},status:'completed',conclusion:'success'};
const artifact={id:55,name:'NatureCare-Marketer-1.7.0-candidate',expired:false,size_in_bytes:100};
function runSource({event='workflow_run',builder='success',artifacts=[artifact],upstream={},fail=false}={}) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nc-install-source-'));
  try {
    fs.writeFileSync(path.join(dir,'api.json'),JSON.stringify({build:{...build,...upstream},builder,artifacts,fail}));
    fs.writeFileSync(path.join(dir,'gh'),`#!/usr/bin/env node
const f=JSON.parse(require('node:fs').readFileSync(process.env.FIXTURE,'utf8'));
if(f.fail) process.exit(1);
const url=process.argv.at(-1);
if(url.endsWith('/actions/runs/100')) console.log(JSON.stringify(f.build));
else if(url.includes('/jobs?')) console.log(JSON.stringify([{jobs:[{name:'changes',status:'completed',conclusion:'success'}]},
  {jobs:[{name:'marketer',status:'completed',conclusion:f.builder}]}]));
else if(url.includes('/artifacts?')) console.log(JSON.stringify([{artifacts:[{id:1,name:'unrelated',expired:false}]},{artifacts:f.artifacts}]));
else process.exit(9);
`,{mode:0o700});
    const output=path.join(dir,'output'),summary=path.join(dir,'summary');
    const result=spawnSync('bash',['-c',shell],{encoding:'utf8',env:{...process.env,PATH:dir+path.delimiter+process.env.PATH,
      FIXTURE:path.join(dir,'api.json'),SOURCE_RUN:'100',GITHUB_REPOSITORY:'louay1992/NatureCare',EVENT:event,
      GITHUB_OUTPUT:output,GITHUB_STEP_SUMMARY:summary}});
    return {...result,output:fs.existsSync(output)?fs.readFileSync(output,'utf8'):'',summary:fs.existsSync(summary)?fs.readFileSync(summary,'utf8'):''};
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}

test('automatic completion skips Android only when the build job was skipped and produced no candidate',()=>{
  const r=runSource({builder:'skipped',artifacts:[]});
  assert.equal(r.status,0,r.stderr);
  assert.equal(r.output,'run=false\n');
  assert.match(r.summary,/upstream build was skipped/);
  assert.notEqual(runSource({builder:'skipped',artifacts:[artifact]}).status,0);
  assert.notEqual(runSource({builder:'skipped',artifacts:[],event:'workflow_dispatch'}).status,0,'a manual candidate request must not silently skip');
});

test('a completed build yields exactly one live artifact ID and its source commit for both trigger types',()=>{
  for(const event of ['workflow_run','workflow_dispatch']) {
    const r=runSource({event});
    assert.equal(r.status,0,r.stderr);
    assert.match(r.output,/^run=true$/m);
    assert.match(r.output,/^artifact=55$/m);
    assert.ok(r.output.includes(`commit=${commit}\n`));
  }
  assert.ok(workflow.indexOf('Verify the candidate is the one that was built')<workflow.indexOf('Start Android emulator'));
  assert.ok(workflow.includes('artifact-ids: ${{ needs.source.outputs.artifact }}'));
  assert.ok(workflow.includes('BUILT_COMMIT: ${{ needs.source.outputs.commit }}'));
  assert.ok(workflow.includes('test "$(cat candidate/SOURCE_COMMIT.txt)" = "$BUILT_COMMIT"'));
});

test('missing, expired, empty or ambiguous artifacts fail for a real build',()=>{
  for(const artifacts of [[],[artifact,{...artifact,id:56}],[{...artifact,expired:true}],[{...artifact,size_in_bytes:0}]]) {
    assert.notEqual(runSource({artifacts}).status,0,JSON.stringify(artifacts));
  }
});

test('failed jobs, API errors, foreign workflows and untrusted sources fail closed',()=>{
  for(const options of [{builder:'failure'},{builder:'cancelled'},{fail:true},
    {upstream:{path:'.github/workflows/other.yml'}},{upstream:{head_branch:'unreviewed'}},
    {upstream:{head_repository:{full_name:'other/repo'}}},{upstream:{head_sha:'invalid'}},
    {upstream:{status:'in_progress'}},{upstream:{conclusion:'failure'}}]) {
    assert.notEqual(runSource(options).status,0,JSON.stringify(options));
  }
});
