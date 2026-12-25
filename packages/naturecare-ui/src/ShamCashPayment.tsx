// One payment journey in both apps. The surrounding sheet owns scrolling, keyboard room and Back.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Platform, Pressable, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { AnimatedLogo } from "./AnimatedLogo";
import { CopyCode } from "./CopyCode";
import { Landing } from "./Landing";
import { QrCode } from "./QrCode";
import { StateGlyph } from "./StateGlyph";
import { T, rtlRow, useType } from "./internal";
import { canProceed, noticeDuration, paymentTitle, transactionDigits, type TsaIntent } from "./shamCash";
import { useReduceMotion, useUITheme } from "./theme";

export type { TsaIntent };
type Props = {
  intent: TsaIntent;
  request: (action: "get" | "forgot" | "cancel", input: { id: string; tx?: string }) => Promise<TsaIntent | null>;
  onChange: (item: TsaIntent) => void;
  copy: (value: string) => Promise<void>;
  paste: () => Promise<string>;
  matrix: (value: string) => readonly (readonly boolean[])[];
  active?: boolean;
  hidden?: boolean;
  captain?: boolean;
  share?: React.ReactNode;
  onClose?: () => void;
  onCancel?: () => void;
};

function Action({ label, onPress, testID, secondary, disabled, danger }: {
  label: string; onPress: () => void; testID?: string; secondary?: boolean; disabled?: boolean; danger?: boolean;
}) {
  const t = useUITheme();
  const reduced = useReduceMotion();
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => ({
      minHeight: 46, justifyContent: "center", borderRadius: t.radius.md, paddingHorizontal: 10, paddingVertical: 6,
      backgroundColor: disabled ? t.surfaceAlt : danger ? t.dangerSoft : secondary ? t.brandSoft : t.brandFill ?? t.brand,
      opacity: pressed ? 0.8 : 1, transform: [{ scale: pressed && !reduced ? 0.985 : 1 }],
    })}>
    <T bold center size={14} color={disabled ? t.inkSoft : danger ? t.danger : secondary ? t.brand : t.onBrand}>{label}</T>
  </Pressable>;
}

function ReceiptExample() {
  const t = useUITheme();
  const [big, enlarge] = useState(false);
  return <Pressable accessibilityRole="button" testID="tsa-example" onPress={() => enlarge(!big)} style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
    accessibilityState={{ expanded: big }} accessibilityLabel={`${big ? "تصغير" : "تكبير"} مثال الإيصال. رقم العملية في السطر الثاني على اليسار فوق تاريخ العملية.`}>
    <Landing from={{ scale: 0.96 }} key={String(big)} style={{ borderColor: t.line, borderWidth: 1, borderRadius: t.radius.md,
      padding: big ? 12 : 8, backgroundColor: t.surface, gap: big ? 12 : 5 }}>
      <View style={[rtlRow, { justifyContent: "space-between" }]}>
        <T size={12} bold color={t.goldInk} style={{ backgroundColor: t.goldSoft, paddingHorizontal: 8, borderRadius: t.radius.sm }}>مثال توضيحي</T>
        <T bold size={12} color={t.brand}>{big ? "تصغير المثال" : "تكبير المثال"}</T>
      </View>
      <T center size={big ? 18 : 14} bold>العملية</T>
      <View style={[rtlRow, { gap: 4, flexWrap: "wrap" }]}>
        <T size={big ? 15 : 12} style={{ flexGrow: 1 }}>رقم العملية</T>
        <Svg width={22} height={18} viewBox="0 0 22 18">
          <Path d="M20 9H2M9 2L2 9L9 16" stroke={t.success} strokeWidth={2} fill="none" strokeLinecap="round" />
        </Svg>
        <T size={big ? 20 : 14} bold color={t.success} style={{ borderWidth: 2, borderRadius: t.radius.sm, borderColor: t.success, paddingHorizontal: 6 }}>123456789</T>
      </View>
      <T size={big ? 15 : 12} color={t.inkSoft}>تاريخ العملية</T>
    </Landing>
  </Pressable>;
}

// Typing the code (even exactly) never acknowledges copying. Web paste events need a native listener
// because RN Web filters DOM-only props. Native reads happen only on an explicit press.
function ConfirmPaste({ paste, code, confirm }: Pick<Props, "paste"> & { code: string; confirm: () => void }) {
  const t = useUITheme();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [error, fail] = useState("");
  const check = (text: string) => text === code ? confirm() : fail("المحتوى الملصق لا يطابق الرمز. يرجى نسخه كاملاً.");
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = input.current as unknown as HTMLInputElement;
    const pasted = (event: ClipboardEvent) => {
      event.preventDefault();
      if (event.isTrusted && event.clipboardData) check(event.clipboardData.getData("text/plain"));
    };
    node.addEventListener("paste", pasted);
    return () => node.removeEventListener("paste", pasted);
  });
  return <View style={{ gap: 6 }}>
    {Platform.OS === "web" && <TextInput testID="tsa-manual" ref={input} accessibilityLabel="لصق رمز الدفع" value=""
      placeholder="لصق الرمز هنا لتأكيد النسخ" placeholderTextColor={t.inkSoft}
      onChangeText={() => fail("يجب لصق الرمز المنسوخ. الكتابة وحدها لا تؤكّد النسخ.")}
      style={{ fontFamily: t.font.regular, color: t.ink, textAlign: "right", borderWidth: 1, borderRadius: t.radius.sm,
        borderColor: t.fieldLine ?? t.inkSoft, minHeight: 46, paddingHorizontal: 12 }} />}
    <Action label="لصق الرمز من الحافظة" secondary onPress={() => void paste().then(check, () => fail("تعذّر الوصول إلى الحافظة. يرجى السماح باللصق أو إعادة محاولة النسخ."))} />
    {!!error && <T size={13} color={t.danger} accessibilityLiveRegion="polite">{error}</T>}
  </View>;
}

function useForeground(active: boolean) {
  const visible = () => AppState.currentState !== "background" && AppState.currentState !== "inactive" &&
    (Platform.OS !== "web" || typeof document === "undefined" || !document.hidden);
  const [front, setFront] = useState(visible);
  useEffect(() => {
    const update = () => setFront(visible());
    const subscription = AppState.addEventListener("change", update);
    if (Platform.OS === "web") document.addEventListener("visibilitychange", update);
    update();
    return () => {
      subscription.remove();
      if (Platform.OS === "web") document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return active && front;
}

function BeforeTransfer({ intent, captain, paste, copy, active, proceed }: Pick<Props, "intent" | "captain" | "paste" | "copy" | "active"> & { proceed: () => void }) {
  const t = useUITheme();
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const finished = elapsed >= noticeDuration;
  const clock = useRef(0);
  useEffect(() => {
    if (!active || finished) return;
    const start = performance.now();
    const read = () => Math.min(noticeDuration, clock.current + performance.now() - start);
    const timer = setInterval(() => setElapsed(read()), 125);
    return () => { clearInterval(timer); clock.current = read(); };
  }, [active, finished]);
  const ready = canProceed(elapsed, copied);
  return <Landing from="left" style={{ gap: 10 }}>
    <View style={[rtlRow, { gap: 8 }]}>
      <StateGlyph meaning="attention" />
      <T bold size={18} accessibilityRole="header">قبل التحويل</T>
    </View>
    <T size={14}>{captain ? "انسخ رمز الدفع وضعه" : "انسخي رمز الدفع وضعيه"} في خانة الملاحظات عند التحويل عبر شام كاش. عند وصول الحوالة مع الرمز، سنتحقّق منها تلقائياً دون طلب رقم العملية.</T>
    <CopyCode exact testID="tsa-note" label="رمز الدفع" code={intent.code} onCopy={async value => {
      try { await copy(value); setCopied(true); return true; }
      catch { setManual(true); return false; }
    }} failedLabel="تعذّر النسخ. يمكن تحديد الرمز ونسخه يدوياً ثم لصقه للتأكيد." />
    {manual && !copied && <ConfirmPaste code={intent.code} paste={paste} confirm={() => setCopied(true)} />}
    <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]}>
      {copied && <StateGlyph size={20} meaning="done" />}
      <T size={13} bold color={copied ? t.success : t.inkSoft} style={{ flexGrow: 1 }} accessibilityLiveRegion="polite">{copied ? "تمّ نسخ الرمز" : "بانتظار النسخ"}</T>
      <T size={13} color={t.inkSoft}>{finished ? "اكتمل الوقت" : `تبقّى ${Math.ceil((noticeDuration - elapsed) / 1000)} ث`}</T>
    </View>
    <View style={{ height: 4, backgroundColor: t.surfaceAlt, alignItems: "flex-end", borderRadius: 4 }}>
      <View style={{ height: 4, backgroundColor: ready ? t.success : t.gold, width: `${100 * elapsed / noticeDuration}%`, borderRadius: 4 }} />
    </View>
    <Action label="فهمت" disabled={!ready || !active} testID="tsa-proceed" onPress={proceed} />
  </Landing>;
}

function Destination({ intent, copy, matrix, share, hidden }: Props) {
  const t = useUITheme();
  const qr = useMemo(() => {
    try { return matrix(intent.wallet); } catch { return null; }
  }, [intent.wallet, matrix]);
  const copyExact = async (value: string) => { await copy(value); return true; };
  return <Landing from="left" style={{ gap: 8 }}>
    {qr && <QrCode matrix={qr} size={160} testID="tsa-wallet-qr" label="رمز محفظة الإدارة في شام كاش" style={{ alignSelf: "center" }} />}
    <CopyCode exact testID="tsa-wallet" code={intent.wallet} label="محفظة الإدارة في شام كاش" onCopy={copyExact}
      failedLabel="تعذّر النسخ. يمكن تحديد عنوان المحفظة ونسخه يدوياً." />
    {intent.source === "personal" ? <T size={14} color={t.brand}>حوّل من محفظتك الأساسية الموثّقة فقط. اترك الملاحظات فارغة وسنتحقّق من الوصول تلقائياً.</T> : <>
    <CopyCode exact testID="tsa-repeat" code={intent.code} label="رمز الدفع لملاحظات الحوالة" onCopy={copyExact}
      failedLabel="تعذّر النسخ. يمكن تحديد الرمز ونسخه يدوياً." />
    <T size={13} color={t.inkSoft}>بعد نسخ العنوان، يلزم نسخ رمز الدفع مجدداً ووضعه وحده في الملاحظات.</T>
    {intent.kind === "captain" && <T size={13} color={t.goldInk} style={{ backgroundColor: t.goldSoft, padding: 8, borderRadius: t.radius.sm }}>استخدم المحفظة الأخرى بإذن صاحبها لهذه الدفعة فقط.</T>}
    </>}
    {!hidden && share}
  </Landing>;
}

function PaymentReceipt({ intent, hidden }: Pick<Props, "intent" | "hidden">) {
  const t = useUITheme();
  const data = (intent.receipt ?? {}) as { entry_id?: number; order_no?: number; request_no?: number; balance?: number };
  const id = intent.kind === "sale" ? data.order_no : intent.kind === "captain" ? data.request_no : data.entry_id;
  const title = intent.kind === "sale" ? "إيصال دفع الطلب" : intent.kind === "captain" ? "إيصال التسديد" : "إيصال الإيداع";
  const balance = data.balance;
  const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  return <Landing from="below" delay={90} style={{ gap: 8, padding: 14, borderRadius: t.radius.md, borderWidth: 1, borderColor: t.line, backgroundColor: t.surface }}>
    <T size={16} bold color={t.brand}>{id ? `${title} · ${id}` : title}</T>
    <View style={{ borderTopWidth: 1, borderStyle: "dashed", borderColor: t.line }} />
    <T size={14}>شام كاش · {intent.kind === "sale" ? "استلمت الإدارة كامل المبلغ" : intent.kind === "captain"
      ? intent.scope === "shipping" ? "عهدة الشحن" : "عهدة التوصيل" : "الرصيد المالي"}</T>
    {typeof balance === "number" && <T size={14} bold>{intent.kind === "captain" ? "العهدة بعد التسديد" : "الرصيد بعد الاعتماد"} · {hidden ? "••••" : `⁦${formatter.format(balance)}⁩ ل.س`}</T>}
    {intent.paid_at && <T size={13} color={t.inkSoft}>{new Date(intent.paid_at).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" })}</T>}
  </Landing>;
}

function Payment(props: Props) {
  const { intent, active = true, hidden, captain, paste, onCancel, onClose } = props;
  const { theme: t, px } = useType();
  const front = useForeground(active);
  const [panel, show] = useState<"gate" | "destination" | "forgot" | "cancel">("gate");
  const [tx, setTx] = useState("");
  const [error, fail] = useState("");
  const [offline, setOffline] = useState(false);
  const [paused, setPaused] = useState(false);
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(Date.now);
  const pending = intent.status === "pending";
  const expired = pending && !(Date.parse(intent.expires_at) > now);
  const personal = intent.kind === "captain" && intent.source === "personal";
  const destination = panel === "destination" || (personal && panel === "gate");
  const mayPay = pending && !intent.forgot && !expired;
  const paid = intent.status === "paid";
  const feedback = paid ? "done" : intent.status === "review" ? "attention" : "info";
  const hint = intent.status === "review" ? "تراجع الإدارة الحوالة. يُرجى عدم تكرار التحويل."
    : intent.status === "cancelled" || expired || intent.status === "expired" ? "لا تستخدم هذا الرمز. إذا سبق التحويل، يُرجى التواصل مع الإدارة."
    : pending && intent.forgot ? "سنتحقّق من الحوالة المسجّلة. لا حاجة إلى إدخال الرقم مجدداً."
    : "";
  const operations = useRef(props);
  const sequence = useRef(0);
  const saving = useRef(false);
  const refreshing = useRef(false);
  useEffect(() => { operations.current = props; });
  useEffect(() => () => { sequence.current++; }, [intent.status, intent.forgot]);

  const run = async (action: "get" | "forgot" | "cancel", number?: string) => {
    const write = action !== "get";
    if (saving.current || (!write && refreshing.current)) return;
    if (write) { saving.current = true; setWorking(true); fail(""); }
    else refreshing.current = true;
    const generation = ++sequence.current;
    try {
      const updated = await operations.current.request(action, { id: intent.id, ...(number && { tx: number }) });
      if (generation !== sequence.current) return;
      if (!updated || updated.id !== intent.id) throw new Error();
      setOffline(false);
      if (write) show("gate");
      operations.current.onChange(updated);
      if (action === "cancel" && updated.status === "cancelled") operations.current.onCancel?.();
    } catch {
      if (generation === sequence.current) {
        setOffline(true);
        if (write) fail("تعذّر التأكد من الحفظ. يُرجى تحديث حالة الطلب قبل المحاولة مجدداً.");
      }
    } finally {
      if (write) { saving.current = false; setWorking(false); }
      else refreshing.current = false;
    }
  };
  const lastRun = useRef(run);
  useEffect(() => { lastRun.current = run; });
  useEffect(() => {
    if (!front || !pending) return;
    setNow(Date.now());
    setPaused(false);
    const stop = performance.now() + 10 * 60_000;
    const interval = setInterval(() => {
      setNow(Date.now());
      if (performance.now() >= stop) { clearInterval(interval); setPaused(true); return; }
      void lastRun.current("get");
    }, 12_000);
    return () => clearInterval(interval);
  }, [front, pending]);
  const expiry = Date.parse(intent.expires_at);
  useEffect(() => {
    if (!front || !pending || expired) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, expiry - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [front, pending, expired, expiry]);

  const notice = expired ? "انتهت صلاحية رمز الدفع" : paymentTitle(intent, offline || paused);
  const edit = (value: string) => { setTx(transactionDigits(value)); fail(""); };
  const numberValid = /^[0-9]{1,32}$/.test(tx);
  const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(intent.amount);
  const gap = t.density === "compact" ? 8 : 12;
  return <View style={{ gap }} testID="tsa-payment">
    <Landing key={notice} from="below" accessibilityLiveRegion="polite" style={[rtlRow, {
      gap, padding: gap, backgroundColor: paid ? t.successSoft : pending && !expired ? t.brandSoft : t.goldSoft, borderRadius: t.radius.md,
    }]}>
      {pending && !expired && !paused && !offline ? <AnimatedLogo variant="fetch" active={front} size={48} label="بانتظار التحقّق" />
        : paid ? <AnimatedLogo variant="done" size={48} label="تمّ الدفع" /> : <StateGlyph meaning={feedback} size={32} />}
      <View style={{ flex: 1 }}>
        <T bold size={18} testID="tsa-amount">{hidden ? "••••" : `⁦${amount}⁩ ل.س`}</T>
        <T size={14} bold color={paid ? t.success : pending && !expired ? t.brand : t.goldInk}>{notice}</T>
      </View>
    </Landing>
    {paid && <PaymentReceipt intent={intent} hidden={hidden} />}
    {!!hint && <T size={14} color={t.inkSoft}>{hint}</T>}
    {mayPay && !personal && panel === "gate" && <BeforeTransfer {...props} active={front} proceed={() => show("destination")} />}
    {mayPay && destination && !intent.delayed && <Destination {...props} />}
    {mayPay && destination && intent.delayed && <T size={14}>خدمة التحقّق متوقفة مؤقتاً. سيستأنف النظام المطابقة تلقائياً.</T>}
    {mayPay && panel === "forgot" && <Landing from="left" style={{ gap: 8 }}>
      <T bold accessibilityRole="header">أين أجد رقم عملية شام كاش؟</T>
      <ReceiptExample />
      <T size={13} color={t.inkSoft}>في إيصال الإرسال، يسار السطر الثاني فوق تاريخ العملية. المطلوب رقم حوالتك، والرقم أعلاه مثال فقط.</T>
      <T bold size={14}>رقم عملية شام كاش</T>
      <View style={[rtlRow, { gap: 6 }]}>
        <TextInput testID="tsa-tx" value={tx} editable={!working} keyboardType="number-pad" inputMode="numeric"
          accessibilityLabel="رقم عملية شام كاش، مطلوب" autoCorrect={false} onChangeText={edit}
          style={{ flex: 1, minWidth: 0, borderWidth: 1, borderColor: t.fieldLine ?? t.inkSoft, minHeight: 48, paddingHorizontal: 10,
            borderRadius: t.radius.sm, color: t.ink, fontFamily: t.font.bold, fontSize: px(17), textAlign: "left", writingDirection: "ltr" }} />
        <Action label="لصق" disabled={working} secondary onPress={() => void paste().then(edit, () => fail("تعذّر اللصق. يمكن إدخال الرقم يدوياً."))} />
      </View>
      {!!tx && !numberValid && <T size={13} color={t.danger}>يرجى إدخال رقم العملية بالأرقام فقط.</T>}
      <Action testID="tsa-find" label="البحث عن الحوالة" disabled={working || !numberValid} onPress={() => void run("forgot", tx)} />
      <Action secondary label="رجوع" disabled={working} onPress={() => { show("gate"); fail(""); }} />
    </Landing>}
    {mayPay && panel === "cancel" && <Landing from="right" style={{ gap: 8 }}>
      <T bold>{captain ? "هل تريد إلغاء الطلب؟" : "هل تريدين إلغاء الطلب؟"}</T>
      <T size={14}>إذا تمّ التحويل، يجب إبقاء الطلب مفتوحاً حتى انتهاء التحقّق.</T>
      <Action label="لم أحوّل، إلغاء الطلب" disabled={working} danger onPress={() => void run("cancel")} />
      <Action label="إبقاء الطلب" disabled={working} secondary onPress={() => { show("gate"); fail(""); }} />
    </Landing>}
    {!!error && <T accessibilityRole="alert" color={t.danger} size={14}>{error}</T>}
    {working && <AnimatedLogo variant="save" active={front} size={42} label="جارٍ الحفظ" />}
    {mayPay && !personal && (panel === "gate" || panel === "destination") &&
      <Action testID="tsa-forgot" secondary label="حوّلت المبلغ ونسيت رمز الدفع" onPress={() => show("forgot")} />}
    {(offline || paused || intent.status === "review") && !paid && <Action secondary label="تحديث حالة الطلب" onPress={() => void run("get")} disabled={working} />}
    {mayPay && onCancel && panel === "gate" && <Action label="إلغاء الطلب" danger onPress={() => show("cancel")} />}
    {onClose && (!mayPay || panel === "destination") && <Action label="العودة" onPress={onClose} />}
  </View>;
}

export function ShamCashPayment(props: Props) {
  // Remount on a new code. A late copy, response or timer from the previous request has no effect.
  return <Payment key={JSON.stringify([props.intent.id, props.intent.code])} {...props} />;
}
