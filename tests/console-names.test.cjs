// A console module that calls a shared helper it never imported parses, builds and opens; the press that reaches the call
// then does nothing at all. No bundler or type checker stands in the way, so this test reads the modules for it.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const SHARED=['console-format.js','console-model.js','console-views.js','console-errors.js','console-feedback.js','console-ui.js','console-shell.js','console-presentation.js','console-forms.js'];
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const imported=source=>new Set([...source.matchAll(/^\s*(?:import|export)\s*\{([^}]*)\}\s*from\b/gm)].flatMap(m=>m[1].split(',')).map(x=>x.trim().split(/\s+as\s+/).at(-1)));
const exported=file=>[...read(file).matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|class)\s+([\w$]+)/gm)].map(m=>m[1]);
const bare=source=>source.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm,'');

test('a console module imports every shared helper that it calls',()=>{
 const names=new Set(SHARED.flatMap(exported)),wrong=[];
 assert.ok(names.has('lookup')&&names.has('arabicFailure')&&names.size>60);
 for(const file of fs.readdirSync(root).filter(f=>/^console[\w-]*\.js$/.test(f))){
  const source=bare(read(file)),has=imported(source);
  for(const name of names){
   if(has.has(name)||!new RegExp(`(?<![.\\w$'"\`-])${name}\\(`).test(source))continue;
   // Its own function of the same name, a method so named, or a parameter it was handed.
   if(new RegExp(`(?:function\\*?|const|let|class)\\s+${name}\\b|[,{(]\\s*${name}\\s*[=,})]|(?<![.\\w$])${name}\\([^()]*\\)\\s*\\{`).test(source))continue;
   wrong.push(`${file}: ${name}`);
  }
 }
 assert.deepEqual(wrong,[]);
});
