// Short-lived read-only review build. Only a digest of a random capability bound to one target.
import { createGraphClient, createCompanyMetaProvider, GraphResponseError, isMetaId, metaCompanySettings } from "../../supabase/functions/ads-meta-connect/provider.ts";
import { pageAccess } from "../../supabase/functions/ads-meta-connect/access.ts";
const digest = "6a38a30907212ee17e4a63d0e85c14ba4bbe897cf5e75d5dec1f23ba4ac0f855";
const expires = Date.parse("2026-12-15T17:58:51Z");
Deno.serve(async req => {
  const deny = () => new Response(null, {status: 404});
  if (req.method !== "POST" || Date.now() >= expires) return deny();
  const ticket = decodeURIComponent(req.headers.get("x-review") || "");
  if (ticket.length > 256 || !ticket) return deny();
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ticket));
  if (Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, "0")).join("") !== digest) return deny();
  const [page, account, business, name] = ticket.split(":");
  if (![page,account,business].every(isMetaId)) return deny();
  const env = Deno.env;
  const settings = metaCompanySettings(env);
  const flags = ["APP_ID","APP_SECRET","COMPANY_BUSINESS_ID","COMPANY_SYSTEM_USER_ID","COMPANY_ACCESS_TOKEN","COMPANY_AD_ACCOUNT_ID"]
    .filter(key => !env.get("META_ADS_" + key));
  if (!settings) return Response.json({configured:false, missing:flags});
  const {company} = settings;
  const {accessToken:token,businessId:bid,systemUserId:uid} = company;
  const app = env.get("META_ADS_APP_ID");
  const {graph,matches} = createGraphClient(settings,fetch);
  const signal = AbortSignal.timeout(14000);
  const results: Record<string,unknown> = {configured:true, version:settings.graphVersion, samePortfolio:bid===business, defaultConfigured:!!company.adAccountId, sameDefault:company.adAccountId===account};
  const check = async (key:string, work:()=>Promise<unknown>) => {
    try { results[key] = await work(); }
    catch(e) { results[key] = {failed:true,code:e instanceof GraphResponseError && typeof e.code==="number" ? e.code : null}; }
  };
  await Promise.all([
    check("token",async()=>{
      if (!isMetaId(app)) return false;
      const {data} = await graph("debug_token",{input_token:token},signal,app+"|"+settings.appSecret,false);
      const info = data as Record<string,unknown>;
      const scopes = info.scopes;
      return {valid:info.is_valid===true,app:info.app_id===app,user:info.user_id===uid,
        grants:Array.isArray(scopes)?["pages_manage_metadata","pages_show_list","business_management","ads_management","ads_read","pages_read_engagement","pages_manage_ads"].filter(k=>scopes.includes(k)):null};
    }),
    check("actor",async()=> (await graph("me",{fields:"id"},signal,token)).id===uid),
    check("admin",()=>matches(bid+"/system_users","id,role",token,signal,r=>r.id===uid && r.role==="ADMIN")),
    check("account",async()=> {
      const row = await graph("act_"+account,{fields:"id,account_id,account_status,business{id}"},signal,token);
      return {matches:row.account_id===account,active:row.account_status===1,owned:(row.business as {id?:string})?.id===bid};
    }),
    check("adTask",()=>matches("act_"+account+"/assigned_users","id,tasks",token,signal,r=>r.id===uid && Array.isArray(r.tasks) && r.tasks.includes("ADVERTISE"),{business:bid})),
    check("promote",()=>matches("act_"+account+"/promote_pages","id",token,signal,r=>r.id===page)),
    check("page",async()=>{
      const row=await graph(page,{fields:"id,name"},signal,token);
      return {matches:row.id===page,name:row.name===name};
    }),
    ...["owned_pages","client_pages","pending_client_pages"].map(edge=>check(edge,()=>matches(bid+"/"+edge,"id",token,signal,r=>r.id===page))),
    check("assigned",()=>matches(uid+"/assigned_pages","id,tasks",token,signal,r=>r.id===page && Array.isArray(r.tasks) && r.tasks.some(x=>["ADVERTISE","PROFILE_PLUS_ADVERTISE"].includes(x)))),
    check("verified",()=>createCompanyMetaProvider(settings).companyMayAdvertise({platform:"facebook",metaId:page},account))
  ]);
  if (app) await check("newFlow",async()=>{
    const readOnly: typeof fetch = (input, init) => {
      if ((init?.method ?? "GET") !== "GET" || input instanceof Request) throw Error("GET_ONLY");
      return fetch(input,init);
    };
    const service=pageAccess({...settings,appId:app}, async (_name,args)=>{
      if(args.p_step==="refresh") return {lease:"diagnostic",metaId:page,account,canSend:false};
      if(args.p_step==="finish") return {state:args.p_outcome};
      throw Error("READ_ONLY");
    },readOnly);
    return service.run("diagnostic","diagnostic",false);
  });
  return Response.json(results,{headers:{"cache-control":"no-store"}});
});
