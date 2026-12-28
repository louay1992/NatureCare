// Install before application scripts; do not capture form fields, console logs, request bodies or URLs.
(function(){
 const config=globalThis.DELIVERY_CONFIG;if(!config)return;
 const path=location.pathname;
 const app=path.includes('owner')||location.hostname.startsWith('control.')?'owner':path.includes('captain')||location.hostname.startsWith('captain.')?'captain':path.includes('staff')?'staff':path.includes('diagnostics')?'diagnostics':'console';
 let reporter,client,backlog=[];
 const capture=(error,details={})=>{if(reporter)reporter.capture(error,details);else if(backlog.length<20)backlog.push([error,details]);};
 addEventListener('error',e=>capture(e.error||{name:'ResourceError'},{category:'js_unhandled',severity:'fatal'}));
 addEventListener('unhandledrejection',e=>capture(e.reason,{category:'js_unhandled'}));
 // Expected outcomes are not defects: permission and session refusals, missing optional functions, business
 // rules raised by the database, the owner's second-factor gate, and 5xx/408 already reported by `measured`.
 const expectedFailure=value=>{const e=value.error||{},code=String(e.code||''),text=String(e.message||'')+' '+String(e.details||'');
  return [401,403,408].includes(value.status)||value.status>=500||['42501','PGRST202','P0001','PT403','28000'].includes(code)||/OWNER_MFA_REQUIRED|غير مسموح/.test(text);};
 const original=globalThis.fetch.bind(globalThis);
 // Around the fetch the page gave its client (the console's has a time limit), or the browser's own.
 const measured=send=>(...args)=>{
  const url=typeof args[0]==='string'?args[0]:args[0]?.url;
  let operation='request';try{const u=new URL(url,location.origin);if(u.origin!==new URL(config.supabaseUrl).origin||u.pathname.includes('app-diagnostics'))return send(...args);operation=u.pathname.includes('/rpc/')?u.pathname.split('/rpc/')[1]:'backend.request';}catch{}
  reporter?.context({route:location.hash.slice(1).split('/')[0]||app,operation});
  return send(...args).then(response=>{if(response.status>=500||response.status===408)capture({name:'ServerError',code:'HTTP_'+response.status},{category:'api_failure',operation});return response;},error=>{capture(error?.original||error,{category:'api_failure',operation});throw error;});
 };
 const factory=supabase.createClient;
 supabase.createClient=function(url,key,options={}){
  const instance=factory.call(this,url,key,{...options,global:{...options.global,fetch:measured(options.global?.fetch||original)}});client=instance;
  // PostgREST reports many failed RPCs as resolved {error} values. Keep its fluent builder intact.
  const rpc=instance.rpc?.bind(instance);
  if(rpc)instance.rpc=function(operation,...args){
   const result=rpc(operation,...args),then=result?.then?.bind(result);
   const observe=value=>{if(value?.error&&!expectedFailure(value))capture(value.error,{category:'api_failure',operation});return value;};
   if(result instanceof Promise)return then(observe);
   if(then)result.then=function(...handlers){return then(observe).then(...handlers);};
   return result;
  };
  let changed=false;
  instance.auth.onAuthStateChange?.((_event,session)=>{changed=true;reporter?.identify(session?.user.id||null);});
  void instance.auth.getSession().then(({data})=>{if(!changed)reporter?.identify(data.session?.user.id||null);}).catch(()=>{});
  return instance;
 };
 import('./diagnostics-core.js').then(({createReporter})=>{
  reporter=createReporter({storage:{getItem:async k=>localStorage.getItem(k+':'+app),setItem:async(k,v)=>localStorage.setItem(k+':'+app,v)},
   info:{app,platform:'web',version:'1.5.0',build:Number(document.querySelector('meta[name="diagnostics-build"]')?.content)||1,environment:config.preview?'preview':'production',commit:document.querySelector('meta[name="source-commit"]')?.content||null,os:'browser',device:'browser'},events:globalThis,
   send:async(event,actor)=>{
    const session=(await client?.auth.getSession())?.data.session;const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),4000);
    try{const response=await original(config.supabaseUrl+'/functions/v1/app-diagnostics',{method:'POST',signal:controller.signal,headers:{'content-type':'application/json',apikey:config.supabaseAnonKey,...(actor&&session?.user.id===actor?{Authorization:'Bearer '+session.access_token}:{})},body:JSON.stringify(event)});
     if(!response.ok&&![400,413].includes(response.status))throw Error('DELIVERY');return true;
    }finally{clearTimeout(timer);}
   }});
  if(client)void client.auth.getSession().then(({data})=>reporter.identify(data.session?.user.id||null)).catch(()=>{});
  for(const [error,details] of backlog)reporter.capture(error,details);backlog=[];
  globalThis.NatureCareDiagnostics={capture,reporter};
 }).catch(()=>{backlog=[];});
})();
