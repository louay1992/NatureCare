/* The preview's server, in a worker of the page: PostgreSQL with the real migrations and made-up people. */
import {PGlite} from './pglite/index.js';
import {createBackend} from './backend.js';
const tell=(kind,more)=>postMessage({kind,...more});
let backend;const early=[];
async function bytes(name,unpack,progress){
 const r=await fetch(name);if(!r.ok)throw Error(name+' '+r.status);
 const reader=r.body.getReader(),parts=[];
 for(;;){const {done,value}=await reader.read();if(done)break;parts.push(value);progress(value.length);}
 const blob=new Blob(parts);return unpack?new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob():blob;
}
async function boot(){
 const world=await (await fetch('world.json')).json();let got=0;
 const progress=n=>{got+=n;tell('progress',{share:Math.min(1,got/world.bytes)});};
 const [wasm,initdb,files,data]=await Promise.all([['engine.bin',1],['init.bin',1],['files.bin',1],['data.bin',1]].map(([n,z])=>bytes(n,z,progress)));
 tell('starting');
 const compile=async b=>WebAssembly.compile(await b.arrayBuffer());
 const db=await PGlite.create({pgliteWasmModule:await compile(wasm),initdbWasmModule:await compile(initdb),fsBundle:files,loadDataDir:data});
 backend=createBackend({db,...world,media:new URL('media/',location.href).href});
 tell('ready');for(const go of early.splice(0))go();
}
const answer=async(port,m)=>{const r=await backend.handle(m);port.postMessage({id:m.id,...r});};
onmessage=({data,ports})=>{
 if(data.kind==='line'){const port=ports[0];port.onmessage=({data:m})=>{if(backend)void answer(port,m);else early.push(()=>void answer(port,m));};return;}
 if(data.kind==='act')void backend.handle({method:'POST',url:'http://127.0.0.1:54321/__preview/'+data.name,body:JSON.stringify(data.body||{})}).then(r=>tell('acted',{id:data.id,status:r.status,result:JSON.parse(r.body)}));
};
boot().catch(e=>tell('failed',{message:String(e?.message||e)}));
