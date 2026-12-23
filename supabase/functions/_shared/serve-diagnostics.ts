import { runtimeSettings } from "./runtime-settings.ts";
import { normalizeDiagnostic } from './diagnostics-core.js';
const installation=crypto.randomUUID();
function record(operation:string,error:unknown){
 const value=error as {name?:string;code?:string;stack?:string}|null;
 const event=normalizeDiagnostic({schema:1,event_id:crypto.randomUUID(),installation,app:'server',platform:'edge',environment:runtimeSettings(Deno.env).preview?'preview':'production',version:'1.0.0',build:1,operation,route:operation,error_type:value?.name||'ServerError',error_code:value?.code||'HTTP_500',stack:value?.stack,category:'server_failure',os:'deno',device:'edge',occurred_at:new Date().toISOString()});
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),3000);
 const promise=fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/diagnostics_ingest',{method:'POST',signal:controller.signal,headers:{'content-type':'application/json',apikey:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,Authorization:'Bearer '+Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')},body:JSON.stringify({p_event:event,p_actor:null,p_source:'edge:'+operation})}).then(()=>{}).catch(()=>{}).finally(()=>clearTimeout(timer));
 const runtime=(globalThis as unknown as {EdgeRuntime?:{waitUntil:(promise:Promise<unknown>)=>void}}).EdgeRuntime;
 if(runtime)runtime.waitUntil(promise);
}
/** Headers of a refusal that is planned (switched off, the month's calls used up): not a fault, so it is not recorded. */
export const planned={'X-Planned':'1'};
export function serveWithDiagnostics(operation:string,handler:(req:Request)=>Response|Promise<Response>){
 Deno.serve(async(req:Request)=>{try{const response=await handler(req);if(response.status>=500&&!response.headers.has('x-planned'))record(operation,{name:'ServerError',code:'HTTP_'+response.status});return response;}catch(error){record(operation,error);return Response.json({error:'تعذّر تنفيذ العملية'},{status:500});}});
}
