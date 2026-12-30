// «استبدال المستلم»: a parcel nobody collected goes to another confirmed order for the same items instead of coming back. The page says it in
// one line («طرد رنا يصير لليث»), shows both orders, what the company collects from each, and what happens after it; it cannot be undone, so
// he says first that the first customer will not take it, and then holds the button. Which orders fit is the server's word.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, View, useWindowDimensions } from "react-native";
import { Field, Ground, HoldButton, L, LeafButton, LeafIcon, LeafPage, Note, OrderRow, PaperPage, Row, Rows, Section, SkeletonBlock, SkeletonRegion, Stub, useLeaf, useLetters } from "@naturecare/ui";
import { api } from "../services/api";
import { money } from "../domain/model";
import { countAr } from "../domain/arabic";
import { shippingAmounts } from "../domain/shipping";
import { DAYS, forName } from "../domain/shipping-desk";
import type { ReassignCandidates, ReassignSourceRow } from "../domain/shipping-stock";
import type { Order } from "../domain/types";
import { buzz } from "./ShippingKit";
import { ShippingPage } from "./ShippingParts";
import { StepNote, useStep } from "./ShippingSteps";
import { Empty } from "./primitives";

const row = { flexDirection: "row-reverse", alignItems: "center" } as const;
type Side = { id: string; no: number; name: string; /** What the company collects for it; 0: paid in advance. */ collects: number; waybill?: string | null; days?: number | null };
const first = (name: string) => name.trim().split(/\s+/)[0];
const since = (days?: number | null) => (days == null ? "طرده عند الشركة" : days <= 0 ? "وصل طرده الشركة اليوم" : "طرده عند الشركة منذ " + countAr(days, DAYS));

export function ShippingReassign({ order, orders, currency, hidden, readonly, company, place, days, onConfirm, onCheck, onDone, onClose }: {
  order: Order; /** His shipping orders: how each customer pays. */ orders: Order[]; currency: string; hidden: boolean; readonly: boolean; company: string; /** The province they share. */ place: string; /** Days his parcel has been at the company. */ days?: number;
  /** Does the reassign (source = the order whose parcel moves, target = the new confirmed order). Throws the server's message. */
  onConfirm: (source: string, target: string, note: string) => Promise<unknown>;
  /** The order as the server has it now. */ onCheck: (id: string) => Promise<Order | null>;
  /** Saved: the order that has the parcel now, or his own order when it was given away. */ onDone: (target: string) => void; onClose: () => void;
}) {
  const c = useLeaf(), closeRef = useRef<(() => void) | null>(null), [load, setLoad] = useState<{ status: "loading" | "ready" | "error"; data: ReassignCandidates | null }>({ status: "loading", data: null });
  const [picked, setPicked] = useState<string | null>(null), [sure, setSure] = useState(false), [asked, setAsked] = useState(false), [note, setNote] = useState(""), [landed, setLanded] = useState(false);
  const read = useCallback(async () => {
    setLoad({ status: "loading", data: null });
    try {
      const data = await api.shippingReassignCandidates(order.id);
      setLoad({ status: "ready", data }); setPicked(data.rows.length === 1 ? data.rows[0].id : null);
    } catch { setLoad({ status: "error", data: null }); }
  }, [order.id]);
  useEffect(() => { queueMicrotask(() => void read()); }, [read]);

  const role = load.data?.role ?? "none", rows = load.data?.rows ?? [], row_ = rows.find((r) => r.id === picked), away = role === "source" || (role === "none" && order.status === "in_delivery");
  const collects = (id: string, total: number) => { const known = orders.find((o) => o.id === id); if (!known) return total; const a = shippingAmounts(known); return a.prepaid ? 0 : a.total; };
  const own: Side = { id: order.id, no: order.order_no, name: order.customer_name, collects: collects(order.id, Number(order.total)), waybill: order.waybill_no, days };
  const other: Side | null = row_ ? { id: row_.id, no: row_.order_no, name: row_.customer_name, collects: collects(row_.id, Number(row_.total)), waybill: (row_ as ReassignSourceRow).waybill_no, days: (row_ as ReassignSourceRow).days } : null;
  const from = away ? own : other, to = away ? other : own;

  // The parcel's new order is what changes: it is read again when the answer does not come.
  const before = orders.find((o) => o.id === to?.id) ?? ({ ...order, id: to?.id ?? order.id, waybill_no: null, status: "assigned" } as Order);
  const step = useStep({ order: before, readonly, onRun: async () => { await onConfirm(from!.id, to!.id, note); }, onCheck: () => onCheck(to!.id), onDone: () => setLanded(true) });
  const target = to?.id, done = useRef(onDone);
  useEffect(() => { done.current = onDone; });
  useEffect(() => { if (landed && target) done.current(target); }, [landed, target]);

  const why = () => { setAsked(true); buzz("error"); AccessibilityInfo.announceForAccessibility?.("تأكد أولاً أن الزبون الأول لن يستلمه، ثم علّم على ذلك"); };
  const sub = "الطرد نفسه، والزبون يتغيّر", question = away ? `من يأخذ طرد ${first(order.customer_name)}؟` : `أي طرد يأخذه ${first(order.customer_name)}؟`;
  const page = load.status === "error" || (load.status === "ready" && !rows.length) ? (
    <PaperPage title="استبدال المستلم" sub={sub} testID="shipping-reassign">
      {load.status === "error" ? (
        <Empty testID="reassign-load-error" icon="unavailable" title="تعذّر جلب الطلبات المطابقة" detail="لم يتغيّر شيء في الطرد."><LeafButton size="small" icon="refresh" label="أعد المحاولة" onPress={() => void read()} /></Empty>
      ) : (
        <Empty testID="reassign-none" icon="tag" title={away ? "لا طلب مطابق الآن" : "لا طرد مطابق الآن"}
          detail={away ? `يلزم طلب مؤكد وجاهز، بالمنتجات والكميات نفسها${place ? "، إلى " + place : ""} ومع ${company}. نعرضه على بطاقة الطرد عندما يصل.` : `يلزم طرد عند ${company} لم يستلمه أحد، بالمنتجات والكميات نفسها${place ? "، إلى " + place : ""}.`}>
          <LeafButton kind="second" size="small" label="عد إلى الطلب" onPress={() => closeRef.current?.()} /></Empty>
      )}
    </PaperPage>
  ) : !from || !to ? (
    <LeafPage ground title="استبدال المستلم" sub={sub} testID="shipping-reassign" lead={<Words title={question} say={load.status === "loading" ? "نبحث عن طلب بالمنتجات والكميات نفسها." : "بالمنتجات والكميات نفسها، ومع الشركة نفسها."} />}>
      {load.status === "loading" ? <SkeletonRegion label="نبحث عن طلب مطابق" testID="reassign-loading"><View style={{ gap: 14 }}>{[0, 1].map((n) => <SkeletonBlock key={n} width="100%" height={96} radius={20} />)}</View></SkeletonRegion> : (
        <View>{rows.map((r) => {
          const parcel = away ? null : (r as ReassignSourceRow), sum = collects(r.id, Number(r.total));
          return <OrderRow key={r.id} testID={"reassign-row-" + r.id} no={r.order_no} name={r.customer_name} place={r.area ?? undefined} tone={parcel ? "free" : ""} amount={hidden ? "•••••" : sum ? money(sum, "") : "مدفوع"} onPress={() => { setPicked(r.id); setSure(false); setAsked(false); }}
            label={`${parcel ? "طرد الطلب" : "الطلب"} ${r.order_no}، ${r.customer_name}${r.area ? "، " + r.area : ""}${r.same_area ? "، في المنطقة نفسها" : ""}${hidden ? "" : "، " + (sum ? money(sum, currency) : "مدفوع مسبقاً")}`}
            lines={[...(r.same_area ? [{ icon: "pin", text: "في المنطقة نفسها", tone: "info" as const }] : []), ...(parcel ? [{ icon: "clock", text: parcel.days <= 0 ? "عند الشركة منذ اليوم" : "عند الشركة منذ " + countAr(parcel.days, DAYS), tone: "quiet" as const }] : [])]} />;
        })}</View>
      )}
    </LeafPage>
  ) : (
    <LeafPage ground title="استبدال المستلم" sub={sub} testID="shipping-reassign"
      lead={<><Hands from={first(from.name)} to={first(to.name)} /><Words title={`طرد ${first(from.name)} يصير ${forName(first(to.name))}`} say="المنتجات نفسها، وأنت المسؤول نفسه. لا يُرجَع الطرد ولا يُشحن غيره." /></>}
      foot={<View style={{ gap: 4 }}>
        {sure ? <HoldButton testID="reassign-do" icon="tag" label={"أعطِ الطرد للطلب " + to.no} busyLabel="يُنقل الطرد" busy={step.busy} disabled={readonly || step.state?.phase === "unknown"} onHaptic={(at) => buzz(at === "done" ? "success" : "select")} onDone={() => step.run("reassign", { note })} />
          : <LeafButton testID="reassign-do" size="large" soft label={"أعطِ الطرد للطلب " + to.no} hint="تأكد أولاً أن الزبون الأول لن يستلمه، ثم علّم على ذلك" onPress={why} disabled={readonly} />}
        {asked && !sure && <L center size={14} color={c.red}>تأكد أولاً أن الزبون الأول لن يستلمه</L>}
        <LeafButton kind="text" label={"أبقِ الطرد " + forName(first(from.name))} disabled={step.busy} onPress={() => closeRef.current?.()} />
      </View>}>
      <View testID="reassign-confirm">
        <Party side={from} say={<>{since(from.days)}{from.waybill ? <>، بوليصة <L size={14} weight={600} color={c.muted} style={{ writingDirection: "ltr" }}>{from.waybill}</L></> : ""}</>} />
        <View style={{ alignItems: "center", height: 30, justifyContent: "center" }}><LeafIcon name="chev" size={20} color={c.primary} /></View>
        <Party side={to} now say="مؤكد ولم يُسلَّم للشركة بعد" />
        {rows.length > 1 && <LeafButton kind="text" size="small" label={`اختر ${away ? "طلباً" : "طرداً"} آخر من ${rows.length}`} disabled={step.held} onPress={() => { setPicked(null); step.clear(); }} testID="reassign-other" />}

        <Section title="ما تحصّله الشركة" />
        <Turn left={["من " + first(from.name), hidden ? "•••••" : from.collects ? money(from.collects, "") : "لا شيء"]} right={["من " + first(to.name), hidden ? "•••••" : to.collects ? money(to.collects, "") : "لا شيء"]} />
        <View style={{ marginTop: 10 }}>
          {to.collects !== from.collects ? <Note tone="warn" icon="cash" title={hidden ? "المبلغ يتغيّر" : `المبلغ ${to.collects > from.collects ? "يزيد" : "ينقص"} ${money(Math.abs(to.collects - from.collects), currency)}`}>{"اطلب من الشركة تغييره مع الاسم، وإلا حصّلت المبلغ القديم." + (to.collects ? "" : " هذا الزبون دفع مسبقاً.")}</Note>
            : <Note tone="good" icon="check">المبلغ نفسه. يتغيّر الاسم والهاتف فقط.</Note>}
        </View>

        <Section title="ماذا يحدث" />
        <View style={{ gap: 8 }}>
          {[<>ينتهي الطلب {from.no} بلا إرجاع ولا أجور، ولا يُستعاد.</>, <>يأخذ الطلب {to.no} البوليصة{from.waybill ? <> <L weight={700} style={{ writingDirection: "ltr" }}>{from.waybill}</L></> : ""}، ويبقى الكيس الذي جهّزته له عندك.</>,
            <>{`تغيّر الشركة ${to.collects !== from.collects ? "الاسم والمبلغ" : "الاسم"}، ثم تصوّر الإشعار الجديد. نبقيها في «عليك» حتى تنهيها.`}</>].map((x, n) => (
            <View key={n} style={[row, { gap: 10, alignItems: "flex-start" }]}><L weight={700} color={c.primary} style={{ minWidth: 14 }}>{n + 1}</L><L style={{ flex: 1 }}>{x}</L></View>
          ))}
        </View>
        <Rows style={{ marginTop: 14 }}><Row testID="reassign-ack" mark="check" on={sure} title={`الزبون الأول، ${from.name}، لن يستلم الطرد`} note="تأكدت منه أو من الشركة" disabled={step.held || readonly} onPress={() => { setSure((v) => !v); step.clear(); }} /></Rows>
        <View style={{ marginTop: 14, gap: 14 }}>
          <Field label="ملاحظة" optional name="ملاحظة اختيارية" value={note} onChangeText={setNote} maxLength={300} multiline editable={!step.held && !readonly} testID="reassign-note" />
          <View testID={step.state?.phase === "failed" ? "reassign-error" : undefined}><StepNote step={step} /></View>
        </View>
      </View>
    </LeafPage>
  );
  return <ShippingPage title="استبدال المستلم" onClose={onClose} closeRef={closeRef} closeDisabled={step.busy}>{page}</ShippingPage>;
}

const Words = ({ title, say }: { title: string; say: string }) => (
  <View accessible accessibilityLiveRegion="polite" style={{ paddingBottom: 6 }}>
    <L weight={800} size={30} color="#FFFFFF" accessibilityRole="header">{title}</L>
    <L color="#FFFFFF" style={{ opacity: 0.92 }}>{say}</L>
  </View>
);
/** On the green leaf: whose the parcel is, and who takes it. */
function Hands({ from, to }: { from: string; to: string }) {
  const c = useLeaf(), letters = useLetters(), { width } = useWindowDimensions(), narrow = letters * 345 > width * 1.2;
  const leafy = { flexShrink: 1, minHeight: 56, paddingHorizontal: 14, paddingVertical: 8, justifyContent: "center", alignItems: "center", borderRadius: 20, borderBottomLeftRadius: 6 } as const;
  return (
    <View accessible accessibilityLabel={`من ${from} إلى ${to}`} style={[row, { alignItems: "stretch", gap: narrow ? 6 : 12, marginBottom: 12 }]}>
      <View style={[leafy, { flexBasis: "42%", flexGrow: 1, backgroundColor: c.ivory }]}>
        <L center weight={700} color={c.onIvory}>{from}</L>
        <View style={[row, { gap: 5 }]}>{!narrow && <LeafIcon name="box" size={15} color={c.onIvory} />}<L center size={13} color={c.onIvory}>طرده عند الشركة</L></View>
      </View>
      <View style={{ justifyContent: "center" }}><View style={{ transform: [{ scaleX: -1 }] }}><LeafIcon name="back" size={narrow ? 24 : 34} color="#FFFFFF" /></View></View>
      <View style={[leafy, { flexBasis: "30%", flexGrow: 1, backgroundColor: "rgba(255,255,255,0.14)" }]}>
        <L center weight={700} color="#FFFFFF">{to}</L>
        <L center size={13} color="#FFFFFF">يأخذه</L>
      </View>
    </View>
  );
}
function Party({ side, say, now }: { side: Side; say: React.ReactNode; now?: boolean }) {
  const c = useLeaf();
  return (
    <View accessible style={[row, { gap: 14, alignItems: "flex-start" }]}>
      <Stub no={side.no} tone={now ? "now" : ""} />
      <View style={{ flex: 1, minWidth: 0 }}><L size={17} weight={700}>{side.name}</L><L size={14} color={c.muted}>{say}</L></View>
    </View>
  );
}
/** One figure becomes another. */
export function Turn({ left, right }: { left: [string, string]; right: [string, string] }) {
  const c = useLeaf(), big = useLetters() >= 1.45, one = ([label, value]: [string, string]) => (
    <View style={{ flex: big ? undefined : 1, alignItems: "center" }}><L center size={14} color={c.muted}>{label}</L><L center weight={800} size={22}>{value}</L></View>
  );
  return (
    <Ground>
      <View accessible accessibilityLabel={`${left[0]} ${left[1]}، ${right[0]} ${right[1]}`} style={[big ? null : row, { padding: 16, alignItems: "center", gap: 8 }]}>
        {one(left)}<View style={big ? { transform: [{ rotate: "-90deg" }] } : undefined}><LeafIcon name="leftArrow" size={18} color={c.muted} /></View>{one(right)}
      </View>
    </Ground>
  );
}
