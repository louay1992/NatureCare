import { createClient } from 'npm:@supabase/supabase-js@2.89.0';
import { diagnosticsHandler } from '../_shared/app-diagnostics.ts';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
Deno.serve(diagnosticsHandler({
 authenticate:async jwt=>{const {data,error}=await db.auth.getUser(jwt);return error?null:data.user?.id||null;},
 sourceSecret:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',
 ingest:async(event,actor,source)=>{const {data,error}=await db.rpc('diagnostics_ingest',{p_event:event,p_actor:actor,p_source:source});if(error)throw error;return data;}
}));
