// Every style sheet of the console is loaded on every page, so a bare class of one section also reaches a section that
// uses the same name: «حوالات شام كاش» and the team requests both had .tr-row, and the open deposit fell apart.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const sheets=[...fs.readFileSync('console.html','utf8').matchAll(/href="\/?(console[\w-]*\.css)"/g)].map(m=>m[1]);
// console-live.css adds its live marks to the Express window on purpose; console.css is the common base of all sections.
const SHARED={'ex-dialog':'console-express.css console-live.css'};
const selectors=list=>{const out=[''];let depth=0;for(const c of list){if('(['.includes(c))depth++;if(')]'.includes(c))depth--;if(c===','&&!depth)out.push('');else out[out.length-1]+=c;}return out.map(s=>s.trim());};

test('no two sections define the same class without their own scope',()=>{
 const owners=new Map();
 for(const sheet of sheets.filter(s=>s!=='console.css')){
  const css=fs.readFileSync(sheet,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
  for(const [,list] of css.matchAll(/([^{};]+)\{/g))for(const s of selectors(list)){const name=s.match(/^\.([\w-]+)$/)?.[1];if(name)owners.set(name,(owners.get(name)||new Set()).add(sheet));}
 }
 const twice=[...owners].filter(([name,in_])=>in_.size>1&&SHARED[name]!==[...in_].join(' ')).map(([name,in_])=>'.'+name+': '+[...in_].join(' and '));
 assert.deepEqual(twice,[],'put the section’s root before the class, for example :where(.tr) .tr-row');
});
