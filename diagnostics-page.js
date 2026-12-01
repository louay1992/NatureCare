import {blankDiagnostics,diagnosticsPanel,diagnosticsController} from './console-diagnostics.js';
const owner=new URLSearchParams(location.search).get('owner')==='1';
const client=supabase.createClient(DELIVERY_CONFIG.supabaseUrl,DELIVERY_CONFIG.supabaseAnonKey,{auth:{storageKey:owner?'sb-subscription-owner-auth':'naturecare-console-auth'}});
const model=blankDiagnostics(),root=document.getElementById('diagnostic-page');
const controller=diagnosticsController({model,rpc:async(name,args)=>{const {data,error}=await client.rpc(name,args);if(error)throw error;return data;},render:()=>{root.innerHTML=diagnosticsPanel(model);}});
void controller.load();controller.start();
client.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT'){controller.reset();root.replaceChildren();}});
