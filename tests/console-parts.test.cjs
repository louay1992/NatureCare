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
 assert.ok(kb(first)<385,'scripts of the first visit: '+Math.round(kb(first))+' kB');
 const styles=[...read('console.html').matchAll(/<link rel="stylesheet" href="\/?([^"]+\.css)"/g)].map(m=>m[1]);
 assert.ok(kb(styles)<200,'styles of the first visit: '+Math.round(kb(styles))+' kB');
});
