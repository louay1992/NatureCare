import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, View, type TextInput } from "react-native";
import { randomUUID } from "expo-crypto";
import { AnimatedLogo, PumpCounter, SlideToConfirm, useToast } from "@naturecare/ui";
import { ShamCashPayment, type TsaIntent } from "@naturecare/ui/src/ShamCashPayment";
import { Banner, Button, Card, Row, Txt } from "../../../design/kit";
import { shadow, space } from "../../../design/tokens";
import { formatMoney } from "../../../design/format";
import { useKitHaptics } from "../../../design/Feedback";
import { usePalette } from "../../../design/Theme";
import type { payments as livePayments } from "../../shamCash";
import { paymentTools } from "../../paymentSurface";
import { AmountField } from "./AmountField";
import { ComposerFrame, ExpandedOnly, type Rect } from "./ComposerFrame";
import { depositPreview } from "./deposit";

// As for a pickup, unsent drafts live only in memory. Persist an in-flight key *before* submitting
// so a network error, closing or reloading never turns "retry" into a second payment.
type Draft = { value: string; review: boolean };
const drafts = new Map<string, Draft>();
type Submitted = { id: string; amount: number };

export function DepositForm({ owner, balance, existing, origin, front, hidden, registerClose, close, onChange, payments, extra }: {
  payments: Pick<typeof livePayments, "create" | "request"> & { storage: Pick<typeof livePayments.storage, "get" | "set" | "remove"> };
  extra?: (intent: TsaIntent, update: (next: TsaIntent) => void) => React.ReactNode;
  owner: string; balance: number; existing?: TsaIntent; origin: Rect | null; front: React.ReactNode; hidden: boolean;
  registerClose?: (close: (() => void) | null) => void; close: () => void; onChange: (intent: TsaIntent) => void;
}) {
  const vault = payments.storage;
  const key = "deposit.shamcash." + owner;
  const [draft] = useState(() => drafts.get(key));
  const [restored, setRestored] = useState(!!draft);
  const [visible, setVisible] = useState(true);
  const [review, setReview] = useState(draft?.review ?? false);
  const [value, setValue] = useState(draft?.value ?? "");
  const [submitted, setSubmitted] = useState<Submitted>();
  const [intent, setIntent] = useState<TsaIntent>();
  const [reading, setReading] = useState(true);
  const [readFailed, setReadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const amountInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const color = usePalette();
  const haptic = useKitHaptics();
  const toasts = useToast();
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const { amount, projected, valid, label } = depositPreview(balance, value);
  const changed = useRef(onChange);
  useEffect(() => { changed.current = onChange; });
  useEffect(() => {
    let active = true;
    const restore = async () => {
      const previous = await vault.get<Submitted>(key);
      const id = existing?.id ?? previous?.id;
      if (!id || !active) return;
      const saved = await payments.request("get", { id });
      if (!active) return;
      if (saved && saved.kind === "deposit" && saved.id === id) {
        if (previous?.id === id) void vault.remove(key).catch(() => {});
        drafts.delete(key);
        setIntent(saved);
        changed.current(saved);
      } else if (previous && !existing) {
        setSubmitted(previous);
        setValue(String(previous.amount));
        setReview(true);
        setRestored(false);
      } else throw Error();
    };
    void restore().catch(() => { if (active) setReadFailed(true); }).finally(() => { if (active) setReading(false); });
    return () => { active = false; };
  }, [key, existing, attempt, vault, payments]);

  useEffect(() => {
    if (reading || readFailed || intent || submitted || existing) return;
    if (value) drafts.set(key, { value, review });
    else drafts.delete(key);
  }, [key, value, review, reading, readFailed, intent, submitted, existing]);
  const dismiss = useCallback(() => {
    if (lock.current) return;
    Keyboard.dismiss();
    setVisible(false);
    if (!intent && !submitted && drafts.has(key)) toasts.show({ title: "حفظنا مسوّدة إيداع شام كاش.", meaning: "info" });
  }, [intent, key, submitted, toasts]);
  const back = useCallback(() => {
    if (lock.current) return;
    if (!intent && !submitted && review) { fail(""); setReview(false); return; }
    dismiss();
  }, [dismiss, intent, submitted, review]);
  useEffect(() => { registerClose?.(back); return () => registerClose?.(null); }, [registerClose, back]);
  const proceed = () => { if (valid) { Keyboard.dismiss(); setReview(true); fail(""); } };
  const submit = async () => {
    if (!valid || lock.current || intent || reading || readFailed) return;
    lock.current = true;
    setBusy(true); fail("");
    let sent = false;
    try {
      const input = submitted ?? { id: randomUUID(), amount };
      await vault.set(key, input);
      setSubmitted(input);
      sent = true;
      const created = await payments.create({ ...input, kind: "deposit" });
      if (!created?.id || created.kind !== "deposit") throw Error();
      setIntent(created); onChange(created);
      drafts.delete(key);
      void vault.remove(key).catch(() => {});
    } catch (e) {
      if (e instanceof Error && "definitive" in e && e.definitive) {
        setSubmitted(undefined);
        await vault.remove(key).catch(() => {});
        fail(e.message.includes("الإيداع متاح لحساب") ? "الإيداع متاح للمسوّقات والمشرفات الفعّالات. راجعي حالة حسابك مع الإدارة."
          : e.message.includes("استقبال حوالات") ? "استقبال حوالات شام كاش متوقف مؤقتاً. حاولي لاحقاً."
          : e.message.includes("الطلب السابق") ? "لديك طلب إيداع مفتوح. عودي إلى الرصيد لمتابعته."
          : "لم يُقبل طلب الإيداع. راجعي المبلغ وتوفّر الخدمة.");
      } else fail(sent ? "تعذّر تأكيد الاستلام. أعيدي التحقّق من الطلب نفسه." : "تعذّر حفظ الطلب على الجهاز. لم يُرسل أي طلب.");
    } finally { lock.current = false; setBusy(false); }
  };
  const footer = intent || reading || readFailed ? null : <>
    {!!error && <Banner tone="warning" message={error} />}
    {!review ? <Button title="مراجعة وتأكيد" onPress={proceed} disabled={!valid} />
      : submitted && !busy ? <Button title="التحقّق من الطلب السابق" onPress={() => void submit()} />
      : <View style={{ paddingHorizontal: space.md }}>
        <SlideToConfirm label="اسحبي لتأكيد الإيداع" accessibilityLabel="تأكيد طلب الإيداع" accessibilityHint="اسحبي لليسار أو انقري مرتين"
          testID="deposit-slide" thumbTestID="deposit-thumb" onConfirm={submit} busy={busy} disabled={!valid} onHaptic={haptic} style={shadow.raised} />
      </View>}
  </>;
  return <ComposerFrame visible={visible} origin={origin} onExited={close} title="إيداع عبر شام كاش"
    hero={null} heroAway steps={["المبلغ", "المراجعة", "التحويل"]} step={intent || existing ? 2 : review ? 1 : 0}
    strip={intent ? undefined : { lead: { label, value: projected }, side: { label: "الإيداع", value: valid ? amount : null }, deposit: true, hidden }}
    front={front} busy={busy} footer={footer} floatFooter={review && !intent && !submitted}
    onBack={back} onClose={dismiss}>
    {reading ? <View style={{ alignItems: "center" }}><AnimatedLogo variant="fetch" size={68} label="استعادة الطلب" /></View>
      : readFailed ? <Banner tone="warning" message="تعذّر التحقّق من الطلب السابق." action={{ title: "إعادة المحاولة", onPress: () => { setReading(true); setReadFailed(false); setAttempt(n => n + 1); } }} />
      : intent ? <ShamCashPayment {...paymentTools} request={payments.request} share={extra?.(intent, next => { setIntent(next); onChange(next); })} intent={intent} hidden={hidden} active={visible}
        onChange={next => { setIntent(next); onChange(next); }} onCancel={dismiss} onClose={dismiss} />
      : <>
        {restored && <Banner tone="info" message="احتفظنا بمسوّدة الإيداع السابقة." action={{ title: "البدء من جديد", onPress: () => {
          setRestored(false); setReview(false); setValue(""); fail("");
        } }} />}
        {review ? <>
          {submitted && <Banner tone="info" message="نتحقّق من الطلب السابق. لا تحوّلي المبلغ مرتين." />}
          <Card>
            <Row label="مبلغ التحويل" value={money(amount)} strong />
            <Row label="أجرة الإيداع" value={money(0)} />
            <Row label="صافي الإيداع" value={money(amount)} strong tone="brand" />
            <Row label="الرصيد المالي بعد الاعتماد" value={money(projected)} />
          </Card>
          <Txt kind="small" tone="soft">بعد التأكيد سيظهر رمز دفع خاص بهذا الطلب. لا يتغيّر رصيدك حتى التحقّق من وصول الحوالة.</Txt>
          {!submitted && <Button title="تعديل المبلغ" variant="secondary" disabled={busy} onPress={back} />}
        </> : <>
          <AmountField raw={value} onRaw={setValue} inputRef={amountInput} label="المبلغ المطلوب إيداعه"
            error={value && !valid ? "أدخلي مبلغاً من 0.01 إلى 9,999,999,999.99 ل.س." : undefined} onSubmit={proceed} editable />
          <ExpandedOnly>
            <Card>
              <Txt kind="small" tone="soft">{label}</Txt>
              <PumpCounter testID="deposit-projection" value={projected} hidden={hidden} color={color.brand} drum pace="brisk"
                size={projected >= 1_000_000_000 ? 18 : projected >= 1_000_000 ? 23 : 30} />
            </Card>
          </ExpandedOnly>
        </>}
      </>}
  </ComposerFrame>;
}
