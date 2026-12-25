import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import { handler } from "./handler.js";

const env = (key: string) => Deno.env.get(key);
const key = env("SUPABASE_SERVICE_ROLE_KEY")!;
const endpoint = env("SUPABASE_URL")!;
serveWithDiagnostics("tsa-incoming", handler({
  env,
  async rpc(name: string, args: Record<string, unknown>) {
    if (!["tsa_take", "tsa_finish"].includes(name)) throw Error("Unknown worker operation");
    const result = await fetch(endpoint + "/rest/v1/rpc/" + name, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(4500),
      headers: { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + key },
      body: JSON.stringify(args),
    });
    if (!result.ok) throw Error("Worker unavailable");
    return await result.json();
  },
}));
