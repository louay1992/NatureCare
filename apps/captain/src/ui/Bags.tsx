// Packing the bags before he sets out: every order is one bag with the order's own number. On the leaf the bags lie as leaves and light up as
// they fill; on the paper they stand one under the other, or by product when he deals out from the shelf.
import React from "react";
import { View } from "react-native";
import { Chip, Facts, Ground, L, LeadAct, LeadBags, LeadTitle, LeafButton, LeafIcon, Note, OrderRow, PaleFlower, Row, Rows, Section, Segments, SumRow, useLeaf, useRoom, type NameParts, type NumberTone } from "@naturecare/ui";
import { countAr, PIECES } from "../domain/arabic";
import { changeToCarry, nextBag, piecesOf, type Bag } from "../domain/bags";
import { BAGS } from "../domain/day";
import type { Item, Order } from "../domain/types";
import type { Packing } from "./usePacking";
import { Sheet } from "./Sheet";

export type Photo = (item: Item) => { uri: string } | null;
type Look = "stop" | "ready" | "fix" | "none";
const pieces = (list: { name: string; qty?: number; need?: number; put?: number }[], left?: boolean) => list.map((it) => { const n = it.qty ?? (left ? (it.need ?? 0) - (it.put ?? 0) : it.need ?? 0); return it.name + (n > 1 ? ` ×${n}` : ""); }).join("، ");
const lookOf = (bag: Bag, stopped: boolean): Look => (stopped ? "stop" : bag.state === "ready" ? "ready" : bag.state === "none" ? "none" : "fix");
const WORD: Record<Look, string> = { stop: "متوقف", ready: "جاهز", fix: "ناقص", none: "" };

export function prepLead({ packing, stopped, express, onBag, onGo }: { packing: Packing; stopped: (order: Order) => boolean; express: (order: Order) => boolean; onBag: (order: Order) => void; onGo: () => void }) {
  const next = nextBag(packing.bags, undefined, stopped, express);
  if (!packing.bags.length) return { lead: <LeadTitle title="لا أكياس للتجهيز" text="يظهر كل طلب هنا فور إسناده إليك، ورقم كيسه هو رقم الطلب." />, action: undefined };
  return {
    lead: <LeadBags bags={packing.bags.map((bag) => {
      const look = lookOf(bag, stopped(bag.order)), word = look === "fix" && bag.out.length ? "أخرج" : WORD[look];
      return { key: bag.order.id, no: bag.order.order_no, look, word, onPress: () => onBag(bag.order), testID: "prep-" + bag.order.order_no, label: `الكيس ${bag.order.order_no}، ${word === "أخرج" ? "فيه قطعة تخرجها" : word || "لم يُجهَّز"}` };
    })} />,
    action: next ? <LeadAct testID="prep-next" label={`جهّز الكيس ${next.order.order_no}`} onPress={() => onBag(next.order)} /> : <LeadAct testID="prep-go" label="انطلق إلى الجولة" onPress={onGo} />,
  };
}

/** One bag, one line: how full it is, and what it asks of him. */
function BagRow({ bag, stopped, name, kinds, express, onPress }: { bag: Bag; stopped: boolean; name: NameParts | string; kinds: boolean; express: boolean; onPress: () => void }) {
  const c = useLeaf(), look = lookOf(bag, stopped), missing = bag.items.filter((it) => it.put < it.need), [have, all] = kinds ? [bag.items.length - missing.length, bag.items.length] : [bag.have, bag.all];
  const tone: NumberTone = look === "stop" ? "stop" : look === "ready" ? "done" : look === "fix" ? "wait" : "";
  const say = look === "stop" ? { text: "اتركه جانباً، لا يُسلَّم الآن", color: c.red } : bag.out.length ? { text: "أخرج " + pieces(bag.out), color: c.warn } : look === "ready" ? { text: "مطابق للطلب", color: c.muted }
    : bag.have && missing.length < 3 ? { text: "ضع " + pieces(missing, true), color: c.warn } : { text: pieces(bag.items), color: c.muted };
  const end = bag.out.length ? `${bag.held} بدل ${bag.all}` : `${have} من ${all}`;
  return (
    <OrderRow testID={"bag-row-" + bag.order.order_no} no={bag.order.order_no} name={name} tone={tone} amount={look === "ready" ? undefined : end} amountColor={look === "fix" ? c.warn : c.muted}
      tools={look === "ready" ? <View style={{ width: 48, alignItems: "center" }}><LeafIcon name="check" size={22} color={c.green} /></View> : undefined}
      lines={express ? [{ icon: "flash", text: "توصيل سريع، جهّزه أولاً" }] : undefined} label={`الكيس ${bag.order.order_no}، ${bag.order.customer_name}، ${look === "ready" ? "جاهز" : end}، ${say.text}`}
      extra={<L size={14} weight={say.color === c.muted ? 400 : 600} color={say.color} numberOfLines={2}>{say.text}</L>} onPress={onPress} />
  );
}

export function PrepBody({ packing, stopped, names, by, onBy, onBag, onOrders, photo, tiles, kinds, express, held, onHeld, onPickup, floatOrders, replies, money, hidden, onFloat }: {
  packing: Packing; stopped: (order: Order) => boolean; names: (order: Order) => NameParts | string; by: "bag" | "item"; onBy: (by: "bag" | "item") => void; onBag: (order: Order) => void; onOrders: () => void; photo: Photo; tiles: boolean; kinds: boolean;
  express: (order: Order) => boolean; /** Those he cannot take yet, and why. */ held: { order: Order; why: string }[]; onHeld: (order: Order) => void; onPickup: () => void;
  floatOrders: Order[]; replies?: Parameters<typeof changeToCarry>[1]; money: (n: number) => string; hidden: boolean; onFloat: () => void;
}) {
  const c = useLeaf(), { width } = useRoom(), { bags } = packing, round = bags.filter((bag) => bag.order.status === "in_delivery"), fresh = bags.filter((bag) => bag.order.status !== "in_delivery");
  // The ready ones go down; a fast order stands first among those that are left.
  const sorted = (list: Bag[]) => [...list].sort((a, b) => Number(a.state === "ready") - Number(b.state === "ready") || Number(express(b.order)) - Number(express(a.order)));
  const need = (list: Bag[]) => list.filter((bag) => bag.state !== "ready" && !stopped(bag.order)).length;
  const row = (bag: Bag) => <BagRow key={bag.order.id} bag={bag} stopped={stopped(bag.order)} name={names(bag.order)} kinds={kinds} express={express(bag.order)} onPress={() => onBag(bag.order)} />;
  const items = piecesOf(bags), left = items.filter((it) => it.left > 0), given = items.filter((it) => !it.left), carry = changeToCarry(floatOrders, replies), waits = need(round);
  const cell = (it: (typeof items)[number]) => (
    <View key={it.product} testID={"pick-" + it.product} style={{ width: tiles && width >= 360 ? "48%" : "100%", flexGrow: tiles ? 1 : 0, paddingVertical: 8 }}>
      <Row image={photo(it.item) ?? undefined} icon={photo(it.item) ? undefined : "box"} title={it.name} note={it.left ? "بقي " + countAr(it.left, PIECES) : "وُزّع كله"} noteColor={it.left ? undefined : c.green} />
      <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 8, paddingRight: tiles ? 0 : 61 }}>
        {it.bags.map(({ bag, it: line }) => { const on = line.put === line.need; return (
          <Chip key={bag.order.id} on={on} label={String(bag.order.order_no) + (line.need > 1 ? `  ×${line.need}` : "")} name={`الكيس ${bag.order.order_no}، ${countAr(line.need, PIECES)}`} disabled={packing.busy} onPress={() => packing.put(bag.order, line.id, on ? 0 : line.need)} />
        ); })}
      </View>
    </View>
  );
  const grid = (list: typeof items) => <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", columnGap: 12 }}>{list.map(cell)}</View>;
  return (
    <View>
      {packing.waiting > 0 && (
        <Note icon="hourglass" tone="warn" title={packing.offline ? "تجهيز لم يُثبَّت بعد" : "طابقته دون اتصال، ولم يُثبَّت"} style={{ marginBottom: 14 }}
          action={packing.offline ? undefined : <View style={{ flexDirection: "row-reverse", gap: 8 }}><LeafButton size="small" label="ثبّت التجهيز" busy={packing.busy} onPress={packing.confirm} testID="prep-confirm" /><LeafButton size="small" kind="text" label="تجاهله" onPress={packing.drop} /></View>}>
          {packing.offline ? "علاماتك محفوظة على هذا الهاتف. ثبّتها عند عودة الاتصال بعد مراجعة الطلبات." : packing.stale ? "تغيّر طلب أو تجهيز منذ ذلك الوقت. راجع الأكياس قبل التثبيت." : "راجع الأكياس كما هي الآن ثم ثبّتها."}
        </Note>
      )}
      {!!packing.problem && <Note icon="info" tone="bad" alert style={{ marginBottom: 14 }}>{packing.problem}</Note>}
      {bags.length ? <>
        <Segments label="طريقة التجهيز" value={by} onChange={onBy} items={[{ key: "bag", label: "حسب الكيس", testID: "prep-by-bag" }, { key: "item", label: "حسب الصنف", testID: "prep-by-item" }]} />
        {by === "bag" ? <>
          {round.length > 0 && <Section title="أكياس الجولة" end={waits ? `${countAr(waits, BAGS)} ${waits === 1 ? "يحتاجك" : waits === 2 ? "يحتاجانك" : "تحتاجك"}` : "كلها جاهزة"} />}
          {sorted(round).map(row)}
          {fresh.length > 0 && <Section title="أكياس الطلبات الجديدة" end={<LeafButton kind="text" size="small" label="اعرض الطلبات" onPress={onOrders} />} />}
          {sorted(fresh).map(row)}
        </> : <>
          {left.length > 0 && <Section title="بقي توزيعه" end={String(left.length)} />}
          {left.length > 0 && <L size={14} color={c.muted} style={{ marginBottom: 4 }}>كل ورقة كيس. المسها بعد أن تضع القطعة فيه.</L>}
          {grid(left)}
          {given.length > 0 && <Section title="وُزّع" end={String(given.length)} />}
          {grid(given)}
        </>}
      </> : <View style={{ alignItems: "center", paddingTop: 22 }}><PaleFlower icon="bag" /></View>}
      {held.length > 0 && <>
        <Section title="لا تستطيع أخذها الآن" end={<LeafButton kind="text" size="small" label="قائمة الاستلام" onPress={onPickup} />} />
        <Rows>{held.map(({ order, why }) => <Row key={order.id} icon="hourglass" tone="warn" title={`الطلب ${order.order_no}، ${order.customer_name}`} note={why} onPress={() => onHeld(order)} />)}</Rows>
      </>}
      {carry.total > 0 && !hidden && <>
        <Section title="فكة تأخذها معك" end="تقدير من مبالغ جولتك" />
        <Ground style={{ paddingHorizontal: 16 }}><SumRow testID="prep-float" title="كيف حُسبت؟" note={carry.notes.map(([note, count]) => `${count} من فئة ${money(note).replace(/\s*ل\.س$/, "")}`).join("، ")} value={carry.total} onPress={onFloat} style={{ marginTop: -10 }} /></Ground>
      </>}
    </View>
  );
}

/** One bag at a time: put, take out, then straight on to the next that needs him. */
export function BagSheet({ order, packing, stopped, express, stopWhy, photo, onNext, onClose }: { order: Order; packing: Packing; stopped: (order: Order) => boolean; express: (order: Order) => boolean; stopWhy: string; photo: Photo; onNext: (order: Order) => void; onClose: () => void }) {
  const bag = packing.bag(order), next = nextBag(packing.bags, order.id, stopped, express), ready = bag.state === "ready";
  return (
    <Sheet testID="bag-sheet" title={`الكيس ${order.order_no}`} detail={`${order.customer_name}، ${countAr(bag.all, PIECES)}`} onClose={onClose}
      footer={ready ? next ? <LeafButton label={`التالي: الكيس ${next.order.order_no}`} onPress={() => onNext(next.order)} testID="bag-next" /> : <LeafButton label="كل الأكياس جاهزة" icon="check" onPress={onClose} testID="bag-done" />
        : bag.have < bag.all ? <LeafButton kind="second" icon="check" label="كل القطع في الكيس" busy={packing.busy} onPress={() => packing.fill(order)} testID="bag-all" /> : <LeafButton kind="second" label="أغلق" onPress={onClose} />}>
      <View style={{ gap: 12 }}>
        {stopped(order) && <Note icon="unavailable" tone="bad" title="اتركه جانباً">{stopWhy}</Note>}
        {!!packing.problem && <Note icon="info" tone="bad" alert>{packing.problem}</Note>}
        {bag.out.map((it) => (
          <Note key={it.id} icon="undo" tone="warn" title={`أخرج ${it.name}${it.qty > 1 ? ` ×${it.qty}` : ""}`} action={<LeafButton kind="gold" size="small" label="أخرجته" disabled={packing.busy} onPress={() => packing.take(order, it.id)} testID={"bag-out-" + it.id} />}>حُذف من الطلب بعد التجهيز</Note>
        ))}
        <Rows ground>
          {bag.items.map((it) => { const picture = photo(it.item), full = it.put === it.need; return (
            <Row key={it.id} testID={"bag-line-" + it.id} image={picture ?? undefined} icon={picture ? undefined : "box"} title={it.name} note={it.need > 1 && it.put > 0 && !full ? `في الكيس ${it.put} من ${it.need}` : undefined} end={`×${it.need}`} mark="check" on={full}
              label={`${it.name}، ${countAr(it.need, PIECES)}`} disabled={packing.busy} onPress={() => packing.put(order, it.id, full ? 0 : it.put + 1)} />
          ); })}
        </Rows>
      </View>
    </Sheet>
  );
}

/** How the small change was reckoned. */
export function FloatSheet({ orders, replies, money, onClose }: { orders: Order[]; replies?: Parameters<typeof changeToCarry>[1]; money: (n: number) => string; onClose: () => void }) {
  const carry = changeToCarry(orders, replies), bare = (n: number) => money(n).replace(/\s*ل\.س$/, "");
  return (
    <Sheet testID="float-sheet" title="فكة تأخذها معك" detail="تقدير، ولا يُسجَّل شيء" onClose={onClose} footer={<LeafButton kind="second" label="فهمت" onPress={onClose} />}>
      <View style={{ gap: 12 }}>
        <L>إن أعطاك كل زبون أقرب مبلغ مدوّر فوق المطلوب، فهذا ما ستعيده:</L>
        <Ground style={{ paddingHorizontal: 18, paddingVertical: 8 }}><Facts items={[...carry.lines.map((line) => ({ label: `الكيس ${line.order.order_no}، يعطيك ${bare(line.gives)}`, value: bare(line.back) })), { label: "فكة تكفيك", value: money(carry.total), total: true }]} /></Ground>
      </View>
    </Sheet>
  );
}
