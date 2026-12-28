// The first visit loads the shell and the home page; a section brings its own files (console-parts.js).
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),{test}=require('node:test'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const loads=(file,shape)=>[...read(file).matchAll(shape)].map(m=>path.posix.join(path.posix.dirname(file),m[1]));
const FROM=/^\s*(?:import|export)\b[^;'"]*?from\s*['"](\.[^'"]+)['"]|^\s*import\s*['"](\.[^'"]+)['"]/gm;
function closure(...start){const files=new Set(start);for(const file of files)for(const next of loads(file,FROM))files.add(next);return files;}
const source=()=>read('console-parts.js');
/** {name: {files, styles, needs}} as the table of the file names them. */
function parts(){
 const text=source(),named=Object.fromEntries([...text.matchAll(/^const (\w+)=\(\)=>import\('\.\/([^']+)'\)/gm)].map(m=>[m[1],m[2]]));
 const table=text.slice(text.indexOf('const PARTS={'),text.indexOf('\n};',text.indexOf('const PARTS={')));
 return Object.fromEntries([...table.matchAll(/^ '?([\w-]+)'?:\{([\s\S]*?)\},?$/gm)].map(([,name,body])=>{
  const list=key=>(body.match(new RegExp(key+':\\[([\\s\\S]*?)\\](?=,\\w+:|$)'))||[,''])[1];
  return [name,{files:[...[...list('files').matchAll(/import\('\.\/([^']+)'\)/g)].map(m=>m[1]),...(list('files').replace(/\(\)=>import\([^)]*\)/g,'').match(/\w+/g)||[]).map(n=>named[n]||assert.fail('no loader '+n))],
   styles:list('styles').match(/[\w-]+\.css/g)||[],needs:list('needs').match(/[\w-]+/g)||[]}];
 }));
}
const all=(table,name)=>[...table[name].files,...table[name].needs.flatMap(n=>all(table,n))];

test('the first visit leaves out every file of a section, and stays within its size',()=>{
 const first=closure('console-app.js'),table=parts(),late=new Set(Object.values(table).flatMap(p=>p.files));
 assert.ok(Object.keys(table).length>30);
 assert.deepEqual([...late].filter(file=>first.has(file)),[]);
 const kb=files=>[...files].reduce((sum,file)=>sum+zlib.brotliCompressSync(read(file),{params:{[zlib.constants.BROTLI_PARAM_QUALITY]:5}}).length,0)/1000;
 // 360 kB when it was split, from about 1,060 with every section in it.
 // 386 kB with the line of the evening on the home page and what it counts.
 // 392 kB with the marks of a captain's cash in the list of pickups; the window that assigns one comes with the forms.
 // And 398 kB with the line of the pass over what waits.
 assert.ok(kb(first)<403,'scripts of the first visit: '+Math.round(kb(first))+' kB');
 const styles=[...read('console.html').matchAll(/<link rel="stylesheet" href="\/?([^"]+\.css)"/g)].map(m=>m[1]);
 assert.ok(kb(styles)<200,'styles of the first visit: '+Math.round(kb(styles))+' kB');
});

test('a part names every file it loads, so they are asked for together',()=>{
 const first=closure('console-app.js'),table=parts();
 for(const name of Object.keys(table)){
  const own=new Set(all(table,name));
  assert.deepEqual([...closure(...own)].filter(file=>!own.has(file)&&!first.has(file)),[],name);
 }
});

test('each style of a part keeps its place in the page and waits there',()=>{
 const waiting=[...read('console.html').matchAll(/<link rel="part-styles" href="\/?([^"]+\.css)"/g)].map(m=>m[1]).sort();
 assert.deepEqual(waiting,[...new Set(Object.values(parts()).flatMap(p=>p.styles))].sort());
});

// Before the test that brings every part: after it no section is on its way.
test('a section whose files are on their way says so under its own name',async()=>{
 const {renderPage}=await import('../console-views.js?waiting'),{blankData}=await import('../console-model.js');
 const html=renderPage({data:blankData(),route:'orders',loaded:true,filters:{},query:''});
 assert.equal((await import('../console-parts.js')).have('orders'),false);
 assert.match(html,/data-part-wait="orders"/);assert.match(html,/<h1[^>]*>الطلبات<\/h1>/);assert.match(html,/role="status"/);
});

test('every section names a part that is there, and every part fills what is taken from it',async()=>{
 const m=await import('../console-parts.js'),{ROUTES}=await import('../console-model.js'),table=parts();
 for(const route of [...ROUTES.map(r=>r[0]),'tsa','telecom','downloads','nature-ai','intros','backups'])assert.ok(!m.partOf(route)||table[m.partOf(route)],route);
 assert.equal(m.partOf('home'),'');assert.equal(m.have(''),true);assert.equal(m.have('orders'),false);
 await m.bringAll();
 assert.deepEqual(Object.keys(m).filter(name=>m[name]===undefined),[]);
 for(const name of Object.keys(table))assert.equal(m.have(name),true,name);
});

test('before its files come a controller has nothing open and nothing unsaved, then does what it was asked',async()=>{
 const m=await import('../console-parts.js?later'),made=[];
 const work=m.later('speed',()=>(made.push(1),{load:x=>'read '+x,dirty:()=>true}),{summary:()=>7});
 assert.equal(work.dirty(),false);assert.equal(work.listFilters,null);assert.deepEqual(work.actions,[]);assert.equal(work.summary(),7);
 work.reset();assert.deepEqual(made,[]);
 assert.equal(await work.load('a'),'read a');
 assert.deepEqual(made,[1]);assert.equal(work.dirty(),true);assert.equal(work.load('b'),'read b');assert.equal(work.summary(),7);
});
