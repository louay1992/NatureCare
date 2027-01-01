// The windows of the round's page: how its sum was made, the order of the areas, and an order that a colleague offers him.
import React, { useState } from "react";
import { Linking, View } from "react-native";
import { Bill, BillTotal, Ground, L, LeafButton, Note, Row, Rows, Section, Stub, useLeaf, type NameParts } from "@naturecare/ui";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { orderBy, parseIdList } from "../domain/lens";
import { phone } from "../domain/model";
import type { AreaGroup } from "../domain/operations34";
import type { RouteSignals } from "../domain/route-assistant";
import { areaLeaves } from "../domain/round-route";
import { HIDDEN, roundSum, take } from "../domain/stand";
import type { IncomingHandoff, Order } from "../domain/types";
import { Reorder } from "./Reorder";
import { Sheet } from "./Sheet";
import { UiContext } from "./primitives";

/** «كيف حُسب؟»: every order that is in the sum with its amount, and every one that is not with its reason. */
export function SumSheet({ title, orders, replies, hidden, money, onClose }: { title: string; orders: Order[]; replies?: Record<string, OrderReply>; hidden: boolean; money: (n: number) => string; onClose: () => void }) {
  const c = useLeaf(), sum = roundSum(orders, replies), say = (n: number) => (hidden ? HIDDEN : money(n));
  const line = (o: Order) => {
    const it = take(o, replies?.[o.id]);
    return (
      <View key={o.id} accessible accessibilityLabel={`الطلب ${o.order_no}، ${o.customer_name}، ${it.why}${it.due ? `، ${say(it.due)}` : ""}`} style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 12, paddingHorizontal: 18, paddingVertical: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}><L size={16}><L size={16} weight={700}>{o.order_no}</L>{`\u2002${o.customer_name}`}</L><L size={14} weight={it.kind === "cash" ? 400 : 600} color={it.kind === "stop" ? c.red : it.kind === "cash" ? c.muted : it.kind === "wait" ? c.warn : c.info}>{it.why}</L></View>
        {it.due > 0 && <L size={16} weight={700}>{say(it.due).replace(/\s*ل\.س$/, "")}</L>}
      </View>
    );
  };
  return (
    <Sheet testID="sum-sheet" title={title} onClose={onClose} footer={<LeafButton kind="second" label="فهمت" onPress={onClose} />}>
      {sum.inside.length > 0 && <Bill foot={<View style={{ gap: 6 }}>
        {sum.sham > 0 && <BillTotal label="يصلك على حسابك في شام كاش" value={say(sum.sham)} size={sum.cash > 0 ? 19 : 24} />}
        {(sum.cash > 0 || !sum.sham) && <BillTotal label="تحصّله نقداً" value={say(sum.cash)} />}
      </View>}>{sum.inside.map(line)}</Bill>}
      {!sum.inside.length && <Note icon="info" tone="info">لا طلب هنا تحصّل منه مبلغاً الآن.</Note>}
      {sum.outside.length > 0 && <View>
        <Section title="خارج المجموع" first={!sum.inside.length} />
        <Ground style={{ paddingVertical: 8 }}>{sum.outside.map(line)}</Ground>
        {sum.outsideTotal > 0 && <L size={14} color={c.muted} style={{ marginTop: 8 }}>{`قيمة فواتيرها ${say(sum.outsideTotal)}، ولا تدخل عهدتك.`}</L>}
      </View>}
    </Sheet>
  );
}

/** The areas of now take the places they had among all he ever ordered; the others keep theirs. */
export function mergeAreas(saved: string, ids: string[]) {
  const here = new Set(ids);
  let n = 0;
  const all = parseIdList(saved).map((id) => (here.has(id) ? ids[n++] : id));
  return all.concat(ids.slice(n)).join(",");
}
const CONFIRMED = { one: "زبون أكّد طلبه وينتظرك", two: "زبونان أكّدا وينتظرانك", few: "زبائن أكّدوا وينتظرونك", many: "زبوناً أكّدوا وينتظرونك" };
const CALLS = { one: "زبون يحتاج اتصالاً الآن", two: "زبونان يحتاجان اتصالاً الآن", few: "زبائن يحتاجون اتصالاً الآن", many: "زبوناً يحتاجون اتصالاً الآن" };
const STOPS = { one: "طلب متوقف", two: "طلبان متوقفان", few: "طلبات متوقفة", many: "طلباً متوقفاً" };
const plain = (n: number, forms: Parameters<typeof countAr>[1]) => countAr(n, forms).replace(/^1 /, "");

/** The order in which he walks the areas, kept on the phone at every touch. When it takes him away from an area where people wait, he is told. */
export function AreasSheet({ groups, saved, signals, inRound, onSave, onHow, onReview, onClose }: {
  groups: AreaGroup<Order>[]; saved: string; signals: RouteSignals; /** Still in the round. */ inRound: (order: Order) => boolean; onSave: (order: string) => Promise<void>; onHow: (how: "drag" | "arrows") => void; onReview: (area: AreaGroup<Order>) => void; onClose: () => void;
}) {
  const { prefs } = React.useContext(UiContext);
  const list = orderBy(groups, (g) => g.key, parseIdList(saved)), [error, setError] = useState("");
  // How the areas stood when he opened it. The round hands them over in the order he saves, so it is kept here and never worked out again.
  const [first] = useState(() => ({ saved, keys: list.map((g) => g.key) })), was = first.keys.filter((key) => list.some((g) => g.key === key));
  const count = (g: AreaGroup<Order>) => g.orders.filter(inRound), left = list[0]?.key !== was[0] ? list.find((g) => g.key === was[0]) : undefined, leaves = left ? areaLeaves(count(left), signals) : null;
  const name = (g: AreaGroup<Order>) => (g.showProvince && g.province ? `${g.area}، ${g.province}` : g.area), changed = list.filter((g) => was.includes(g.key)).some((g, n) => g.key !== was[n]), arrows = prefs.reorder === "arrows";
  const save = async (value: string) => { setError(""); try { await onSave(value); } catch { setError("تعذّر حفظ الترتيب على هذا الهاتف. أعد المحاولة."); } };
  const parts = leaves ? [leaves.confirmed && plain(leaves.confirmed, CONFIRMED), leaves.calls && plain(leaves.calls, CALLS), leaves.stopped && plain(leaves.stopped, STOPS)].filter(Boolean).join("، و") : "";
  return (
    <Sheet testID="area-order-sheet" title="ترتيب المناطق" detail="يُحفظ على هذا الهاتف فوراً، ويحدد الطلب التالي" onClose={onClose}
      footer={<View style={{ gap: 4 }}><LeafButton kind="second" label="تم" onPress={onClose} testID="area-order-save" />{changed && <LeafButton kind="text" icon="undo" label="أعد الترتيب السابق" onPress={() => void save(first.saved)} testID="area-order-undo" />}</View>}>
      {list.length > 1 ? <L>{`المسها بترتيب سيرك، ${arrows ? "أو حرّكها بالسهمين" : "أو اسحب المقبض"}.`}</L> : <L>في طلباتك منطقة واحدة الآن. يظهر الترتيب حين تصير منطقتين.</L>}
      {!!error && <Note icon="info" tone="bad" alert>{error}</Note>}
      {list.length > 0 && <Reorder items={list.map((g) => { const n = count(g).length; return { id: g.key, title: name(g), note: n ? `${countAr(n, ORDERS)} في الجولة` : "لا طلبات في الجولة" }; })} onChange={(ids) => void save(mergeAreas(saved, ids))} />}
      {left && leaves && <Note icon="pin" tone="warn" testID="area-leaving" title={`تترك في ${name(left)} ${countAr(leaves.orders, ORDERS)}`} action={<LeafButton size="small" kind="second" ground="#FFFFFF" icon="bag" label={`راجع طلبات ${left.area}`} onPress={() => onReview(left)} />}>{`${parts}.`}</Note>}
      {list.length > 1 && <LeafButton kind="text" label={arrows ? "رتّب بالسحب" : "رتّب بالأسهم"} onPress={() => onHow(arrows ? "drag" : "arrows")} style={{ alignSelf: "center" }} testID="area-order-how" />}
    </Sheet>
  );
}

/** «معروضة عليك»: what a colleague asks him to take over. Nothing of it is in his round before he says yes. */
export function IncomingSheet({ items, busy, readonly, hidden, money, names, onDecide, onClose }: {
  items: IncomingHandoff[]; busy: string; readonly: boolean; hidden: boolean; money: (n: number) => string; names?: (text: string) => NameParts | string; onDecide: (h: IncomingHandoff, accept: boolean) => void; onClose: () => void;
}) {
  const c = useLeaf(), [show, setShow] = useState(false), say = (n: number) => (hidden && !show ? HIDDEN : money(n));
  return (
    <Sheet testID="incoming-handoffs" title={items.length === 1 ? `${items[0].from} يعرض عليك طلباً` : "معروضة عليك"} detail="لا تدخل جولتك قبل أن تقبلها" onClose={onClose} closeDisabled={!!busy}>
      {readonly && <Note icon="unavailable" tone="warn">القبول والرفض يحتاجان اتصالاً.</Note>}
      {items.length ? items.map((h, n) => (
        <View key={h.id} style={{ gap: 10, marginTop: n ? 18 : 0 }}>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14 }}>
            <Stub no={h.order_no} />
            <View style={{ flex: 1, minWidth: 0 }}><L size={17} weight={700}>{[h.area, h.governorate].filter(Boolean).join("، ") || "بلا منطقة"}</L>{!!h.address && <L size={14} color={c.muted}>{h.address}</L>}{items.length > 1 && <L size={14} color={c.muted}>{`من ${h.from}`}</L>}</View>
          </View>
          <Bill foot={<BillTotal label="قيمة الطلب" value={say(h.total)} />} facts={h.items.map((i, k) => ({ key: k, label: i.name, value: `×${i.qty}` }))} />
          <L size={14} color={c.muted}>{`${countAr(h.pieces, PIECES)} يسلّمها لك ${h.from} قبل أن تنطلق بها.`}{hidden && !show ? " " : ""}</L>
          {hidden && !show && <LeafButton kind="text" size="small" icon="eye" label="أظهر المبلغ" onPress={() => setShow(true)} style={{ alignSelf: "flex-end" }} />}
          {!!h.note && <Note icon="msg" title={`كتب لك ${h.from}`}>{h.note}</Note>}
          {!!h.from_phone && <Rows><Row icon="phone" title={`اتصل بـ ${h.from}`} note={phone(h.from_phone) ? h.from_phone : undefined} onPress={() => void Linking.openURL("tel:" + h.from_phone).catch(() => {})} /></Rows>}
          <LeafButton testID={"handoff-accept-" + h.id} icon="check" label="اقبل الطلب" busy={busy === h.id} disabled={!!busy || readonly} onPress={() => onDecide(h, true)} />
          <LeafButton testID={"handoff-refuse-" + h.id} kind="dangerQuiet" label="لا أستطيع أخذه" disabled={!!busy || readonly} onPress={() => onDecide(h, false)} />
        </View>
      )) : <Note icon="checkc" tone="good">لا طلبات معروضة عليك الآن.</Note>}
    </Sheet>
  );
}
