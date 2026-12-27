// Every icon the console asks for is in its sheet: a name that is missing leaves an empty gap beside the word.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');

test('every icon the console names is in its sheet of icons',()=>{
 const sheet=new Set([...fs.readFileSync(path.join(root,'console-assets/icons.svg'),'utf8').matchAll(/<symbol id="([a-z-]+)"/g)].map(m=>m[1]));
 const missing=[];
 for(const file of fs.readdirSync(root).filter(f=>/^console.*\.js$/.test(f))){
  const text=fs.readFileSync(path.join(root,file),'utf8'),names=[];
  // icon('x') and icon(a?'x':'y'), then button(label, action, value, look, 'x').
  for(const [,inside] of text.matchAll(/\bicon\(([^()]*)\)/g))for(const [,name] of inside.matchAll(/(?:^|[?:])\s*'([a-z-]+)'/g))names.push(name);
  for(const [,name] of text.matchAll(/'(?:primary|secondary|text|plain|ghost|icon-button)[a-z -]*',\s*'([a-z-]+)'\)/g))names.push(name);
  missing.push(...names.filter(name=>!sheet.has(name)).map(name=>file+': '+name));
 }
 assert.deepEqual(missing,[]);
});
