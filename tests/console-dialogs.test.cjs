// The console asks in its own window (console-feedback.js ask), never in the browser's: that one is not in the console's
// words or direction, cannot check a field or keep what was typed, and freezes the page while it stands.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');

/** Every module the console loads, now or on a press, and every console*.js beside them. */
function consoleFiles(){
 const found=new Set(),open=['console-app.js',...fs.readdirSync(root).filter(f=>/^console[\w-]*\.js$/.test(f))];
 while(open.length){
  const file=open.pop();if(found.has(file))continue;found.add(file);
  for(const [,name] of read(file).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]\.\/([\w./-]+\.js)['"]/g))open.push(name);
 }
 return [...found].sort();
}
/** The lines of a source that call the browser's own windows: through window, or by a name nothing around the call declares. */
function nativeWindows(source){
 const text=source.replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm,all=>all.replace(/[^\n]/g,' ')),found=[];
 const line=at=>text.slice(0,at).split('\n').length;
 for(const m of text.matchAll(/\b(?:window|globalThis|self)\s*(?:\?\.|\.)\s*(?:confirm|prompt|alert)\b/g))found.push([line(m.index),m[0]]);
 // Every block keeps its own words, with the parameters in front of it; a call no block or file around it declares is
 // the browser's.
 const block=(words='')=>({words,calls:[]});
 const declares=(words,name)=>new RegExp(`\\b(?:function|const|let|var)\\s+${name}\\b|\\b(?:const|let|var)\\b[^;]*[,{:]\\s*${name}\\s*[=,}]|^\\((?:[^)]*[{,(:]\\s*)?${name}\\s*[=,})]|\\bimport\\b[^;]*\\b${name}\\s*[,}]`).test(words);
 const stack=[block()];
 for(const m of text.matchAll(/\\.|[{}]|(?<![\w$.])(?:confirm|prompt|alert)(?=\s*\()|[^\\{}]/g)){
  const top=stack.at(-1),[word]=m;
  if(word==='{'){
   const head=/\)\s*(?:=>\s*)?$/.exec(top.words);let from=-1;
   if(head)for(let i=head.index,open=0;i>=0;i--){if(top.words[i]===')')open++;else if(top.words[i]==='('&&!--open){from=i;break;}}
   stack.push(block(from<0?'':top.words.slice(from)));stack.at(-1).body=stack.at(-1).words.length;
   if(from>=0)top.words=top.words.slice(0,from);
  }else if(word==='}'&&stack.length>1){
   const done=stack.pop(),up=stack.at(-1),body=done.words.slice(done.body);
   up.calls.push(...done.calls.filter(c=>!declares(done.words,c[2])));
   up.words+=body.includes(';')?'{}':done.words.slice(0,done.body)+'{'+body+'}';
  }else{
   if(word.length>1&&word[0]!=='\\'&&!/\bfunction\s+$/.test(top.words.slice(-20)))top.calls.push([line(m.index),word+'(',word]);
   top.words+=word;
  }
 }
 while(stack.length>1){const done=stack.pop();stack.at(-1).calls.push(...done.calls.filter(c=>!declares(done.words,c[2])));}
 return [...found,...stack[0].calls.filter(c=>!declares(stack[0].words,c[2]))].sort((x,y)=>x[0]-y[0]).map(([at,what])=>at+': '+what);
}

test('the scan tells the browser’s windows from the console’s own functions of the same name',()=>{
 for(const native of ["if(!confirm('x'))return;","window.confirm('x')","const a=prompt('x')?.trim();","const ask=window.confirm;","globalThis.alert(1)","open({confirm:confirmAction});if(confirm('x'))go();","function f({confirm,live}){return prompt('x');}","function f(){const a=1,confirm=2;return confirm;}\nfunction g(){return confirm('x');}","function f({confirm}){confirm('a');}\nfunction g(){confirm('b');}","if(ctx.confirm&&window.confirm('x'))go();"])
  assert.equal(nativeWindows(native).length,1,native);
 for(const own of ["function f({confirm,live}){return confirm('x');}","async function confirm(fd){}\nconfirm(1);","ctx.confirm('x')","const {ask:confirm}=ctx;confirm('x')","open({confirm:confirmAction})","promptAction({})","function f(confirm){return confirm('x');}","function f({live,confirm=null}={}){on(()=>{if(live)confirm('x');});}","// it calls confirm()\nlet a;","function f(){go(()=>confirm('x'));function confirm(a){}}"])
  assert.deepEqual(nativeWindows(own),[],own);
});

test('no file of the console opens a window of the browser',()=>{
 const files=consoleFiles();assert.ok(files.length>80,files.length+' files');
 const found=files.flatMap(file=>nativeWindows(read(file)).map(line=>file+':'+line));
 assert.deepEqual(found,[],'use ask, confirmAction or promptAction (console-feedback.js)');
});
