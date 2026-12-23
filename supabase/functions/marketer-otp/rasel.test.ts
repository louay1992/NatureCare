import assert from "node:assert/strict";
import { test } from "node:test";
import { raselNumber, raselSender } from "./rasel.ts";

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
  assert.equal(raselNumber("+٩٦٣ ٩٣٣-٠٠٠-١١١"), "+963933000111");
  assert.equal(raselNumber("\u200f٠٩٣٣٠٠٠١١١\u2069"), "+963933000111");
  assert.equal(raselNumber("0911234567"), "+963911234567", "the provider still supports an existing historical account");
  assert.equal(raselNumber("0933abc000111"), null);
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
  assert.deepEqual(sent[0].body, { to: "+963933000111", channel: "sms_syria", messageType: "otp", content: { otpCode: "482193" } });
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
  // The owner's choice (9 December 2026): Rasel's own short OTP wording («رمز التحقق: …») on both channels, with no
  // link or custom text, which keeps NatureCare's WhatsApp number clear of spam flags.
  assert.equal(ok.sent[0].body.messageType, "otp");
  assert.deepEqual(ok.sent[0].body.content, { otpCode: "482193" });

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

test("SMS templates keep OTP redaction and leading zeroes, never apply to WhatsApp", async () => {
  for (const surface of ["marketer","supervisor","web"] as const) {
    const {sent,fetcher}=fake([{status:200, body:{success:true}}]);
    await raselSender({apiKey:"k",fetch:fetcher})({...message("sms"),surface,code:"001234"});
    assert.deepEqual(sent[0].body.template,{key:"nc_otp_"+surface,variablesIndexed:["001234"]});
    assert.deepEqual(sent[0].body.content,{otpCode:"001234"});
    assert.equal(sent[0].body.messageType,"otp");
  }
  const {sent,fetcher}=fake([{status:400,body:{success:false}},{status:200,body:{success:true}}]);
  assert.equal(await raselSender({apiKey:"k",fetch:fetcher})({...message("sms"),surface:"web",fallback:"whatsapp"}),"whatsapp");
  assert.equal(sent[1].body.template,undefined);
});

test("no SMS fallback on acceptance uncertainty or strict SMS, no provider details in logs", async () => {
  const prior=console.warn, logs:string[]=[];
  console.warn=(...v)=>logs.push(v.join(" "));
  try {
    for(const answer of [new Error("482193"),{status:500,body:{message:"482193"}},{status:200,body:{}},{status:207,body:{success:true}}]){
      const {sent,fetcher}=fake([answer]);
      assert.equal(await raselSender({apiKey:"k",fetch:fetcher})({...message("sms"),surface:"web",fallback:"whatsapp"}),false);
      assert.equal(sent.length,1);
    }
    const {sent,fetcher}=fake([{status:400,body:{success:false,error:"482193"}}]);
    assert.equal(await raselSender({apiKey:"k",fetch:fetcher})({...message("sms"),surface:"web"}),false);
    assert.equal(sent.length,1);
    assert.doesNotMatch(logs.join(" "),/482193|0933000111/);
  } finally {console.warn=prior;}
});

test("WhatsApp failover uses the correct sales template only after a definite refusal", async () => {
  for (const [first, fallback, expected] of [
    [new Error("transport"), undefined, false],
    [{status:400,body:{success:false}}, "none", false],
    [{status:400,body:{success:false}}, undefined, "sms"],
  ] as const) {
    const {sent,fetcher}=fake([first,{status:200,body:{success:true}}]);
    assert.equal(await raselSender({apiKey:"k",fetch:fetcher})({...message("whatsapp"),surface:"supervisor",fallback}),expected);
    assert.equal(sent.length,expected ? 2 : 1);
    if(expected) assert.deepEqual(sent[1].body.template,{key:"nc_otp_supervisor",variablesIndexed:[message("sms").code]});
  }
});

// 23 December 2026: Rasel answered 502 for the WhatsApp session, so every code of the apps failed while SMS worked.
test("a WhatsApp outage (5xx answer) hands the code to SMS, except when the caller asked for WhatsApp only", async () => {
  for (const status of [500, 502, 503]) {
    const { sent, fetcher } = fake([{ status, body: { success: false } }, { status: 200, body: { success: true } }]);
    assert.equal(await raselSender({ apiKey: "k", fetch: fetcher })({ ...message("whatsapp"), surface: "marketer" }), "sms");
    assert.deepEqual(sent.map((s) => s.body.channel), ["whatsapp_user_session", "sms_syria"]);
    assert.deepEqual(sent[1].body.template, { key: "nc_otp_marketer", variablesIndexed: ["482193"] });
  }
  const strict = fake([{ status: 502 }, { status: 200, body: { success: true } }]);
  assert.equal(await raselSender({ apiKey: "k", fetch: strict.fetcher })({ ...message("whatsapp"), surface: "marketer", fallback: "none" }), false);
  assert.equal(strict.sent.length, 1);
  // Not an outage of the channel: a timeout, a conflict and a rate limit stay uncertain, so nothing is sent twice.
  for (const status of [408, 409, 429]) {
    const { sent, fetcher } = fake([{ status, body: { success: false } }, { status: 200, body: { success: true } }]);
    assert.equal(await raselSender({ apiKey: "k", fetch: fetcher })({ ...message("whatsapp"), surface: "marketer" }), false);
    assert.equal(sent.length, 1);
  }
});
