// The captain's day, held in one place above its pages: the way through the round, the bags, the fast deliveries, what waits for him, and the
// windows that belong to them. The round's page, the orders' page and «من الكيس» draw from here, so they never disagree about an order.
import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Linking, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { deliveredThisRound, inRound, phaseOf, type Phase } from "../domain/day";
import { arrival, fastLine, overdue, won, type Won } from "../domain/fast";
import { orderPhoto } from "../domain/field-stop";
import { takeOut } from "../domain/bags";
import { askOf, askWords, firstAct } from "../domain/customerReply";
import { alikeOf, asRead, cashAnswer, changedSince, confirmWords, gateOf, type Bagged, type Read } from "../domain/stop";
import { take } from "../domain/stand";
import { destination as savedDestination, fullAddress } from "../domain/location";
import type { Preferences } from "../domain/preferences";
import { shortOf } from "../domain/stock";
import type { StockHold } from "../domain/supply";
import type { TransferRow } from "../domain/transfers";
import { needsOf, type Need } from "../domain/needs";
import { cashDue, mapLink, money as amountWords, openStatuses, orderShareText } from "../domain/model";
import { damascusDay, isDue, isPostponedAway, unseen, type Decision, type Followup, type RevisionAlert } from "../domain/operations34";
import { isPrivate } from "../domain/operations";
import { isShipping } from "../domain/shipping";
import type { Act, Known } from "../domain/stand";
import { nameParts } from "../domain/pocket";
import type { OrderWaitLine } from "../domain/wait-supply";
import type { IncomingHandoff, Item, Order, Snapshot } from "../domain/types";
import { rowPlace } from "../domain/where";
import { duplicateNumbers, LeafPage, type PageRefresh } from "@naturecare/ui";
import { BAGS } from "../domain/day";
import { countAr } from "../domain/arabic";
import { BagSheet, FloatSheet, PrepBody, prepLead } from "./Bags";
import { ClosingBody, closingLead, sinceLine, useClosing } from "./Closing";
import { HoldToConfirm } from "./DeliveryConfirm";
import { FastOffer, FastSheet, FastSlot, FastStrip } from "./Fast";
import { Home, type HomeRound } from "./Home";
import { OrderMenu, type MenuActions } from "./OrderMenu";
import { GonePage, OrderPage } from "./OrderPage";
import { OrderTag, type TagActions, type TagLook } from "./OrderTag";
import { api } from "../services/api";
import { CodeSheet, EtaSheet, RepliesPage } from "./Replies";
import { AreasSheet, IncomingSheet, SumSheet } from "./RoundWindows";
import { Sheet } from "./Sheet";
import type { Face, Stop } from "./stop";
import { useTick } from "./tick";
import { useDelivery } from "./useDelivery";
import type { FastDeliveries } from "./useExpress";
import { useHands } from "./useHands";
import { placeLink, placeWords, usePlaces } from "./usePlaces";
import { usePacking, type Packing } from "./usePacking";
import { useRoute } from "./useRoute";
import type { PackingDraft } from "../domain/packing";
import type { Prepared } from "../domain/picking";

export type DayWindow =
  | { kind: "menu"; order: Order; inside?: boolean } | { kind: "sum"; orders: Order[]; title: string } | { kind: "areas" } | { kind: "bag"; order: Order } | { kind: "bags" } | { kind: "float" } | { kind: "incoming" } | { kind: "replies" }
  | { kind: "fast" } | { kind: "offer"; id: string } | { kind: "eta"; order: Order } | { kind: "code"; order: Order };

/** The page of an order that is open, and the face he reads. `listed`: it was among his own when he opened it. */
export type Stand = { order: Order; face: Face; listed: boolean };
type Outside = {
  data?: Snapshot; /** His own orders: one that is only offered to him is not among them yet. */ work: Order[]; fast: FastDeliveries; prefs: Preferences; now: number; readonly: boolean; busy: boolean; /** The order that is being saved. */ changing: string; currency: string; showShip: boolean; closedAt?: string | null; live: boolean;
  replies?: Record<string, OrderReply>; followups: Map<string, { call?: Followup; postpone?: Followup }>; revisions: Map<string, RevisionAlert>; holds: Map<string, StockHold>; waits: Map<string, OrderWaitLine[]>; decisions: Map<string, Decision>; ready: ReadonlySet<string>; products: number; deposits: number; shipping: number; /** On their way from the company, not counted whole. */ transfers?: readonly TransferRow[];
  areas: Map<string, { name: string; province?: string | null }>; packing: { prepared: Prepared; save: (update: (saved: Prepared) => Prepared) => Promise<void>; draft: PackingDraft; setDraft: (draft: PackingDraft) => void; draftError: boolean; apply: (draft: PackingDraft) => Promise<void> };
  open: (window: DayWindow | null) => void; mutate: Parameters<typeof useDelivery>[0]["mutate"]; reread: () => Promise<unknown>; /** A delivery is recorded. */ delivered: (o: Order) => void; sun: boolean; onSun: () => void; savedAt?: string | number; /** A window stands over the page of the order. */ covered: boolean; /** Two pages lie side by side, */ two: boolean; /** and he opened none himself beside his orders. */ beside: boolean; stop: Stand | null; onStop: (stop: Stand | null) => void; savePrefs: (patch: Partial<Preferences>) => Promise<unknown>; refresh?: PageRefresh; say: (text: string, bad?: boolean, more?: { icon?: string; action?: { label: string; onPress: () => void }; high?: boolean }) => void;
  go: {
    details: (o: Order) => void; customer: (o: Order) => void; status: (o: Order) => void; plan: (o: Order) => void; give: (o: Order) => void; edit: (o: Order) => void; receipt: (o: Order) => void; ops: (kind: "call" | "postpone" | "outcome" | "decision" | "whatsapp" | "revision", o: Order) => void;
    payment: (o: Order, kind: "confirm" | "method") => void; hold: (o: Order) => void; wait: (o: Order) => void; dial: (o: Order) => void; whatsapp: (o: Order) => void; resume: (o: Order) => void; start: (o: Order) => void; restore: (o: Order) => void;
    decide: (h: IncomingHandoff, accept: boolean) => Promise<unknown>; orders: (filter: string) => void; page: (page: "home" | "round" | "ring" | "exchanges" | "withdrawals" | "invest-deposits" | "supply") => void; peers: () => void; count: () => void; past: () => void; pickup: () => void; returns: () => void; shipping: () => void; /** One transfer, or their list. */ transfer: (id?: string) => void; /** His stock, on what ran out or what is about to. */ stock: (part: "out" | "low") => void;
    /** Read it again: something about it was saved outside. */ again: () => void;
    price: (o: Order, mode: "request" | "direct") => void; publicNote: (o: Order) => void; reply: (o: Order, start?: "settle" | "whats") => void; ack: (o: Order, revision: number) => Promise<unknown>; withdrawGive: (id: string) => void; withdrawEdit: (id: string) => void;
  };
};

export function useDay(it: Outside) {
  const { data, work, fast, prefs, now, readonly, replies, open, go, currency } = it, tick = useTick(), hidden = prefs.hideBalance;
  const money = useCallback((n: number) => amountWords(n, currency), [currency]);
  const byId = (o: Order) => (o.area_id ? it.areas.get(o.area_id)?.name : undefined);
  const area = (o: Order) => byId(o) || undefined;
  const mine = useMemo(() => work.filter((o) => !isPrivate(o) && !isShipping(o)), [work]);
  const away = (o: Order) => isPostponedAway(it.followups.get(o.id), now);
  const stops = (o: Order) => { const r = replies?.[o.id]; return !!r && (r.review || r.approval === "dispute" || r.approval === "unknown"); };
  const signals = { replies, hasBlock: (o: Order) => it.holds.has(o.id) || !!it.waits.get(o.id)?.length, postponed: away, dueCall: (o: Order) => isDue(it.followups.get(o.id)?.call, now) };
  const route = useRoute({ work, areas: data?.operations?.areas, provinces: data?.operations?.provinces, prefs, signals, day: damascusDay(now), captain: data?.captain.id, now });
  const delivered = deliveredThisRound(mine, it.closedAt, now), fresh = mine.filter((o) => o.status === "assigned" && !away(o));
  const bagged = useMemo(() => [...route.list, ...mine.filter((o) => o.status === "assigned" && !isPostponedAway(it.followups.get(o.id), now))], [route.list, mine, it.followups, now]);
  const packing: Packing = usePacking({ orders: bagged, prepared: it.packing.prepared, save: it.packing.save, draft: it.packing.draft, setDraft: it.packing.setDraft, draftError: it.packing.draftError, apply: it.packing.apply, offline: readonly, stopped: stops, tick: (ready) => tick(ready ? "success" : "select") });
  const hands = useHands(data?.owner, data?.orders), [wins, setWins] = useState<Record<string, Won>>({});
  const delivery = useDelivery({ owner: data?.owner, captain: data?.captain.id, balance: data?.balance ? Number(data.balance.balance) : undefined, hands, mutate: it.mutate, reread: it.reread, onDone: (o) => { const job = fast.job(o.id), win = job && won(job, Date.parse(o.delivered_at ?? "") || now, fast.offset); if (win) setWins((all) => ({ ...all, [o.id]: win })); tick("success"); it.delivered(o); } });
  const places = usePlaces({ open: it.stop && replies?.[it.stop.order.id]?.located ? it.stop.order.id : undefined, offline: readonly });
  const job_ = (o: Order) => { const job = fast.job(o.id); return job && job.phase !== "regular" ? job : undefined; }, slow = (o: Order) => { const job = job_(o); return !!job && (overdue(job, now, fast.offset) || fast.ended(o.id)); };
  const known = (o: Order): Known => {
    const bag = packing.bags.find((b) => b.order.id === o.id), f = it.followups.get(o.id);
    return { reply: replies?.[o.id], hold: it.holds.has(o.id), wait: it.waits.get(o.id), ready: it.ready.has(o.id), revision: it.revisions.get(o.id), call: f?.call, postpone: f?.postpone, decision: it.decisions.get(o.id), express: fast.rapid.get(o.id), fast: job_(o) && (slow(o) ? "انتهت مهلة السريع" : fastLine(job_(o)!, now, fast.offset)) || undefined, locked: !!job_(o) && job_(o)!.phase !== "offered", saving: it.changing === o.id || delivery.sending?.id === o.id, unsure: !!hands.of(o.id).sent && delivery.sending?.id !== o.id && openStatuses.includes(o.status),
      bag: bag && bag.have > 0 ? { have: bag.have, all: bag.all } : undefined, hidden, note: prefs.cardNote, now };
  };
  const open_ = useMemo(() => mine.filter((o) => ["assigned", "in_delivery", "no_answer", "closed"].includes(o.status)).map((o) => o.customer_name), [mine]);
  const names = (o: Order) => nameParts(o.customer_name, open_);
  // On an open phone the next one stands beside the list until he opens another; the line of the one that stands there is lit.
  const mate = it.beside ? route.lead ?? route.list[0] : undefined;
  /** The statement, or back to the lines he had before it. */
  const turnDense = () => { if (prefs.cardDensity !== "dense") keepDensity(prefs.cardDensity); void it.savePrefs({ cardDensity: dense ? lastDensity : "dense" }); };
  const look: TagLook = { open: it.two ? (it.stop?.order ?? mate)?.id : undefined, density: prefs.cardDensity, hidden, call: prefs.cardContacts, items: prefs.cardItems, note: prefs.cardNote, swipe: prefs.swipeOrder, quick: prefs.swipeFast, haptics: prefs.haptics, readonly: readonly || it.busy };
  const map = (o: Order) => {
    const saved = savedDestination(o.map_url), to = saved ? saved.url : mapLink(o), other = saved?.kind === "coords" ? saved.fallback : to, none = () => it.say("لا يوجد تطبيق خرائط. انسخ العنوان بدلاً من ذلك.", true);
    const written = () => { if (!to || !other) { it.say("لا عنوان مسجّلاً على هذا الطلب", true); return; } void Linking.openURL(to).catch(() => Linking.openURL(other).catch(none)); };
    // The place he sent himself from his page is nearer than any written one.
    if (!replies?.[o.id]?.located) { written(); return; }
    void places.find(o.id).then((place) => { if (place) Linking.openURL(placeLink(place)).catch(none); else written(); });
  };
  const act = (o: Order, { key }: Act) => {
    if (key === "customer" || key === "check") go.customer(o);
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
  const acts = useRef<TagActions | null>(null), on = useMemo<TagActions>(() => ({ onOpen: (o) => acts.current?.onOpen(o), onCustomer: (o) => acts.current?.onCustomer(o), onCall: (o) => acts.current?.onCall(o), onMenu: (o) => acts.current?.onMenu(o), onAct: (o, what) => acts.current?.onAct(o, what), onResult: (o) => acts.current?.onResult(o) }), []);
  // The lines hold one set of acts that always does what the page would do now, so that they need not be drawn again for it.
  useLayoutEffect(() => { acts.current = { onOpen: go.details, onCustomer: go.customer, onCall: go.dial, onMenu: (order) => open({ kind: "menu", order }), onAct: act, onResult: go.status }; });
  const line = (o: Order, extra: Partial<React.ComponentProps<typeof OrderTag>> = {}) => <OrderTag key={o.id} order={o} known={known(o)} money={money} name={names(o)} place={rowPlace(o, area(o), { short: false, withArea: true })} look={look} on={on} {...extra} />;

  // The part of the day he is in follows his work; one he chose himself stays until his work moves on.
  const auto = phaseOf(work, { closedAt: it.closedAt, postponed: away, now }), [picked, pick] = useState<{ auto: Phase; phase: Phase } | null>(null), phase = picked?.auto === auto ? picked.phase : auto;
  const [shown, show] = useState(""), [by, setBy] = useState<"bag" | "item">("bag"), [lastDensity, keepDensity] = useState<"comfortable" | "compact">("compact"), dense = prefs.cardDensity === "dense";
  const closing = useClosing({ active: it.live && phase === "close", owner: data?.owner, mark: `${data?.balance?.balance}|${delivered.length}|${route.list.length}`, offline: readonly });
  const asked = mine.filter((o) => ["assigned", "in_delivery", "no_answer", "closed"].includes(o.status)).map((order) => ({ order, ask: askOf(replies?.[order.id]) })).filter((x) => x.ask && x.ask !== "issue");
  const due = (o: Order) => it.followups.get(o.id), openNow = (o: Order) => !["delivered", "cancelled", "returned"].includes(o.status);
  const later = mine.filter((o) => openNow(o) && away(o)), today = damascusDay(now), tomorrow = damascusDay(now + 86_400_000), dayOf = (o: Order) => { const at = due(o)?.postpone?.deliver_from ?? due(o)?.postpone?.due_at; return at ? damascusDay(Date.parse(at)) : ""; };
  const incoming = data?.workbench?.incoming ?? [], follow = mine.filter((o) => openNow(o) && !!askOf(replies?.[o.id])).length;
  // What he marked while the connection was gone waits for him once it is back.
  const memos = readonly ? [] : mine.filter((o) => openNow(o) && !!hands.of(o.id).memo).map((order) => ({ order, at: hands.of(order.id).memo! }));
  const needs: Need[] = data ? needsOf({ memos,
    postponedDue: mine.filter((o) => openNow(o) && !!due(o)?.postpone && isDue(due(o)?.postpone, now)).map((order) => ({ order, postpone: due(order)!.postpone! })), incoming, calls: mine.filter((o) => openNow(o) && !!due(o)?.call && isDue(due(o)?.call, now)).map((order) => ({ order, call: due(order)!.call! })),
    ready: mine.filter((o) => it.ready.has(o.id)), replies: asked.map(({ order }) => ({ order, words: askWords(replies![order.id], now) })), waiting: mine.filter((o) => openNow(o) && !!it.waits.get(o.id)?.length).length, products: it.products, held: mine.filter((o) => openNow(o) && it.holds.has(o.id) && !it.waits.get(o.id)?.length).length,
    exchanges: data.exchangeAttention || undefined, peers: data.peerAttention || undefined, withdrawals: data.withdrawals?.open.length || undefined, deposits: it.deposits || undefined, shipping: it.shipping || undefined, transfers: it.transfers, stock: data.captain.warehouse_id ? shortOf(data.stock, Number(data.settings.low_stock || 3)) : undefined,
    later: { today: later.filter((o) => dayOf(o) === today).length, tomorrow: later.filter((o) => dayOf(o) === tomorrow).length }, now,
  }) : [];
  const need = (n: Need) => {
    if (n.key === "handoffs") open({ kind: "incoming" });
    else if (n.key === "replies") open({ kind: "replies" });
    else if (n.order) { if (n.key === "calls") open({ kind: "menu", order: n.order }); else if (n.key === "memo") go.customer(n.order); else go.details(n.order); }
    else if (n.key === "postponed" || n.key === "later") go.orders("postponed");
    else if (n.key === "calls") go.orders("followup");
    else if (n.key === "ready" || n.key === "waiting") go.pickup();
    else if (n.key === "held") go.page("supply");
    else if (n.key === "exchanges") go.page("exchanges");
    else if (n.key === "withdrawals") go.page("withdrawals");
    else if (n.key === "deposits") go.page("invest-deposits");
    else if (n.key === "shipping") go.shipping();
    else if (n.key === "peers") go.peers();
    else if (n.key === "transfers") go.transfer(n.transfer);
    else if (n.key === "stock") go.stock(n.part ?? "out");
  };
  const photo = (item: Item) => { const found = orderPhoto(item, data?.stock.find((row) => row.product_id === item.product_id)); return found && !found.mismatch ? { uri: found.uri } : null; };
  const round: HomeRound = { two: it.two,
    route, delivered, replies, known, names, area, look, on, money, now, strip: (o) => { const job = fast.job(o.id); return job && fast.rapid.has(o.id) ? <FastStrip job={job} offset={fast.offset} money={money} hidden={hidden} /> : null; },
    shown, onShow: (o) => show(o.id), onMap: map, onSum: (orders, title) => open({ kind: "sum", orders, title }), onAreas: () => open({ kind: "areas" }),
  };
  /** He takes no new offers: said once, with the way back to what he had chosen. */
  const stopped = (was: { areas: string[]; minutes: number }) => it.say("توقفت العروض الجديدة. طلباتك الحالية كما هي", false, { icon: "flash", action: was.areas.length && was.minutes > 1 ? { label: "أعدها", onPress: () => void fast.run("shift", was) } : undefined });
  const slot = (quiet?: boolean) => <FastSlot onStopped={stopped} fast={fast} orders={work} offline={readonly} hidden={hidden} money={money} leadId={phase === "round" ? route.lead?.id : undefined} quiet={quiet} onSettings={() => open({ kind: "fast" })} onOffer={(job) => open({ kind: "offer", id: job.id })} onOrder={go.details} onCustomer={go.customer} onStart={go.start} />;
  const bag = (order: Order) => open({ kind: "bag", order });

  const express = (order: Order) => fast.rapid.get(order.id) === "rapid";
  const prepBody = () => <PrepBody packing={packing} stopped={stops} names={names} by={by} onBy={setBy} onBag={bag} onOrders={() => go.orders("assigned")} photo={photo} tiles={prefs.basketView === "tiles"} kinds={prefs.basketCount === "kinds"} express={express}
    held={fresh.filter((o) => it.waits.get(o.id)?.length || it.holds.has(o.id)).map((order) => ({ order, why: it.waits.get(order.id)?.length ? "بانتظار توفّر المنتجات" : "ينقصه مخزون" }))} onHeld={(o) => act(o, { key: "hold", label: "", icon: "" })} onPickup={go.pickup}
    floatOrders={route.list} replies={replies} money={money} hidden={hidden} onFloat={() => open({ kind: "float" })} />;
  const home = () => {
    if (!data) return null;
    const prep = prepLead({ packing, stopped: stops, express, onBag: bag, onGo: () => pick({ auto, phase: "round" }) }), backs = mine.filter((o) => (o.status === "cancelled" || o.status === "returned") && packing.bag(o).have > 0).length;
    const close = closingLead({ state: closing, balance: Number(data.balance?.balance ?? 0), hidden, shown: shown === "close", onShow: () => show("close"), money, next: route.lead, onNext: go.details, onRound: () => go.page("round"), onCount: go.count });
    return (
      <Home phase={phase} onPhase={(next) => pick({ auto, phase: next })} bags={packing.left} fresh={fresh.length} left={route.list.length} now={now} dense={dense} canDense round={round} needs={needs} onNeed={need} onAll={() => go.orders("in_delivery")} onHideHint={prefs.denseHintSeen ? undefined : () => void it.savePrefs({ denseHintSeen: true }).catch(() => {})} refresh={it.refresh}
        onDense={turnDense} fast={slot(phase === "close")}
        prep={{ ...prep, body: prepBody() }}
        close={{ ...close, body: <ClosingBody state={closing} hidden={hidden} money={money} now={now} left={route.list.length} stopped={route.stopped.length} back={backs} later={mine.filter((o) => openNow(o) && (away(o) || o.status === "no_answer" || o.status === "closed")).length} onRound={() => go.page("round")} onCount={go.count} onPast={go.past} onLeft={() => pick({ auto, phase: "round" })} onReturns={go.returns} onLater={() => go.orders("followup")} /> }}
        closeLine={sinceLine(closing.round, it.closedAt, now)} />
    );
  };

  const say = (text: string, word: string) => {
    if (!text) { it.say("لا شيء مسجّل للنسخ", true); return; }
    void Clipboard.setStringAsync(text).then(() => { tick(); it.say("نُسخ " + word); }).catch(() => it.say("تعذّر النسخ", true));
  };
  const copy = (o: Order, what: "phone" | "address" | "amount" | "waybill") => {
    const [text, word] = { phone: [o.customer_phone, "رقم الزبون"], address: [fullAddress(o, area(o), o.area_id ? it.areas.get(o.area_id)?.province : undefined), "العنوان"], amount: [String(cashDue(o)), "المبلغ"], waybill: [o.waybill_no ?? "", "رقم البوليصة"] }[what];
    say(text, word);
  };
  const actions: MenuActions = {
    call: go.dial, whatsapp: go.whatsapp, map, result: go.status, act, open: go.details, copy, plan: go.plan, resume: go.resume, give: go.give, edit: go.edit, payment: go.payment, sources: go.wait, stock: go.hold, resolve: go.details,
    pin: (o) => { it.say(route.pinned === o.id ? "عاد ترتيب الجولة المعتاد" : `الطلب ${o.order_no} هو التالي`); route.toggle(o); }, eta: (order) => open({ kind: "eta", order }), remind: (o) => go.ops("call", o), postpone: (o) => go.ops("postpone", o), decide: (o) => go.ops("decision", o), revision: (o) => go.ops("revision", o), message: (o) => go.ops("whatsapp", o), reply: go.reply,
  };
  /** An order as it is now: the window it opened with may be older than the last reading. */
  const latest = (o: Order) => data?.orders.find((x) => x.id === o.id) ?? o;
  const window = (w: DayWindow) => {
    const close = () => open(null);
    if (w.kind === "sum") return <SumSheet title={w.title} orders={w.orders.map(latest)} replies={replies} hidden={hidden} money={money} onClose={close} />;
    if (w.kind === "areas") return <AreasSheet groups={route.areas} saved={prefs.areaOrder} signals={signals} inRound={(o) => inRound([o], away).length > 0} onSave={async (areaOrder) => { await it.savePrefs({ areaOrder }); }} onHow={(reorder) => void it.savePrefs({ reorder })} onReview={() => go.orders("in_delivery")} onClose={close} />;
    if (w.kind === "bag") return <BagSheet order={latest(w.order)} packing={packing} stopped={stops} express={express} stopWhy="اتركه جانباً حتى يُحل الاعتراض عليه." photo={photo} onNext={bag} onClose={close} />;
    if (w.kind === "bags") {
      const prep = prepLead({ packing, stopped: stops, express, onBag: bag, onGo: () => { pick({ auto, phase: "round" }); close(); go.page("home"); } });
      return <Sheet edge="leaf" title="الأكياس" testID="bags-window" onClose={close}><LeafPage ground testID="bags-page" title="الأكياس" sub={packing.left ? `بقي ${countAr(packing.left, BAGS)}` : "كلها جاهزة"} lead={prep.lead} action={prep.action}>{prepBody()}</LeafPage></Sheet>;
    }
    if (w.kind === "float") return <FloatSheet orders={route.list} replies={replies} money={money} onClose={close} />;
    if (w.kind === "incoming") return <IncomingSheet items={incoming} busy={it.changing} readonly={readonly || it.busy} hidden={hidden} money={money} onDecide={(h, accept) => void go.decide(h, accept).then(() => { if (incoming.length < 2) close(); })} onClose={close} />;
    if (w.kind === "replies") return <RepliesPage orders={mine.filter(openNow)} replies={replies ?? {}} line={(o) => line(o, { look: { ...look, density: "compact", call: true }, known: { ...known(o), why: true } })} onClose={close} />;
    if (w.kind === "fast") return <FastSheet fast={fast} hidden={hidden} money={money} onStopped={stopped} onRing={() => { close(); go.page("ring"); }} onClose={close} />;
    if (w.kind === "offer") {
      const job = fast.job(w.id);
      return <Sheet edge="leaf" title="عرض توصيل سريع" testID="fast-offer-window" onClose={close}><FastOffer fast={fast} id={w.id} order={work.find((o) => o.id === w.id)} near={job ? route.list.filter((o) => area(o) === job.area) : []} hidden={hidden} money={money} onOrder={go.details} onSay={(text) => it.say(text, false, { icon: "flash" })} onClose={close} /></Sheet>;
    }
    if (w.kind === "eta" || w.kind === "code") {
      const o = latest(w.order), reply = replies?.[o.id];
      if (!reply) return null;
      return w.kind === "eta" ? <EtaSheet order={o} reply={reply} onSaved={(at) => { close(); go.again(); it.say(`عرف ${o.customer_name} أنك تصل قرابة ${new Intl.DateTimeFormat("ar-SY-u-nu-latn", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Damascus" }).format(at)}`); }} onClose={close} />
        : <CodeSheet order={o} reply={reply} phone={o.customer_phone} onSaved={(done) => { go.again(); if (done) { close(); it.say("الرمز صحيح. أكمل التسليم."); } }} onClose={close} />;
    }
    const o = latest(w.order), r = replies?.[o.id], done = !openNow(o);
    return <OrderMenu order={o} known={known(o)} readonly={readonly || it.busy} phone={o.customer_phone} on={actions} onClose={close}
      facts={{ pinned: route.pinned === o.id, canPin: !done && route.list.includes(o) && !route.stopped.includes(o), address: !!fullAddress(o, area(o)), first: firstAct(o, r, prefs.quickAction), eta: o.status === "in_delivery" && !!r && !r.door, tracked: false, pickupDue: false, reminded: false, inside: w.inside }} />;
  };
  // The order as he read it when he came to the customer. Another sum, other pieces or another payment under his eyes, before the office's own word has come,
  // stop the hand-over until he has seen them. What he changes himself, in a window over the page, is not news to him.
  const at = it.stop && it.stop.face === "customer" && !it.covered ? latest(it.stop.order) : null;
  const [read, setRead] = useState<Read | null>(null);
  if (at ? read?.id !== at.id : read) setRead(at ? asRead(at) : null);
  /** The page of one order, over whatever he came from. */
  const pageClose = useRef<(() => void) | null>(null);
  const stop = () => {
    const on = it.stop ?? (mate && { order: mate, face: "order" as const, listed: true });
    if (!on || !data) return null;
    const { face, listed } = on, o = latest(on.order), id = o.id, k = known(o), hand = hands.of(id), away_ = away(o), sending = delivery.sending?.id === id ? delivery.sending.how : "", bag = packing.bag(o), r = replies?.[id], close = () => { if (sending) { it.say("انتظر حتى تظهر نتيجة التسليم"); return; } delivery.clear(); it.onStop(null); };
    const twins = !hand.bag && o.status === "in_delivery" ? alikeOf(o, work) : [], changed = changedSince(read, o), out = bag.out.reduce((n, x) => n + x.qty, 0);
    const bagged: Bagged = { out, short: bag.have > 0 ? bag.all - bag.have : 0, alike: twins.length > 0, away: away_, moved: changed && !unseen(k.revision), late: slow(o) }, gate = gateOf(o, k, hand, bagged);
    const all = delivered.some((x) => x.id === id) || o.status !== "delivered" ? delivered.length : delivered.length + 1, left = route.list.filter((x) => x.id !== id), next = left.find((x) => !route.stopped.includes(x)), open_ = openNow(o), hide = hidden && shown !== id, said = take(o, r), words = confirmWords(o, hand, money, hide);
    const outgoing = (data.workbench?.outgoing ?? []).filter((x) => x.order_id === id), gone = listed && !data.orders.some((x) => x.id === id && x.captain_id === data.captain.id), cash = cashAnswer(said.sham ? 0 : said.due, hand);
    const page: Stop = {
      order: o, face, onFace: (next_) => { if (!sending) it.onStop({ ...on, order: o, face: next_ }); }, settled: !it.stop, known: k, gate, bagged, bag, twin: twins[0], names, area: area(o), province: (o.area_id ? it.areas.get(o.area_id)?.province : undefined) ?? undefined, money, now, readonly, busy: it.busy,
      hide, shown: hidden && shown === id, onShow: (on_) => show(on_ ? id : ""), hand, onHand: (patch) => hands.set(id, patch), sending, problem: delivery.problem?.id === id ? delivery.problem.text : "", done: ((d) => d && { ...d, won: wins[id] })(delivery.done(id)), slow: job_(o)?.phase === "late", settling: fast.busy === "refresh", point: places.here && placeWords(places.here),
      history: api.history, account: api.paymentAccount,
      picture: (item) => { const found = orderPhoto(item, data.stock.find((row) => row.product_id === item.product_id)); return found ? { uri: found.uri, mismatch: !!found.mismatch } : null; }, stock: (item) => data.stock.find((row) => row.product_id === item.product_id)?.qty,
      strip: open_ ? round.strip(o) : null, count: { done: all, all: all + (open_ && inRound([o], away).length ? left.length + 1 : left.length) }, next, nextLine: (x) => line(x, { look: { ...look, density: "compact" }, quiet: true }),
      price: data.prices.find((p) => p.order_id === id), give: outgoing.find((x) => x.status === "pending") ?? (gone ? outgoing.find((x) => x.status === "accepted") : undefined), pendingEdit: data.workbench?.edits.find((x) => x.order_id === id), twins: duplicateNumbers(o), mine: (no) => work.find((x) => x.order_no === no), canPrice: data.settings.captain_can_edit_price === "true", savedAt: it.savedAt,
      moved: bagged.moved && read ? { was: read.total, pay: read.way === asRead(o).way ? undefined : read.pay } : undefined, sun: it.sun, onSun: it.onSun,
      hold: <HoldToConfirm key={`${id}:${o.content_revision}:${said.due}:${hand.took ?? hand.saw ?? ""}`} testID="confirm-delivery-hold" prefs={prefs} pending={!!sending} pendingLabel="يُسجَّل التسليم" action={prefs.deliveryHold === "swipe" ? `تسجيل تسليم ${o.order_no}` : words.label} label={words.label} note={cash.back ? words.back : undefined} disabled={it.busy && !sending} onConfirm={() => void delivery.deliver(o)} />,
      go: {
        close, closing: () => { it.onStop(null); pick({ auto, phase: "close" }); go.page("home"); }, menu: () => open({ kind: "menu", order: o, inside: true }), call: () => go.dial(o), whatsapp: () => go.whatsapp(o), map: () => map(o), eta: o.status === "in_delivery" && r && !r.door && !readonly ? () => open({ kind: "eta", order: o }) : undefined, code: () => open({ kind: "code", order: o }), act: (x) => act(o, x),
        result: () => go.status(o), postpone: () => go.ops("postpone", o), edit: () => go.edit(o), price: (mode) => go.price(o, mode), plan: () => go.plan(o), give: () => go.give(o), decide: () => go.ops("decision", o), outcome: () => go.ops("outcome", o), reply: (start) => go.reply(o, start), publicNote: () => go.publicNote(o),
        ack: async () => { if (!r) return; try { await api.deliveryAction(id, r.revision, "ack", { choice: r.readiness, at: r.ready_at }); tick("success"); it.say(r.readiness === "call" ? "سُجّل أنك اتصلت به" : "عرف الزبون أنك وافقت على موعده"); go.again(); } catch (e) { it.say((e as Error).message, true); } },
        payment: (kind) => go.payment(o, kind), stock: () => go.hold(o), sources: () => go.wait(o), withdrawGive: go.withdrawGive, withdrawEdit: go.withdrawEdit, ask: (url) => void Linking.openURL(url).catch(() => it.say("تعذّر فتح واتساب", true)), share: () => void Share.share({ message: orderShareText(o, currency) }).catch(() => it.say("تعذّرت المشاركة", true)), copy: say,
        open: (x, side = "order") => { delivery.clear(); it.onStop({ order: x, face: side, listed: true }); }, read: async () => { if (k.revision && unseen(k.revision)) await go.ack(o, k.revision.revision); setRead(asRead(o)); tick(); },
        settle: () => void fast.run("refresh", { order: id }).then((ok) => { if (!ok) it.say("لم يصل المبلغ الجديد. حاول مرة أخرى.", true); }), fill: () => (open_ && o.status === "in_delivery" ? packing.fill(o) : open({ kind: "bag", order: o })), takeOut: () => void it.packing.save((saved) => bag.out.reduce((next_, x) => takeOut(next_, o, x.id), saved)).then(() => tick()).catch((e: Error) => it.say(e.message, true)), check: () => void delivery.check(o, (text) => it.say(text, true)),
      },
    };
    return gone ? <GonePage stop={page} closeRef={pageClose} /> : <OrderPage key={"page-" + id} stop={page} closeRef={pageClose} />;
  };
  /** «وصلت ولم يرد الزبون» of a fast order, for the sheet of results. */
  const arrive = (o: Order) => {
    const job = job_(o), row = job && !slow(o) ? arrival(job, now, fast.offset) : job?.arrived ? arrival({ ...job, phase: "moving" }, now, fast.offset) : null;
    return row ? { ...row, busy: fast.busy === "arrive", error: "", onPress: () => void fast.run("arrive", { order: o.id, note: "وصلت ولم يرد الزبون" }).then((ok) => { if (ok) { tick("success"); it.say("سُجّل وصولك، والإدارة تراجعه", false, { icon: "pin", high: true }); } else it.say("لم يُسجَّل وصولك. حاول مرة أخرى.", true, { high: true }); }) } : undefined;
  };
  const sum = (orders: Order[], title: string) => open({ kind: "sum", orders, title });
  return { home, window, turnDense, stop, stopBack: () => (pageClose.current ?? (() => it.onStop(null)))(), sending: !!delivery.sending, line, sum, known, names, area, look, on, route, fast, packing, phase, bags: packing.left, follow, stops, money, map, arrive };
}
export type Day = ReturnType<typeof useDay>;
