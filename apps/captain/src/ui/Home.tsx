// «الجولة»: the captain's day on one page, in its three parts. Before he sets out the bags lie on the leaf; on the way the customer he is going
// to stands there, with what he takes; at the end what he still owes the administration. Everything that waits for him follows on the paper.
import React from "react";
import { View } from "react-native";
import { Glide, GlideList, GlideMark, Ground, L, LeadAct, LeadBranch, LeadMoney, LeadPlace, LeadSay, LeadTitle, LeadWho, LeafButton, LeafPage, Lit, OrderPlace, OrderWalk, own, InPlace, Pinch, DayFlower, DewButton, PageTool, Rise, Row, Rows, Section, Strip, SumRow, useLeaf, useReduceMotion, useRise, type GroundTone, type NameParts, type PageRefresh } from "@naturecare/ui";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { emptyRound, roundTitle, type Phase } from "../domain/day";
import type { Need } from "../domain/needs";
import { actOf, changeLine, etaWord, HIDDEN, roundSum, sameBuilding, take, type Known, type Sum } from "../domain/stand";
import { fulfillmentNote } from "../domain/model";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import type { Order } from "../domain/types";
import { leadPlace, rowPlace, whereOf } from "../domain/where";
import { SwipeActions } from "@naturecare/ui/src/SwipeActions";
import { useHouseTools } from "./Shell";
import { DenseHint, figures, OrderTag, Said, type TagActions, type TagLook } from "./OrderTag";
import { useTick } from "./tick";
import type { Route } from "./useRoute";

export type HomeRound = {
  route: Route; delivered: Order[]; replies?: Record<string, OrderReply>; known: (order: Order) => Known; names: (order: Order) => NameParts | string; area: (order: Order) => string | undefined;
  look: TagLook; on: TagActions; money: (n: number) => string; now: number; /** Its time and its pay, on the leaf of a fast order. */ strip: (order: Order) => React.ReactNode;
  /** He keeps amounts to himself; this one he asked to see. */ shown: string; onShow: (order: Order) => void; onMap: (order: Order) => void; onSum: (orders: Order[], title: string) => void; onAreas: () => void;
  /** The next one's own page lies beside this one: here he is a line like the others. */ two?: boolean;
};
const dayTitle = (now: number) => {
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ar-SY-u-nu-latn", { ...options, timeZone: "Asia/Damascus" }).format(now);
  return { day: part({ weekday: "long" }), date: part({ day: "numeric", month: "long" }) };
};
const STOPPED = { one: "طلب متوقف", two: "طلبان متوقفان", few: "طلبات متوقفة", many: "طلبًا متوقفًا" };

/** The one he is going to: where, who, what he must know, what he takes, and the act that comes next. */
function NowLead({ order, round }: { order: Order; round: HomeRound }) {
  const { known, names, area, look, on, now } = round, it = known(order), region = area(order), place = whereOf(order, region), mates = sameBuilding(order, round.route.list), eta = etaWord(order, now), said = take(order, it.reply);
  const change = changeLine(order, it, figures), note = fulfillmentNote(order)?.trim(), count = order.order_items.reduce((n, item) => n + Number(item.qty || 0), 0), hidden = look.hidden && round.shown !== order.id;
  const lines = leadPlace(order, region), climb = order.delivery_mode === "door", rise = useRise(), tick = useTick();
  return (
    <View testID="today-next">
      <LeadPlace title={place.head} sub={[mates.length ? countAr(mates.length + 1, ORDERS) : "", place.head === region ? "" : region].filter(Boolean).join("، ")} gold={eta}
        end={<DewButton icon="pin" size={48} label={`خريطة ${place.head}`} onPress={() => round.onMap(order)} testID="today-map" />} />
      <SwipeActions testID={"swipe-lead-" + order.id} enabled={look.swipe && !it.saving} haptics={look.haptics} quick={look.quick} guardEdges={16} radius={0}
        back={order.customer_phone ? { label: "اتصل", icon: null, color: "#0F6A33", onAction: () => on.onCall(order), drop: { icon: "phone", fill: "rgba(255,255,255,0.22)", ink: "#FFFFFF", ready: "#FFFBEA", onReady: "#0A4A24" } } : undefined}
        forward={look.readonly ? undefined : { label: "سجّل نتيجة", icon: null, color: "#633904", onAction: () => on.onResult(order), drop: { icon: "flag", fill: "rgba(255,255,255,0.22)", ink: "#FFFFFF", ready: "#F0C35F", onReady: "#3B2A00" } }}>
        <Rise by={rise} onLeaf>
          <Lit ground="rgba(255,255,255,0.1)" accessibilityRole="button" testID={"order-" + order.id} accessibilityLabel={`افتح الطلب ${order.order_no}، ${order.customer_name}`} onPress={() => on.onOpen(order)} onLongPress={() => on.onMenu(order)} onHeld={tick} rise={rise} delayLongPress={400}>
            <LeadWho no={order.order_no} name={names(order)} lines={lines} small={countAr(count, PIECES)} />
          </Lit>
        </Rise>
        {round.strip(order)}
        {note ? <LeadSay icon="note">{note}</LeadSay> : climb && <LeadSay icon="home">{`توصيل إلى المنزل${place.landmark ? `، ${place.landmark}` : ""}`}</LeadSay>}
        <LeadMoney testID="today-amount" word={said.sham ? "بشام كاش" : "حصّل"} value={said.due} hidden={hidden} onShow={() => round.onShow(order)} instead={said.kind === "cash" ? undefined : said.say} why={said.why} name="المطلوب من الزبون" />
        {change && <LeadSay icon="edit" gold><Said line={change} /></LeadSay>}
        {it.saving && <LeadSay icon="hourglass" gold>يُحفظ الآن</LeadSay>}
      </SwipeActions>
    </View>
  );
}
export function roundLead(round: HomeRound, dense: boolean): { lead: React.ReactNode; action?: React.ReactNode; tone: GroundTone } | null {
  const { route, known, on, look } = round, order = route.lead;
  if (dense && route.list.length) return { lead: <LedgerLead round={round} />, tone: "" };
  if (!order) return null;
  if (round.two) return { lead: null, tone: "" };
  const act = actOf(order, known(order)), kind = take(order, known(order).reply).kind;
  return {
    lead: <InPlace id={order.id}><OrderPlace id={order.id} hero><NowLead order={order} round={round} /></OrderPlace></InPlace>, tone: kind === "free" ? "free" : kind === "wait" ? "wait" : kind === "stop" ? "stop" : "",
    action: act && <LeadAct testID="today-primary" label={act.key === "review" ? "راجع ثم سلّم" : act.label} busy={known(order).saving} disabled={look.readonly && act.key !== "stopped"} onPress={() => on.onAct(order, act)}
      side={order.customer_phone ? { icon: "phone", label: `اتصل بـ ${order.customer_name}`, onPress: () => on.onCall(order), testID: "today-call" } : null} />,
  };
}

/** The round as a statement: what is left to take, and a branch with a leaf for each order. */
function LedgerLead({ round }: { round: HomeRound }) {
  const { route, delivered, replies, look, money } = round, sum = roundSum(route.list, replies), got = delivered.reduce((n, o) => n + take(o, replies?.[o.id]).due, 0), stopped = route.stopped.length, free = sum.outside.length - route.stopped.filter((o) => sum.outside.includes(o)).length, all = delivered.length + route.list.length;
  const says = [got && !look.hidden ? `حصّلت ${money(got)} حتى الآن.` : got ? "" : "لم تحصّل شيئاً بعد.", free ? `${countAr(free, ORDERS)} دون تحصيل.` : "", stopped ? `${countAr(stopped, STOPPED)}.` : ""].filter(Boolean).join(" ");
  return (
    <View testID="today-ledger" style={{ paddingTop: 14 }}>
      <L size={17} color="#FFFFFF">{sum.inside.length ? `بقي أن تحصّل من ${countAr(sum.inside.length, { one: "طلب واحد", two: "طلبين", few: "طلبات", many: "طلبًا" })}` : "لا مبالغ للتحصيل"}</L>
      {sum.inside.length > 0 && <LeadMoney value={sum.total} hidden={look.hidden} name="بقي للتحصيل" />}
      <L size={15} color="#FFFFFF" style={{ opacity: 0.94, marginTop: 4 }}>{says}</L>
      <LeadBranch label={delivered.length ? `سُلّم ${countAr(delivered.length, ORDERS)} من ${all}` : `أمامك ${countAr(all, ORDERS)}`}
        leaves={[...delivered.map((o) => ({ key: o.id, state: "done" as const })), ...route.list.map((o) => ({ key: o.id, state: o === route.lead ? "now" as const : route.stopped.includes(o) ? "stop" as const : "left" as const }))]} />
    </View>
  );
}

const MORE = 5;
/** What follows the one he is going to, or the whole round as a statement: one list, whose lines go from the one way of seeing it to the other. */
export function RoundBody({ round, dense, onAll, after }: { round: HomeRound; dense: boolean; /** The rest of the list, on its own page. */ onAll: () => void; /** What stands under it. */ after?: React.ReactNode }) {
  const { route, known, names, area, look, on, money, replies } = round, lead = route.lead, near = lead && !dense ? sameBuilding(lead, route.list) : [], rest = route.list.filter((o) => o !== lead && !near.includes(o)), sum = roundSum(route.list, replies);
  if (!route.list.length) return <>{after}</>;
  const here = round.two && lead ? whereOf(lead, area(lead)).head : "", blocks = dense ? blocksOf(round) : [];
  const line = (order: Order, place: string) => <Glide key={order.id} id={order.id} away={order === lead}><OrderTag now={order === lead} order={order} known={known(order)} money={money} name={names(order)} place={place} look={{ ...look, density: "compact", bare: true }} on={on} /></Glide>;
  const order = dense ? [...blocks.flatMap(({ key, orders }) => [key, `${key}:ground`, ...orders.map((o) => o.id)]), "sum", "areas"]
    : [...[...(here ? [lead!] : []), ...near, ...rest.slice(0, MORE)].map((o) => o.id), ...(rest.length ? ["after"] : []), ...(rest.length > MORE ? ["more"] : []), "sum"];
  return (
    <GlideList order={order}><View {...own}>
      <GlideMark />
      {dense ? <Ledger round={round} blocks={blocks} /> : <>
        {!!here && <Section first title={here} end={[near.length ? countAr(near.length + 1, ORDERS) : "", area(lead!) === here ? "" : area(lead!)].filter(Boolean).join("، ")} />}
        {(!!here || near.length > 0) && <View testID="today-near">{(here ? [lead!, ...near] : near).map((o) => line(o, rowPlace(o, area(o), { inBuilding: true })))}</View>}
        {rest.length > 0 && <>
          <Glide id="after"><Section title="بعدها" first={!near.length && !here} end={<LeafButton kind="text" size="small" label="رتّب المناطق" onPress={round.onAreas} testID="route-order-areas" />} /></Glide>
          {rest.slice(0, MORE).map((o) => line(o, rowPlace(o, area(o), { short: false, withArea: true })))}
          {rest.length > MORE && <Glide id="more"><Row title={`و${countAr(rest.length - MORE, ORDERS)} بعدها`} icon="inbox" onPress={onAll} testID="today-all" /></Glide>}
        </>}
      </>}
      <Glide id="sum"><RoundSumRow sum={sum} hidden={look.hidden} onPress={() => round.onSum(route.list, "مجموع الجولة")} /></Glide>
      {dense && <Glide id="areas"><LeafButton kind="text" size="small" label="رتّب المناطق" onPress={round.onAreas} testID="route-order-areas" style={{ alignSelf: "center", marginTop: 6 }} /></Glide>}
      {!!after && <Glide id="after-all">{after}</Glide>}
    </View></GlideList>
  );
}
export const outsideWord = (n: number) => countAr(n, { one: "طلب واحد خارج المجموع", two: "طلبان خارج المجموع", few: "طلبات خارج المجموع", many: "طلبًا خارج المجموع" });
export function RoundSumRow({ sum, hidden, onPress, title = "الجولة كلها" }: { sum: Sum; hidden: boolean; onPress: () => void; title?: string }) {
  return <SumRow testID="today-sum" title={title} note={`${sum.outside.length ? outsideWord(sum.outside.length) : "كل الطلبات داخل المجموع"}، كيف حُسب؟`} value={sum.total} hidden={hidden} onPress={onPress} />;
}

type Block = { key: string; name: string; orders: Order[]; total: number; done?: boolean };
/** The statement in its parts: an area each, then what does not go out now, and what he has handed over. */
function blocksOf({ route, delivered, area, replies }: HomeRound): Block[] {
  const going = route.list.filter((o) => !route.stopped.includes(o)), block = (name: string, orders: Order[], total: number, done?: boolean): Block => ({ key: `area:${name.replace(/\s/g, "_")}`, name, orders, total, done });
  return [
    ...[...new Set(going.map((o) => area(o) ?? ""))].map((name) => { const orders = going.filter((o) => (area(o) ?? "") === name); return block(name || "بلا منطقة", orders, roundSum(orders, replies).total); }),
    ...(route.stopped.length ? [block("لا تُسلَّم الآن", route.stopped, 0)] : []),
    ...(delivered.length ? [block("سلّمتها", delivered, delivered.reduce((n, o) => n + take(o, replies?.[o.id]).due, 0), true)] : []),
  ];
}
/** The dense view: every area is one block of short lines, with its own sum. */
function Ledger({ round, blocks }: { round: HomeRound; blocks: Block[] }) {
  const { route, known, names, area, look, on, money } = round, c = useLeaf();
  return blocks.map(({ key, name, orders, total, done }) => (
    <View key={key} testID={"ledger-" + name} style={{ marginBottom: 16 }}>
      <Glide id={key}><View style={{ flexDirection: "row-reverse", alignItems: "baseline", gap: 10, minHeight: 36 }}>
        <L accessibilityRole="header" size={18} weight={800}>{name}</L><L size={14} color={c.muted} style={{ flex: 1 }}>{countAr(orders.length, ORDERS)}</L>
        {total > 0 && <L size={16} weight={600} color={c.muted}>{look.hidden ? HIDDEN : figures(total)}</L>}
      </View></Glide>
      <Ground glides={`${key}:ground`} style={{ paddingHorizontal: 12, paddingVertical: 6 }}>{orders.map((o) => <Glide key={o.id} id={o.id} away={o === route.lead}><OrderTag order={o} known={known(o)} money={money} name={names(o)} place={rowPlace(o, area(o))} now={o === route.lead} look={{ ...look, density: "dense" }} on={on} swipes={!done} /></Glide>)}</Ground>
    </View>
  ));
}

export function NeedsList({ needs, onNeed }: { needs: Need[]; onNeed: (need: Need) => void }) {
  return <><Section title="ينتظرك" /><Rows>{needs.map((need) => <Row key={need.key} testID={"need-" + need.key} icon={need.icon} tone={need.tone} title={need.title} note={need.note} onPress={() => onNeed(need)} />)}</Rows></>;
}

/** The parts of his day, from the right. */
const PARTS: Phase[] = ["prep", "round", "close"];
export function Home({ phase, onPhase, bags, fresh, left, now, dense, canDense, onDense, round, fast, needs, onNeed, onAll, onHideHint, prep, close, closeLine, refresh, scrollRef, unsure }: {
  phase: Phase; onPhase: (phase: Phase) => void; /** Bags that need him. */ bags: number; /** Given to him, not begun. */ fresh: number; left: number; now: number; dense: boolean; canDense: boolean; onDense: () => void; /** Hides for good the offer to see a long round as a statement; none once it was hidden. */ onHideHint?: () => void; round: HomeRound; fast: React.ReactNode; needs: Need[]; onNeed: (need: Need) => void; onAll: () => void;
  prep: { lead: React.ReactNode; action?: React.ReactNode; body: React.ReactNode }; close: { lead: React.ReactNode; action?: React.ReactNode; body: React.ReactNode }; /** «من 9:10 ص حتى الآن». */ closeLine: string; refresh?: PageRefresh; scrollRef?: React.Ref<never>; /** Something read from the phone's own copy. */ unsure?: boolean;
}) {
  const tick = useTick(), still = useReduceMotion(), tools = useHouseTools(), { day, date } = dayTitle(now), { route, look, money, replies, delivered } = round, sum = roundSum(route.list, replies), on = phase === "round" ? roundLead(round, dense) : null;
  const empty = phase === "round" && !on ? emptyRound({ stopped: route.stopped.length, fresh, delivered: delivered.length }) : null;
  const title = roundTitle(phase, { left, bags }), sub = phase === "prep" ? `${day} ${date}` : phase === "close" ? closeLine : !left ? date : dense ? "كشف الجولة" : sum.total > 0 ? (look.hidden ? "المبالغ مخفية" : `للتحصيل ${money(sum.total)}`) : "لا مبالغ للتحصيل";
  const part = phase === "prep" ? prep : phase === "close" ? close : null, calm = phase === "round" && !route.list.length && !needs.length;
  const view = phase + (phase === "round" && dense ? "-dense" : "");
  const switchTool = phase === "round" && canDense && route.list.length > 0 ? <PageTool key="dense" testID="today-dense" icon={dense ? "user" : "receipt"} label={dense ? "اعرض الزبون الآن" : "اعرض الجولة كشفاً"} onPress={onDense} /> : null;
  const page = (
    <LeafPage testID="dashboard-screen" top={view} turn={view + (on ? `-${route.lead?.id ?? ""}` : "")} title={title || day} sub={sub} tools={[switchTool, tools.bell].filter(Boolean) as React.ReactElement[]} tone={on?.tone ?? (empty && route.stopped.length ? "stop" : "")} refresh={refresh} scrollRef={scrollRef}
      lead={<>
        <Strip onLeaf label="مرحلة اليوم" value={phase} onChange={onPhase} items={[{ key: "prep", label: "التجهيز", count: bags || undefined, testID: "phase-prep" }, { key: "round", label: "الجولة", count: left || undefined, testID: "phase-round" }, { key: "close", label: "الإغلاق", testID: "phase-close" }]} />
        <InPlace id={phase} side={PARTS.indexOf(phase)}><InPlace id={view} rise={0}>
          {part ? part.lead : on ? on.lead : empty && <LeadTitle testID="today-empty" title={empty.title} text={empty.text} />}
        </InPlace></InPlace>
      </>}
      action={part ? part.action : on ? on.action : empty?.go ? <LeadAct testID="today-go" label={empty.go === "close" ? "إلى الإغلاق" : "إلى التجهيز"} onPress={() => onPhase(empty.go!)} /> : undefined}>
      <InPlace id={phase} side={PARTS.indexOf(phase)}>
        {unsure && <L size={14} style={{ marginBottom: 10, opacity: 0.75 }}>تقرأ آخر نسخة محفوظة على هذا الهاتف.</L>}
        {fast}
        {phase === "round" && canDense && !dense && !!onHideHint && route.list.length > 9 && <DenseHint count={route.list.length} onShow={onDense} onHide={onHideHint} />}
        {part ? part.body : <>
          <InPlace id={still ? view : phase}><RoundBody round={round} dense={dense} onAll={onAll} after={needs.length > 0 && <NeedsList needs={needs} onNeed={onNeed} />} /></InPlace>
          {calm && <View testID="today-calm" style={{ alignItems: "center", paddingTop: 26 }}><DayFlower lit={24} size={168} pale /></View>}
        </>}
      </InPlace>
    </LeafPage>
  );
  return <Pinch gathered={dense} onTurn={() => { if (switchTool) onDense(); }} onTick={tick}><OrderWalk turn={view} id={round.two ? undefined : route.lead?.id} line={dense}>{page}</OrderWalk></Pinch>;
}
