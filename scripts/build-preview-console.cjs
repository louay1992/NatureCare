// Builds the admin console for the PREVIEW backend only, ready for its own Netlify site (naturecare-preview-console).
// The production site, its configuration and its headers are untouched. Output: artifacts/preview-console.
// Usage: node scripts/build-preview-console.cjs
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {loadPreview,PREVIEW_REF}=require('./shared-preview-config.cjs');
const ORIGIN='https://naturecare-preview-console.netlify.app';
const root=path.resolve(__dirname,'..');
const output=path.join(root,'artifacts/preview-console');
const config={...loadPreview(),appOrigin:ORIGIN,adminAi:process.env.NATURECARE_ADMIN_AI_ENABLED==='1'};
execFileSync(process.execPath,[path.join(__dirname,'build-web.cjs')],{cwd:root,stdio:'inherit'});
fs.rmSync(output,{recursive:true,force:true});
fs.mkdirSync(output,{recursive:true});
const dist=path.join(root,'dist');
// Only what the console loads: no captain or owner pages, no APK feed.
const sharedModules=new Set(['marketer-app-links.js','catalogue-cover.js','catalogue-planning.js','live-core.js','captain-live.js']);
const keep=name=>sharedModules.has(name)||/^(console|vendor|icons|\.well-known)/.test(name)||/^(manifest-console\.json|app-config|account-setup|auth-session|owner-mfa\.js$|diagnostics-|diagnostics\.html|mobile-number|syrian-mobile|staff-|subscription-|admin-subscription|app-refresh|notification-center|push-|native-push|offline-data|mobile)/.test(name);
for(const name of fs.readdirSync(dist))if(keep(name))fs.cpSync(path.join(dist,name),path.join(output,name),{recursive:true});
// Copy only the web assets used by the two lazy-loaded design panels.
for(const dir of ['ambience','studio']){
  const subdir=path.join('packages','naturecare-ui','src',dir);
  fs.cpSync(path.join(dist,subdir),path.join(output,subdir),{recursive:true});
}
// Shared, non-blocking timing for authenticated console operations.
fs.cpSync(path.join(dist,'packages/naturecare-ui/src/app-timing.js'),path.join(output,'packages/naturecare-ui/src/app-timing.js'));
// The time limit of the console's requests, shared with the apps.
fs.cpSync(path.join(dist,'packages/naturecare-ui/src/limited-fetch.js'),path.join(output,'packages/naturecare-ui/src/limited-fetch.js'));
fs.writeFileSync(path.join(output,'app-config.js'),'var DELIVERY_CONFIG = Object.freeze('+JSON.stringify(config)+');\n');
const banner='<meta name="robots" content="noindex,nofollow"><style>body{border-top:6px solid #b7791f}body::before{content:"معاينة · بيانات اختبار فقط";position:fixed;z-index:9999;top:6px;inset-inline-start:12px;background:#b7791f;color:#fff;font:600 12px/1.8 system-ui;padding:0 10px;border-radius:0 0 8px 8px;pointer-events:none}</style></head>';
const page=fs.readFileSync(path.join(output,'console.html'),'utf8').replace('<title>NatureCare · مركز الإدارة</title>','<title>NatureCare · معاينة الإدارة</title>').replace('</head>',banner);
for (const [, asset] of page.matchAll(/<script\b[^>]*\bsrc="\/([^"]+)"/g)) {
  if (!fs.existsSync(path.join(output, asset))) throw Error('Missing console preview script: ' + asset);
}
// A missing import prevents console-app from ever completing the session check.
// Validate both direct and lazy relative module references in the final preview.
for(const name of fs.readdirSync(output,{recursive:true}).filter(name=>name.endsWith('.js'))){
  const source=fs.readFileSync(path.join(output,name),'utf8');
  for(const [,spec] of source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\bnew URL\(\s*)['"](\.{1,2}\/[^'"]+\.js)['"]/g)){
    const file=path.resolve(output,path.dirname(name),spec);
    if(!file.startsWith(output+path.sep)||!fs.existsSync(file))throw Error('Missing preview import in '+name+': '+spec);
  }
}
fs.writeFileSync(path.join(output,'console.html'),page);
fs.writeFileSync(path.join(output,'index.html'),page);
// The home-screen app of the preview must not pass for the real console once installed.
const manifest=path.join(output,'manifest-console.json');
fs.writeFileSync(manifest,JSON.stringify({...JSON.parse(fs.readFileSync(manifest,'utf8')),id:'/console-preview',name:'NatureCare · معاينة الإدارة',short_name:'معاينة NC'},null,1)+'\n');
const app=path.join(output,'console-app.js');
fs.writeFileSync(app,fs.readFileSync(app,'utf8').replaceAll('مركز الإدارة','معاينة الإدارة'));
const backend=`https://${PREVIEW_REF}.supabase.co`;
fs.writeFileSync(path.join(output,'_headers'),`/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  X-Robots-Tag: noindex, nofollow
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; script-src-elem 'self'; script-src-attr 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data: blob:; media-src 'self' https: blob:; font-src 'self' data:; connect-src 'self' ${backend} wss://${PREVIEW_REF}.supabase.co; manifest-src 'self'; worker-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
`);
fs.writeFileSync(path.join(output,'_redirects'),'/console /console.html 200\n/console/practice /console-training.html 200\n');
const commit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
fs.writeFileSync(path.join(output,'preview-build.json'),JSON.stringify({schema:1,sourceCommit:commit,backend,origin:ORIGIN},null,1)+'\n');
// The preview console must never carry the production backend.
for(const name of fs.readdirSync(output,{recursive:true}))if(/\.(js|html)$/.test(name)&&fs.readFileSync(path.join(output,name),'utf8').includes('kppfaheorfkpifihjcpw'))throw Error('Production backend found in '+name);
console.log('Preview console prepared in artifacts/preview-console for',backend);
