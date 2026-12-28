import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { AnimatedLogo, Landing, ToastLayer } from "@naturecare/ui";
import { Banner, Button, Card, Row, Txt } from "../../../design/kit";
import { formatMoney } from "../../../design/format";
import { usePalette } from "../../../design/Theme";
import { space } from "../../../design/tokens";
import { CashEditor } from "../../invest/CashEditor";
import { Page } from "../../invest/parts";
import { parseAmount } from "../../invest/rules";
import { IconButton, rtlRow } from "../../storefront/controls";
import type { courierRecovery } from "../../invest/courierRecovery";
import type { Deposit, DepositOptions } from "../../invest/types";
import { localPhone } from "../../model";

type Fields = { raw: string; area: string; name: string; phone: string; note: string };
type Draft = Fields & { id: string; revision?: number };
const drafts = new Map<string, Draft>();
type Order = Pick<Deposit, "id" | "financial" | "reference" | "revision" | "amount" | "cash" | "status" | "can" | "confirmed_amount" | "reversed">;
export type CourierService = {
  recovery?: ReturnType<typeof courierRecovery<Order>>;
  read: () => Promise<{ cash: DepositOptions["cash"]; pending?: Order }>;
  save: (id: string, amount: number, area: string, name: string, phone: string, note: string | null, revision?: number) => Promise<Order>;
  cancel: (id: string, reason: string) => Promise<Order>;
  simulateReceipt?: (id: string) => Promise<Order>;
};

export function CourierDeposit({ service, owner, hidden, registerClose, close, changed }: {
  service: CourierService; owner: string; hidden: boolean;
  registerClose?: (back: (() => void) | null) => void; close: () => void; changed: () => void;
}) {
  const color = usePalette();
  const lock = useRef(false);
  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState<"edit" | "status" | "cancel">("edit");
  const [order, setOrder] = useState<Order>();
  const [cash, setCash] = useState<DepositOptions["cash"]>();
  const [draft, setDraft] = useState<Draft>();
  const [error, fail] = useState("");
  const [retry, refresh] = useState(0);
  const [review, setReview] = useState(false);
  const [restored, resume] = useState(false);
  const fresh = (data: DepositOptions["cash"]): Draft => ({ id: randomUUID(), raw: "", name: data.contact?.name ?? "",
    phone: data.contact?.phone ?? "", note: "", area: data.last_area_id ?? "" });
  useEffect(() => {
    let alive = true;
    Promise.all([service.read(), service.recovery?.restore(owner)]).then(([{ cash: data, pending }, attempt]) => {
      if (!alive) return;
      const previous = drafts.get(owner);
      const current = attempt?.order ?? pending;
      setCash(data); setOrder(current);
      if (current) { setAction("status"); drafts.delete(owner); }
      if (attempt?.order) void service.recovery?.clear(owner, attempt.id).catch(() => {});
      const fields = previous && !current && !previous.revision ? previous : fresh(data);
      setDraft(attempt && !current ? { ...fields, id: attempt.id } : fields); resume(fields === previous);
    }).catch(() => { if (alive) fail("تعذّر تحميل طلبات الإيداع. أعيدي المحاولة."); });
    return () => { alive = false; };
  }, [owner, retry, service]);
  const dismiss = useCallback(() => { if (!lock.current) { Keyboard.dismiss(); close(); } }, [close]);
  const back = useCallback(() => {
    if (lock.current) return;
    Keyboard.dismiss(); fail("");
    if (action === "cancel") setAction("status");
    else if (review) setReview(false);
    else if (action === "edit" && order) setAction("status");
    else dismiss();
  }, [action, order, review, dismiss]);
  useEffect(() => { registerClose?.(back); return () => registerClose?.(null); }, [registerClose, back]);
  const change = (patch: Partial<Fields>) => {
    if (!draft || lock.current) return;
    const next = { ...draft, ...patch };
    setDraft(next); fail(""); drafts.set(owner, next);
  };
  const money = (n: number) => hidden ? "••••" : formatMoney(n);
  const amount = parseAmount(draft?.raw ?? "");
  const write = async (operation: "save" | "cancel" | "receive") => {
    if (!draft || lock.current || (operation === "save" && !amount)) return;
    lock.current = true; setBusy(true); fail("");
    try {
      const recovery = operation === "save" && !draft.revision ? service.recovery : undefined;
      const attempt = await recovery?.restore(owner);
      const request = attempt?.id ?? draft.id;
      if (!mounted.current) return;
      if (recovery && !attempt) await recovery.remember(owner, request);
      if (!mounted.current) return;
      const result = operation === "save"
        ? attempt?.order ?? await service.save(request, amount!, draft.area, draft.name.trim(), localPhone(draft.phone), draft.note.trim() || null, draft.revision)
        : operation === "cancel" ? await service.cancel(order!.id, "ألغت صاحبة الطلب الإيداع قبل التسليم") : await service.simulateReceipt!(order!.id);
      if (!mounted.current) return;
      if (recovery) await recovery.clear(owner, request).catch(() => {});
      setOrder(result); setReview(false); setAction("status"); drafts.delete(owner); changed();
    } catch (e) {
      fail(e instanceof Error && e.message ? e.message : "تعذّر التحقق من حالة الطلب، أعيدي فتح الإيداع قبل تسليم النقد.");
    } finally { lock.current = false; setBusy(false); }
  };
  const edit = () => {
    if (!order?.cash) return;
    const a = order.cash;
    setDraft({ id: order.id, revision: order.revision, area: a.area_id, name: a.contact_name, phone: a.contact_phone, note: a.note ?? "", raw: String(order.amount) });
    setReview(false); fail(""); setAction("edit"); resume(false);
  };
  return <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={back}>
    <SafeAreaView style={{ flex: 1, backgroundColor: color.ivory }}>
      <Landing from="left" style={{ flex: 1, alignSelf: "center", width: "100%", maxWidth: 620 }}>
        <View style={[rtlRow, { paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm, minHeight: 64 }]}>
          <IconButton icon={ChevronRight} label="رجوع" onPress={back} />
          <Txt kind="title" numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">إيداع في المحفظة</Txt>
        </View>
        {cash?.enabled && draft && action === "edit" ? <CashEditor fields={draft} change={change} cash={cash} currency="ل.س"
          reviewing={review} setReviewing={setReview} write={{ busy, error, setError: fail }} submit={() => void write("save")}
          noBalanceYet="إرسال الطلب لا يضيف رصيداً. يُضاف المبلغ إلى رصيدك المالي بعد تأكيد استلامه فقط."
          banner={restored && !review && <Banner tone="info" message="أكملي مسوّدة الإيداع." action={{ title: "بدء طلب جديد", onPress: () => {
            drafts.delete(owner); setDraft(fresh(cash)); resume(false); fail("");
          } }} />} />
        : <Page>
          {!!error && <Banner tone="warning" message={error} />}
          {!cash && !!error && <Button title="إعادة المحاولة" onPress={() => { fail(""); refresh(n => n + 1); }} />}
          {!cash || !draft ? !error && <AnimatedLogo variant="fetch" size={60} label="استعادة الطلب" />
          : action !== "edit" && order ? <Card>
            <Txt kind="heading">{action === "cancel" ? "إلغاء طلب الإيداع؟" : order.status === "pending" ? "بانتظار المندوب" : order.reversed ? "صُحّح الإيداع" : order.status === "confirmed" ? "تم استلام الإيداع" : order.status === "declined" ? "تعذّر الاستلام" : "أُلغي الطلب"}</Txt>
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
          </Card> : <Banner tone="info" message="الإيداع عبر المندوب متوقف حالياً." />}
        </Page>}
      </Landing>
    </SafeAreaView>
    <ToastLayer />
  </Modal>;
}
