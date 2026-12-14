import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { handler } from "./handler.js";

const env = (key: string) => Deno.env.get(key);
const client = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: {persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
});
Deno.serve(handler({
  env,
  async rpc(name: string, args: Record<string,unknown>) {
    const {data,error} = await client.rpc(name,args);
    if (error) throw new Error("telecom dispatch unavailable");
    return data;
  }
}));
