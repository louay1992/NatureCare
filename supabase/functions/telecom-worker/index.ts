import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { handler } from "./handler.js";

const env = (key: string) => Deno.env.get(key);
const client = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: {persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
});
serveWithDiagnostics("telecom-worker", handler({
  env,
  async catalogTarget(jwt: string, provider: string) {
    const {data:identity,error:authError} = await client.auth.getUser(jwt);
    if (authError || !identity?.user?.id) throw new Error("unauthorized");
    // Never use the service credential for the owner/MFA check.
    const scoped = createClient(env("SUPABASE_URL")!,env("SUPABASE_ANON_KEY")!, {
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
      global:{headers:{Authorization:"Bearer "+jwt}}
    });
    const {data,error} = await scoped.rpc("telecom_catalog_target",{p_provider:provider});
    if (error) throw new Error("unauthorized");
    return data;
  },
  async rpc(name: string, args: Record<string,unknown>) {
    const {data,error} = await client.rpc(name,args);
    if (error) throw new Error("telecom dispatch unavailable");
    return data;
  }
}));
