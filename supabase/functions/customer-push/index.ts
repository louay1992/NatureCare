import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { deliverWebPush } from "../_shared/web-push-delivery.ts";
import { vapidSubject } from "../_shared/marketer-web-push.ts";
import { drainCustomerPush, type CustomerPushMessage } from "../_shared/customer-push.ts";

// Customer web push, phase 4.3a. The minute tick (naturecare_private.customer_push_tick) calls this with the shared
// push_secret when a push is due; it claims, sends and settles through the database, which decides what is due and
// for whom. It never creates VAPID keys: they are send-push's, read from push_config. Staff push is not touched.
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

serveWithDiagnostics("customer-push", async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const { data: rows } = await db.from("push_config").select("key,value");
  const c = Object.fromEntries((rows || []).map((r: { key: string; value: string }) => [r.key, r.value])) as Record<string, string>;
  if (!c.push_secret || req.headers.get("x-push-secret") !== c.push_secret) return json({ error: "forbidden" }, 403);
  if (!c.vapid_public || !c.vapid_private) return json({ error: "VAPID_NOT_READY" }, 503);
  const vapidDetails = { subject: vapidSubject(c.vapid_subject || Deno.env.get("VAPID_SUBJECT")), publicKey: c.vapid_public, privateKey: c.vapid_private };
  const result = await drainCustomerPush({
    claim: async () => {
      const { data, error } = await db.rpc("customer_push_claim", { p_limit: 50 });
      if (error) throw new Error("CLAIM_FAILED");
      return (data || []) as CustomerPushMessage[];
    },
    send: (target, payload) => deliverWebPush(target.endpoint, endpoint => webpush.generateRequestDetails(
      { endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, payload,
      { TTL: 43200, urgency: "high", vapidDetails },
    )),
    settle: async (report) => {
      const { data, error } = await db.rpc("customer_push_settle", { p_report: report });
      if (error) throw new Error("SETTLE_FAILED");
      return data || {};
    },
  });
  return json(result);
});
