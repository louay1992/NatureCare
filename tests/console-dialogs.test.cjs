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

test('the button that only closes is «رجوع»: none says «إلغاء» alone, which beside «إلغاء الطلب» reads as the action',()=>{
 // A name in a list of what happened (cancelled:'إلغاء') is not a button.
 const alone=/(?<!\bcancel(?:led)?:\s*)['"`>]\s*إلغاء\s*['"`<]/;
 for(const button of ["button('إلغاء','close','','secondary')",'<button type="button" data-action="close">إلغاء</button>','(label, cancel = "إلغاء") =>'])assert.match(button,alone);
 for(const fine of ["cancel:'إلغاء'","button('إلغاء الطلب','order-cancel')","button('إلغاء التحديد','clear')"])assert.doesNotMatch(fine,alone);
 const found=[...consoleFiles(),'console.html','owner-invitations.js'].flatMap(file=>read(file).split('\n').flatMap((line,i)=>alone.test(line)?[file+':'+(i+1)]:[]));
 assert.deepEqual(found,[],'«رجوع» for a button that closes, and the whole name («إلغاء الدعوة») for one that cancels something');
});

test('what cannot be taken back is in the danger style, and its button names it',async()=>{
 const [exchange,transfers,forms]=await Promise.all(['exchange-views','transfers','forms'].map(name=>import('../console-'+name+'.js')));
 const submit=html=>html.match(/<button[^>]*type="submit"[^>]*>[\s\S]*?<\/button>|<button class="[^"]*" type="submit">[\s\S]*?<\/button>/)[0];
 const x={id:'e1',request_no:7,product_name:'كريم الورد',reason:'defect',qty:1,shipping:false,status:'review',solution:'same'},options={captains:[],warehouses:[]};
 for(const [action,label] of [['reject','رفض الطلب'],['fail','تسجيل التعذّر']]){const html=submit(exchange.decision(action,x,options));assert.match(html,/button danger/,action);assert.ok(html.includes(label));}
 assert.match(submit(exchange.decision('contact',x,options)),/button primary/);
 const transfer={id:'t1',transfer_no:3,revision:1,status:'draft',items:[],events:[],source_name:'أ',destination_name:'ب'},details=transfers.transferDetails(transfer);
 assert.match(details,/class="button danger" data-transfer-operation="cancel"/);assert.match(details,/class="button secondary" data-transfer-operation="edit"/);
 const cancel=submit(forms.editForm('supply-cancel','s1',{stockAttention:{requests:[{id:'s1',request_no:30}]}}));
 assert.match(cancel,/button danger/);assert.match(cancel,/إلغاء طلب التوريد/);
});

// Every button of the console that saves says so while it works (finding 9 of the December review: eight of them only
// dimmed, or did nothing). A place that locks a pressed button writes what it is doing on it: with `withBusy` or
// `working` (console-feedback.js), or with its own «جارٍ …».
// What is locked: a named button, or a group of the controls of a form.
const LOCK=/\b(?:submit|save|button|btn|b|c|control|el|x)\.disabled\s*=\s*(?:true|on\b)|querySelector\('fieldset'\)\.disabled\s*=\s*true|q\('fieldset'\)\.disabled=true|\$\("fieldset"\)\.disabled = true|\.inert\s*=\s*true/;
const SAYS=/جارٍ|لحظة…|\bworking\(|\bwithBusy\(|nc-busy-text/;
// Locked for another reason than a write: nothing is sent by the press, or something is only opened or read.
const OTHER={
 'console-app.js':/orderForm\(\)\?\.querySelector|if\(stale\)|^\s*b\.disabled=true;$/,        // a quote gone old; Express opening
 'console-feedback.js':/m\.el\.inert=true/,                                                // a message on its way out
 'console-forms.js':/deputy\.disabled/,
 'console-home-live.js':/visibility='hidden'/,                                              // a row that no longer waits
 'console-live-view.js':/done\.closes/,                                                    // a decision already taken
 'console-invest.js':/invLocked|c\?\.status === 'open'/,                                   // the second step of a form
 'console-daily-profile.js':/^\s*b\.disabled=true;$/,                                     // opens an order
 'console-launch.js':/lc==='studio'|data-inspect/,                                         // reads, and says so beside it
 'console-nature-ai.js':/if\(unresolved\)/,                                                // waits for a receipt
 'console-peer-transfers.js':/if\(button\.disabled\)return;button\.disabled=true/,          // opens an attachment
 'console-downloads-media.js':/if \(candidate\)/,                                          // a file that cannot be read
 'console-training.js':/screen\.inert=true/,                                               // the practice page, outside the console
};

// 'cf-retry' sends a decision again and 'fam-retry' stands in an editor: both write.
test('whoever may only read a section can still ask for it again when it could not be read',async()=>{
 const {isSectionWriteControl}=await import('../console-permissions.js'),writes=['cf-retry','fam-retry'];
 const again=new Set(consoleFiles().flatMap(file=>[...read(file).matchAll(/(?:'|data-action=")([a-z-]+-(?:retry|reread))['"]/g)].map(m=>m[1])));
 assert.ok(again.size>10);
 assert.deepEqual([...again].filter(a=>!writes.includes(a)&&isSectionWriteControl({dataset:{action:a}})),[]);
});

test('a button that is locked while it works says what it is doing',()=>{
 const quiet=[];
 for(const file of consoleFiles()){
  const lines=read(file).split('\n');
  lines.forEach((line,i)=>{
   if(!LOCK.test(line)||/^\s*\/\//.test(line)||OTHER[file]?.test(line))return;
   if(!SAYS.test(lines.slice(Math.max(0,i-8),i+9).join('\n')))quiet.push(file+':'+(i+1)+' '+line.trim().slice(0,110));
  });
 }
 assert.deepEqual(quiet,[]);
});
