/* The preview's server, in a worker of the page: PostgreSQL with the real migrations and made-up people. */
import {PGlite} from './pglite/index.js';
import {createBackend} from './backend.js';
const tell=(kind,more)=>postMessage({kind,...more});
let backend;const early=[];
async function load(name,progress){
 const r=await fetch(name);if(!r.ok)throw Error(name+' '+r.status);
 const reader=r.body.getReader(),parts=[];
 for(;;){const {done,value}=await reader.read();if(done)break;parts.push(value);progress(value.length);}
 return new Blob(parts);
}
async function boot(){
 const world=await (await fetch('world.json')).json();let got=0;
 const progress=n=>{got+=n;tell('progress',{share:Math.min(1,got/world.bytes)});};
 const [engine,init,support,sql]=await Promise.all(['engine.wasm','init.wasm','support.json','database.txt'].map(n=>load(n,progress)));
 tell('starting');
 const compile=async b=>WebAssembly.compile(await b.arrayBuffer());
 const fsBundle=new Blob([Uint8Array.from(atob(JSON.parse(await support.text())[0]),c=>c.charCodeAt(0))]);
 const db=await PGlite.create({pgliteWasmModule:await compile(engine),initdbWasmModule:await compile(init),fsBundle});
 await db.exec(await sql.text());
 backend=createBackend({db,...world,media:new URL('media/',location.href).href});
 tell('ready');for(const go of early.splice(0))go();
}
const answer=async(port,m)=>{const r=await backend.handle(m);port.postMessage({id:m.id,...r});};
onmessage=({data,ports})=>{
 if(data.kind==='line'){const port=ports[0];port.onmessage=({data:m})=>{if(backend)void answer(port,m);else early.push(()=>void answer(port,m));};return;}
 if(data.kind==='act')void backend.handle({method:'POST',url:'http://127.0.0.1:54321/__preview/'+data.name,body:JSON.stringify(data.body||{})}).then(r=>tell('acted',{id:data.id,status:r.status,result:JSON.parse(r.body)}));
};
boot().catch(e=>tell('failed',{message:String(e?.message||e)}));
