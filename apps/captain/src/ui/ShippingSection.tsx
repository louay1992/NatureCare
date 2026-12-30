// «شحن»: the shipping officer's own part of the orders place (approved design, 30 December 2026). Three parts: what waits for him, what walks
// alone at the companies, and what has ended. What waits is ordered as he works: calls from where he is, then one visit to each company with
// everything he does there, then the parcels he keeps until their payment arrives. The rules are in ../domain/shipping-desk.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { L, LeafButton, LeafIcon, Note, PageFrameProvider, PageScroll, PageTool, PaperPage, Row, Section, SearchField, Strip, TitlePair, useLeaf, usePageFrame, type Frame } from "@naturecare/ui";
import { SwipeActions } from "@naturecare/ui/src/SwipeActions";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { money as pounds, openStatuses, phone as dialable, whatsapp } from "../domain/model";
import { canHandOff } from "../domain/operations";
import type { AreaName } from "../domain/operations34";
import {
  companyStages, dueMapOf, groupShippingOrders, isShipping, renderTemplate, defaultPickupReminderTemplate, shippingAmounts, shippingOps, trackingLink, whatsappNoticeLink,
  type ShippingCompany, type ShippingDueMap,
} from "../domain/shipping";
import { areaOf, deskOf, deskOptions, needOf, nextStep, PARCELS, rowWords, visitWords, type DeskContext, type DeskFilter, type DoneKey, type StepAct } from "../domain/shipping-desk";
import { shippingSearchMatches } from "../domain/shipping-match";
import type { Order } from "../domain/types";
import { api } from "../services/api";
import type { Refresh } from "./motion";
import { Empty, UiContext } from "./primitives";
import { ParcelRow, ParcelsLoading } from "./ShippingParts";
import { ShippingStock } from "./ShippingStock";
import type { OrdersMode } from "./ShippingSwitcher";
import { ParcelMenu, RemindFlow, ShippingLens, type CardDensity } from "./ShippingWindows";

const PAGE = 30, FEW = 4;
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "تعذّر الاتصال بالخادم");

// ---- data hooks (CaptainApp owns them: the switcher, the cards and the shipping sheet all read them) ----

export type ShippingDueState = { map: ShippingDueMap; state: "idle" | "loading" | "ready" | "error"; error: string; refresh: () => Promise<void> };
/** The server's due dates (captain_shipping_due) as a map by order id. Loads when `enabled` and again when `key` changes (any
 *  order moved stage); `refresh()` is for pull-to-refresh. A failure keeps the last good map and sets `state: "error"`. */
export function useShippingDue(enabled: boolean, key: string): ShippingDueState {
  const [data, setData] = useState<{ map: ShippingDueMap; state: ShippingDueState["state"]; error: string }>({ map: {}, state: "idle", error: "" });
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!enabled) return;
    const id = ++seq.current;
    setData((d) => (d.state === "ready" ? d : { ...d, state: "loading" }));
    try {
      const rows = await api.captainShippingDue();
      if (id === seq.current) setData({ map: dueMapOf(rows), state: "ready", error: "" });
    } catch (e) {
      if (id === seq.current) setData((d) => ({ ...d, state: "error", error: message(e) }));
    }
  }, [enabled]);
  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load, key]);
  return { ...data, refresh: load };
}

/** The shipping companies of the officer (names and tracking links), by id. Quiet on failure: cards just omit them. */
export function useShippingCompanies(enabled: boolean): Record<string, ShippingCompany> {
  const [rows, setRows] = useState<Record<string, ShippingCompany>>({});
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    api.shippingCompanies().then((list) => { if (live) setRows(Object.fromEntries((list || []).map((c) => [c.id, c]))); }).catch(() => {});
    return () => { live = false; };
  }, [enabled]);
  return rows;
}

/** How many shipping orders need the officer now: due for pickup, due for return, or a failed attempt. */
export function shippingUrgent(orders: Order[], due: ShippingDueMap): number {
  const g = groupShippingOrders(orders.filter(isShipping), due);
  return g.counts.return_due + g.counts.pickup_due + g.counts.failed;
}

/** What the companies still owe him, from his accounts with them. Extra words of the list only: without an answer it says nothing. */
function useUnpaid(enabled: boolean, orders: boolean, key: unknown) {
  const [companies, setCompanies] = useState<Record<string, number>>(), [ids, setIds] = useState<ReadonlySet<string>>(NONE);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void api.carrierOverview().then((x) => { if (live) setCompanies(Object.fromEntries(x.companies.map((co) => [co.id, co.due.count]))); }).catch(() => {});
    return () => { live = false; };
  }, [enabled, key]);
  useEffect(() => {
    if (!enabled || !orders) return;
    let live = true;
    void api.carrierOrders({ state: "due" }).then((page) => { if (live) setIds(new Set(page.rows.map((r) => r.id))); }).catch(() => {});
    return () => { live = false; };
  }, [enabled, orders, key]);
  return useMemo(() => (companies ? { ids, companies } : undefined), [ids, companies]);
}
const NONE: ReadonlySet<string> = new Set();

export type ShippingTab = "yours" | "away" | "done";
export type ShippingListMemory = {
  owner: string | undefined;
  query: string; searching: boolean; tab: ShippingTab; filter: DeskFilter;
  /** How many of a part he asked to see. */ limits: Record<string, number>;
  offset: number;
};
const doneTitles: Record<DoneKey, string> = { delivered: "استلمها الزبائن", returned: "رجعت إلى مخزونك", reassigned: "أُعطيت لزبون آخر", cancelled: "ألغاها الزبون" };
const row = { flexDirection: "row-reverse", alignItems: "center" } as const;

export function ShippingSection({
  orders, due, companies, country, captain, business, template, reminded, matches, readonly, refresh, currency, hidden, areas = [], provinces = [], density, onDensity,
  deliveryDot, onMode, onRemind, onReassign, onOpenShipping, onOpenOrder, onDetails, onHandoff, onDecision, onPayment, onAccounts, onSettings, onDeliverySearch, onError, initialList, onRememberList,
}: {
  orders: Order[];
  due: ShippingDueState;
  companies: Record<string, ShippingCompany>;
  country: string; captain: string; business: string;
  /** The officer's pickup-reminder template from his preferences ("" = the default text). */
  template: string;
  /** Ids already reminded today. */
  reminded: Set<string>;
  matches: ReadonlySet<string>;
  readonly: boolean;
  refresh: Refresh;
  currency: string;
  /** He hides amounts. */ hidden: boolean;
  /** Area and province names (captain_operations). */
  areas?: AreaName[];
  provinces?: { id: string; name: string }[];
  density: CardDensity; onDensity: (key: CardDensity) => void;
  /** Something waits for him on the other side of the pair «توصيل | شحن». */ deliveryDot: boolean;
  onMode: (mode: OrdersMode) => void;
  /** Called when he says that he sent the reminder (the caller marks it for today). */
  onRemind: (o: Order) => void;
  onReassign: (o: Order) => void;
  /** Opens the shipment of an order. `act`: what he pressed, so that its window stands open at once. */
  onOpenShipping: (o: Order, act?: StepAct) => void;
  /** Opens the order details by id (from the inventory's drill-down). */
  onOpenOrder: (id: string) => void;
  onDetails: (o: Order) => void;
  onHandoff?: (o: Order) => void; onDecision?: (o: Order) => void; onPayment?: (o: Order) => void;
  onAccounts: () => void; onSettings: () => void;
  /** The same search among the delivery orders. */
  onDeliverySearch: (query: string) => void;
  onError: (m: string) => void;
  initialList: ShippingListMemory;
  onRememberList: (patch: Partial<Omit<ShippingListMemory, "owner">>) => void;
}) {
  const c = useLeaf(), frame = usePageFrame(), { prefs } = React.useContext(UiContext);
  const [first] = useState(initialList);
  const [query, setQuery] = useState(first.query), [searching, setSearching] = useState(first.searching), [tab, setTab] = useState(first.tab), [filter, setFilter] = useState(first.filter), [limits, setLimits] = useState(first.limits);
  const [view, setView] = useState<"list" | "stock">("list");
  const [sheet, setSheet] = useState<null | { kind: "lens" } | { kind: "menu"; order: Order } | { kind: "remind"; queue: Order[] }>(null);
  React.useLayoutEffect(() => { onRememberList({ query, searching, tab, filter, limits }); }, [onRememberList, query, searching, tab, filter, limits]);
  // Each part of the list, and the search, is left and found where it stood.
  const places = useRef<Record<string, number>>({ [first.searching ? "search" : first.tab]: first.offset }), place = searching ? "search" : tab;
  const listFrame = useMemo<Frame>(() => ({ ...frame, kept: { read: () => places.current[place] ?? 0, keep: (y) => { places.current[place] = y; onRememberList({ offset: y }); } } }), [frame, place, onRememberList]);
  // Today and the days before count from when the screen opened (a lazy initializer, so render stays pure).
  const [now] = useState(Date.now);

  const q = searching ? query.trim() : "";
  const mine = useMemo(() => orders.filter((o) => isShipping(o) && o.shipping_stage), [orders]);
  const names = useMemo(() => Object.fromEntries(Object.entries(companies).map(([id, x]) => [id, x.name])), [companies]);
  const owed = useUnpaid(!readonly, tab === "done", due.map);
  const ctx = useMemo<DeskContext>(() => ({ due: due.map, reminded, matches, areas, provinces, now, companies: names, unpaid: owed }), [due.map, reminded, matches, areas, provinces, names, now, owed]);
  const desk = useMemo(() => deskOf(mine, ctx, filter), [mine, ctx, filter]);
  const options = useMemo(() => deskOptions(mine, ctx, filter.province), [mine, ctx, filter.province]);
  const nameOf = useCallback((o: Order) => names[o.shipping_company_id ?? ""] ?? "", [names]);
  const found = useMemo(() => (q ? mine.filter((o) => shippingSearchMatches(o, q, nameOf(o))) : []), [mine, q, nameOf]);
  const elsewhere = useMemo(() => (q && !found.length ? orders.filter((o) => !isShipping(o) && shippingSearchMatches(o, q)).length : 0), [orders, q, found.length]);
  const amount = useCallback((n: number) => (hidden ? "••••" : pounds(n, currency)), [hidden, currency]);
  const dense = density === "dense";

  const hasCompany = mine.some((o) => companyStages.includes(o.shipping_stage!));
  const waitingDue = !readonly && hasCompany && (due.state === "idle" || due.state === "loading") && Object.keys(due.map).length === 0;
  const pull = useMemo(() => ({ refreshing: refresh.refreshing, onRefresh: () => { refresh.onRefresh(); void due.refresh(); } }), [refresh, due]);

  // ---- what he does with one parcel ----
  const trackOf = (o: Order) => trackingLink(companies[o.shipping_company_id ?? ""]?.tracking_url, o.waybill_no);
  const linkFor = (o: Order) => whatsappNoticeLink(o, null, { company: nameOf(o) || null, trackingTemplate: companies[o.shipping_company_id ?? ""]?.tracking_url ?? null, country: country || undefined, purpose: "pickup_reminder", template, days: due.map[o.id]?.days });
  // He reads exactly what WhatsApp opens with.
  const textFor = (o: Order) => { const url = linkFor(o), text = url?.split("?text=")[1]; return text ? decodeURIComponent(text) : renderTemplate(template.trim() ? template : defaultPickupReminderTemplate, { name: o.customer_name, company: nameOf(o), waybill: o.waybill_no, days: due.map[o.id]?.days ?? "" }); };
  const link = (url: string) => void Linking.openURL(url).catch(() => onError("تعذّر فتح الرابط"));
  const dialOf = (o: Order) => dialable(o.customer_phone || "", country || "963");
  const call = (o: Order) => { const to = dialOf(o); if (to) link("tel:" + to); else onError("لا رقم صالح لهذا الزبون"); };
  const remind = (queue: Order[]) => (readonly ? onError("التذكير يحتاج اتصالاً") : setSheet({ kind: "remind", queue }));
  const act = (o: Order, step: StepAct) => {
    if (step === "call") return call(o);
    if (step === "remind") return remind([o]);
    if (step === "payment" && onPayment) return onPayment(o);
    if (step === "restore") return onDetails(o);
    onOpenShipping(o, step === "events" ? undefined : step);
  };
  const reassignable = (o: Order) => matches.has(o.id) && shippingOps(o).includes("reassign") && !readonly;

  const parcel = (o: Order, plain = false) => {
    const all = rowWords(o, ctx, amount), words = plain && all.why ? { ...all, say: all.why, why: null } : all, where = areaOf(o, ctx), company = nameOf(o), done = !needOf(o, ctx) && (words.stub === "done" || words.stub === "off");
    const matched = !plain && matches.has(o.id) && !readonly && (o.shipping_stage === "awaiting_handoff" || o.shipping_stage === "delivery_failed" || due.map[o.id]?.state === "return");
    const line = (
      <ParcelRow no={o.order_no} name={o.customer_name} words={words} dense={dense && !plain} done={done} testID={(plain ? "remind-order-" : "order-") + o.id}
        place={[where.province || where.area || company, [where.province ? where.area : "", where.province || where.area ? company : "", density === "comfortable" ? countAr(piecesOf(o), PIECES) : ""].filter(Boolean).join("، ")]}
        label={[`طلب الشحن ${o.order_no}`, o.customer_name, where.province, where.area, company, words.say.text, words.why?.text].filter(Boolean).join("، ")}
        onPress={() => onOpenShipping(o)} onLongPress={plain ? undefined : () => setSheet({ kind: "menu", order: o })} onCall={plain || done || !dialOf(o) ? undefined : () => call(o)}
        onMatch={matched && shippingOps(o).includes("reassign") ? () => onReassign(o) : undefined} match={o.shipping_stage === "awaiting_handoff" ? "له طرد مطابق عند الشركة" : "طلب آخر يريد المنتجات نفسها"} matchID={"shipping-match-" + o.id} />
    );
    if (plain || done) return <View key={o.id}>{line}</View>;
    return (
      <SwipeActions key={o.id} testID={"swipe-" + o.id} radius={16} enabled={prefs.swipeOrder} haptics={prefs.haptics} quick={prefs.swipeFast} guardEdges={16}
        back={dialOf(o) ? { label: "اتصال", icon: <LeafIcon name="phone" color="#FFFFFF" />, color: c.action, onAction: () => call(o) } : undefined}
        forward={!readonly && shippingOps(o).length ? { label: "ما حدث", icon: <LeafIcon name="flag" color="#FFFFFF" />, color: c.deep, onAction: () => onOpenShipping(o, "events") } : undefined}>
        <View style={{ backgroundColor: c.bg }}>{line}</View>
      </SwipeActions>
    );
  };
  const some = (key: string, list: Order[], start = PAGE) => {
    const limit = limits[key] ?? start, rest = list.length - limit;
    return <>{list.slice(0, limit).map((o) => parcel(o))}{rest > 0 && <LeafButton kind="second" size="small" style={{ marginTop: 8 }} label={`اعرض ${rest > PAGE ? PAGE : rest} أخرى`} onPress={() => setLimits((l) => ({ ...l, [key]: limit + PAGE }))} testID={"shipping-more-" + key} />}</>;
  };

  // ---- the three parts ----
  const pickups = desk.calls.filter((o) => needOf(o, ctx) === "remind" && o.customer_phone);
  const unpaid = owed ? Object.values(owed.companies).reduce((n, x) => n + x, 0) : 0;
  const filtered = !!(filter.company || filter.province || filter.area || filter.state), shown = tab === "yours" ? desk.calls.length + desk.waiting.length + desk.visits.length : tab === "away" ? desk.away.length : desk.done.length;
  const chosen = [filter.company && names[filter.company], filter.area ? areas.find((a) => a.id === filter.area)?.name : filter.province, filter.state && options.states.find((s) => s.key === filter.state)?.label].filter(Boolean).join("، ");
  const nothing = (icon: string, title: string, detail: string, button?: { label: string; onPress: () => void }) => (
    <Empty icon={icon} title={title} detail={detail}>{button && <LeafButton kind="second" size="small" label={button.label} onPress={button.onPress} />}</Empty>
  );
  const notes = (
    <>
      {readonly && <Note testID="shipping-offline" icon="lock" title="آخر بيانات محفوظة على هاتفك" style={{ marginBottom: 14 }}>تراها كلها، ولا تسجّل شيئاً ولا تتجدّد المواعيد حتى يعود الاتصال.</Note>}
      {!readonly && due.state === "error" && <Note testID="shipping-due-error" alert tone="warn" icon="calendar" title="لم تصل مواعيد الاستلام والاسترداد" style={{ marginBottom: 14 }}
        action={<LeafButton kind="second" size="small" icon="refresh" label="أعد جلب المواعيد" onPress={() => void due.refresh()} />}>{"الترتيب أدناه حسب آخر مرحلة سجّلتها، وقد يفوتك موعد. " + due.error}</Note>}
    </>
  );
  const only = filtered && (
    <View style={[row, { gap: 8, minHeight: 48 }]}>
      <L size={14} color={c.muted} style={{ flex: 1 }}>{chosen ? <>تعرض <L size={14} weight={700}>{chosen}</L> فقط</> : "التصفية لا توافق أي طرد الآن"}</L>
      <LeafButton kind="text" size="small" label="اعرض الكل" onPress={() => setFilter({ sort: filter.sort })} testID="shipping-filter-clear" />
    </View>
  );
  const yours = (
    <>
      {desk.calls.length > 0 && <>
        <Section title="اتصل من مكانك" first testID="section-calls" end={pickups.length > 1 ? <LeafButton kind="text" size="small" icon="bell" label="ذكّرهم بالتتابع" onPress={() => remind(pickups)} testID="remind-customers" style={{ marginVertical: -10 }} /> : undefined} />
        {some("calls", desk.calls)}
      </>}
      {desk.visits.map((v, i) => (
        <View key={v.company || "none"} testID={"section-visit-" + (v.company || "none")} style={{ marginTop: i || desk.calls.length ? 24 : 0 }}>
          <L color={c.muted}>{names[v.company] ?? "شركة الشحن"}</L>
          <L size={17} accessibilityRole="header" style={{ marginBottom: 6 }}><L size={17} weight={700} color={c.primary}>في زيارة واحدة: </L>{visitWords(v.orders, ctx, owed?.companies[v.company])}</L>
          {some("visit-" + v.company, v.orders)}
        </View>
      ))}
      {desk.waiting.length > 0 && <View testID="section-waiting"><Section title="أبقِه معك حتى يصل الدفع" first={!desk.calls.length && !desk.visits.length} />{some("waiting", desk.waiting)}</View>}
    </>
  );
  const away = (
    <>
      <L size={14} color={c.muted}>تمشي وحدها. لا شيء عليك فيها حتى يحين موعدها.</L>
      {desk.away.map((g) => <View key={g.company || "none"} testID={"section-away-" + (g.company || "none")}><Section title={names[g.company] ?? "شركة الشحن"} end={<L size={14} color={c.muted}>{countAr(g.orders.length, PARCELS)}</L>} />{some("away-" + g.company, g.orders)}</View>)}
      <Row icon="boxes" title="قطعك عند الشركات" note="كل صنف، وعند أي شركة، ولأي طلب" onPress={() => setView("stock")} testID="shipping-stock-row" style={{ marginTop: 14 }} />
    </>
  );
  const done = desk.done.map((g, i) => (
    <View key={g.key} testID={"section-" + g.key}>
      <Section title={doneTitles[g.key]} first={!i} end={<L color={c.muted}>{String(g.orders.length)}</L>} />
      {g.key === "delivered" && unpaid > 0 && <Row icon="cash" title={"لم تقبض ثمن " + countAr(unpaid, { ...ORDERS, one: "طلب واحد", two: "طلبين" })} note="افتح الحساب وسجّل ما قبضته" onPress={onAccounts} />}
      {some("done-" + g.key, g.orders, FEW)}
    </View>
  ));
  const list = mine.length === 0 ? (
    <Empty testID="shipping-empty" icon="truck" title="لا طلبات شحن بعد" detail="الطلب الذي تتولّى شركة شحن توصيله يصل إلى هنا، بعد أن تسنده الإدارة إليك.">
      <LeafButton kind="second" size="small" label="قطعك عند الشركات" onPress={() => setView("stock")} />
    </Empty>
  ) : waitingDue ? (
    <><L size={14} color={c.muted}>نرتّب الشحنات حسب مواعيدها</L><ParcelsLoading label="جارٍ تحميل طلبات الشحن" testID="shipping-loading" /></>
  ) : shown === 0 && filtered ? <>{only}{nothing("sliders", "لا طرود بهذه التصفية هنا", "غيّر التصفية، أو انظر في القسمين الآخرين.")}</> : (
    <>
      {only}
      {tab === "yours" ? (shown ? yours : nothing("check", "لا شيء عليك في الشحن الآن", "كل طرد إما عند الشركة أو وصل إلى نهايته. يعود إلى هنا حين يحتاجك.", desk.counts.away ? { label: "اعرض ما عند الشركات", onPress: () => setTab("away") } : undefined))
        : tab === "away" ? (shown ? away : nothing("store", "لا طرود تنتظر عند الشركات", "ما تسلّمه للشركات يظهر هنا حتى يستلمه الزبون."))
          : shown ? done : nothing("receipt", "لم ينتهِ أي طلب شحن بعد", "ما استلمه الزبائن وما رجع إليك يُحفظ هنا.")}
    </>
  );
  const results = !q ? <L color={c.muted}>اسم، هاتف، رقم طلب أو بوليصة</L> : found.length ? (
    <><L size={14} color={c.muted} accessibilityLiveRegion="polite">{countAr(found.length, { one: "نتيجة واحدة", two: "نتيجتان", few: "نتائج", many: "نتيجة" })} في كل الشحنات</L>{some("search", found)}</>
  ) : (
    <Empty testID="shipping-no-results" icon="search" title="لا نتائج في الشحن" detail={elsewhere ? `في «توصيل» ${countAr(elsewhere, ORDERS)} بهذا البحث.` : "جرّب اسماً آخر أو رقم الهاتف أو رقم الطلب أو البوليصة."}>
      {elsewhere ? <LeafButton kind="second" size="small" label="اعرضها في التوصيل" onPress={() => onDeliverySearch(query)} /> : <LeafButton kind="second" size="small" label="امسح البحث" onPress={() => setQuery("")} />}
    </Empty>
  );

  const stopSearch = () => { setSearching(false); setQuery(""); };
  const menuOrder = sheet?.kind === "menu" ? mine.find((o) => o.id === sheet.order.id) ?? sheet.order : null;
  const menuStep = menuOrder && nextStep(menuOrder, ctx);
  return (
    <PageFrameProvider value={listFrame}>
      <PaperPage key={place} testID="shipping-screen" refresh={pull}
        back={searching ? stopSearch : undefined} backLabel="رجوع إلى الشحن"
        middle={searching ? <SearchField testID="shipping-search" label="بحث في طلبات الشحن" placeholder="اسم، هاتف، رقم طلب أو بوليصة" value={query} onChange={setQuery} autoFocus={!first.searching} />
          : <TitlePair label="نوع الطلبات" value="shipping" onChange={onMode} items={[{ key: "delivery", label: "توصيل", dot: deliveryDot, testID: "switch-delivery" }, { key: "shipping", label: "شحن", testID: "switch-shipping" }]} />}
        tools={searching ? undefined : [
          mine.length > 0 && <PageTool key="search" icon="search" label="بحث في طلبات الشحن" onPress={() => setSearching(true)} testID="shipping-search-open" />,
          <PageTool key="lens" icon="sliders" label="العرض والتصفية" onPress={() => setSheet({ kind: "lens" })} on={filtered} testID="shipping-lens-open" />,
        ].filter(Boolean)}
        strip={searching || !mine.length ? undefined : <Strip onLeaf label="أقسام الشحن" value={tab} onChange={setTab}
          items={[{ key: "yours", label: "عليك", count: desk.counts.yours || undefined, testID: "shipping-tab-yours" }, { key: "away", label: "عند الشركات", count: desk.counts.away || undefined, testID: "shipping-tab-away" }, { key: "done", label: "انتهت", testID: "shipping-tab-done" }]} />}>
        <PageScroll testID="shipping-list" keyboardDismissMode="on-drag">{notes}{searching ? results : list}</PageScroll>
      </PaperPage>
      {sheet?.kind === "lens" && <ShippingLens options={options} filter={filter} onFilter={setFilter} density={density} onDensity={onDensity} onClose={() => setSheet(null)}
        onStock={() => { setSheet(null); setView("stock"); }} onAccounts={onAccounts} onSettings={onSettings} />}
      {menuOrder && <ParcelMenu order={menuOrder} step={menuStep || null} phone={menuOrder.customer_phone ?? ""} trackUrl={trackOf(menuOrder)} address={menuOrder.customer_address ?? ""} readonly={readonly}
        waUrl={dialOf(menuOrder) ? whatsapp(menuOrder, captain, business, currency, country || "963") : null}
        amount={hidden || shippingAmounts(menuOrder).prepaid ? null : String(shippingAmounts(menuOrder).total)}
        onStep={(step) => act(menuOrder, step)} onCall={() => call(menuOrder)} onEvents={!readonly && shippingOps(menuOrder).length ? () => onOpenShipping(menuOrder, "events") : undefined}
        onRemind={due.map[menuOrder.id]?.state === "pickup" && menuOrder.customer_phone && !readonly && menuStep?.act !== "remind" ? () => remind([menuOrder]) : undefined}
        onReassign={reassignable(menuOrder) ? () => onReassign(menuOrder) : undefined} onDetails={() => onDetails(menuOrder)}
        onHandoff={onHandoff && !readonly && canHandOff(menuOrder) ? () => onHandoff(menuOrder) : undefined}
        onDecision={onDecision && !readonly && openStatuses.includes(menuOrder.status) ? () => onDecision(menuOrder) : undefined}
        onLink={link} onError={onError} onClose={() => setSheet(null)} />}
      {sheet?.kind === "remind" && <RemindFlow queue={sheet.queue} row={(o) => parcel(o, true)} textFor={textFor} linkFor={linkFor} onMark={onRemind} onCall={call} onClose={() => setSheet(null)} onError={onError} />}
      {view === "stock" && <ShippingStock currency={currency} readonly={readonly} onBack={() => setView("list")} onOpenOrder={onOpenOrder} />}
    </PageFrameProvider>
  );
}
const piecesOf = (o: Order) => (o.order_items ?? []).reduce((n, i) => n + (Number(i.qty) || 0), 0);
