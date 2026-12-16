// Service messages have a separate key, templates and delivery policy from login codes.
import { createHash } from "node:crypto";
const endpoint = "https://raselsms.com/api/v2/messages/send";
export function message(job) {
  const amount = Number(job.amount).toLocaleString("ar-SY") + " ل.س";
  const event = {
    registered: "سجّلنا طلبك",
    nearby: "الكابتن قريب، الوصول المتوقع خلال " + job.eta_minutes + " دقيقة",
    door: "وصل الكابتن. افتح رابطك الخاص وأعطه رمز الاستلام بعد التحقق من طلبك فقط.",
    accepted: "قبل الكابتن طلبك السريع",
    departed: "طلبك في طريقه إليك",
    price: "تحديث طلبك",
    reminder: "يرجى تأكيد المنتجات والكميات والإجمالي",
    cancelled: "ألغي طلبك",
    rating: "شكراً لاستلام طلبك. قيّم تجربتك",
  }[job.event];
  if (!event) throw Error("Unsupported event");
  const detail =
    job.event === "cancelled" || job.event === "rating"
      ? ""
      : job.paid
        ? "إجمالي طلبك " +
          amount +
          " شامل التوصيل. تم الدفع مسبقاً. لا تدفع عند الاستلام."
        : job.prepaid
          ? "إجمالي طلبك " +
            amount +
            " شامل التوصيل. بانتظار تثبيت الدفع المسبق."
          : "المبلغ عند الاستلام " + amount + " شامل التوصيل.";
  const timing =
    job.phase === "offered"
      ? "بانتظار قبول الكابتن."
      : job.phase === "regular" && job.event === "registered"
        ? "التوصيل خلال " + job.hours + " ساعة."
        : job.phase === "review"
          ? "تعذّر الاستعجال. سنراجع الخيارات معك."
          : job.phase === "late"
            ? "ألغينا فرق الاستعجال."
            : job.event === "departed"
              ? "يرجى التواجد للاستلام."
              : "";
  const url = "https://order.nature-care.net/#" + job.token;
  const variables = [
    String(job.number),
    [
      event,
      detail,
      timing,
      ["registered", "price"].includes(job.event) && job.phase !== "review"
        ? "راجع المنتجات والكميات وأكّد الإجمالي من الرابط."
        : "",
    ]
      .filter(Boolean)
      .join(" "),
  ];
  return {
    variables,
    text: ["NatureCare · طلب رقم " + job.number, variables[1], url].join("\n"),
  };
}

export async function transmit(job, env, call = fetch) {
  const to = String(job.phone)
    .replace(/[\s-]/g, "")
    .replace(/^(?:0|00963|963)(?=9\d{8}$)/, "+963");
  const failure = { state: "failed", id: job.id };
  if (!/^\+9639\d{8}$/.test(to) || !env.NC_EXPRESS_RASEL_KEY) return failure;
  const { text, variables } = message(job);
  async function send(channel, body) {
    const result = { id: job.id, channel, state: "uncertain" };
    try {
      const r = await call(endpoint, {
        method: "POST",
        redirect: "error",
        signal: AbortSignal.timeout(4500),
        headers: {
          "X-API-Key": env.NC_EXPRESS_RASEL_KEY,
          "Content-Type": "application/json",
          "Idempotency-Key":
            "nc-order-" +
            createHash("sha256")
              .update(job.id + ":" + channel)
              .digest("hex"),
        },
        body: JSON.stringify({ to, messageType: "utility", channel, ...body }),
      });
      const data = await r.json();
      if (r.ok && data?.success === true) {
        result.state = "accepted";
        const receipt = String(data.data?.messageId ?? data.messageId ?? "");
        if (/^[a-zA-Z0-9_-]{1,120}$/.test(receipt)) result.receipt = receipt;
      } else if (
        data?.success === false &&
        (r.ok || [400, 403, 422].includes(r.status))
      )
        result.state = "failed";
    } catch {
      /* A timeout may still have been billed. Require reconciliation. */
    }
    return result;
  }
  const key = env.NC_EXPRESS_WA_TEMPLATE;
  if (key && job.whatsapp === true) {
    const result = await send("official_whatsapp", {
      template: {
        key,
        language: "ar",
        variablesIndexed: variables,
        buttonVariables: { 0: job.token },
      },
    });
    if (result.state !== "failed" || !env.NC_EXPRESS_SMS_CHANNEL) return result;
  }
  return env.NC_EXPRESS_SMS_CHANNEL
    ? send(env.NC_EXPRESS_SMS_CHANNEL, { content: { text } })
    : failure;
}

export async function dispatch(env, call = fetch) {
  if (env.NC_EXPRESS_WORKER !== "1") return;
  const url = env.NC_EXPRESS_SUPABASE_URL,
    key = env.NC_EXPRESS_SERVICE_KEY;
  if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key)
    throw Error("Missing Express worker configuration");
  async function rpc(p_action, p_data = {}) {
    const response = await call(url + "/rest/v1/rpc/express_worker", {
      method: "POST",
      redirect: "error",
      headers: {
        apikey: key,
        ...(key.startsWith("sb_secret_")
          ? {}
          : { Authorization: "Bearer " + key }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_action, p_data }),
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw Error("Express queue error " + response.status);
    return response.json();
  }
  const started = Date.now();
  await rpc("tick");
  if (
    env.NC_EXPRESS_SEND !== "1" ||
    !env.NC_EXPRESS_RASEL_KEY ||
    !env.NC_EXPRESS_SMS_CHANNEL
  )
    return;
  for (let i = 0; i < 10 && Date.now() - started < 12000; i++) {
    const job = await rpc("next");
    if (!job) return;
    await rpc("finish", await transmit(job, env, call));
  }
}
