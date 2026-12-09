import assert from "node:assert/strict";
import { test } from "node:test";
import { otpText, raselNumber, raselSender } from "./rasel.ts";

const challenge = "10000000-0000-4000-8000-000000000003";
const message = (channel: "sms" | "whatsapp") => ({ phone: "09•• ••• 111", phoneNumber: "0933000111", code: "482193", channel, purpose: "login", challenge });

type Sent = { url: string; headers: Record<string, string>; body: Record<string, unknown> };
function fake(answers: Array<{ status: number; body?: unknown } | Error>) {
  const sent: Sent[] = [];
  const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: Object.fromEntries(new Headers(init?.headers).entries()), body: JSON.parse(String(init?.body)) });
    const answer = answers.shift() ?? { status: 500 };
    if (answer instanceof Error) throw answer;
    return new Response(JSON.stringify(answer.body ?? {}), { status: answer.status });
  };
  return { sent, fetcher: fetcher as typeof fetch };
}

test("Syrian mobile numbers go to Rasel in international form", () => {
  assert.equal(raselNumber("0933000111"), "+963933000111");
  assert.equal(raselNumber("+963933000111"), "+963933000111");
  assert.equal(raselNumber("12345"), null);
});

test("an SMS code is one otp message to Rasel with the key in its header, never in the body", async () => {
  const { sent, fetcher } = fake([{ status: 200, body: { success: true, status: "sent", requestId: "msgreq_1" } }]);
  const send = raselSender({ apiKey: "test-key", fetch: fetcher });
  assert.equal(await send(message("sms")), "sms");
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, "https://raselsms.com/api/v2/messages/send");
  assert.equal(sent[0].headers["x-api-key"], "test-key");
  assert.equal(sent[0].headers["content-type"], "application/json");
  assert.deepEqual(sent[0].body, { to: "+963933000111", channel: "sms_syria", messageType: "otp", content: { otpCode: "482193", text: otpText("482193") } });
  assert.ok(!JSON.stringify(sent[0].body).includes("test-key"));
  // The same send retried carries the same key; a new code or channel gets a new one, and the code is not in it.
  const key = sent[0].headers["idempotency-key"];
  assert.match(key, /^nc-otp-[0-9a-f]{24}$/);
  assert.ok(!key.includes("482193"));
});

test("WhatsApp goes first and SMS takes over when WhatsApp cannot deliver", async () => {
  const ok = fake([{ status: 200, body: { success: true, status: "sent" } }]);
  assert.equal(await raselSender({ apiKey: "k", fetch: ok.fetcher })(message("whatsapp")), "whatsapp");
  assert.equal(ok.sent[0].body.channel, "whatsapp_user_session");
  // Rasel sends an otp message with its own fixed text («رمز التحقق: …»); NatureCare's own WhatsApp session carries
  // our text, with the autofill line, only as free text.
  assert.equal(ok.sent[0].body.messageType, "free_text");
  assert.deepEqual(ok.sent[0].body.content, { text: otpText("482193") });

  const fallback = fake([{ status: 400, body: { success: false, code: "WHATSAPP_NOT_REGISTERED" } }, { status: 202, body: { success: true, status: "queued" } }]);
  assert.equal(await raselSender({ apiKey: "k", fetch: fallback.fetcher })(message("whatsapp")), "sms");
  assert.deepEqual(fallback.sent.map(s => s.body.channel), ["whatsapp_user_session", "sms_syria"]);
  assert.notEqual(fallback.sent[0].headers["idempotency-key"], fallback.sent[1].headers["idempotency-key"]);

  const network = fake([new Error("connection reset"), { status: 200, body: { success: true } }]);
  assert.equal(await raselSender({ apiKey: "k", fetch: network.fetcher })(message("whatsapp")), "sms");
});

test("the channels can be renamed per account, and nothing is sent without a key or a valid number", async () => {
  const custom = fake([{ status: 200, body: { success: true } }]);
  await raselSender({ apiKey: "k", fetch: custom.fetcher, smsChannel: "int_sms", whatsappChannel: "official_whatsapp" })(message("whatsapp"));
  assert.equal(custom.sent[0].body.channel, "official_whatsapp");

  const none = fake([]);
  assert.equal(await raselSender({ apiKey: "", fetch: none.fetcher })(message("sms")), false);
  assert.equal(await raselSender({ apiKey: "k", fetch: none.fetcher })({ ...message("sms"), phoneNumber: "abc" }), false);
  assert.equal(none.sent.length, 0);
});

test("a refusal on both channels is a failed send", async () => {
  const refused = fake([{ status: 402, body: { success: false, code: "INSUFFICIENT_BALANCE" } }, { status: 200, body: { success: false } }]);
  assert.equal(await raselSender({ apiKey: "k", fetch: refused.fetcher })(message("whatsapp")), false);
  const sms = fake([{ status: 503, body: {} }]);
  assert.equal(await raselSender({ apiKey: "k", fetch: sms.fetcher })(message("sms")), false);
  assert.equal(sms.sent.length, 1, "an SMS that fails is not sent again on another channel");
});

test("the message is worded so the browser, iPhone and Android offer to fill the code in", () => {
  const text = otpText("482193");
  const lines = text.split("\n");
  // The code early in the first line (Android keyboards and iPhone suggest it), and the WebOTP / domain-bound line
  // last: «@<host of the marketer web> #<code>», so Chrome on Android and Safari fill it in on web.nature-care.net only.
  assert.match(lines[0], /482193/);
  assert.equal(lines.at(-1), "@web.nature-care.net #482193");
  assert.ok(text.length <= 70, "one Unicode SMS segment is 70 characters: " + text.length);
  assert.equal(otpText("482193", "preview.example.test").split("\n").at(-1), "@preview.example.test #482193");
});
