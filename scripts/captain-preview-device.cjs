// Upload only seven public acceptance files, never the app source or backend settings.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync,spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const target=JSON.parse(fs.readFileSync(path.join(root,'docs/verification/captain-preview-device-target.json'),'utf8'));
if(target.package!=='net.naturecare.delivery.captain.preview')throw Error('Preview package required');
if(execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim())throw Error('Commit exact acceptance inputs first');
const project=require('../apps/captain/preview-project.json');
let workflow=fs.readFileSync(path.join(root,'apps/captain/.eas/workflows/quick-preview-device.yml'),'utf8');
if(!workflow.includes('build_id: '+target.build_id))throw Error('Workflow must download the target build');
workflow=workflow.replace('/home/expo/workingdir/build/apps/captain/quick-preview-device-report','/home/expo/workingdir/build/quick-preview-device-report');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'naturecare-captain-device-'));
const files={
 'app.json':JSON.stringify({expo:{name:'Captain preview acceptance runner',slug:project.slug,owner:project.owner,extra:{eas:{projectId:project.projectId}}}},null,2)+'\n',
 'package.json':JSON.stringify({name:'captain-preview-device-runner',version:'1.0.0',private:true},null,2)+'\n',
 '.gitignore':'.expo/\nquick-preview-device-report/\npreview-android-user/\n',
 '.easignore':'.git/\n.expo/\nquick-preview-device-report/\npreview-android-user/\n',
 '.eas/workflows/quick-preview-device.yml':workflow,
 'docs/verification/captain-preview-device-target.json':JSON.stringify(target,null,2)+'\n',
 'tests/acceptance/captain_preview_ota_device.py':fs.readFileSync(path.join(root,'tests/acceptance/captain_preview_ota_device.py'),'utf8'),
};
for(const [name,content] of Object.entries(files)){const file=path.join(dir,name);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
const git=args=>execFileSync('git',args,{cwd:dir,stdio:'pipe'});
git(['init','-q']);git(['add','.']);git(['-c','user.name=NatureCare Preview','-c','user.email=preview@naturecare.local','commit','-qm','Pin exact captain preview APK acceptance']);
console.error('Prepared seven public acceptance files in '+dir);
if(process.argv[2]==='prepare')process.exit(0);
if(process.argv[2]!=='run')throw Error('Use captain-preview-device.cjs prepare|run');
const result=spawnSync('npx',['--yes','eas-cli@27.11.0','workflow:run','.eas/workflows/quick-preview-device.yml','--non-interactive','--no-wait','--json'],{cwd:dir,stdio:'inherit'});
if(result.error)throw result.error;
process.exit(result.status??1);
