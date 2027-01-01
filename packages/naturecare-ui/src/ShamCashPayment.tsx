// One payment journey in both apps. The surrounding sheet owns scrolling, keyboard room and Back.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Keyboard, Platform, Pressable, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { SentButton, TransferAmount, TransferCopy, VerificationDialog, VerificationSeal, type Launch } from "./TransferSurface";
import { Landing } from "./Landing";
import { QrCode } from "./QrCode";
import { StateGlyph } from "./StateGlyph";
import { T, rtlRow, useType } from "./internal";
import { followPayment, type PaymentWatch, canProceed, creditedAmount, transferDifference, noticeDuration, paymentTitle, transactionDigits, type TsaIntent } from "./shamCash";
import { useReduceMotion, useUITheme } from "./theme";

export type { TsaIntent };
type Props = {
  intent: TsaIntent;
  watch?: PaymentWatch;
  request: (action: "get" | "sent" | "forgot" | "cancel", input: { id: string; tx?: string }) => Promise<TsaIntent | null>;
  onChange: (item: TsaIntent) => void;
  copy: (value: string) => Promise<void>;
  paste: () => Promise<string>;
  matrix: (value: string) => readonly (readonly boolean[])[];
  active?: boolean;
  hidden?: boolean;
  captain?: boolean;
  share?: React.ReactNode;
  simulation?: React.ReactNode;
  dock?: (node: React.ReactNode) => void;
  onClose?: () => void;
  onCancel?: () => void;
  /** An app that draws this journey in its own pages. The requests, their guards and every state stay here; without it nothing changes. */
  view?: (flow: PaymentFlow) => React.ReactNode;
};
/** Where the payment stands, and the acts it allows now, for `view`. */
export type PaymentFlow = {
  intent: TsaIntent;
  stage: "code" | "paused" | "checking" | "delayed" | "offline" | "claimed" | "review" | "refused" | "expired" | "cancelled" | "paid";
  /** The app is in front, so what counts seconds may count. */ front: boolean;
  /** From his own verified wallet: no code, no search. */ personal: boolean;
  /** The server still takes a report, a number or a cancellation from him. */ mutable: boolean;
  /** A write runs. */ working: boolean;
  error: string;
  /** The last request had no answer. */ offline: boolean;
  /** He said that it was sent, and the server has not kept it. */ unsaved: boolean;
  panel: "watch" | "forgot" | "cancel";
  open: (panel: "watch" | "forgot" | "cancel") => void;
  tx: string; txValid: boolean; setTx: (value: string) => void; pasteTx: () => void;
  sent: () => void; resend: () => void; find: () => void; cancel: () => void;
  refresh: () => Promise<void>;
};

function Action({ label, onPress, testID, secondary, disabled, danger }: {
  label: string; onPress: () => void; testID?: string; secondary?: boolean; disabled?: boolean; danger?: boolean;
}) {
  const t = useUITheme();
  const reduced = useReduceMotion();
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
    disabled={disabled} onPress={onPress} style={({ pressed }) => ({
      minHeight: 48, justifyContent: "center", borderRadius: t.radius.md, paddingHorizontal: 10, paddingVertical: 6,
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
    <Landing from={{ scale: 0.96 }} key={String(big)} style={{ borderColor: t.frame ?? t.line, borderWidth: 1, borderRadius: t.radius.md,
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
export function useCodePaste({ paste, code, confirm }: Pick<Props, "paste"> & { code: string; confirm: () => void }) {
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
  return {
    input, error,
    typed: () => fail("يجب لصق الرمز المنسوخ. الكتابة وحدها لا تؤكّد النسخ."),
    fromClipboard: () => void paste().then(check, () => fail("تعذّر الوصول إلى الحافظة. يرجى السماح باللصق أو إعادة محاولة النسخ.")),
  };
}

function ConfirmPaste(props: Pick<Props, "paste"> & { code: string; confirm: () => void }) {
  const t = useUITheme();
  const { input, error, typed, fromClipboard } = useCodePaste(props);
  return <View style={{ gap: 6 }}>
    {Platform.OS === "web" && <TextInput testID="tsa-manual" ref={input} accessibilityLabel="لصق رمز الدفع" value=""
      placeholder="لصق الرمز هنا لتأكيد النسخ" placeholderTextColor={t.inkSoft}
      onChangeText={typed}
      style={{ fontFamily: t.font.regular, color: t.ink, textAlign: "right", borderWidth: 1, borderRadius: t.radius.sm,
        borderColor: t.fieldLine ?? t.inkSoft, minHeight: 48, paddingHorizontal: 12 }} />}
    <Action label="لصق الرمز من الحافظة" secondary onPress={fromClipboard} />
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

/** The code must be copied, and the notice stand for its ten seconds, before he may say that it was sent. */
export function useTransferNotice(active: boolean) {
  const [elapsed, setElapsed] = useState(0);
  const [copied, setCopied] = useState(false);
  const finished = elapsed >= noticeDuration;
  const clock = useRef(0);
  useEffect(() => {
    if (!active || finished) return;
    const start = performance.now();
    const read = () => Math.min(noticeDuration, clock.current + performance.now() - start);
    const timer = setInterval(() => setElapsed(read()), 125);
    return () => { clearInterval(timer); clock.current = read(); };
  }, [active, finished]);
  return { elapsed, finished, copied, setCopied, ready: canProceed(elapsed, copied) };
}

function BeforeTransfer({ intent, captain, paste, copy, active, proceed }: Pick<Props, "intent" | "captain" | "paste" | "copy" | "active"> & { proceed: () => void }) {
  const t = useUITheme();
  const [manual, setManual] = useState(false);
  const { elapsed, finished, copied, setCopied, ready } = useTransferNotice(!!active);
  return <Landing from="left" style={{ gap: 12, padding: 14, borderRadius: t.radius.lg, backgroundColor: t.surface, borderWidth: 1, borderColor: t.frame ?? t.line }}>
    <View style={[rtlRow, { gap: 8 }]}>
      <View style={{ borderRadius: 16, padding: 10, backgroundColor: t.goldSoft }}><StateGlyph meaning="attention" /></View>
      <T bold size={18} accessibilityRole="header">قبل التحويل</T>
    </View>
    <T size={14}>{captain ? "انسخ رمز الدفع وضعه" : "انسخي رمز الدفع وضعيه"} في خانة الملاحظات عند التحويل عبر شام كاش. عند وصول الحوالة مع الرمز، سنتحقّق منها تلقائياً دون طلب رقم العملية.</T>
    <TransferCopy code={intent.code} label="رمز الدفع" testID="tsa-note" copy={copy}
      onCopied={() => setCopied(true)} onFailure={() => setManual(true)} />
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

function Destination({ intent, copy }: Props) {
  const t = useUITheme();
  return <Landing from="below" style={{ gap: 10 }}>
    <View style={{ backgroundColor: t.surface, borderRadius: t.radius.lg, borderWidth: 1, borderColor: t.frame ?? t.line, padding: 14, gap: 10 }}>
      <TransferCopy label="عنوان محفظة الإدارة" code={intent.wallet} testID="tsa-wallet" copy={copy} />
      {intent.source === "personal" ? <T size={14} color={t.brand}>حوّل من محفظتك الأساسية الموثّقة فقط. اترك الملاحظات فارغة وسنتحقّق من الوصول تلقائياً.</T> : <>
        <View style={{ height: 1, backgroundColor: t.line, marginTop: 4 }} />
        <TransferCopy label="رمز الدفع للملاحظات" code={intent.code} testID="tsa-repeat" copy={copy} />
        <T size={13} color={t.inkSoft}>بعد نسخ العنوان، يلزم نسخ رمز الدفع مجدداً ووضعه وحده في الملاحظات.</T>
        {intent.kind === "captain" && <T size={13} color={t.goldInk} style={{ backgroundColor: t.goldSoft, padding: 8, borderRadius: t.radius.sm }}>استخدم المحفظة الأخرى بإذن صاحبها لهذه الدفعة فقط.</T>}
      </>}
    </View>
  </Landing>;
}

function AmountChange({ intent, hidden }: Pick<Props, "intent" | "hidden">) {
  const t = useUITheme();
  const received = creditedAmount(intent);
  const deposit = intent.kind === "deposit";
  const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const lines = [
    { label: "المبلغ المطلوب", value: intent.amount },
    { label: "المبلغ المستلم", value: received, posted: true },
    { label: "الفرق", value: transferDifference(intent) },
  ];
  return <View testID="tsa-difference" style={{ gap: 12 }}>
    <View style={[rtlRow, { justifyContent: "center", gap: 8 }]}>
      <StateGlyph meaning="attention" />
      <T bold center size={19} style={{ flexShrink: 1 }} accessibilityRole="header" accessibilityLiveRegion="polite">
        {deposit ? "اختلاف في مبلغ الإيداع" : "اختلاف في مبلغ التسديد"}
      </T>
    </View>
    <View style={{ borderColor: t.frame ?? t.line, borderWidth: 1, borderRadius: t.radius.md, overflow: "hidden" }}>
      {lines.map(({ label, value, posted }, index) => <Landing key={label} from="below" delay={index * 65}
        style={[rtlRow, { paddingVertical: 10, paddingHorizontal: 12, justifyContent: "space-between", gap: 6,
          flexWrap: "wrap", backgroundColor: posted ? t.surfaceAlt : t.surface }]}>
        <T size={14} color={posted ? t.brand : t.inkSoft} bold={posted}>{label}</T>
        <T bold size={posted ? 18 : 15} color={posted ? t.brand : t.ink} style={{ fontVariant: ["tabular-nums"] }}>
          {hidden ? "••••" : `⁦${format.format(value)}⁩ ل.س`}
        </T>
      </Landing>)}
    </View>
    <Landing delay={210} from="below">
      <T bold center size={15} color={t.success} accessibilityLiveRegion="polite">
        {deposit ? "تم شحن رصيدك بالمبلغ المستلم فعلياً." : "تم خصم المبلغ المستلم فعلياً من عهدتك."}
      </T>
    </Landing>
  </View>;
}

function PaymentReceipt({ intent, hidden }: Pick<Props, "intent" | "hidden">) {
  const t = useUITheme();
  const data = (intent.receipt ?? {}) as { entry_id?: number; order_no?: number; request_no?: number; balance?: number };
  const id = intent.kind === "sale" ? data.order_no : intent.kind === "captain" ? data.request_no : data.entry_id;
  const title = intent.kind === "sale" ? "إيصال دفع الطلب" : intent.kind === "captain" ? "إيصال التسديد" : "إيصال الإيداع";
  const balance = data.balance;
  const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  return <Landing from="below" delay={90} style={{ gap: 8, padding: 14, borderRadius: t.radius.md, borderWidth: 1, borderColor: t.frame ?? t.line, backgroundColor: t.surface }}>
    <T size={16} bold color={t.brand}>{id ? `${title} · ${id}` : title}</T>
    <View style={{ borderTopWidth: 1, borderStyle: "dashed", borderColor: t.line }} />
    <T size={14}>شام كاش · {intent.kind === "sale" ? "استلمت الإدارة كامل المبلغ" : intent.kind === "captain"
      ? intent.scope === "shipping" ? "عهدة الشحن" : "عهدة التوصيل" : "الرصيد المالي"}</T>
    {typeof balance === "number" && <T size={14} bold>{intent.kind === "captain" ? "إجمالي العهدة بعد التسديد" : "الرصيد بعد الاعتماد"} · {hidden ? "••••" : `⁦${formatter.format(balance)}⁩ ل.س`}</T>}
    {!!intent.tx && <T size={14} selectable>رقم العملية · {hidden ? "••••" : `⁦${intent.tx}⁩`}</T>}
    {intent.paid_at && <T size={13} color={t.inkSoft}>{new Date(intent.paid_at).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" })}</T>}
  </Landing>;
}

/** What the server does with the transfer now, in words, or null when there is nothing to say. */
export function useVerificationWord(value: TsaIntent["verification"], active: boolean) {
  const [seconds, setSeconds] = useState(value?.next_seconds ?? null);
  useEffect(() => {
    setSeconds(value?.next_seconds ?? null);
    if (!active || value?.stage !== "waiting" || !value.next_seconds) return;
    const target = Date.now() + value.next_seconds * 1000;
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [active, value]);
  if (!active || !value || value.stage === "delayed") return null;
  return value.stage === "lookup" ? "نتحقّق من رقم العملية"
    : value.stage === "reading" ? "نراجع الحوالات الواردة"
    : seconds && seconds > 0 ? `فحص السجل التالي بعد نحو ${seconds} ث` : "بانتظار تحديث السجل";
}

function VerificationTiming({ value, active }: { value: NonNullable<TsaIntent["verification"]>; active: boolean }) {
  const t = useUITheme();
  const label = useVerificationWord(value, active);
  if (!label) return null;
  return <View testID="tsa-verification-stage" style={{ alignSelf: "center", borderRadius: t.radius.md,
    paddingHorizontal: 14, paddingVertical: 6, backgroundColor: t.brandSoft }}>
    <T center size={13} color={t.brand}>{label}</T>
  </View>;
}

function Payment(props: Props) {
  const { intent, active = true, hidden, paste, onCancel, onClose } = props;
  const { theme: t, px } = useType();
  const front = useForeground(active);
  const personal = intent.kind === "captain" && intent.source === "personal";
  const [destination, reveal] = useState(personal);
  const [panel, show] = useState<"watch" | "forgot" | "cancel" | "final">("watch");
  const [origin, launch] = useState<Launch>();
  const [reported, report] = useState(false);
  const [opened, open] = useState(false);
  const [tx, setTx] = useState("");
  const [error, fail] = useState("");
  const [offline, setOffline] = useState(false);
  const [working, setWorking] = useState(false);
  const [now, setNow] = useState(Date.now);
  const pending = intent.status === "pending";
  const paid = intent.status === "paid";
  const review = intent.status === "review";
  const expired = pending && !(Date.parse(intent.expires_at) > now);
  const checking = reported || !!intent.reported_at || intent.forgot;
  const dialog = opened || checking || !pending || expired;
  const mutable = pending && !expired && !intent.forgot && !intent.reported_elsewhere;
  const changePanel = (next: typeof panel) => { Keyboard.dismiss(); fail(""); show(next); };
  const leave = () => {
    if (panel !== "watch" && mutable) { changePanel("watch"); if (!checking) open(false); return; }
    Keyboard.dismiss();
    if (intent.status === "cancelled" && onCancel) onCancel();
    else onClose?.();
  };
  const operations = useRef(props);
  const sequence = useRef(0);
  const saving = useRef(false);
  const refreshing = useRef(false);
  useEffect(() => { operations.current = props; });
  useEffect(() => () => { sequence.current++; }, [intent.status, intent.forgot, intent.reported_at]);

  const run = async (action: "get" | "sent" | "forgot" | "cancel", number?: string) => {
    const write = action !== "get";
    if (saving.current || (!write && refreshing.current)) return;
    if (write) { saving.current = true; setWorking(true); fail(""); }
    else refreshing.current = true;
    const generation = ++sequence.current;
    try {
      const updated = await operations.current.request(action, { id: intent.id, ...(number && { tx: number }) });
      if (generation !== sequence.current) return;
      if (!updated || updated.id !== intent.id || updated.kind !== intent.kind || updated.amount !== intent.amount ||
          updated.order_id !== intent.order_id || updated.wallet !== intent.wallet || updated.currency !== intent.currency) throw Error();
      setOffline(false);
      if (write || updated.status !== "pending" || updated.forgot) changePanel("watch");
      operations.current.onChange(updated);
    } catch {
      if (generation === sequence.current) {
        setOffline(true);
        if (write) fail(action === "cancel" ? "لم نتأكد من الإلغاء. أبقِ الطلب مفتوحاً وحدّث حالته."
          : action === "sent" ? "تعذّر حفظ تأكيد الإرسال. يمكن تأكيده من جديد دون تحويل آخر."
          : "تعذّر تأكيد تسجيل الرقم. تحقّق من حالة الطلب قبل المحاولة مجدداً.");
      }
    } finally {
      if (write) { saving.current = false; setWorking(false); }
      else refreshing.current = false;
    }
  };
  const lastRun = useRef(run);
  useEffect(() => { lastRun.current = run; });
  useEffect(() => {
    // The server's existing worker reconciles while the app sleeps or closes.
    // These are bounded, non-overlapping reads of one authorized intent, never TSA calls.
    if (!front || !(pending || review)) return;
    const started = Date.now();
    return followPayment(async () => {
      setNow(Date.now());
      await lastRun.current("get");
    }, () => saving.current || refreshing.current,
    () => review || Date.now() - started > 600000 ? 45000 : checking ? 6000 : 12000, props.watch);
  }, [front, pending, review, checking, props.watch]);
  const expiry = Date.parse(intent.expires_at);
  useEffect(() => {
    if (!front || !pending || expired) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, expiry - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [front, pending, expired, expiry]);

  const edit = (value: string) => { setTx(transactionDigits(value)); fail(""); };
  const numberValid = /^[0-9]{1,32}$/.test(tx);
  const sent = (point?: Launch) => {
    if (!mutable || saving.current) return;
    launch(point); open(true); report(true); changePanel("watch");
    void run("sent");
  };
  const cancelled = intent.status === "cancelled" && !intent.rejected;
  const failed = intent.rejected || expired || intent.status === "expired";
  const interrupted = (pending || review) && (offline || intent.delayed);
  const seal = paid ? "paid" : failed ? "error" : cancelled ? "cancelled" : review || interrupted ? "warning" : "checking";
  const title = expired ? "انتهت صلاحية رمز الدفع" : pending && interrupted ? "تعذّر تحديث حالة الحوالة"
    : pending && !intent.forgot ? "نتحقّق من وصول الحوالة" : paymentTitle(intent);
  const hint = cancelled ? "توقّف التحقق لهذا الطلب. لا تستخدم الرمز السابق."
    : failed ? "إذا سبق التحويل، تواصل مع الإدارة برقم العملية. لا تُعد إرسال المبلغ."
    : review ? "ستراجع الإدارة تفاصيل الحوالة. لا حاجة إلى تحويل آخر."
    : interrupted ? "لم تتأكد النتيجة بعد. سنستأنف التحقق عند عودة الخدمة. لا تُعد التحويل."
    : intent.forgot ? "سُجّل رقم العملية. سنتابع التحقق حتى بعد الخروج."
    : "يمكنك إغلاق النافذة والعودة للطلب نفسه. نتابع التحقق في الخلفية، فلا تُعد التحويل.";
  const amount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(intent.amount);
  const displayAddress = !props.view && !dialog && destination && !intent.delayed;
  const qr = useMemo(() => {
    if (!displayAddress) return null;
    try { return props.matrix(intent.wallet); } catch { return null; }
  }, [displayAddress, intent.wallet, props.matrix]);
  const dock = props.dock;
  const onSent = useRef(sent);
  useEffect(() => { onSent.current = sent; });
  useEffect(() => {
    if (!dock || dialog || !destination) return;
    dock(<SentButton disabled={working} onSent={point => onSent.current(point)} />);
    return () => dock(null);
  }, [dock, working, dialog, destination]);
  const cancel = <Action testID="tsa-unsent" label="لم أرسل الحوالة" secondary disabled={working}
    onPress={() => { open(true); changePanel("cancel"); }} />;
  if (props.view) return props.view({
    intent, front, personal, mutable, working, error, offline, tx, txValid: numberValid,
    stage: paid ? "paid" : review ? "review" : intent.rejected ? "refused" : failed ? "expired" : cancelled ? "cancelled"
      : !checking ? intent.delayed ? "paused" : "code" : offline ? "offline" : intent.delayed ? "delayed" : intent.forgot ? "claimed" : "checking",
    unsaved: mutable && reported && !intent.reported_at && !working,
    panel: !mutable || panel === "final" ? "watch" : panel, open: changePanel,
    setTx: edit, pasteTx: () => void paste().then(edit, () => fail("تعذّر اللصق. يمكن إدخال الرقم يدوياً.")),
    sent: () => sent(), resend: () => { if (mutable) void run("sent"); }, find: () => { if (mutable && !personal && numberValid) void run("forgot", tx); },
    cancel: () => { if (mutable) void run("cancel"); }, refresh: () => run("get"),
  });
  // Only a server response may replace this surface with a receipt.
  return <View style={{ gap: 12 }} testID="tsa-payment">
    <TransferAmount intent={intent} hidden={hidden} badge={qr && <View style={{ borderRadius: 14, overflow: "hidden", alignSelf: "center" }}>
      <QrCode matrix={qr} size={132} testID="tsa-wallet-qr" label="رمز محفظة الإدارة في شام كاش" />
    </View>} />
    {!dialog && <>
      {!destination && <BeforeTransfer {...props} active={front} proceed={() => reveal(true)} />}
      {destination && !intent.delayed && <Destination {...props} />}
      {destination && intent.delayed && <T size={14}>خدمة التحقّق متوقفة مؤقتاً. سيستأنف النظام المطابقة تلقائياً.</T>}
      {destination && !dock && <SentButton disabled={working} onSent={sent} />}
      {!destination && <Action label="حوّلت المبلغ مسبقاً" secondary testID="tsa-already" onPress={() => sent()} />}
      {destination && <T center size={12} color={t.inkSoft}>هذا الزر يؤكّد الإرسال من تطبيق شام كاش فقط.</T>}
      {displayAddress && !hidden && props.share}
      {cancel}
      {props.simulation}
    </>}
    {dialog && active && <VerificationDialog scene={seal + panel} origin={origin} close={leave}>
      {(!mutable || panel === "watch") ? <>
        <Landing key={seal} from="below" style={{ gap: 8 }} testID={"tsa-result-" + seal}>
          <VerificationSeal state={seal} active={front} />
          {transferDifference(intent) > 0 ? <AmountChange intent={intent} hidden={hidden} /> : <>
          <T center bold size={19} color={paid ? t.success : failed ? t.danger : t.ink} accessibilityLiveRegion="polite" accessibilityRole="header">{title}</T>
          <T center bold size={24} color={t.brand}>{hidden ? "••••" : `⁦${amount}⁩ ل.س`}</T>
          </>}
          {pending && !expired && intent.reported_at && <T center bold size={13} color={t.brand}>تم تسجيل تأكيد الإرسال</T>}
          {pending && !expired && !interrupted && intent.verification && <VerificationTiming value={intent.verification} active={front} />}
          {paid ? <PaymentReceipt intent={intent} hidden={hidden} /> : <T center size={14} color={t.inkSoft}>{hint}</T>}
        </Landing>
        {!!error && pending && <T accessibilityRole="alert" color={t.danger} size={14}>{error}</T>}
        {working && <T center size={13} color={t.inkSoft} accessibilityLiveRegion="polite">جارٍ الحفظ…</T>}
        {(interrupted || review || (pending && expired)) && <Action secondary label="تحديث حالة الطلب" onPress={() => void run("get")} disabled={working} />}
        {mutable && reported && !intent.reported_at && !working && <Action label="إعادة تأكيد الإرسال" onPress={() => void run("sent")} />}
        {mutable && !personal && <Action testID="tsa-forgot" secondary label="حوّلت المبلغ ونسيت إرفاق رمز الدفع" disabled={working} onPress={() => changePanel("forgot")} />}
        {onClose && <Action label={pending && !expired || review ? "المتابعة لاحقاً" : "العودة"} onPress={leave} />}
        {mutable && cancel}
        {pending && props.simulation}
      </> : panel === "forgot" ? <Landing from="left" style={{ gap: 8 }}>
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
        {!!error && <T accessibilityRole="alert" color={t.danger} size={14}>{error}</T>}
        <Action secondary label="رجوع" disabled={working} onPress={() => changePanel("watch")} />
      </Landing> : <Landing key={panel} from="right" style={{ gap: 12 }}>
        <VerificationSeal state="warning" active={front} />
        <T center color={t.goldInk} size={13} bold>{panel === "cancel" ? "التأكيد الأول من اثنين" : "التأكيد الأخير"}</T>
        <T bold center size={18}>{panel === "cancel" ? "هل أنت متأكد من عدم إرسال الحوالة؟" : "إلغاء طلب التحويل وإيقاف التحقق؟"}</T>
        <T center size={14}>{panel === "cancel" ? "إذا أرسلت المبلغ، أبقِ الطلب مفتوحاً حتى لو تأخّر وصوله." :
          "سيتوقف التحقق من هذا الطلب فقط. لا يمكن استرجاع أي مبلغ مرسل من هنا."}</T>
        <Action label="إبقاء الطلب" disabled={working} onPress={() => { changePanel("watch"); if (!checking) open(false); }} />
        {panel === "cancel" ? <Action label="أؤكد أنني لم أرسل الحوالة" testID="tsa-cancel-first" danger onPress={() => changePanel("final")} />
          : <FinalAction working={working} confirm={() => void run("cancel")} />}
        {!!error && <T accessibilityRole="alert" color={t.danger}>{error}</T>}
      </Landing>}
    </VerificationDialog>}
  </View>;
}

// A quick double tap on the first answer must not commit the second one.
function FinalAction({ working, confirm }: { working: boolean; confirm: () => void }) {
  const [ready, enable] = useState(false);
  useEffect(() => { const timer = setTimeout(() => enable(true), 700); return () => clearTimeout(timer); }, []);
  return <Action label="إلغاء الطلب وإيقاف التحقق" testID="tsa-cancel-final" danger disabled={!ready || working} onPress={confirm} />;
}

export function ShamCashPayment(props: Props) {
  // Remount on a new code. A late copy, response or timer from the previous request has no effect.
  return <Payment key={JSON.stringify([props.intent.id, props.intent.code])} {...props} />;
}
