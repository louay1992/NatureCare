// The time limit the console gives its requests reaches them on the page as it is served: diagnostics-bootstrap.js, loaded
// first, puts its own measuring around every client's requests, and used to do so around the browser's own fetch, in place
// of the one the page had passed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../diagnostics-bootstrap.js'),'utf8');

function page(browserFetch,reporter){
 let options;
 const location=new URL('https://office.example/console.html');
 const context={URL,location,fetch:browserFetch,addEventListener(){},
  document:{querySelector:()=>null},localStorage:{getItem:()=>null,setItem(){}},
  DELIVERY_CONFIG:{supabaseUrl:'https://project.supabase.co',supabaseAnonKey:'anon'},
  supabase:{createClient:(_url,_key,given)=>{options=given;return {auth:{onAuthStateChange(){},getSession:async()=>({data:{session:null}})}};}}};
 if(reporter)context.core=Promise.resolve({createReporter:()=>reporter});
 vm.runInNewContext(reporter?source.replace("import('./diagnostics-core.js')",'core'):source,context,{importModuleDynamically:async()=>{throw Error('no reporter in this test');}});
 return {client:given=>{context.supabase.createClient('https://project.supabase.co','anon',given);return options.global.fetch;}};
}
const read='https://project.supabase.co/rest/v1/rpc/any';

test('a request goes through the fetch the page gave its client, so the time limit ends it',async()=>{
 const {limitedFetch}=await import('../packages/naturecare-ui/src/limited-fetch.js');
 const hangs=(_url,init)=>new Promise((_done,fail)=>{const over=setTimeout(()=>fail(Error('never limited')),400);
  init?.signal?.addEventListener('abort',()=>{clearTimeout(over);fail(new DOMException('Aborted','AbortError'));});});
 const send=page(hangs).client({global:{fetch:limitedFetch(hangs,30)}});
 await assert.rejects(send(read),{message:'Network request failed'});
});

test('a page that gives none keeps the browser’s own, and each client its own',async()=>{
 const said=[];
 const {client}=page(async()=>{said.push('browser');return new Response('{}');});
 const limited=client({global:{fetch:async()=>{said.push('page');return new Response('{}');}}}),plain=client({auth:{}});
 await limited(read);await plain(read);await limited('https://elsewhere.example/file');
 assert.deepEqual(said,['page','browser','page']);
});

test('the reporter hears a failed request as the browser gave it, not in the words the person reads',async()=>{
 const {arabicFetch}=await import('../console-feedback.js');
 const heard=[],fails=async()=>{throw new TypeError('Failed to fetch');};
 const reporter={capture:(error,details)=>heard.push([error.name,details.category]),context(){},identify(){}};
 const send=page(fails,reporter).client({global:{fetch:arabicFetch(fails)}});
 await new Promise(setImmediate);
 await assert.rejects(send(read),/تحقق من الشبكة/);
 assert.deepEqual(heard,[['TypeError','api_failure']]);
});
