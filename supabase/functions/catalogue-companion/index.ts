import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { businessRequestOrigin, marketerRequestOrigin } from "../_shared/app-origins.ts";
import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { planned, serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { validNeed, prompt, consult, remembered } from "./policy.js";

const url = Deno.env.get("SUPABASE_URL")!;
const publishable = Deno.env.get("SUPABASE_ANON_KEY")!;
const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const key = Deno.env.get("NATURECARE_ADMIN_AI_OPENAI_KEY")?.trim();
const {appOrigin} = runtimeSettings(Deno.env);
const auth = { persistSession:false, autoRefreshToken:false, detectSessionInUrl:false };
const meter = service ? createClient(url, service, {auth}) : null;

serveWithDiagnostics("catalogue-companion", async (req:Request) => {
  const origin=req.headers.get("origin");
  const allowed=marketerRequestOrigin(origin,appOrigin);
  if(!allowed)return new Response(null,{status:403});
  const headers={"Access-Control-Allow-Origin":allowed,"Vary":"Origin","Cache-Control":"no-store",
    "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods":"POST, OPTIONS"};
  const fail=(status:number,more={})=>Response.json({error:"unavailable"},{headers:{...headers,...more},status});
  if(req.method==="OPTIONS")return new Response(null,{headers,status:204});
  if(req.method!=="POST")return fail(405);
  const token=/^Bearer ([^\s]+)$/i.exec(req.headers.get("authorization")||"")?.[1];
  if(!token)return fail(401);
  try{
    if(Number(req.headers.get("content-length"))>2048)return fail(413);
    const raw=await req.text();
    if(raw.length>1024)return fail(413);
    const {mode,product,query}=JSON.parse(raw);
    if(!["inspect","sell","need"].includes(mode))return fail(400);
    if(mode==="inspect"&&!businessRequestOrigin(origin,appOrigin))return fail(403);
    if(mode==="need"?!validNeed(query):!(/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(product)))return fail(400);
    const caller=createClient(url,publishable,{auth,global:{headers:{Authorization:"Bearer "+token}}});
    const user=await caller.auth.getUser(token);
    if(user.error||!user.data.user)return fail(401);
    if(!meter||!key||Deno.env.get("NATURECARE_ADMIN_AI_ENABLED")!=="1")return fail(503,planned);
    const {data,error}=await caller.rpc("catalogue_assist_context",{p_product:mode==="need"?null:product,p_mode:mode});
    if(error||!data)return fail(403);
    const input=prompt(mode,data,query,url);
    if(!input)return fail(422);
    let used=false;   // the month's paid calls
    const account=async(name:string,args:Record<string,unknown>)=>{
      const response=await meter.rpc(name,args);
      if(response.error)throw Error("meter");
      if(name==="admin_ai_begin_model_call"&&!response.data?.id)used=true;
      return response.data;
    };
    const result=await remembered(mode,input,account,()=>consult(mode,input,account,async(payload:unknown)=>{
      const response=await fetch("https://api.openai.com/v1/responses",{method:"POST",
        headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},
        signal:AbortSignal.timeout(20000),body:JSON.stringify(payload)});
      return response.ok?response.json():null;
    }));
    return result?Response.json(result,{headers}):fail(503,used?planned:{});
  }catch{return fail(503);}
});
