import { normalizeDiagnostic } from './diagnostics-core.js';
import { isMarketerWebOrigin, marketerRequestOrigin } from './app-origins.ts';
// Public apps may never claim the server identity; only service-side edge wrappers report app='server'.
const PUBLIC_APPS=['marketer','captain','console','owner','staff','diagnostics'];
// The platform edge (Cloudflare) sets cf-connecting-ip and overwrites any client-sent value; x-forwarded-for's
// leftmost entry is client-controlled and is only a last resort.
export function clientAddress(headers:Headers):string{
 return headers.get('cf-connecting-ip')?.trim()||headers.get('x-real-ip')?.trim()||headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown';
}
// Keyed hash: without the server secret the stored source key cannot be reversed to an IPv4 address.
export async function sourceKey(secret:string,day:string,address:string):Promise<string>{
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(day+':'+address));
 return Array.from(new Uint8Array(mac),x=>x.toString(16).padStart(2,'0')).join('');
}
export function diagnosticsHandler(deps:{authenticate:(jwt:string)=>Promise<string|null>;ingest:(event:unknown,actor:string|null,source:string)=>Promise<{accepted?:boolean;limited?:boolean}>;sourceSecret:string}) {
 return async (req:Request):Promise<Response>=>{
  // The marketer web may report only marketer events; the other public apps keep their administrative origins.
  const origin=marketerRequestOrigin(req.headers.get('origin'));
  const headers={'content-type':'application/json','cache-control':'no-store',...(origin?{'access-control-allow-origin':origin,'vary':'Origin'}:{}),'access-control-allow-headers':'authorization, apikey, content-type','access-control-allow-methods':'POST, OPTIONS'};
  const reply=(status:number,v:unknown)=>new Response(JSON.stringify(v),{status,headers});
  if(req.headers.has('origin')&&!origin)return reply(403,{error:'ORIGIN'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{error:'METHOD'});
  if(!req.headers.get('content-type')?.includes('application/json'))return reply(415,{error:'CONTENT_TYPE'});
  let event;
  try{
   if(Number(req.headers.get('content-length'))>24000)return reply(413,{error:'SIZE'});
   // Bound chunked requests too. Never decode or log an unbounded body.
   const reader=req.body?.getReader();let total=0;const chunks:Uint8Array[]=[];
   if(reader)for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>24000){await reader.cancel();return reply(413,{error:'SIZE'});}chunks.push(value);}
   const bytes=new Uint8Array(total);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}
   event=normalizeDiagnostic(JSON.parse(new TextDecoder().decode(bytes)));
   if(!event.event_id||!event.installation||!PUBLIC_APPS.includes(event.app))return reply(400,{error:'EVENT'});
   if(isMarketerWebOrigin(origin)&&event.app!=='marketer')return reply(403,{error:'ORIGIN'});
  }catch{return reply(400,{error:'INVALID_DIAGNOSTIC'});}
  try{
   let actor=null;const jwt=req.headers.get('authorization')?.replace(/^Bearer\s+/i,'');
   if(jwt){actor=await deps.authenticate(jwt);if(!actor)return reply(401,{error:'SESSION'});}
   if(!deps.sourceSecret)throw Error('SOURCE_SECRET');
   const source=await sourceKey(deps.sourceSecret,new Date().toISOString().slice(0,10),clientAddress(req.headers));
   const result=await deps.ingest(event,actor,source);
   return reply(result.limited?429:202,result);
  }catch{return reply(503,{error:'DIAGNOSTICS_UNAVAILABLE'});}
 };
}
