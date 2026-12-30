import { runtimeSettings } from "../_shared/runtime-settings.ts";
import { serveWithDiagnostics } from "../_shared/serve-diagnostics.ts";
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { createFcmSender, parseFcmAccount } from "../_shared/fcm.ts";
import { deliverWebPush } from "../_shared/web-push-delivery.ts";
import { sendMarketerWebPush, vapidSubject } from "../_shared/marketer-web-push.ts";
import { deliverAccessSignal } from "../_shared/access-signal.ts";
import { deliverConsoleNotice, generalConsoleNotice } from "../_shared/console-push.ts";
import { endOffer, ringOffer, validOffer, validOfferEnd } from "../_shared/express-ring.ts";

// تتحقق الدالة من كلمة سرّ مشتركة محفوظة في جدول push_config (لا يصل إليه أي تطبيق).
// مفاتيح VAPID تُولَّد مرة واحدة هنا وتُحفظ في نفس الجدول.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, x-push-secret, apikey, authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...cors, "content-type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const fcmConfig = parseFcmAccount(Deno.env.get("FCM_SERVICE_ACCOUNT_JSON"));
const appOrigin = runtimeSettings(Deno.env).appOrigin;
const sendFcm = fcmConfig ? createFcmSender(fcmConfig, fetch, appOrigin, runtimeSettings(Deno.env).preview) : null;

/** The registration of a phone ended. Not one whose token or account changed while the message was on its way. */
const removePhone = async (device: { installation_id: string; fcm_token: string; binding_id: string }) => await db.from("native_push_devices").delete()
  .eq("installation_id", device.installation_id).eq("fcm_token", device.fcm_token).eq("binding_id", device.binding_id);

async function readCfg() {
  const { data } = await db.from("push_config").select("key,value");
  return Object.fromEntries((data || []).map((r: any) => [r.key, r.value])) as Record<string, string>;
}
async function cfg() {
  let m = await readCfg();
  if (!m.vapid_public || !m.vapid_private) {
    const k = webpush.generateVAPIDKeys();
    await db.from("push_config").upsert(
      [{ key: "vapid_public", value: k.publicKey }, { key: "vapid_private", value: k.privateKey }],
      { onConflict: "key", ignoreDuplicates: true },
    );
    m = await readCfg();
  }
  return m;
}

serveWithDiagnostics("send-push", async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method" }, 405);
  const c = await cfg();
  if (req.method === "GET") return json({ key: c.vapid_public });
  if (!c.push_secret || req.headers.get("x-push-secret") !== c.push_secret) return json({ error: "forbidden" }, 403);
  let payload;
  try { payload = await req.json(); } catch (_) { return json({ error: "invalid JSON" }, 400); }
  if (!payload || typeof payload !== "object") return json({ error: "invalid message" }, 400);
  const { captain_id, admins, title, body, tag, url, icon, order_id, pickup_id, marketer_user, supervisor_user } = payload;
  // The silent `access_revoked` signal (20261220093000_marketer_access_revoked_push.sql): her membership, team or sales
  // record stopped, or a forced password change. Data-only to her capable marketer phones; no title, no web push (a
  // browser shows every push it gets; the web app finds out at its next sync).
  if (payload.kind === "access_revoked") {
    if (typeof marketer_user !== "string" || !/^[0-9a-f-]{36}$/i.test(marketer_user)) return json({ error: "invalid message" }, 400);
    if (!sendFcm) return json({ fcm_sent: 0, fcm_removed: 0, fcm_failed: 0, native_error: "FCM_NOT_CONFIGURED" });
    const result = await deliverAccessSignal(marketer_user, {
      targets: async (user) => await db.rpc("marketer_access_signal_targets", { p_user: user }),
      send: (device) => sendFcm(device, { signal: "access_revoked", title: "", body: "" }),
      remove: async (device) => await db.from("native_push_devices").delete().eq("installation_id", device.installation_id)
        .eq("fcm_token", device.fcm_token).eq("binding_id", device.binding_id),
    });
    if (result.native_error || result.fcm_failed) console.warn("access signal delivery", result);
    return json(result);
  }
  // Apple's push service refuses a placeholder contact: a configured one (push_config.vapid_subject or the
  // VAPID_SUBJECT secret), else the project's site.
  const vapidDetails = { subject: vapidSubject(c.vapid_subject || Deno.env.get("VAPID_SUBJECT")), publicKey: c.vapid_public, privateKey: c.vapid_private };
  // A notice of the console: its id alone comes in, and console_push_targets answers with the devices and their generic line.
  if (payload.kind === "console_notice") {
    if (typeof payload.notice !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(payload.notice)) return json({ error: "invalid message" }, 400);
    const result = await deliverConsoleNotice(payload.notice, {
      targets: async (notice) => await db.rpc("console_push_targets", { p_notice: notice }),
      web: (browser, message, options) => deliverWebPush(browser.endpoint, endpoint => webpush.generateRequestDetails(
        { endpoint, keys: { p256dh: browser.p256dh, auth: browser.auth } }, message, { ...options, vapidDetails })),
      native: sendFcm,
      // A browser may save fresh keys, and a phone a fresh token, while the request is in flight: only what expired goes.
      removeWeb: async (browser) => {
        const { data, error } = await db.from("push_subscriptions").delete().eq("id", browser.id).eq("endpoint", browser.endpoint)
          .eq("p256dh", browser.p256dh).eq("auth", browser.auth).select("id");
        return error ? null : data?.length || 0;
      },
      removeNative: async (device) => await db.from("native_push_devices").delete().eq("installation_id", device.installation_id)
        .eq("fcm_token", device.fcm_token).eq("binding_id", device.binding_id),
    });
    if (result.web_error || result.native_error || result.web_failed || result.fcm_failed) console.warn("console notice delivery", result);
    return json(result, result.web_error ? 503 : 200);
  }
  // A fast order's offer ended before its time (20261231110000_express_ring.sql): his other phones stop ringing.
  if (payload.kind === "express_offer_end") {
    if (!validOfferEnd(payload)) return json({ error: "invalid message" }, 400);
    const result = await endOffer(payload, { send: sendFcm, remove: removePhone,
      devices: async (p_captain, p_except) => await db.rpc("express_ring_devices", { p_captain, p_except }) });
    if (result.native_error || result.ring_failed) console.warn("fast order end delivery", result);
    return json(result);
  }
  if (typeof title !== "string" || typeof body !== "string") return json({ error: "invalid message" }, 400);
  if (marketer_user !== undefined || supervisor_user !== undefined) {
    // Both sales roles share a storefront, never a delivery list. Browser
    // delivery is independent of whether the phone is configured or bound.
    const supervisor = supervisor_user !== undefined;
    if (supervisor && (marketer_user !== undefined || captain_id || admins)) return json({ error: "ambiguous recipient" }, 400);
    const recipient = supervisor ? supervisor_user : marketer_user;
    if (typeof recipient !== "string" || !/^[0-9a-f-]{36}$/i.test(recipient)) return json({ error: "invalid message" }, 400);
    let fcm_sent = 0, fcm_removed = 0, fcm_failed = 0, native_error: string | null = null;
    if (!sendFcm) native_error = "FCM_NOT_CONFIGURED";
    else {
      let { data: devices, error } = supervisor
        ? await db.rpc("supervisor_tracking_push_targets", { p_user: recipient })
        : await db.rpc("marketer_tracking_push_targets", { p_user: recipient });
      if (!supervisor && error?.code === "PGRST202") ({ data: devices, error } = await db.rpc("marketer_live_push_targets", { p_user: recipient }));
      if (!supervisor && error?.code === "PGRST202") ({ data: devices, error } = await db.rpc("marketer_push_targets", { p_user: recipient }));
      if (error) native_error = "NATIVE_MIGRATION_REQUIRED";
      else if (devices?.length) {
        // Read after the order transaction commits: use the current version and the actual earnings ledger,
        // never the possibly delayed trigger payload or caller-provided commission.
        const snapshot = typeof order_id === "string" && /^[0-9a-f-]{36}$/i.test(order_id)
          ? await db.rpc("marketer_live_order_snapshot", { p_user: recipient, p_order: order_id }) : null;
        const tracking = !snapshot?.error && snapshot?.data && typeof snapshot.data === "object" ? snapshot.data : undefined;
        for (const device of devices) {
          if (device.app_scope !== (supervisor ? "supervisor" : "marketer")) { fcm_failed++; continue; }
          try {
            const result = await sendFcm(device, { title, body, tag, order_id, pickup_id, url, tracking });
            if (result.ok) fcm_sent++;
            else if (result.unregistered) {
              await db.from("native_push_devices").delete().eq("installation_id", device.installation_id)
                .eq("fcm_token", device.fcm_token).eq("binding_id", device.binding_id);
              fcm_removed++;
            } else fcm_failed++;
          } catch { fcm_failed++; }
        }
      }
    }
    const scope = supervisor ? "supervisor" : "marketer";
    // Her browsers: the web link (the app's root with the same destination), her binding, an hour to live.
    const { data: browsers, error: webError } = supervisor
      ? await db.rpc("supervisor_web_push_targets", { p_user: recipient })
      : await db.rpc("marketer_web_push_targets", { p_user: recipient });
    const web = webError ? { sent: 0, removed: 0, web_unsupported: 0, web_failed: 0 } : await sendMarketerWebPush(browsers || [],
      { title, body, tag, order_id, pickup_id, url }, {
        build: (target, message, options) => webpush.generateRequestDetails(
          { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, message, { ...options, vapidDetails }),
        // A browser may save fresh keys while the request is in flight: only the subscription that expired goes.
        remove: async (target) => {
          const { data, error } = await db.from("push_subscriptions").delete().eq("id", target.id).eq("endpoint", target.endpoint)
            .eq("p256dh", target.p256dh).eq("auth", target.auth).eq("app_scope", scope).eq("binding_id", target.binding_id).select("id");
          return error ? null : data?.length || 0;
        },
      }, scope);
    if (native_error === "NATIVE_MIGRATION_REQUIRED" || webError) console.warn("storefront push delivery", { scope, native_error, web_error: !!webError });
    return json({ fcm_sent, fcm_removed, fcm_failed, native_error, ...web, web_error: webError ? "WEB_TARGETING_UNAVAILABLE" : null });
  }
  // The offer itself: his phones that ring first, each with a message of its own. The ordinary notice goes on below to his
  // other phones and his browsers, for as long as the offer lives; to nobody when it is not open any more.
  let offer: Awaited<ReturnType<typeof ringOffer>> | null = null;
  if (payload.kind === "express_offer") {
    if (!validOffer(payload)) return json({ error: "invalid message" }, 400);
    offer = await ringOffer(order_id, captain_id, { send: sendFcm, remove: removePhone,
      reach: async (p_order, p_captain) => await db.rpc("express_ring_reach", { p_order, p_captain }) });
    if (offer.closed) return json({ closed: true, ring_sent: 0, sent: 0, fcm_sent: 0 });
  }
  const ownerOnly = payload.kind === "telecom_owner";
  const general = admins && !ownerOnly ? generalConsoleNotice : null;
  const { data: subs, error: webTargetError } = ownerOnly
    ? await db.rpc("telecom_owner_targets")
    : await db.rpc("web_push_targets", { p_admins: !!admins, p_captain: captain_id || null });
  if (webTargetError) console.warn("web push targeting unavailable");
  let sent = 0, removed = 0, web_unsupported = 0, web_failed = 0;
  await Promise.all((subs || []).map(async (s: any) => {
    const result = await deliverWebPush(s.endpoint, endpoint => webpush.generateRequestDetails(
      { endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
      JSON.stringify(general ?? { title, body, tag, url: url || "/captain.html", icon: icon || "/icons/captain-192.png" }),
      { TTL: offer?.ttl ?? 86400, urgency: "high", vapidDetails },
    ));
    if (result === "sent") sent++;
    else if (result === "unsupported") web_unsupported++;
    else if (result === "expired") {
      // A fresh browser registration may update keys while the request is in flight.
      if (ownerOnly) {
        const { data, error } = await db.rpc("telecom_expire_target", { p_id: s.id });
        if (error) web_failed++;
        else if (data) removed++;
        return;
      }
      const { data, error } = await db.from("push_subscriptions").delete().eq("id", s.id)
        .eq("endpoint", s.endpoint).eq("p256dh", s.p256dh).eq("auth", s.auth).select("id");
      if (error) web_failed++;
      else removed += data?.length || 0;
    } else {
      web_failed++;
    }
  }));
  if (ownerOnly) return json({ sent, removed, web_unsupported, web_failed }, webTargetError ? 503 : 200);
  let fcm_sent = 0, fcm_removed = 0, fcm_failed = 0;
  const fcm_errors: Record<string, number> = {};
  const { data: phones, error: deviceError } = await db.rpc("native_push_targets", { p_admins: !!admins, p_captain: captain_id || null });
  const devices = offer ? (phones || []).filter((phone: any) => !offer.told.includes(phone.installation_id)) : phones;
  const native_error = deviceError ? "NATIVE_MIGRATION_REQUIRED" : devices?.length && !sendFcm ? "FCM_NOT_CONFIGURED" : null;
  if (sendFcm) await Promise.all((devices || []).map(async (device: any) => {
    try {
      const result = await sendFcm(device, general ?? { title, body, tag, url, order_id, ttl: offer?.ttl });
      if (result.ok) fcm_sent++;
      else if (result.unregistered) {
        // Do not delete a device if its token or account changed while sending.
        await db.from("native_push_devices").delete().eq("installation_id", device.installation_id)
          .eq("fcm_token", device.fcm_token).eq("binding_id", device.binding_id);
        fcm_removed++;
      } else {
        fcm_failed++;
        const code = "HTTP_" + result.status + "_" + result.error_code;
        fcm_errors[code] = (fcm_errors[code] || 0) + 1;
      }
    } catch (error) {
      fcm_failed++;
      const code = error instanceof Error && ["FCM_AUTH_FAILED", "FCM_NOT_CONFIGURED"].includes(error.message)
        ? error.message : "FCM_TRANSPORT_ERROR";
      fcm_errors[code] = (fcm_errors[code] || 0) + 1;
    }
  }));
  const rang = offer ? { ring_sent: offer.ring_sent, ring_removed: offer.ring_removed, ring_failed: offer.ring_failed } : {};
  if (native_error || fcm_failed || offer?.ring_failed) console.warn("native push delivery", { native_error, fcm_failed, fcm_errors, ...rang });
  return json({ sent, removed, web_unsupported, web_failed, fcm_sent, fcm_removed, fcm_failed, fcm_errors, native_error, ...rang,
    web_error: webTargetError ? "WEB_TARGETING_UNAVAILABLE" : null });
});
