// Delivery of the marketer one-time codes through Rasel (raselsms.com, owner's choice of 9 December 2026): SMS and
// WhatsApp. The code is still made, hashed, counted and checked by the database (marketer_otp_*); Rasel only carries
// it, as an `otp` message on POST /api/v2/messages/send. WhatsApp goes first when it is asked for, and local SMS takes
// over when WhatsApp cannot deliver (no WhatsApp on the number, no session, a refusal or a lost connection).
//
// The key lives in the Edge Function secret RASEL_API_KEY, never in the repository, the app or a request body.
// The Rasel channel names are those GET /api/v2/messages/policies lists for the key (checked 9 December 2026):
// sms_syria (MTN, Syriatel) and whatsapp_user_session (the WhatsApp number NatureCare linked in Rasel, plain text;
// whatsapp_web is Rasel's own system session, which this account does not have). They can be overridden with
// RASEL_SMS_CHANNEL and RASEL_WHATSAPP_CHANNEL.

export type RaselMessage = { phoneNumber: string; code: string; channel: "sms" | "whatsapp"; challenge?: string };
export type RaselOptions = {
  apiKey: string;
  fetch?: typeof fetch;
  smsChannel?: string;
  whatsappChannel?: string;
  timeoutMs?: number;
  /** The host of the marketer web, for the message's autofill line. */
  webHost?: string;
};

const endpoint = "https://raselsms.com/api/v2/messages/send";
export const MARKETER_WEB_HOST = "web.nature-care.net";

/**
 * The SMS text (owner, 9 December 2026): the code early in the first line, which Android keyboards and the iPhone
 * offer to fill in, and the WebOTP / domain-bound last line «@host #code», with which Chrome on Android and Safari
 * fill it in on the marketer web only. Short enough for one Unicode SMS (70 characters).
 */
export function otpText(code: string, host = MARKETER_WEB_HOST): string {
  return `رمز NatureCare: ${code}\nلا تشاركيه.\n\n@${host} #${code}`;
}

/** «0933000111» as Rasel wants it: «+963933000111». Null for anything that is not a Syrian mobile number. */
export function raselNumber(phone: string): string | null {
  const digits = String(phone || "").trim();
  if (/^09[0-9]{8}$/.test(digits)) return "+963" + digits.slice(1);
  if (/^\+9639[0-9]{8}$/.test(digits)) return digits;
  return null;
}

async function idempotencyKey(parts: string[]): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("|")));
  return "nc-otp-" + [...new Uint8Array(bytes)].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
}

/** A sender for the marketer-otp handler: the channel that carried the code, or false when none could. */
export function raselSender(options: RaselOptions) {
  const call = options.fetch ?? fetch;
  const channels = { sms: options.smsChannel || "sms_syria", whatsapp: options.whatsappChannel || "whatsapp_user_session" };
  const timeout = options.timeoutMs ?? 10000;

  const deliver = async (to: string, message: RaselMessage, via: "sms" | "whatsapp") => {
    try {
      const response = await call(endpoint, {
        method: "POST",
        headers: {
          "X-API-Key": options.apiKey,
          "Content-Type": "application/json",
          // One key per code and channel: a retry of the same send is not billed twice, a new code is a new send.
          "Idempotency-Key": await idempotencyKey([message.challenge || to, message.code, via]),
        },
        // SMS stays an otp message: Rasel's Syriatel route takes nothing else, and sends its own text with the code.
        // On NatureCare's own WhatsApp session an otp message also gets Rasel's fixed text, so the code goes as free
        // text, which carries our wording and the autofill line.
        body: JSON.stringify(via === "whatsapp"
          ? { to, channel: channels.whatsapp, messageType: "free_text", content: { text: otpText(message.code, options.webHost) } }
          : { to, channel: channels.sms, messageType: "otp", content: { otpCode: message.code, text: otpText(message.code, options.webHost) } }),
        signal: AbortSignal.timeout(timeout),
      });
      const answer = await response.json().catch(() => ({})) as { success?: boolean; error?: unknown; message?: unknown };
      const ok = response.ok && answer.success !== false;
      // Only the status and Rasel's own error, never the number, the code or the key.
      if (!ok) console.warn("rasel", via, response.status, JSON.stringify(answer.error ?? answer.message ?? null).slice(0, 300));
      return ok;
    } catch (error) {
      console.warn("rasel", via, "no answer", (error as Error)?.name);
      return false;
    }
  };

  return async (message: RaselMessage): Promise<"sms" | "whatsapp" | false> => {
    const to = raselNumber(message.phoneNumber);
    if (!options.apiKey || !to) return false;
    if (message.channel === "whatsapp" && await deliver(to, message, "whatsapp")) return "whatsapp";
    return await deliver(to, message, "sms") ? "sms" : false;
  };
}
