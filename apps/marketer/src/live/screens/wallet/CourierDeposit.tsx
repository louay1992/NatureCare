import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, type TextInput } from "react-native";
import { randomUUID } from "expo-crypto";
import { AnimatedLogo, Landing, PumpCounter, SlideToConfirm } from "@naturecare/ui";
import { Banner, Button, Card, Field, Row, Txt } from "../../../design/kit";
import { formatMoney } from "../../../design/format";
import { usePalette } from "../../../design/Theme";
import { useKitHaptics } from "../../../design/Feedback";
import { cashProblems, rangeHint } from "../../invest/rules";
import type { Deposit, DepositOptions } from "../../invest/types";
import { localPhone } from "../../model";
import { fold } from "../../storefront/catalogue";
import { AmountField } from "./AmountField";
import { ComposerFrame, ExpandedOnly, type Rect } from "./ComposerFrame";
import { depositPreview } from "./deposit";

type Fields = { raw: string; area: string; name: string; phone: string; note: string };
type Draft = Fields & { id: string; revision?: number };
const drafts = new Map<string, Draft>();
type Order = Pick<Deposit, "id" | "financial" | "reference" | "revision" | "amount" | "cash" | "status" | "can" | "confirmed_amount">;
export type CourierService = {
  read: () => Promise<{ cash: DepositOptions["cash"]; pending?: Order }>;
  save: (id: string, amount: number, area: string, name: string, phone: string, note: string | null, revision?: number) => Promise<Order>;
  cancel: (id: string, reason: string) => Promise<Order>;
  simulateReceipt?: (id: string) => Promise<Order>;
};

export function CourierDeposit({ service, owner, balance, origin, front, hidden, registerClose, close, changed }: {
  service: CourierService; owner: string; balance: number; hidden: boolean; origin: Rect | null; front: React.ReactNode;
  registerClose?: (back: (() => void) | null) => void; close: () => void; changed: () => void;
}) {
  const color = usePalette();
  const haptic = useKitHaptics();
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const lock = useRef(false);
  const [visible, show] = useState(true);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<"edit" | "status" | "cancel">("edit");
  const [order, setOrder] = useState<Order>();
  const [cash, setCash] = useState<DepositOptions["cash"]>();
  const [draft, setDraft] = useState<Draft>();
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  const [step, go] = useState(0);
  const [query, search] = useState("");
  const [picking, pick] = useState(false);
  const [limit, more] = useState(8);
  const [restored, resume] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const fresh = (data: DepositOptions["cash"]): Draft => ({ id: randomUUID(), raw: "", name: data.contact?.name ?? "",
    phone: data.contact?.phone ?? "", note: "", area: data.last_area_id ?? "" });
  useEffect(() => {
    let alive = true;
    service.read().then(({ cash: data, pending }) => {
      if (!alive) return;
      const previous = drafts.get(owner);
      setCash(data); setOrder(pending);
      if (pending) { setAction("status"); drafts.delete(owner); }
      const fields = previous && !pending && !previous.revision ? previous : fresh(data);
      setDraft(fields); resume(fields === previous);
      setAlternate(fields.phone !== data.contact?.phone || !data.contact?.phone);
    }).catch(() => { if (alive) fail("تعذّر تحميل طلبات الإيداع. أعيدي المحاولة."); });
    return () => { alive = false; };
  }, [owner, retry, service]);
  const dismiss = useCallback(() => { if (!lock.current) { Keyboard.dismiss(); show(false); } }, []);
  const back = useCallback(() => {
    if (lock.current) return;
    Keyboard.dismiss(); fail("");
    if (picking) pick(false);
    else if (action === "cancel") setAction("status");
    else if (action === "edit" && step > 0) go(step - 1);
    else if (action === "edit" && order) setAction("status");
    else dismiss();
  }, [action, order, step, picking, dismiss]);
  useEffect(() => { registerClose?.(back); return () => registerClose?.(null); }, [registerClose, back]);
  const change = (patch: Partial<Fields>) => {
    if (!draft || lock.current) return;
    const next = { ...draft, ...patch };
    setDraft(next); fail(""); drafts.set(owner, next);
  };
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const { amount, projected, valid, label } = depositPreview(balance, draft?.raw ?? "");
  const area = cash?.areas.find(a => a.id === draft?.area);
  const options = cash?.areas.filter(a => !query || fold(a.province + " " + a.name).includes(fold(query))) ?? [];
  const problems = cash && draft ? cashProblems({ ...draft, amount: valid ? amount : null }, cash, "ل.س") : {};
  const advance = () => {
    const message = step === 0 ? !area ? "اختاري منطقة التسليم." : problems.name || problems.phone || problems.note : problems.amount;
    if (message) { fail(message); return; }
    Keyboard.dismiss(); fail(""); go(step + 1);
  };
  const write = async (operation: "save" | "cancel" | "receive") => {
    if (!draft || lock.current) return;
    lock.current = true; setBusy(true); fail("");
    try {
      const result = operation === "save"
        ? await service.save(draft.id, amount, draft.area, draft.name.trim(), localPhone(draft.phone), draft.note.trim() || null, draft.revision)
        : operation === "cancel" ? await service.cancel(order!.id, "ألغت صاحبة الطلب الإيداع قبل التسليم") : await service.simulateReceipt!(order!.id);
      setOrder(result); setAction("status"); drafts.delete(owner); changed();
    } catch (e) {
      fail(e instanceof Error && e.message ? e.message : "تعذّر التحقق من حالة الطلب، أعيدي فتح الإيداع قبل تسليم النقد.");
    } finally { lock.current = false; setBusy(false); }
  };
  const edit = () => {
    if (!order?.cash) return;
    const a = order.cash;
    setDraft({ id: order.id, revision: order.revision, area: a.area_id, name: a.contact_name, phone: a.contact_phone, note: a.note ?? "", raw: String(order.amount) });
    setAlternate(a.contact_phone !== cash?.contact.phone); go(0); fail(""); setAction("edit"); resume(false);
  };
  const footer = <>
    {!!error && <Banner tone="warning" message={error} />}
    {!cash && !!error && <Button title="إعادة المحاولة" onPress={() => { fail(""); refresh(n => n + 1); }} />}
    {action === "edit" && cash?.enabled && !picking && (step < 2
      ? <Button title={step === 0 ? "متابعة إلى المبلغ" : "مراجعة وتأكيد"} onPress={advance} disabled={step === 1 && (!valid || !!problems.amount)} />
      : <SlideToConfirm label="اسحبي لتأكيد الإيداع" accessibilityLabel="تأكيد طلب الإيداع" accessibilityHint="اسحبي لليسار أو انقري مرتين"
        testID="courier-slide" thumbTestID="courier-thumb" onConfirm={() => write("save")} onHaptic={haptic} busy={busy} disabled={!valid || !!problems.amount} />)}
  </>;
  return <ComposerFrame visible={visible} origin={origin} onExited={close} title="إيداع عبر مندوب توصيل" hero={null} heroAway
    steps={action === "edit" ? ["بيانات التسليم", "المبلغ", "التأكيد"] : ["طلب الإيداع"]} step={action === "edit" ? step : 0}
    strip={action === "edit" && step === 1 ? { lead: { label, value: projected }, side: { label: "الإيداع", value: valid ? amount : null }, hidden, deposit: true } : undefined}
    front={front} busy={busy} footer={footer} floatFooter={action === "edit" && step === 2} onBack={back} onClose={dismiss}>
    {!cash || !draft ? !error && <AnimatedLogo variant="fetch" size={60} label="استعادة الطلب" />
      : action !== "edit" && order ? <Card>
        <Txt kind="heading">{action === "cancel" ? "إلغاء طلب الإيداع؟" : order.status === "pending" ? "بانتظار المندوب" : order.status === "confirmed" ? "تم استلام الإيداع" : "أُلغي الطلب"}</Txt>
        <Row label="المرجع" value={order.reference} />
        <Row label="المبلغ" value={money(order.confirmed_amount ?? order.amount)} strong />
        <Row label="الوجهة" value={order.financial ? "الرصيد المالي" : "محفظة الاستثمار · طلب سابق"} />
        {!!order.cash && <Row label="المنطقة" value={order.cash.province + " · " + order.cash.area} />}
        {order.status === "pending" && <Txt>لا يتغيّر الرصيد حتى يؤكد المندوب استلام المبلغ الفعلي.</Txt>}
        {action === "cancel" ? <>
          <Button title="تأكيد الإلغاء" disabled={busy} onPress={() => void write("cancel")} />
          <Button title="إبقاء الطلب" variant="secondary" onPress={back} />
        </> : <>
          {order.can.cancel && order.financial && cash.enabled && <Button title="تعديل الطلب" onPress={edit} />}
          {order.can.cancel && <Button title="إلغاء الطلب" variant="secondary" onPress={() => setAction("cancel")} />}
          {order.can.cancel && !!service.simulateReceipt && <Button title="محاكاة استلام المندوب" onPress={() => void write("receive")} />}
          <Button title="إغلاق" variant="ghost" onPress={dismiss} />
        </>}
      </Card> : !cash.enabled ? <Banner tone="info" message="الإيداع عبر المندوب متوقف حالياً." />
      : step === 0 ? <Landing from="left" style={{ gap: 12 }}>
        {restored && <Banner tone="info" message="أكملي مسوّدة الإيداع." action={{ title: "بدء طلب جديد", onPress: () => {
          drafts.delete(owner); setDraft(fresh(cash)); resume(false); fail(""); setAlternate(!cash.contact?.phone);
        } }} />}
        {picking ? <>
          <Field label="بحث عن محافظة أو منطقة" value={query} onChangeText={v => { search(v); more(8); }} />
          {options.slice(0, limit).map(a => <Button key={a.id} title={a.province + " · " + a.name} variant="secondary" onPress={() => {
            change({ area: a.id }); pick(false); Keyboard.dismiss(); search("");
          }} />)}
          {!options.length && <Txt>لا توجد منطقة مطابقة.</Txt>}
          {options.length > limit && <Button title="عرض المزيد" onPress={() => more(n => n + 16)} />}
          <Button title="رجوع" variant="ghost" onPress={back} />
        </> : <>
          <Field label="اسم المودِعة" value={draft.name} onChangeText={name => change({ name })} maxLength={80} />
          <Button variant="secondary" title={area ? area.province + " · " + area.name + " · تغيير" : "اختيار المحافظة والمنطقة"} onPress={() => pick(true)} />
          {alternate ? <Field label="رقم الموبايل للتواصل" value={draft.phone} onChangeText={phone => change({ phone })} ltr keyboardType="phone-pad" maxLength={20} />
            : <Row label="رقم الحساب للتواصل" value={hidden ? "••••" : draft.phone} />}
          {!!cash.contact?.phone && <Button variant="ghost" title={alternate ? "استخدام رقم الحساب" : "استخدام رقم آخر"} onPress={() => {
            change({ phone: alternate ? cash.contact.phone : "" }); setAlternate(!alternate);
          }} />}
          <Field label="ملاحظة للمندوب (اختيارية)" multiline value={draft.note} maxLength={300} onChangeText={note => change({ note })} />
          <Txt kind="small" tone="soft">يُضاف المبلغ المستلم إلى رصيدك المالي بعد تأكيد المندوب.</Txt>
        </>}
      </Landing> : step === 1 ? <>
        <AmountField raw={draft.raw} onRaw={raw => change({ raw })} inputRef={input} label="المبلغ المطلوب إيداعه"
          error={draft.raw ? problems.amount : undefined} onSubmit={advance} editable />
        <ExpandedOnly><Card>
          <Txt kind="small">{label}</Txt>
          <PumpCounter value={projected} hidden={hidden} color={color.brand} drum pace="brisk" size={projected > 9999999 ? 21 : 30} />
          <Txt kind="small" tone="soft">{rangeHint(cash, "ل.س")}</Txt>
        </Card></ExpandedOnly>
        <Button variant="ghost" title="تعديل بيانات التسليم" onPress={back} />
      </> : <Card>
        <Row label="المبلغ" value={money(amount)} strong />
        <Row label="الرصيد المالي بعد الاعتماد" value={money(projected)} strong tone="brand" />
        <Row label="المودِعة" value={draft.name} /><Row label="الهاتف" value={hidden ? "••••" : draft.phone} />
        <Row label="منطقة التسليم" value={area?.province + " · " + area?.name} />
        {!!draft.note && <Row label="ملاحظة" value={draft.note} />}
        <Button title="تعديل المبلغ" variant="secondary" onPress={back} />
        <Button title="تعديل بيانات التسليم" variant="ghost" onPress={() => go(0)} />
      </Card>}
  </ComposerFrame>;
}
