// The captain's day, held in one place above its pages: the way through the round, the bags, the fast deliveries, what waits for him, and the
// windows that belong to them. The round's page, the orders' page and «من الكيس» draw from here, so they never disagree about an order.
import React, { useMemo, useState } from "react";
import { Linking } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { deliveredThisRound, inRound, phaseOf, type Phase } from "../domain/day";
import { fastLine } from "../domain/fast";
import { orderPhoto } from "../domain/field-stop";
import { destination as savedDestination, fullAddress } from "../domain/location";
import type { Preferences } from "../domain/preferences";
import type { StockHold } from "../domain/supply";
import { needsOf, type Need } from "../domain/needs";
import { cashDue, mapLink, money as amountWords } from "../domain/model";
import { damascusDay, isDue, isPostponedAway, type Decision, type Followup, type RevisionAlert } from "../domain/operations34";
import { isPrivate } from "../domain/operations";
import { isShipping } from "../domain/shipping";
import type { Act, Known } from "../domain/stand";
import { nameParts } from "../domain/pocket";
import type { OrderWaitLine } from "../domain/wait-supply";
import type { IncomingHandoff, Item, Order, Snapshot } from "../domain/types";
import { rowPlace } from "../domain/where";
import { LeafPage, type PageRefresh } from "@naturecare/ui";
import { BAGS } from "../domain/day";
import { countAr } from "../domain/arabic";
import { BagSheet, FloatSheet, PrepBody, prepLead } from "./Bags";
import { ClosingBody, closingLead, sinceLine, useClosing } from "./Closing";
import { FastOffer, FastSheet, FastSlot, FastStrip } from "./Fast";
import { Home, type HomeRound } from "./Home";
import { OrderMenu, type MenuActions } from "./OrderMenu";
import { OrderTag, type TagActions, type TagLook } from "./OrderTag";
import { askOf, askWords, CodeSheet, EtaSheet, RepliesPage } from "./Replies";
import { AreasSheet, IncomingSheet, SumSheet } from "./RoundWindows";
import { Sheet } from "./Sheet";
import { useTick } from "./tick";
import { useExpress } from "./useExpress";
import { usePacking, type Packing } from "./usePacking";
import { useRoute } from "./useRoute";
import type { PackingDraft } from "../domain/packing";
import type { Prepared } from "../domain/picking";

export type DayWindow =
  | { kind: "menu"; order: Order; inside?: boolean } | { kind: "sum"; orders: Order[]; title: string } | { kind: "areas" } | { kind: "bag"; order: Order } | { kind: "bags" } | { kind: "float" } | { kind: "incoming" } | { kind: "replies" }
  | { kind: "fast" } | { kind: "offer"; id: string } | { kind: "eta"; order: Order } | { kind: "code"; order: Order };

type Outside = {
  data?: Snapshot; work: Order[]; prefs: Preferences; now: number; readonly: boolean; busy: boolean; /** The order that is being saved. */ changing: string; currency: string; showShip: boolean; closedAt?: string | null; live: boolean;
  replies?: Record<string, OrderReply>; followups: Map<string, { call?: Followup; postpone?: Followup }>; revisions: Map<string, RevisionAlert>; holds: Map<string, StockHold>; waits: Map<string, OrderWaitLine[]>; decisions: Map<string, Decision>; ready: ReadonlySet<string>; products: number; deposits: number; shipping: number;
  areas: Map<string, { name: string; province?: string | null }>; packing: { prepared: Prepared; save: (update: (saved: Prepared) => Prepared) => Promise<void>; draft: PackingDraft; setDraft: (draft: PackingDraft) => void; draftError: boolean; apply: (draft: PackingDraft) => Promise<void> };
  open: (window: DayWindow | null) => void; savePrefs: (patch: Partial<Preferences>) => Promise<unknown>; refresh?: PageRefresh; say: (text: string, bad?: boolean) => void;
  go: {
    details: (o: Order) => void; customer: (o: Order) => void; status: (o: Order) => void; plan: (o: Order) => void; give: (o: Order) => void; edit: (o: Order) => void; receipt: (o: Order) => void; ops: (kind: "call" | "postpone" | "decision" | "whatsapp" | "revision", o: Order) => void;
    payment: (o: Order, kind: "confirm" | "method") => void; hold: (o: Order) => void; wait: (o: Order) => void; dial: (o: Order) => void; whatsapp: (o: Order) => void; resume: (o: Order) => void; start: (o: Order) => void; restore: (o: Order) => void;
    decide: (h: IncomingHandoff, accept: boolean) => Promise<unknown>; orders: (filter: string) => void; page: (page: "home" | "round" | "ring" | "exchanges" | "withdrawals" | "invest-deposits" | "supply") => void; peers: () => void; count: () => void; past: () => void; pickup: () => void; returns: () => void; shipping: () => void;
    /** Read it again: something about it was saved outside. */ again: () => void;
  };
};

export function useDay(it: Outside) {
  const { data, work, prefs, now, readonly, replies, open, go, currency } = it, tick = useTick(), hidden = prefs.hideBalance;
  const money = (n: number) => amountWords(n, currency);
  const byId = (o: Order) => (o.area_id ? it.areas.get(o.area_id)?.name : undefined);
  const area = (o: Order) => byId(o) || undefined;
  const mine = useMemo(() => work.filter((o) => !isPrivate(o) && !isShipping(o)), [work]);
  const away = (o: Order) => isPostponedAway(it.followups.get(o.id), now);
  const stops = (o: Order) => { const r = replies?.[o.id]; return !!r && (r.review || r.approval === "dispute" || r.approval === "unknown"); };
  const signals = { replies, hasBlock: (o: Order) => it.holds.has(o.id) || !!it.waits.get(o.id)?.length, postponed: away, dueCall: (o: Order) => isDue(it.followups.get(o.id)?.call, now) };
  const route = useRoute({ work, areas: data?.operations?.areas, provinces: data?.operations?.provinces, prefs, signals, day: damascusDay(now), captain: data?.captain.id, now });
  const fast = useExpress({ disabled: readonly || !data, active: it.live, known: (id) => work.some((o) => o.id === id), refresh: go.again });
  const delivered = deliveredThisRound(mine, it.closedAt, now), fresh = mine.filter((o) => o.status === "assigned" && !away(o));
  const bagged = useMemo(() => [...route.list, ...mine.filter((o) => o.status === "assigned" && !isPostponedAway(it.followups.get(o.id), now))], [route.list, mine, it.followups, now]);
  const packing: Packing = usePacking({ orders: bagged, prepared: it.packing.prepared, save: it.packing.save, draft: it.packing.draft, setDraft: it.packing.setDraft, draftError: it.packing.draftError, apply: it.packing.apply, offline: readonly, stopped: stops, tick: (ready) => tick(ready ? "success" : "select") });
  const known = (o: Order): Known => {
    const bag = packing.bags.find((b) => b.order.id === o.id), f = it.followups.get(o.id);
    return { reply: replies?.[o.id], hold: it.holds.has(o.id), wait: it.waits.get(o.id), ready: it.ready.has(o.id), revision: it.revisions.get(o.id), call: f?.call, postpone: f?.postpone, decision: it.decisions.get(o.id), express: fast.rapid.get(o.id), saving: it.changing === o.id,
      bag: bag && bag.have > 0 ? { have: bag.have, all: bag.all } : undefined, hidden, note: prefs.cardNote, now };
  };
  const open_ = useMemo(() => mine.filter((o) => ["assigned", "in_delivery", "no_answer", "closed"].includes(o.status)).map((o) => o.customer_name), [mine]);
  const names = (o: Order) => nameParts(o.customer_name, open_);
  const look: TagLook = { density: prefs.cardDensity, hidden, call: prefs.cardContacts, items: prefs.cardItems, note: prefs.cardNote, swipe: prefs.swipeOrder, quick: prefs.swipeFast, haptics: prefs.haptics, readonly: readonly || it.busy };
  const map = (o: Order) => {
    const saved = savedDestination(o.map_url), job = fast.job(o.id)?.destination, to = saved ? saved.url : job ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(job.lat + "," + job.lng)}` : mapLink(o), other = saved?.kind === "coords" ? saved.fallback : to;
    if (!to || !other) { it.say("لا عنوان مسجّلاً على هذا الطلب", true); return; }
    void Linking.openURL(to).catch(() => Linking.openURL(other).catch(() => it.say("لا يوجد تطبيق خرائط. انسخ العنوان بدلاً من ذلك.", true)));
  };
  const act = (o: Order, { key }: Act) => {
    if (key === "customer") go.customer(o);
    else if (key === "start" || key === "retry") go.start(o);
    else if (key === "call") go.dial(o);
    else if (key === "resume") go.resume(o);
    else if (key === "hold") { if (it.waits.get(o.id)?.length) go.wait(o); else go.hold(o); }
    else if (key === "payment") go.payment(o, "confirm");
    else if (key === "receipt") go.receipt(o);
    else if (key === "restore") go.restore(o);
    else if (key === "offer") open({ kind: "offer", id: o.id });
    else go.details(o);
  };
  const on: TagActions = { onOpen: go.details, onCustomer: go.customer, onCall: go.dial, onMenu: (order) => open({ kind: "menu", order }), onAct: act, onResult: go.status };
  const line = (o: Order, extra: Partial<React.ComponentProps<typeof OrderTag>> = {}) => <OrderTag key={o.id} order={o} known={known(o)} money={money} name={names(o)} place={rowPlace(o, area(o), { short: false, withArea: true })} look={look} on={on} {...extra} />;

  // The part of the day he is in follows his work; one he chose himself stays until his work moves on.
  const auto = phaseOf(work, { closedAt: it.closedAt, postponed: away, now }), [picked, pick] = useState<{ auto: Phase; phase: Phase } | null>(null), phase = picked?.auto === auto ? picked.phase : auto;
  const [shown, show] = useState(""), [by, setBy] = useState<"bag" | "item">("bag"), [lastDensity, keepDensity] = useState<"comfortable" | "compact">("compact"), dense = prefs.cardDensity === "dense";
  const closing = useClosing({ active: it.live && phase === "close", owner: data?.owner, mark: `${data?.balance?.balance}|${delivered.length}|${route.list.length}`, offline: readonly });
  const asked = mine.filter((o) => ["assigned", "in_delivery", "no_answer", "closed"].includes(o.status)).map((order) => ({ order, ask: askOf(replies?.[order.id]) })).filter((x) => x.ask && x.ask !== "issue");
  const due = (o: Order) => it.followups.get(o.id), openNow = (o: Order) => !["delivered", "cancelled", "returned"].includes(o.status);
  const later = mine.filter((o) => openNow(o) && away(o)), today = damascusDay(now), tomorrow = damascusDay(now + 86_400_000), dayOf = (o: Order) => { const at = due(o)?.postpone?.deliver_from ?? due(o)?.postpone?.due_at; return at ? damascusDay(Date.parse(at)) : ""; };
  const incoming = data?.workbench?.incoming ?? [];
  const needs: Need[] = data ? needsOf({
    postponedDue: mine.filter((o) => openNow(o) && !!due(o)?.postpone && isDue(due(o)?.postpone, now)).map((order) => ({ order, postpone: due(order)!.postpone! })), incoming, calls: mine.filter((o) => openNow(o) && !!due(o)?.call && isDue(due(o)?.call, now)).map((order) => ({ order, call: due(order)!.call! })),
    ready: mine.filter((o) => it.ready.has(o.id)), replies: asked.map(({ order }) => ({ order, words: askWords(replies![order.id], now) })), waiting: mine.filter((o) => openNow(o) && !!it.waits.get(o.id)?.length).length, products: it.products, held: mine.filter((o) => openNow(o) && it.holds.has(o.id) && !it.waits.get(o.id)?.length).length,
    exchanges: data.exchangeAttention || undefined, peers: data.peerAttention || undefined, withdrawals: data.withdrawals?.open.length || undefined, deposits: it.deposits || undefined, shipping: it.shipping || undefined,
    later: { today: later.filter((o) => dayOf(o) === today).length, tomorrow: later.filter((o) => dayOf(o) === tomorrow).length }, now,
  }) : [];
  const need = (n: Need) => {
    if (n.key === "handoffs") open({ kind: "incoming" });
    else if (n.key === "replies") open({ kind: "replies" });
    else if (n.order) { if (n.key === "calls") open({ kind: "menu", order: n.order }); else go.details(n.order); }
    else if (n.key === "postponed" || n.key === "later") go.orders("postponed");
    else if (n.key === "calls") go.orders("followup");
    else if (n.key === "ready" || n.key === "waiting") go.pickup();
    else if (n.key === "held") go.page("supply");
    else if (n.key === "exchanges") go.page("exchanges");
    else if (n.key === "withdrawals") go.page("withdrawals");
    else if (n.key === "deposits") go.page("invest-deposits");
    else if (n.key === "shipping") go.shipping();
    else if (n.key === "peers") go.peers();
  };
  const photo = (item: Item) => { const found = orderPhoto(item, data?.stock.find((row) => row.product_id === item.product_id)); return found && !found.mismatch ? { uri: found.uri } : null; };
  const round: HomeRound = {
    route, delivered, replies, known, names, area, look, on, money, now, strip: (o) => { const job = fast.job(o.id); return job && fast.rapid.has(o.id) ? <FastStrip job={job} offset={fast.offset} money={money} hidden={hidden} /> : null; },
    shown, onShow: (o) => show(o.id), onMap: map, onSum: (orders, title) => open({ kind: "sum", orders, title }), onAreas: () => open({ kind: "areas" }),
  };
  const slot = (quiet?: boolean) => <FastSlot fast={fast} orders={work} offline={readonly} hidden={hidden} money={money} leadId={phase === "round" ? route.lead?.id : undefined} quiet={quiet} onSettings={() => open({ kind: "fast" })} onOffer={(job) => open({ kind: "offer", id: job.id })} onOrder={go.details} onCustomer={go.customer} onStart={go.start} />;
  const bag = (order: Order) => open({ kind: "bag", order });

  const prepBody = () => <PrepBody packing={packing} stopped={stops} names={names} by={by} onBy={setBy} onBag={bag} onOrders={() => go.orders("assigned")} photo={photo} tiles={prefs.basketView === "tiles"} kinds={prefs.basketCount === "kinds"} express={(o) => fast.rapid.get(o.id) === "rapid"}
    held={fresh.filter((o) => it.waits.get(o.id)?.length || it.holds.has(o.id)).map((order) => ({ order, why: it.waits.get(order.id)?.length ? "بانتظار توفّر المنتجات" : "ينقصه مخزون" }))} onHeld={(o) => act(o, { key: "hold", label: "", icon: "" })} onPickup={go.pickup}
    floatOrders={route.list} replies={replies} money={money} hidden={hidden} onFloat={() => open({ kind: "float" })} />;
  const home = () => {
    if (!data) return null;
    const prep = prepLead({ packing, stopped: stops, onBag: bag, onGo: () => pick({ auto, phase: "round" }) }), backs = mine.filter((o) => (o.status === "cancelled" || o.status === "returned") && packing.bag(o).have > 0).length;
    const close = closingLead({ state: closing, balance: Number(data.balance?.balance ?? 0), hidden, shown: shown === "close", onShow: () => show("close"), money, next: route.lead, onNext: go.details, onRound: () => go.page("round"), onCount: go.count });
    return (
      <Home phase={phase} onPhase={(next) => pick({ auto, phase: next })} bags={packing.left} fresh={fresh.length} left={route.list.length} now={now} dense={dense} canDense round={round} needs={needs} onNeed={need} onAll={() => go.orders("in_delivery")} refresh={it.refresh}
        onDense={() => { if (prefs.cardDensity !== "dense") keepDensity(prefs.cardDensity); void it.savePrefs({ cardDensity: dense ? lastDensity : "dense" }); }} fast={slot(phase === "close")}
        prep={{ ...prep, body: prepBody() }}
        close={{ ...close, body: <ClosingBody state={closing} hidden={hidden} money={money} now={now} left={route.list.length} stopped={route.stopped.length} back={backs} later={mine.filter((o) => openNow(o) && (away(o) || o.status === "no_answer" || o.status === "closed")).length} onRound={() => go.page("round")} onCount={go.count} onPast={go.past} onLeft={() => pick({ auto, phase: "round" })} onReturns={go.returns} onLater={() => go.orders("followup")} /> }}
        closeLine={sinceLine(closing.round, it.closedAt, now)} />
    );
  };

  const copy = (o: Order, what: "phone" | "address" | "amount" | "waybill") => {
    const [text, word] = { phone: [o.customer_phone, "رقم الزبون"], address: [fullAddress(o, area(o), o.area_id ? it.areas.get(o.area_id)?.province : undefined), "العنوان"], amount: [String(cashDue(o)), "المبلغ"], waybill: [o.waybill_no ?? "", "رقم البوليصة"] }[what];
    if (!text) { it.say("لا شيء مسجّل للنسخ", true); return; }
    void Clipboard.setStringAsync(text).then(() => { tick(); it.say("نُسخ " + word); }).catch(() => it.say("تعذّر النسخ", true));
  };
  const actions: MenuActions = {
    call: go.dial, whatsapp: go.whatsapp, map, result: go.status, act, open: go.details, copy, plan: go.plan, resume: go.resume, give: go.give, edit: go.edit, payment: go.payment, sources: go.wait, stock: go.hold, resolve: go.details,
    pin: (o) => { it.say(route.pinned === o.id ? "عاد ترتيب الجولة المعتاد" : `الطلب ${o.order_no} هو التالي`); route.toggle(o); }, eta: (order) => open({ kind: "eta", order }), remind: (o) => go.ops("call", o), postpone: (o) => go.ops("postpone", o), decide: (o) => go.ops("decision", o), revision: (o) => go.ops("revision", o), message: (o) => go.ops("whatsapp", o),
  };
  /** An order as it is now: the window it opened with may be older than the last reading. */
  const latest = (o: Order) => work.find((x) => x.id === o.id) ?? o;
  const window = (w: DayWindow) => {
    const close = () => open(null);
    if (w.kind === "sum") return <SumSheet title={w.title} orders={w.orders.map(latest)} replies={replies} hidden={hidden} money={money} onClose={close} />;
    if (w.kind === "areas") return <AreasSheet groups={route.areas} saved={prefs.areaOrder} signals={signals} inRound={(o) => inRound([o], away).length > 0} onSave={async (areaOrder) => { await it.savePrefs({ areaOrder }); }} onHow={(reorder) => void it.savePrefs({ reorder })} onReview={() => go.orders("in_delivery")} onClose={close} />;
    if (w.kind === "bag") return <BagSheet order={latest(w.order)} packing={packing} stopped={stops} stopWhy="اتركه جانباً حتى يُحل الاعتراض عليه." photo={photo} onNext={bag} onClose={close} />;
    if (w.kind === "bags") {
      const prep = prepLead({ packing, stopped: stops, onBag: bag, onGo: () => { pick({ auto, phase: "round" }); close(); go.page("home"); } });
      return <Sheet edge="leaf" title="الأكياس" testID="bags-window" onClose={close}><LeafPage ground testID="bags-page" title="الأكياس" sub={packing.left ? `بقي ${countAr(packing.left, BAGS)}` : "كلها جاهزة"} lead={prep.lead} action={prep.action}>{prepBody()}</LeafPage></Sheet>;
    }
    if (w.kind === "float") return <FloatSheet orders={route.list} replies={replies} money={money} onClose={close} />;
    if (w.kind === "incoming") return <IncomingSheet items={incoming} busy={it.changing} readonly={readonly || it.busy} hidden={hidden} money={money} onDecide={(h, accept) => void go.decide(h, accept).then(() => { if (incoming.length < 2) close(); })} onClose={close} />;
    if (w.kind === "replies") return <RepliesPage orders={mine.filter(openNow)} replies={replies ?? {}} line={(o) => line(o, { look: { ...look, density: "compact", call: true } })} onClose={close} />;
    if (w.kind === "fast") return <FastSheet fast={fast} hidden={hidden} money={money} onRing={() => { close(); go.page("ring"); }} onClose={close} />;
    if (w.kind === "offer") {
      const job = fast.job(w.id);
      return <Sheet edge="leaf" title="عرض توصيل سريع" testID="fast-offer-window" onClose={close}><FastOffer fast={fast} id={w.id} order={work.find((o) => o.id === w.id)} near={job ? route.list.filter((o) => area(o) === job.area) : []} hidden={hidden} money={money} onOrder={go.details} onClose={close} /></Sheet>;
    }
    if (w.kind === "eta" || w.kind === "code") {
      const o = latest(w.order), reply = replies?.[o.id];
      if (!reply) return null;
      return w.kind === "eta" ? <EtaSheet order={o} reply={reply} onSaved={(at) => { close(); go.again(); it.say(`عرف ${o.customer_name} أنك تصل قرابة ${new Intl.DateTimeFormat("ar-SY-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Damascus" }).format(at)}`); }} onClose={close} />
        : <CodeSheet order={o} reply={reply} phone={o.customer_phone} onSaved={(done) => { go.again(); if (done) { close(); it.say("الرمز صحيح. أكمل التسليم."); } }} onClose={close} />;
    }
    const o = latest(w.order), r = replies?.[o.id], done = !openNow(o);
    return <OrderMenu order={o} known={known(o)} readonly={readonly || it.busy} phone={o.customer_phone} on={actions} onClose={close}
      facts={{ pinned: route.pinned === o.id, canPin: !done && route.list.includes(o) && !route.stopped.includes(o), address: !!fullAddress(o, area(o)), eta: o.status === "in_delivery" && !!r && !r.door, tracked: false, pickupDue: false, reminded: false, inside: w.inside }} />;
  };
  const sum = (orders: Order[], title: string) => open({ kind: "sum", orders, title });
  return { home, window, line, sum, known, names, area, look, on, route, fast, packing, phase, bags: packing.left, stops, money, map, fastWords: (o: Order) => { const job = fast.job(o.id); return job && job.phase !== "regular" ? fastLine(job, now, fast.offset) : ""; } };
}
export type Day = ReturnType<typeof useDay>;
