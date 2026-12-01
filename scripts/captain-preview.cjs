const fs=require('node:fs');
const path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),app=path.join(root,'apps/captain');
const project=require('../apps/captain/preview-project.json');
const command=process.argv[2];
if(!['build','update','inspect'].includes(command))throw Error('Use captain-preview.cjs build|update|inspect');
require('./shared-preview-config.cjs').loadPreview();
if(project.owner!=='louaydars-team'||project.slug!=='naturecare-captain-preview'||project.projectId!=='1e881b16-eab1-4f47-953a-2445d24a176f'||project.channel!=='captain-preview')throw Error('Only the independent captain preview project is authorized');
const sha=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
if(command!=='inspect'&&execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())throw Error('Commit the exact source before building or publishing a preview');
const env={...process.env,CAPTAIN_PREVIEW:'1',CAPTAIN_QUICK_PREVIEW:'1',EXPO_NO_TELEMETRY:'1',EXPO_PUBLIC_CAPTAIN_SOURCE_COMMIT:sha,EXPO_PUBLIC_CAPTAIN_PREVIEW_REVISION:sha.slice(0,12)};
function eas(args,output){
 const r=spawnSync('npx',['--yes','eas-cli@27.11.0',...args],{cwd:app,env,encoding:'utf8',maxBuffer:64*1024*1024});
 if(r.stderr)process.stderr.write(r.stderr);
 if(r.status!==0){if(r.stdout)process.stderr.write(r.stdout);process.exit(r.status||1);}
 if(output){const dir=path.join(app,'out/quick-preview');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,output),r.stdout);fs.writeFileSync(path.join(dir,output.replace(/\.json$/,'-SOURCE_COMMIT.txt')),sha+'\n');fs.writeFileSync(path.join(dir,'SOURCE_COMMIT.txt'),sha+'\n');}
 else process.stdout.write(r.stdout);
}
if(command==='build')eas(['build','--profile','quick-preview','--platform','android','--non-interactive','--no-wait','--json'],'build.json');
else if(command==='update')eas(['update','--channel',project.channel,'--environment','preview','--platform','android','--message',(process.env.PREVIEW_MESSAGE||'Captain quick preview')+' · '+sha.slice(0,12),'--non-interactive','--json'],'update.json');
else eas(['build:inspect','--platform','android','--profile','quick-preview','--stage','archive','--output',path.join(root,'artifacts/captain-preview-archive'),'--force']);
