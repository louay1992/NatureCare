import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const endpoint = "https://dashboard.nature-care.net/api/training";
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
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.error || "تعذر الاتصال بالتدريب."), {
      status: response.status,
    });
  return result;
}
function Action({
  label,
  onPress,
  disabled = false,
  secondary = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  secondary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[S.button, secondary && S.secondary, disabled && S.disabled]}
    >
      <Text style={[S.buttonText, secondary && S.secondaryText]}>{label}</Text>
    </Pressable>
  );
}
export default function TrainingAccess({ onExit }: { onExit: () => void }) {
  const [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [code, setCode] = useState("");
  const [challenge, setChallenge] = useState(""),
    [expiry, setExpiry] = useState(0),
    [now, setNow] = useState(0);
  const [model, setModel] = useState<Model | null>(null),
    [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [sessionReady, setSessionReady] = useState(false);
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
      setMessage(e instanceof Error ? e.message : "تعذرت العملية.");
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
    setNow(Date.now());
    setExpiry(Date.now() + data.expiresIn * 1000);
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
    const q = Number(digits(quantity));
    if (!Number.isInteger(q) || q < 1 || q > 20)
      throw Error("اختر كمية بين 1 و20.");
    if (!request.current) {
      // The service issues a UUID so retries work on native runtimes without Web Crypto.
      const r = (await call({
        action: "request-id",
        session: token.current,
      })) as { request?: string };
      if (!r.request) throw Error("تعذر تجهيز طلب التدريب.");
      request.current = { request: r.request, quantity: q };
    }
    await call({ action: "order", session: token.current, ...request.current });
    request.current = null;
    await show();
  }
  const seconds = Math.max(0, Math.ceil((expiry - now) / 1000)),
    wait = Math.max(0, seconds - 270);
  const input = (
    label: string,
    value: string,
    set: (v: string) => void,
    kind: "phone" | "password" | "code" | "quantity",
  ) => (
    <View style={S.field}>
      <Text style={S.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={[S.input, kind === "code" && S.otp]}
        value={value}
        onChangeText={set}
        editable={!busy}
        keyboardType={kind === "password" ? "default" : "number-pad"}
        secureTextEntry={kind === "password"}
        maxLength={
          kind === "phone"
            ? 10
            : kind === "code"
              ? 6
              : kind === "quantity"
                ? 2
                : 128
        }
        autoComplete={
          kind === "code"
            ? "one-time-code"
            : kind === "password"
              ? "password"
              : "off"
        }
      />
    </View>
  );
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={S.canvas}
    >
      <View style={S.card}>
        <Text style={S.brand}>NatureCare</Text>
        <Text style={S.tag}>بيئة التدريب</Text>
        <Text style={S.title}>
          {model
            ? model.user.name
            : challenge
              ? "تحقّق من الدخول"
              : "دخول حساب التجربة"}
        </Text>
        {model ? (
          <>
            <Text style={S.label}>{labels[model.user.role]}</Text>
            {model.user.role === "supervisor" && (
              <>
                <Text style={S.label}>مسوّقات فريقي</Text>
                {model.members?.map((m) => (
                  <View style={S.row} key={m.id}>
                    <Text style={S.label}>{m.name}</Text>
                    {m.approved ? (
                      <Text>عضوية معتمدة</Text>
                    ) : (
                      <Action
                        label="موافقة"
                        disabled={busy}
                        onPress={() =>
                          void run(() =>
                            mutate({ action: "approve", id: m.id }),
                          )
                        }
                      />
                    )}
                  </View>
                ))}
              </>
            )}
            {model.user.role === "marketer" &&
              (model.user.approved ? (
                <>
                  {input(
                    "عدد قطع طلب التدريب",
                    quantity,
                    setQuantity,
                    "quantity",
                  )}
                  <Action
                    label="إرسال للكابتن"
                    disabled={busy}
                    onPress={() => void run(order)}
                  />
                </>
              ) : (
                <Text style={S.label}>بانتظار موافقة مشرفة الفريق.</Text>
              ))}
            {model.orders?.map((o) => (
              <View style={S.row} key={o.id}>
                <Text style={S.label}>
                  {o.quantity} قطعة · {stages[o.status]}
                </Text>
                {model.user.role === "captain" && o.status !== "delivered" && (
                  <Action
                    disabled={busy}
                    label={
                      o.status === "assigned" ? "بدء التوصيل" : "تأكيد التسليم"
                    }
                    onPress={() =>
                      void run(() =>
                        mutate({
                          action: "advance",
                          id: o.id,
                          to:
                            o.status === "assigned"
                              ? "in_delivery"
                              : "delivered",
                        }),
                      )
                    }
                  />
                )}
              </View>
            ))}
            <Action
              secondary
              label="تحديث الحالة"
              disabled={busy}
              onPress={() => void run(show)}
            />
          </>
        ) : challenge ? (
          <>
            <Text style={S.label}>رمز التجربة 246810</Text>
            {input("رمز التحقق", code, setCode, "code")}
            <Text style={S.tag}>
              {seconds
                ? "الصلاحية " +
                  Math.floor(seconds / 60) +
                  ":" +
                  String(seconds % 60).padStart(2, "0")
                : "انتهت الصلاحية"}
            </Text>
            <Action
              label="تأكيد الدخول"
              disabled={busy || !seconds || code.length !== 6}
              onPress={() => void run(verify)}
            />
            <Action
              secondary
              label={wait ? "إعادة الإرسال بعد " + wait + " ث" : "إعادة إرسال"}
              disabled={busy || !!wait || !seconds}
              onPress={() => void run(() => begin(true))}
            />
            <Action
              secondary
              label="تغيير الرقم"
              disabled={busy}
              onPress={() => {
                setChallenge("");
                setCode("");
                setMessage("");
              }}
            />
          </>
        ) : sessionReady ? (
          <Action
            label="إعادة تحميل الحساب"
            disabled={busy}
            onPress={() => void run(show)}
          />
        ) : (
          <>
            {input("الرقم التجريبي", phone, setPhone, "phone")}
            {input("كلمة المرور", password, setPassword, "password")}
            <Action
              label="متابعة"
              disabled={busy || phone.length !== 10 || !password}
              onPress={() => void run(() => begin())}
            />
          </>
        )}
        {busy && <ActivityIndicator color="#285b47" />}
        {!!message && (
          <Text accessibilityLiveRegion="polite" style={S.error}>
            {message}
          </Text>
        )}
        <Action
          secondary
          label="خروج من التدريب"
          disabled={busy}
          onPress={() =>
            void run(async () => {
              if (token.current)
                await call({ action: "logout", session: token.current });
              token.current = "";
              onExit();
            })
          }
        />
      </View>
    </ScrollView>
  );
}
const S = StyleSheet.create({
  canvas: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f5f6f1",
    paddingHorizontal: 18,
    paddingVertical: 50,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    borderRadius: 22,
    padding: 22,
    gap: 13,
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "#dae3d9",
  },
  brand: { fontSize: 23, color: "#173f36", fontWeight: "700" },
  tag: { textAlign: "right", color: "#596c5d", fontSize: 14 },
  title: {
    textAlign: "right",
    color: "#173f36",
    fontWeight: "700",
    fontSize: 25,
  },
  label: { textAlign: "right", color: "#314939", fontSize: 16 },
  field: { gap: 6 },
  input: {
    padding: 12,
    borderWidth: 1,
    borderColor: "#b8c8b7",
    borderRadius: 10,
    fontSize: 18,
    color: "#173f36",
    backgroundColor: "#fff",
  },
  otp: { textAlign: "center", letterSpacing: 6, fontSize: 27 },
  button: {
    backgroundColor: "#214b3d",
    borderRadius: 10,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  secondary: { backgroundColor: "#eaf0e7" },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 16 },
  secondaryText: { color: "#214b3d" },
  disabled: { opacity: 0.55 },
  error: { color: "#933e31", textAlign: "right" },
  row: {
    gap: 8,
    paddingVertical: 10,
    borderBottomColor: "#e3e8df",
    borderBottomWidth: 1,
  },
});
