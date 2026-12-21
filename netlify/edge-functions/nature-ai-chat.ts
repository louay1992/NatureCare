import type { Context, Config } from "@netlify/edge-functions";
import { readBoundedText } from "../../supabase/functions/_shared/request-body.ts";
import { signMarket } from "../../supabase/functions/nature-ai/marketProof.ts";

const origin = "https://web.nature-care.net";
const target = "https://kppfaheorfkpifihjcpw.supabase.co/functions/v1/nature-ai";
export default async (request: Request, context: Context) => {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const error = (code: string, status: number) => Response.json({ ok: false, code }, { status, headers });
  if (new URL(request.url).origin !== origin || context.deploy.context !== "production")
    return error("forbidden", 403);
  if (request.method !== "POST") return error("method", 405);
  if (
    request.headers.get("origin") !== origin ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return error("forbidden", 403);
  const token = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const apikey = request.headers.get("apikey");
  if (!token || token.length > 8192 || !apikey || apikey.length > 8192) return error("unauthorized", 401);
  try {
    const raw = await readBoundedText(request, 4096);
    if (raw === null) return error("too_large", 413);
    const body = JSON.parse(raw);
    if (!["eligibility", "conversation", "orderReview"].includes(body?.action)) return error("forbidden", 403);
    const outgoing = new Headers({
      origin,
      authorization: "Bearer " + token,
      apikey,
      "content-type": "application/json",
    });
    const country = context.geo.country?.code;
    const secret = Netlify.env.get("NATURE_AI_CHAT_GATEWAY_SIGNING_KEY");
    if (country && secret) {
      const proof = await signMarket(secret, country, token, raw);
      if (proof) outgoing.set("x-nature-ai-market", proof);
    }
    const result = await fetch(target, {
      method: "POST",
      headers: outgoing,
      body: raw,
      redirect: "error",
      signal: AbortSignal.timeout(14000),
    });
    return new Response(result.body, {
      status: result.status,
      headers: { ...headers, "Content-Type": "application/json" },
    });
  } catch {
    return error("unavailable", 503);
  }
};
export const config: Config = { path: "/api/nature-ai-chat" };
