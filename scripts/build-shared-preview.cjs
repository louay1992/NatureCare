const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {loadPreview}=require('./shared-preview-config.cjs');
const root=path.resolve(__dirname,'..');
const output=path.join(root,'artifacts/shared-preview-web');
const config=loadPreview();
execFileSync(process.execPath,[path.join(__dirname,'build-web.cjs')],{cwd:root,stdio:'inherit'});
execFileSync(process.execPath,[path.join(root,'apps/captain/node_modules/expo/bin/cli'),'export','--platform','web','--output-dir','dist/shared-preview'],{cwd:path.join(root,'apps/captain'),env:{...process.env,NATURECARE_SHARED_PREVIEW:'1',EXPO_PUBLIC_SOURCE_COMMIT:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()},stdio:'inherit'});
execFileSync(process.execPath,[path.join(root,'apps/marketer/node_modules/expo/bin/cli'),'export','--platform','web','--output-dir','out/shared-preview'],{cwd:path.join(root,'apps/marketer'),env:{...process.env,NATURECARE_SHARED_PREVIEW:'1',EXPO_PUBLIC_MARKETER_PREVIEW:'1',EXPO_PUBLIC_SUPABASE_URL:config.supabaseUrl,EXPO_PUBLIC_SUPABASE_KEY:config.supabaseAnonKey,EXPO_PUBLIC_SOURCE_COMMIT:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim()},stdio:'inherit'});
fs.rmSync(output,{recursive:true,force:true});
fs.cpSync(path.join(root,'dist'),output,{recursive:true});
fs.writeFileSync(path.join(output,'app-config.js'),'var DELIVERY_CONFIG = Object.freeze('+JSON.stringify(config)+');\n');
fs.mkdirSync(path.join(output,'console'),{recursive:true});
const consolePage=fs.readFileSync(path.join(output,'console.html'),'utf8').replace('<title>NatureCare · مركز الإدارة</title>','<title>NatureCare · معاينة الإدارة</title>').replace('</head>','<style>body{border-top:5px solid #b99a58}.sidebar .brand small{color:#8b6522}</style></head>');
fs.writeFileSync(path.join(output,'console/index.html'),consolePage);
fs.writeFileSync(path.join(output,'console.html'),consolePage);
const app=path.join(output,'console-app.js');
fs.writeFileSync(app,fs.readFileSync(app,'utf8').replaceAll('مركز الإدارة','معاينة الإدارة').replace('دخول حساب تجريبي','فتح حسابات المعاينة').replace('href="/console/practice"','href="/"'));
fs.cpSync(path.join(root,'apps/captain/dist/shared-preview'),path.join(output,'captain'),{recursive:true});
const captainIndex=fs.readFileSync(path.join(output,'captain/index.html'),'utf8').replace('<html lang="en">','<html lang="ar" dir="rtl">').replace('<title>كابتن NatureCare</title>','<meta name="robots" content="noindex,nofollow"><title>NatureCare · معاينة الكابتن</title>');
fs.writeFileSync(path.join(output,'captain/index.html'),captainIndex);
// Each Router entry gets a real static document, including direct links and reloads.
for(const file of fs.readdirSync(path.join(root,'apps/captain/src/app'))){
 if(!file.endsWith('.tsx')||file.startsWith('_')||file==='index.tsx')continue;
 fs.writeFileSync(path.join(output,'captain',file.replace('.tsx','.html')),captainIndex);
}
fs.writeFileSync(path.join(output,'captain.html'),'<!doctype html><html lang="ar"><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=/captain/"><title>كابتن المعاينة</title><a href="/captain/">افتح الكابتن</a></html>');
// dist/marketer is the production marketer web (production backend) when it was built in this tree: never in a preview.
fs.rmSync(path.join(output,'marketer'),{recursive:true,force:true});
fs.cpSync(path.join(root,'apps/marketer/out/shared-preview'),path.join(output,'marketer'),{recursive:true});
for(const name of ['index.html','preview.css'])fs.copyFileSync(path.join(root,'preview',name),path.join(output,name));
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
fs.writeFileSync(path.join(output,'preview-build.json'),JSON.stringify({schema:2,sourceCommit:commit,backend:config.supabaseUrl,origin:config.appOrigin,captainVersion:require('../apps/captain/preview-project.json').version,marketerVersion:require('../apps/marketer/app.json').expo.version,environment:'preview',features:['personal_wallet_orders','partial_returns','captain_peer_cash','captain_peer_stock','peer_collaboration','private_proofs','marketer_design_review'],nativePublication:'pending protected publishing prerequisites'},null,2)+'\n');
console.log('Shared preview prepared in artifacts/shared-preview-web');
