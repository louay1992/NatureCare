import { normalizeDiagnostic } from './diagnostics-core.js';
import { isMarketerWebOrigin, marketerRequestOrigin } from './app-origins.ts';
import { clientAddress } from './client-address.ts';
import { readBoundedText } from './request-body.ts';
export { clientAddress } from './client-address.ts';
// Public apps may never claim the server identity; only service-side edge wrappers report app='server'.
const CAPTAIN_WEB_ORIGIN='https://captain.nature-care.net';
const PUBLIC_APPS=['marketer','captain','console','owner','staff','diagnostics'];
// Keyed hash: without the server secret the stored source key cannot be reversed to an IPv4 address.
export async function sourceKey(secret:string,day:string,address:string):Promise<string>{
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(day+':'+address));
 return Array.from(new Uint8Array(mac),x=>x.toString(16).padStart(2,'0')).join('');
}
export function diagnosticsHandler(deps:{authenticate:(jwt:string)=>Promise<string|null>;ingest:(event:unknown,actor:string|null,source:string)=>Promise<{accepted?:boolean;limited?:boolean}>;sourceSecret:string}) {
 return async (req:Request):Promise<Response>=>{
  // The captain site can report its own web errors only. No new administrative or device origin.
  const source=req.headers.get('origin');
  const origin=source===CAPTAIN_WEB_ORIGIN?source:marketerRequestOrigin(source);
  const headers={'content-type':'application/json','cache-control':'no-store',...(origin?{'access-control-allow-origin':origin,'vary':'Origin'}:{}),'access-control-allow-headers':'authorization, apikey, content-type','access-control-allow-methods':'POST, OPTIONS'};
  const reply=(status:number,v:unknown)=>new Response(JSON.stringify(v),{status,headers});
  if(req.headers.has('origin')&&!origin)return reply(403,{error:'ORIGIN'});
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply(405,{error:'METHOD'});
  if(!req.headers.get('content-type')?.includes('application/json'))return reply(415,{error:'CONTENT_TYPE'});
  let event;
  try{
   const body=await readBoundedText(req,24000);
   if(body===null)return reply(413,{error:'SIZE'});
   event=normalizeDiagnostic(JSON.parse(body));
   if(!event.event_id||!event.installation||!PUBLIC_APPS.includes(event.app))return reply(400,{error:'EVENT'});
   if(origin===CAPTAIN_WEB_ORIGIN&&(event.app!=='captain'||event.platform!=='web'))return reply(403,{error:'ORIGIN'});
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
