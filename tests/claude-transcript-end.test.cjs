const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');

// The hook command that reads the session's transcript, with a stand-in for Probity that tells what it was given.
const wrapper=path.resolve(__dirname,'../scripts/claude/with-transcript-end.cjs');
const MB=1024*1024;
const STAND_IN=`const fs=require('node:fs');const raw=fs.readFileSync(0,'utf8');const {transcript_path:file}=JSON.parse(raw);
 const text=fs.readFileSync(file,'utf8');
 console.log(JSON.stringify({raw,file,args:process.argv.slice(2),size:text.length,mode:fs.statSync(file).mode&0o777,first:text.slice(0,30),last:text.trimEnd().split('\\n').at(-1)}));
 console.error('its own words');process.exitCode=3;`;

function session(t,bytes){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'nc-transcript-test-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'session.jsonl'),line=JSON.stringify({event:'x'.repeat(1000)})+'\n';
 fs.writeFileSync(file,line.repeat(Math.ceil(bytes/line.length)));
 fs.appendFileSync(file,'{"event":"the last one"}\n');
 fs.writeFileSync(path.join(root,'stand-in.cjs'),STAND_IN);
 const run=(transcript=file)=>{
  const input=JSON.stringify({tool_name:'Write',transcript_path:transcript,tool_input:{content:'نص'}},null,1);
  const result=spawnSync(process.execPath,[wrapper,process.execPath,path.join(root,'stand-in.cjs'),'--agent','claude-code'],
   {encoding:'utf8',input,env:{...process.env,TMPDIR:root}});
  return {result,input,got:result.stdout?JSON.parse(result.stdout):null};
 };
 return {root,file,run};
}

test('a hook command gets a short transcript as it is, and its answer, words and exit code are passed on',t=>{
 const {run}=session(t,MB),{result,input,got}=run();
 assert.equal(got?.raw,input,result.stderr);
 assert.deepEqual(got.args,['--agent','claude-code']);
 assert.equal(result.stderr,'its own words\n');
 assert.equal(result.status,3);
});

test('a hook command gets the last whole lines of a transcript over 100 MB, in a private copy that is removed after it',t=>{
 const {root,file,run}=session(t,101*MB),{result,got}=run();
 assert.notEqual(got?.file,file,result.stderr);
 assert.ok(got.size<=32*MB&&got.size>31*MB,String(got.size));
 assert.match(got.first,/^\{"event":"x+/);
 assert.equal(got.last,'{"event":"the last one"}');
 assert.equal(got.mode,0o600);
 assert.equal(JSON.parse(got.raw).tool_input.content,'نص');
 assert.deepEqual(fs.readdirSync(root).sort(),['session.jsonl','stand-in.cjs']);
 assert.equal(result.status,3);
});

test('a long transcript that cannot be cut goes to the hook command under its own path',t=>{
 const {root,file,run}=session(t,101*MB),link=path.join(root,'link.jsonl');
 fs.symlinkSync(file,link);
 assert.equal(run(link).got?.file,link);
});
