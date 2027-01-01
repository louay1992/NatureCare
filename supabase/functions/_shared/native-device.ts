import type { NativeTarget, PushPayload } from "./fcm.ts";
import { isMarketerWebOrigin, marketerRequestOrigin, normalizeAppOrigin } from "./app-origins.ts";
import { readBoundedFormText } from "./request-body.ts";
type Account = { userId: string; captainId: string | null; email: string | null };
type Services = {
  configured?: boolean;
  allowedOrigin?: string;
  authenticate: (jwt: string, scope: string) => Promise<Account | null>;
  action: (params: Record<string, unknown>) => Promise<{ data: any; error: any }>;
  send: (device: NativeTarget, payload: PushPayload) => Promise<{ ok: boolean; message_id: string | null }>;
  /** What a captain says to a fast order from the phone that rings (express_ring_answer, 20261231113000_express_ring.sql). */
  answer?: (params: Record<string, unknown>) => Promise<{ data: any; error: any }>;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The phone may ring with the app closed, so there is no session of the app here: the secret of the installation, which this
 *  phone alone holds, speaks for the account it was bound to. The database asks whether that session still lives. */
const OFFER = new Map([["offer_ring", "ring"], ["offer_accept", "accept"], ["offer_decline", "decline"]]);
export function nativeDeviceHandler(services: Services) {
  return async (request: Request) => {
    const allowedOrigin = marketerRequestOrigin(request.headers.get("origin"), services.allowedOrigin);
    const headers = { "content-type": "application/json", "access-control-allow-origin": allowedOrigin || normalizeAppOrigin(services.allowedOrigin),
      "access-control-allow-headers": "authorization,apikey,content-type", "access-control-allow-methods": "POST, OPTIONS",
      "cache-control": "no-store", "vary": "Origin" };
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
    if (!allowedOrigin) return json({ error: "forbidden origin" }, 403);
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "POST") return json({ error: "method" }, 405);
    try {
      const text = await readBoundedFormText(request, 16000);
      if (text === null) return json({ error: "request too large" }, 413);
      const body = JSON.parse(text);
      if (!body || typeof body !== "object" ||
        !UUID.test(body.installation_id || "") ||
        !/^[0-9a-f]{64}$/.test(body.secret || "") || !["admin", "captain", "marketer", "supervisor"].includes(body.app_scope) ||
        !["bind", "sync", "unbind", "test", ...OFFER.keys()].includes(body.action)) return json({ error: "invalid device" }, 400);
      // The marketer web may register only marketer devices, never the admin or captain scopes.
      if (isMarketerWebOrigin(allowedOrigin) && body.app_scope !== "marketer") return json({ error: "forbidden origin" }, 403);
      if (["bind", "sync"].includes(body.action) && (typeof body.fcm_token !== "string" || body.fcm_token.length < 20 || body.fcm_token.length > 4096)) return json({ error: "invalid token" }, 400);
      if (["bind", "test"].includes(body.action) && services.configured === false) return json({ error: "إعداد حساب خدمة Firebase بالخادم غير مكتمل" }, 503);
      let account: Account | null = null;
      if (["bind", "test"].includes(body.action)) {
        const jwt = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
        account = jwt ? await services.authenticate(jwt, body.app_scope) : null;
        if (!account) return json({ error: "غير مسموح لهذا الحساب" }, 403);
      }
      const secretHash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.secret)))].map(n => n.toString(16).padStart(2, "0")).join("");
      const said = OFFER.get(body.action);
      if (said) {
        if (body.app_scope !== "captain" || !services.answer || !UUID.test(body.binding_id || "") || !UUID.test(body.order_id || "") ||
          !Number.isSafeInteger(body.until) || body.until <= 0) return json({ error: "invalid offer" }, 400);
        const { data, error } = await services.answer({ p_installation: body.installation_id, p_secret_hash: secretHash,
          p_binding: body.binding_id, p_order: body.order_id, p_until: body.until, p_action: said });
        // The database answered with an error: it took back all of it. Without a code nobody knows whether it was recorded.
        if (error?.code) return json({ state: "failed", error: "لم يُسجّل الجواب" }, 409);
        if (error) throw error;
        if (data?.state === "refused") return json({ state: "refused", error: "غير مسموح لهذا الجهاز" }, 403);
        return json({ ok: true, ...data });
      }
      const { data, error } = await services.action({ p_id: body.installation_id, p_scope: body.app_scope,
        p_secret_hash: secretHash, p_action: body.action, p_token: body.fcm_token || null,
        p_user: account?.userId || null, p_captain: account?.captainId || null, p_email: account?.email || null });
      if (error) return json({ error: "تعذّر ربط الجهاز أو بيانات الجهاز غير صالحة" }, 409);
      if (body.action === "test") {
        const result = await services.send({ ...data, installation_id: body.installation_id }, {
          title: "اختبار إشعارات التطبيق", body: "وصل إشعار Firebase FCM من الخادم إلى هذا الجهاز", tag: "fcm-test"
        });
        if (!result.ok) return json({ error: "رفض Firebase إرسال الإشعار التجريبي" }, 502);
        return json({ ok: true, message_id: result.message_id });
      }
      // Never expose device tokens, secret hashes, or other accounts to the page.
      return json({ ok: true, saved: data.saved, binding_id: data.binding_id, account_id: data.account_id });
    } catch (error) {
      if (error instanceof SyntaxError) return json({ error: "invalid JSON" }, 400);
      return json({ error: "تعذّر الاتصال بخدمة الإشعارات" }, 503);
    }
  };
}
