// The place where he learns the work: another server, no real order and no money. The same gestures as the real ones, and it says so on every
// page of it. What the server knows of a trial order is its pieces and where it stands.
import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { CodeField, Field, HoldButton, L, LeafButton, Note, PageScroll, PaperPage, Quantity, RoundButton, Row, Rows, Section, StateWord, useLeaf } from "@naturecare/ui";
import { PIECES, countAr } from "../domain/arabic";
import { EdgeFrame } from "./Stops";

const endpoint = Platform.OS === "web" ? "/api/training" : "https://dashboard.nature-care.net/api/training";
const labels: Record<string, string> = {
  marketer: "مسوّقة",
  supervisor: "مشرفة فريق",
  manager: "مديرة مبيعات",
  captain: "كابتن توصيل",
  admin: "إداري",
};
const stages: Record<string, string> = {
  assigned: "مسند",
  in_delivery: "قيد التوصيل",
  delivered: "تم التسليم",
};
type Model = {
  user: { role: string; name: string; approved: boolean };
  members?: { id: string; name: string; approved: boolean }[];
  orders?: { id: string; quantity: number; status: string }[];
};
type Result = Partial<Model> & {
  challenge?: string;
  expiresIn?: number;
  session?: string;
  error?: string;
};
const digits = (v: string) =>
  v
    .replace(/[٠-٩]/g, (c) => String("٠١٢٣٤٥٦٧٨٩".indexOf(c)))
    .replace(/[۰-۹]/g, (c) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(c)));
async function call(input: Record<string, unknown>): Promise<Result> {
  const response = await fetch(endpoint, {
    method: "POST",
    ...(Platform.OS === "web" ? { credentials: "omit" as const } : {}),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.error || "تعذّر الاتصال بالتدريب."), {
      status: response.status,
    });
  return result;
}
const clockNow = () => Date.now();
export default function TrainingAccess({ onExit }: { onExit: () => void }) {
  const [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState("");
  const [challenge, setChallenge] = useState(""),
    [expiry, setExpiry] = useState(0),
    [now, setNow] = useState(0);
  const [model, setModel] = useState<Model | null>(null),
    [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [sessionReady, setSessionReady] = useState(false), [visible, setVisible] = useState(false), [missing, setMissing] = useState(false);
  const c = useLeaf();
  const token = useRef(""),
    lock = useRef(false),
    request = useRef<{ request: string; quantity: number } | null>(null);
  useEffect(() => {
    if (!challenge) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [challenge]);
  async function run(task: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      if ((e as { status?: number }).status === 401 && token.current) {
        token.current = "";
        setSessionReady(false);
        setModel(null);
        setChallenge("");
      }
      setMessage(e instanceof Error ? e.message : "تعذّرت العملية.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function show() {
    const data = await call({ action: "view", session: token.current });
    if (!data.user) throw Error("تعذّر قراءة الدور.");
    setModel({ user: data.user, members: data.members, orders: data.orders });
  }
  async function begin(resend = false) {
    const data = await call(
      resend
        ? { action: "resend", challenge }
        : { action: "login", phone: digits(phone), password },
    );
    if (!data.challenge || !data.expiresIn) throw Error("تعذّر بدء التحقق.");
    setCode("");
    setPassword("");
    setChallenge(data.challenge);
    const at = clockNow();
    setNow(at);
    setExpiry(at + data.expiresIn * 1000);
  }
  async function verify() {
    const data = await call({
      action: "verify",
      challenge,
      code: digits(code),
    });
    if (!data.session) throw Error("تعذّر تأكيد الرمز.");
    token.current = data.session;
    setSessionReady(true);
    setChallenge("");
    setCode("");
    await show();
  }
  async function mutate(input: Record<string, unknown>) {
    await call({ ...input, session: token.current });
    await show();
  }
  async function order() {
    const q = quantity;
    if (!Number.isInteger(q) || q < 1 || q > 20)
      throw Error("اختر كمية بين 1 و20.");
    if (!request.current) {
      // The service issues a UUID so retries work on native runtimes without Web Crypto.
      const r = (await call({
        action: "request-id",
        session: token.current,
      })) as { request?: string };
      if (!r.request) throw Error("تعذّر تجهيز طلب التدريب.");
      request.current = { request: r.request, quantity: q };
    }
    await call({ action: "order", session: token.current, ...request.current });
    request.current = null;
    await show();
  }
  const seconds = Math.max(0, Math.ceil((expiry - now) / 1000)),
    wait = Math.max(0, seconds - 270);
  const leave = () => void run(async () => {
    if (token.current) await call({ action: "logout", session: token.current });
    token.current = "";
    onExit();
  });
  const again = () => { setChallenge(""); setCode(""); setMessage(""); };
  const ask = () => {
    if (digits(phone).length !== 10 || !password) { setMissing(true); return; }
    setMissing(false);
    void run(() => begin());
  };
  const clock = (n: number) => Math.floor(n / 60) + ":" + String(n % 60).padStart(2, "0");
  const role = model ? labels[model.user.role] ?? model.user.role : "";
  const step = model ? "work" : challenge ? "code" : sessionReady ? "reload" : "enter";
  const title = { work: "تتدرّب بدور " + role, code: "رمز الدخول", reload: "دخول التدريب", enter: "دخول التدريب" }[step];
  const foot = {
    enter: <LeafButton label="اطلب الرمز" busy={busy} soft={digits(phone).length !== 10 || !password} onPress={ask} />,
    code: <>
      <LeafButton label="ادخل إلى التدريب" busy={busy} disabled={!seconds} soft={code.length !== 6} onPress={() => { if (code.length === 6) void run(verify); }} />
      <LeafButton kind="text" size="small" label="غيّر الرقم" disabled={busy} onPress={again} style={{ alignSelf: "center" }} />
    </>,
    reload: <LeafButton label="أعد تحميل الحساب" icon="refresh" busy={busy} onPress={() => void run(show)} />,
    work: <LeafButton kind="second" label="اخرج من التدريب" busy={busy} onPress={leave} />,
  }[step];
  return (
    <EdgeFrame back={step === "code" ? again : leave} backLabel={step === "code" ? "رجوع إلى الرقم" : "اخرج من التدريب"}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={Platform.OS !== "web"}>
        <PaperPage testID="training" title={title} foot={foot}
          fixed={<Note icon="info" tone="info">بيئة تدريب. لا طلب حقيقي ولا مال هنا.</Note>}
          tools={step === "work" ? <RoundButton icon="refresh" label="حدّث التدريب" disabled={busy} onPress={() => void run(show)} /> : undefined}>
          <PageScroll gap={16} contentContainerStyle={{ paddingTop: 14 }}>
            {!!message && <Note alert icon="unavailable" tone="bad">{message}</Note>}
            {step === "enter" && <>
              <Field label="الرقم التجريبي" ltr value={phone} onChangeText={setPhone} editable={!busy} keyboardType="number-pad" maxLength={10} autoComplete="off"
                help="تعطيك الإدارة رقماً وكلمة مرور للتدريب" error={missing && digits(phone).length !== 10 ? "الرقم التجريبي 10 أرقام." : undefined} />
              <Field label="كلمة المرور" ltr value={password} onChangeText={setPassword} editable={!busy} secureTextEntry={!visible} maxLength={128} autoComplete="password" onSubmitEditing={ask} error={missing && !password ? "اكتب كلمة مرور التدريب." : undefined}
                end={<RoundButton quiet icon={visible ? "eyeoff" : "eye"} label={visible ? "أخفِ كلمة المرور" : "أظهر كلمة المرور"} onPress={() => setVisible(!visible)} style={{ marginLeft: -13 }} />} />
            </>}
            {step === "code" && <>
              <L>رمز التجربة ثابت: <L weight={800} size={19}>246810</L></L>
              <CodeField label="رمز التحقق" length={6} value={code} onChange={(next) => setCode(digits(next))} editable={!busy} help={seconds ? "صالح " + clock(seconds) : "انتهت صلاحية الرمز. غيّر الرقم أو اطلب رمزاً جديداً."} />
              <LeafButton kind="text" size="small" label={wait ? "إعادة الإرسال بعد " + clock(wait) : "أعد إرسال الرمز"} disabled={busy || !!wait || !seconds} onPress={() => void run(() => begin(true))} style={{ alignSelf: "flex-end", marginRight: -10 }} />
            </>}
            {step === "reload" && <L color={c.muted}>أنت داخل التدريب، ولم تصل بيانات الحساب بعد.</L>}
            {model && <>
              {model.user.role === "supervisor" && <View>
                <Section title="مسوّقات فريقي" first />
                <Rows>{model.members?.map((m) => <Row key={m.id} icon="user" title={m.name} note={m.approved ? "عضوية معتمدة" : "تنتظر موافقتك"} tone={m.approved ? undefined : "warn"}
                  end={m.approved ? undefined : <LeafButton kind="second" size="small" label="وافق" name={"وافق على " + m.name} disabled={busy} onPress={() => void run(() => mutate({ action: "approve", id: m.id }))} />} />)}</Rows>
              </View>}
              {model.user.role === "marketer" && (model.user.approved ? <View style={{ gap: 12 }}>
                <Section title="أرسل طلباً تجريبياً" first />
                <Quantity value={quantity} onChange={setQuantity} min={1} max={20} label="عدد القطع" busy={busy} />
                <LeafButton label="أرسله للكابتن" busy={busy} onPress={() => void run(order)} />
              </View> : <Note icon="clock" tone="warn">تنتظر موافقة مشرفة الفريق.</Note>)}
              {!!model.orders?.length && <View style={{ gap: 18 }}>
                {model.orders.map((o, i) => (
                  <View key={o.id} style={{ gap: 10 }}>
                    <Row icon="bag" title={"طلب تجريبي " + (i + 1)} note={countAr(o.quantity, PIECES)} style={{ minHeight: 56, paddingVertical: 0 }}
                      end={<StateWord icon={o.status === "delivered" ? "checkc" : o.status === "in_delivery" ? "motorcycle" : "bag"} tone={o.status === "delivered" ? "good" : "plain"} label={stages[o.status] ?? o.status} />} />
                    {model.user.role === "captain" && o.status === "assigned" && <LeafButton icon="motorcycle" label="ابدأ التوصيل" busy={busy} onPress={() => void run(() => mutate({ action: "advance", id: o.id, to: "in_delivery" }))} />}
                    {model.user.role === "captain" && o.status === "in_delivery" && <HoldButton label="سلّمت للزبون" busyLabel="نسجّل التسليم" busy={busy} onDone={() => void run(() => mutate({ action: "advance", id: o.id, to: "delivered" }))} />}
                  </View>
                ))}
              </View>}
              {!model.orders?.length && !["supervisor", "marketer"].includes(model.user.role) && <L color={c.muted}>لا طلبات تجريبية بعد. اضغط زر التحديث في الأعلى بعد أن تُرسل المسوّقة طلباً.</L>}
            </>}
          </PageScroll>
        </PaperPage>
      </KeyboardAvoidingView>
    </EdgeFrame>
  );
}
