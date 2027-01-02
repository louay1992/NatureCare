import { followLabels, followTasks, readyText, type FollowKey, replyLabel, type OrderReply } from "@naturecare/ui/src/orderConfirmation";
import { OrderServiceStatus, useServiceOrder, useSellerReplies } from "../storefront/Express";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSound } from "../../sound/SoundProvider";
import { usePortalInset } from "../plus/portal/PortalHost";
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { listCell } from "../web/ListCell";
import { createPaneOffset } from "../web/paneOffset";
import { ArrowDownUp, ArrowLeft, CalendarDays, CheckCircle2, Clock3, Hourglass, RotateCcw, Truck, XCircle } from "lucide-react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Empty, Row, Txt } from "../../design/kit";
import { OrdersTemplate, RegionProblem } from "../storefront/LoadingTemplates";
import { continuous, font, space } from "../../design/tokens";
import { EASE_OUT, motionDuration, useReducedMotionSetting } from "../../design/motion";
import { useJasmine, usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { watchScreenReader } from "../../design/screenReader";
import { useFeedback } from "../../design/Feedback";
import { JasmineIcon } from "../../design/JasmineIcon";
import { formatAmount, formatDate, formatMoney } from "../../design/format";
import { orderProfit, orderStatusLabel, type Catalog, type Order, type OrderEvent } from "../model";
import { SyrianMobileText } from "../SyrianMobileText";
import { service } from "../api";
import { StatusBadge, needsFollowUp } from "../parts";
import { rtlRow, Sheet } from "../storefront/controls";
import { ContactButtons } from "../storefront/ContactButtons";
import { deliveredPoints, deliveredProfit, latestOrderMoment, orderReturns, profitRate, defaultOrderFilters, filteredOrders, orderMatcher, orderDate, orderQuantity, orderSortLabels, type OrderFilters, type OrderSort } from "../storefront/orderHistory";

import { DateField } from "../storefront/DateField";
import { SearchSelect } from "../storefront/SearchSelect";
import { recentDays } from "../storefront/calendar";
import { RtlRail } from "../storefront/RtlRail";
import { ShippingBadge, ShippingBlock, ShippingLine, ShippingOutcome } from "../storefront/ShippingParts";
import { isShippingOutcome, shippingEventLabel, shippingOutcomeText, shippingStageLabel, type ShippingOrder } from "../storefront/shipping";
import { OrderFollowupView, OrderRevisionsView, useOrderFollowup } from "../storefront/OrderReviewPanel";
import { customerAvailableWords, deliveryWindow, followupConfirmation } from "../storefront/orderReview";
import { OrderHoldCard, OrderHoldTag } from "../storefront/StockNotice";
import { useHeldOrders, useOrderHolds, waitingTag, type OrderHold } from "../storefront/stockAvailability";
import { PaymentRows, PaymentTags, PrepaidCodeCard } from "../storefront/CheckoutChoices";
import { OrderOfferRows } from "../storefront/OrderOfferParts";
import { totalLabel } from "../storefront/checkoutOptions";
import { OrderReturnTag, OrderReturnsCard, ReturnedProfit, minus, pointWord, returnTagLabel } from "../storefront/OrderReturns";
import { FocusSection, OrdersSummary, OrdersToolbar, RailFilters, RecentSearches, RefreshNote, ResultsAnnouncer, ScrollEdge, StatusPill } from "../storefront/OrdersToolbar";
import { showsWebRefresh, WebRefreshButton } from "../storefront/WebRefresh";
import { activeOrderFilters, applyButton, cardMoment, clearOrderFilter, frequentCustomers, orderPresets, dateRangeProblem, ordersCount, rememberSearch, sortLabel, toolbarFlags, toolbarScroll, topArea, type OrderPreset, type ToolbarFlags, type ToolbarScroll } from "../storefront/orderToolbar";
import { vault } from "../vault";
import { Landing, DealLineTag, DuplicateMark, FreeLineTag, dealLineRegular, dealLineTag, OfferLineTag, OfferPrice, RefreshControl, SkeletonBlock, duplicateNumbers, duplicateSpoken, freeLineNote, isTrustedCustomer, readFreeLineOffer, readLineOffer,
  TRUSTED_CUSTOMER, TrustedMark } from "@naturecare/ui";

import { canGroupDeliveries, customerReceipt, onDelivery, orderBatchSize, orderProducts, splitDeliveries, type Density, type OrderProducts } from "../storefront/ordersJasmine";
import { shareText, textShareNotice } from "../share/shareText";
import { OrderActions, useOrderJournal, type OrderPanel } from "./OrdersActions";
import { DeliveryCard, type DeliveryFocus } from "./OrdersConvoy";
import { HistoryCard, Label, OrderCover, OrderImage, OrderLines, OrdersMenu, StatusTab, Toolbar } from "./OrdersJasmine";

const groups = [
  { key: "all", title: "الكل", matches: () => true },
  { key: "follow", title: "تحتاج متابعة", matches: needsFollowUp, Icon: Clock3 },
  { key: "active", title: "قيد التنفيذ", matches: (s: string) => ["assigned", "in_delivery"].includes(s), Icon: Truck },
  { key: "done", title: "تم التسليم", matches: (s: string) => s === "delivered", Icon: CheckCircle2 },
  { key: "cancelled", title: "ملغاة", matches: (s: string) => s === "cancelled", Icon: XCircle },
  { key: "returned", title: "مرتجعة", matches: (s: string) => s === "returned", Icon: RotateCcw },
];

export function OrderCard({ order, customerReply, hideAmounts, open, more, pinned, reminder, products, density: chosenDensity, refreshRevision = 0, loadFollowup = true, shipping, hold }: {
  order: Order;
  customerReply?: OrderReply;
  products?: OrderProducts;
  pinned?: boolean;
  reminder?: string;
  more?: () => void;
  /** Set when this is a shipping order (merged from marketer_shipping_orders). */
  shipping?: ShippingOrder;
  /** The order waits for stock in the area's warehouse (server stock holds). */
  hold?: OrderHold;
  hideAmounts: boolean;
  open: () => void;
  density?: "compact" | "detailed";
  refreshRevision?: number;
  loadFollowup?: boolean;
}) {
  const color = usePalette();
  const orderStyles = useOrderStyles();
  const jasmine = useJasmine();
  const density = chosenDensity ?? (jasmine ? "detailed" : "compact");
  const moment = latestOrderMoment(order);
  const { width } = useWindowDimensions();
  const line = cardMoment(moment, width, useTextScale());
  const compactMoment = <Txt kind="caption" tone="soft" testID={`order-moment-${order.id}`} accessibilityLabel={`${moment.label}، ${moment.date ? formatDate(moment.date) : "غير متاح"}`}>{line.text}</Txt>;
  const points = deliveredPoints(order);
  const outcome = isShippingOutcome(shipping);
  const ended = !outcome && (order.status === "cancelled" || order.status === "returned");
  const closed = ended || order.status === "delivered";
  const shade = ended ? color.dangerSoft : order.status === "delivered" ? color.successSoft : color.brandSoft;
  const followup = useOrderFollowup(order, refreshRevision, loadFollowup);
  const replyText = customerReply && !closed && !shipping ? [replyLabel(customerReply),readyText(customerReply)].filter(Boolean).join(" · ") : "";
  const available = followup.value ? customerAvailableWords(followup.value) : null;
  const followupLabel = (available ? `، الزبون متاح، ${available}` : "") + (followup.value?.postponed ? `، مؤجل، ${deliveryWindow(followup.value)}، ${followupConfirmation(followup.value)}${followup.value.shared_note ? `، ${followup.value.shared_note}` : ""}` : "");
  const label = `طلب ${order.order_no}، ${order.customer_name}، ${shipping ? `شحن، ${shippingStageLabel(shipping)}` : orderStatusLabel(order.status, order.attempt_result)}${returnTagLabel(order) ? "، " + returnTagLabel(order) : ""}${hold ? "، " + waitingTag : ""}${duplicateNumbers(order).length ? "، " + duplicateSpoken(duplicateNumbers(order)) : ""}${isTrustedCustomer(order) ? "، " + TRUSTED_CUSTOMER : ""}${followupLabel}${replyText ? "، " + replyText : ""}`;
  if (jasmine) return (
    <HistoryCard order={order} shipping={shipping} products={products} open={open} more={more} pinned={pinned}
      label={label} hidden={hideAmounts} density={density} waiting={!!hold}>
      {!!reminder && <Txt kind="small" tone="warning">{reminder}</Txt>}
      {!!replyText && <Txt kind="small" tone={customerReply?.approval==="confirmed"?"success":customerReply?.approval==="pending"?"soft":"danger"}>{replyText}</Txt>}
      {shipping && <ShippingLine shipping={shipping} />}
      {hold && <OrderHoldTag hold={hold} />}
      <OrderReturnTag order={order} />
      <DuplicateMark orders={duplicateNumbers(order)} testID={"duplicate-" + order.id} />
      <TrustedMark trusted={isTrustedCustomer(order)} testID={"trusted-" + order.id} />
      <PaymentTags payment={order.payment} closed={closed} />
      {followup.value && <OrderFollowupView followup={followup.value} compact />}
      {followup.failed && <Txt kind="caption" tone="soft">افتحي الطلب لإعادة تحميل موعد التوصيل.</Txt>}
    </HistoryCard>
  );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={open}
      style={({ pressed }) => [orderStyles.record, pressed && orderStyles.pressed]}>
      <View style={orderStyles.row}>
        <View style={orderStyles.flex}>
          <Txt kind="heading">طلب {order.order_no}</Txt>
          <Txt kind="small" tone="soft" numberOfLines={2}>{order.customer_name}</Txt>
        </View>
        <View style={{ alignItems: "flex-start", gap: space.xs, maxWidth: "48%" }}>
          {shipping ? <ShippingBadge shipping={shipping} /> : <StatusBadge status={order.status} attempt={order.attempt_result} />}
          {density === "compact" && !line.below && compactMoment}
        </View>
      </View>
      {density === "compact" && line.below && compactMoment}
      {density === "detailed" && <View style={orderStyles.date}>
        <CalendarDays size={14} color={color.inkSoft} />
        <Txt kind="caption" tone="soft">{moment.label}{moment.date ? ` · ${formatDate(moment.date)}` : " غير متاح"}</Txt>
      </View>}
      <View style={orderStyles.row}>
        <Txt kind="caption" tone="soft">{orderQuantity(order)} قطعة</Txt>
        <Txt kind="caption" tone="soft" style={orderStyles.destination} numberOfLines={2}>{[order.province, order.area].filter(Boolean).join(" · ") || "المنطقة غير مسجلة"}</Txt>
      </View>
      {!!replyText && <Txt kind="small" tone={customerReply?.approval==="confirmed"?"success":customerReply?.approval==="pending"?"soft":"danger"}>{replyText}</Txt>}
      {shipping && <ShippingLine shipping={shipping} />}
      {hold && <OrderHoldTag hold={hold} />}
      <OrderReturnTag order={order} />
      <DuplicateMark orders={duplicateNumbers(order)} testID={"duplicate-" + order.id} />
      <TrustedMark trusted={isTrustedCustomer(order)} testID={"trusted-" + order.id} />
      <PaymentTags payment={order.payment} closed={closed} />
      {followup.value && <OrderFollowupView followup={followup.value} compact />}
      {followup.failed && <Txt kind="caption" tone="soft">افتحي الطلب لإعادة تحميل موعد التوصيل.</Txt>}
      {outcome && shipping ? <ShippingOutcome shipping={shipping} /> : <View style={[orderStyles.summary, { backgroundColor: shade }]}>
        <View style={orderStyles.flex}>
          <Txt kind="caption" tone="soft">إجمالي الطلب</Txt>
          <Txt testID="motion-amount-total" kind="small" style={orderStyles.bold}>{hideAmounts ? "••••" : formatMoney(order.total)}</Txt>
        </View>
        <View style={orderStyles.flex}>
          <Txt kind="caption" tone="soft">{ended ? "الربح المستحق" : closed ? "ربح التسليم" : "الربح المتوقع"}</Txt>
          <Txt kind="small" style={orderStyles.bold} tone={ended ? "danger" : "success"}>
            {hideAmounts ? "••••" : formatMoney(ended ? 0 : deliveredProfit(order))}
          </Txt>
        </View>
        {points != null && <View style={orderStyles.points}>
          <Txt kind="caption" tone="soft">النقاط</Txt>
          <Txt kind="small" style={orderStyles.bold}>{points}</Txt>
        </View>}
        <ArrowLeft size={17} color={color.brand} />
      </View>}
    </Pressable>
  );
}

// Where every orders screen starts: the toolbar in place and no hairline. One object for the state and the ref beside it,
// so the first scroll event that changes nothing is recognised as nothing.
const initialFlags: ToolbarFlags = { view: 0, tucked: false, raised: false };

export function OrdersScreen({ orders, exchanges, open, refreshing, onRefresh, updatedAt, error, loading = false, problem, retryLoad, hideAmounts, openCustomers, openWalletOrders, density: selectedDensity, catalog, active = true, setDensity, setHideAmounts, repeatOrder, outbox, offline = false, syncedAt, shipping, owner }: {
  orders: Order[];
  catalog?: Catalog;
  active?: boolean;
  setDensity?: (value: Density) => void;
  setHideAmounts?: (hidden: boolean) => void;
  repeatOrder?: (order: Order) => void;
  exchanges?: React.ReactNode;
  /** Her shipping orders by order id; an order found here is marked and shows its shipping block. */
  shipping?: Map<string, ShippingOrder>;
  open: (id: string) => void;
  refreshing: boolean;
  onRefresh: () => void;
  updatedAt: number;
  error: string;
  /** Her orders are on their way (the staged load): the cards' place shows templates in her density, and the status
   *  counts wait instead of reading 0. Search, filters and the chosen status stay usable and are kept. */
  loading?: boolean;
  /** Why her orders could not load, with its retry: said in the cards' place. */
  problem?: string;
  retryLoad?: () => void;
  hideAmounts: boolean;
  openCustomers: () => void;
  openWalletOrders?: () => void;
  density?: "compact" | "detailed";
  /** Orders kept on the phone until the connection returns, shown above the list. */
  outbox?: React.ReactNode;
  offline?: boolean;
  syncedAt?: number;
  /** The signed-in account: her recent searches are kept per account, encrypted on the phone. */
  owner?: string;
}) {
  // Room for the floating NatureCare Plus mark at rest, so it never covers the first or last row (plus/portal).
  const inset = usePortalInset();
  const color = usePalette();
  const orderStyles = useOrderStyles();
  const jasmine = useJasmine();
  const [manualDensity, setManualDensity] = useState<Density>();
  const density = jasmine ? manualDensity ?? selectedDensity ?? "detailed" : selectedDensity ?? "compact";
  const [menu,setMenu] = useState(false);
  const [panel,setPanel] = useState<OrderPanel>();
  const targetOrder = panel ? orders.find(o => o.id === panel.id) : undefined;
  const journal = useOrderJournal(jasmine ? owner : undefined);
  const { marks,now } = journal;
  const [folded,setFolded] = useState(false);
  const [delivery,setDelivery] = useState<DeliveryFocus>({});
  const [visible,setVisible] = useState(true);
  const products = useMemo(() => orderProducts(jasmine ? catalog?.products : undefined),[jasmine,catalog?.products]);
  const [task,setTask]=useState<FollowKey>();
  const [group, setGroup] = useState("all");
  const [railWidth,setRailWidth] = useState(0);
  const [previousStatus,rememberStatus]=useState(group);
  const [railFrames,setRailFrames] = useState<Record<string,{x:number;width:number}>>({});
  const holds = useOrderHolds(updatedAt);
  const customerReplies = useSellerReplies(!offline && orders.length ? owner || "active" : undefined, updatedAt);
  const shownAt = syncedAt ?? updatedAt;
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState(defaultOrderFilters);
  const [draft, setDraft] = useState<OrderFilters>();
  const [filterError, setFilterError] = useState("");
  // Counts the filters applied from the sheet: the filters glyph tunes its sliders once the sheet has gone.
  const [applied, setApplied] = useState(0);
  const { width, height } = useWindowDimensions();
  const textScale = useTextScale();
  const regions = useMemo(() => [...new Map(orders.flatMap((order) =>
    order.area_id && order.area ? [[order.area_id, order.area] as const] : [])).entries()].sort((a, b) => a[1].localeCompare(b[1], "ar")), [orders]);
  const searched = useMemo(() => query.trim() ? orders.filter(orderMatcher(query)) : orders, [orders, query]);
  const filtered = useMemo(() => filteredOrders(searched, filters), [searched, filters]);
  const follow=useMemo(()=>filtered.map(o=>({o,tasks:followTasks(customerReplies?.[o.id])})),[filtered,customerReplies]);

  const selectGroup = useCallback((source: Order[], key: string) => {
    if (jasmine && key === "follow") return source.filter(o => needsFollowUp(o.status) || !!holds[o.id] ||
      followTasks(customerReplies?.[o.id]).some(reason => !["opened","unopened","ready"].includes(reason)) || (marks[o.id]?.due ?? Infinity) <= now);
    if (jasmine && key === "enroute") return source.filter(o => onDelivery(o,shipping?.get(o.id),customerReplies?.[o.id]));
    if (jasmine && key === "shipped") return source.filter(o => o.payment?.fulfillment === "shipping" || shipping?.has(o.id));
    if (jasmine && key === "replies") return source.filter(o => !!customerReplies?.[o.id]);
    if (jasmine && key === "pinned") return source.filter(o => marks[o.id]?.pinned);
    if (jasmine && key === "due") return source.filter(o => marks[o.id]?.due).sort((a,b) => marks[a.id].due! - marks[b.id].due!);
    return inGroup(source,key,holds);
  },[jasmine,shipping,customerReplies,holds,marks,now]);
  const counts = useMemo(() => Object.fromEntries([...groups.map(g=>g.key),"stock",...(jasmine ? ["enroute","shipped","replies","pinned","due"] : [])]
    .map(key => [key,selectGroup(filtered,key).length])) as Record<string,number>,[jasmine,filtered,selectGroup]);
  const list = useMemo(() => task ? follow.filter(r=>r.tasks.includes(task)).map(r=>r.o) : selectGroup(filtered,group),[filtered,group,task,follow,selectGroup]);
  const convoy = useMemo(() => jasmine && canGroupDeliveries(filters,query,group,task)
    ? splitDeliveries(list,shipping,customerReplies) : undefined,[jasmine,filters,query,group,task,list,shipping,customerReplies]);
  const rows = convoy && !folded ? convoy.flat : list;
  const chips = useMemo(() => activeOrderFilters(filters, regions), [filters, regions]);
  // Removing a filter answers with the selection tick (when «الاهتزاز عند التفاعل» is on), like choosing an option.
  const tick = useFeedback();
  // What the sheet's button will show: the draft over the same search and status (none while the dates are invalid).
  const draftCount = useMemo(() => {
    if (!draft) return undefined;
    try {
      const from = orderDate(draft.from), until = orderDate(draft.until);
      if (from && until && from > until) return undefined;
      const results = filteredOrders(searched, { ...draft, from, until });
      return task ? results.filter(o => followTasks(customerReplies?.[o.id]).includes(task)).length : selectGroup(results,group).length;
    } catch { return undefined; }
  }, [draft, searched, group, selectGroup, task, customerReplies]);
  const narrowed = !!query.trim() || chips.length > 0 || group !== "all" || !!task;
  // A filter opened from its chip: the sheet brings that part into view and lights it for a moment.
  const [focus, setFocus] = useState<"area" | "dates">();
  // One-tap presets in the rail's filter slot while no filter is on: «آخر 7 أيام», and «متابعة في» her busiest area.
  const busiest = useMemo(() => topArea(orders), [orders]);
  const presets = useMemo(() => orderPresets(filters, busiest, (next, nextGroup) => selectGroup(filteredOrders(searched, next), nextGroup ?? group).length),
    [filters, busiest, searched, group, selectGroup]);
  function applyPreset(preset: OrderPreset) {
    tick();
    setFilters(preset.filters);
    if (preset.group) setGroup(preset.group);
    setApplied((count) => count + 1);
  }
  // Her recent searches (kept per account in the phone's encrypted storage) and her frequent customers, offered under
  // the focused empty field. A search counts once it found orders and she left the field, pressed search or opened one.
  const searchKey = owner ? `orders.searches.${owner}` : undefined;
  const [recent, setRecent] = useState<string[]>([]);
  useEffect(() => {
    if (!searchKey) return;
    let current = true;
    void vault.get<unknown>(searchKey).then((saved) => {
      if (current && Array.isArray(saved)) setRecent(saved.filter((item): item is string => typeof item === "string").slice(0, 3));
    }).catch(() => {});
    return () => { current = false; };
  }, [searchKey]);
  const remember = useCallback((text: string) => setRecent((current) => {
    const next = rememberSearch(current, text);
    if (searchKey && next.join("\n") !== current.join("\n")) void vault.set(searchKey, next).catch(() => {});
    return next;
  }), [searchKey]);
  const forget = () => { setRecent([]); if (searchKey) void vault.remove(searchKey).catch(() => {}); };
  const frequent = useMemo(() => frequentCustomers(orders, recent), [orders, recent]);
  const searchInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  // The field's focus, kept a moment after it goes: a tap on the panel blurs the field on the web before it lands.
  const [searching, setSearching] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(blurTimer.current), []);
  function searchFocus(focused: boolean) {
    clearTimeout(blurTimer.current);
    if (focused) { setSearching(true); return; }
    if (query.trim() && list.length) remember(query);
    blurTimer.current = setTimeout(() => setSearching(false), 160);
  }
  // iOS lays the keyboard over the window (Android resizes it, so the frame already shrinks): the panel ends above it.
  // So does Safari on iPhone; on the web the bridged Keyboard reports only the part it covers (0 on Android's browser).
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    if (Platform.OS !== "ios" && Platform.OS !== "web") return;
    const shown = Keyboard.addListener("keyboardWillShow", (event) => setKeyboard(event.endCoordinates.height));
    const hidden = Keyboard.addListener("keyboardWillHide", () => setKeyboard(0));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  const showRecent = searching && !query.trim() && (recent.length > 0 || frequent.length > 0);
  // The toolbar hides after a deliberate scroll down and returns on a short scroll up (toolbarScroll), sliding by its
  // own height (the reveal duration on the shared ease-out); only transform moves, and the list stays a plain scroll view
  // under it. It stays put while the field has the focus, while the sheet is open, with reduced motion (followed live, so
  // turning it on mid-session settles the toolbar back in place), and while a screen reader is on.
  const reduced = useReducedMotionSetting();
  const [reader, setReader] = useState(false);
  useEffect(() => {
    // The web cannot tell (react-native-web always answers «on»); there a focused field brings the toolbar back.
    return watchScreenReader(setReader);
  }, []);
  const [frame, setFrame] = useState(0);
  const [bar, setBar] = useState(0);
  const scrolled = useRef<ToolbarScroll>({ hidden: false, anchor: 0, last: 0, dir: 0 });
  // A list with less than the toolbar's height (plus a margin) to scroll never hides it: there is nothing to scroll
  // back with, and search and filters must stay in reach.
  const [content, setContent] = useState(0);
  const [viewport, setViewport] = useState(0);
  const short = content - viewport <= bar + 24;
  // A new search, filter, status or sort starts from the top with the toolbar in place (the list remounts or jumps).
  // What the scrolling decided is kept with the view it belongs to (a count that only grows, so coming back to «الكل»
  // is a new view too): an update still pending from the list it replaced (scroll updates run at a lower priority than
  // her tap) then counts for nothing.
  const view = `${query.trim()}|${group}|${JSON.stringify(filters)}|${task ?? ""}|${jasmine}`;
  // Network pagination stays in the existing cursor/reconciliation lane. Reveal rows in
  // batches only after filtering the entire snapshot. Late end events belong to their view.
  const [page,setPage] = useState({ view,limit:orderBatchSize });
  const limit = page.view === view ? page.limit : orderBatchSize;
  if (page.view !== view) setPage({view,limit});
  const displayed = useMemo(() => jasmine && rows.length > limit ? rows.slice(0,limit) : rows,[jasmine,rows,limit]);
  const nextPage = useCallback(() => {
    if (!jasmine || rows.length <= limit) return;
    setPage(current => current.view === view && current.limit === limit ? {...current,limit:current.limit + orderBatchSize} : current);
  },[view,jasmine,rows.length,limit]);
  const [views, setViews] = useState({ view, count: 0 });
  if (views.view !== view) { setViews({ view, count: views.count + 1 }); setVisible(true); }
  // The list has slid under the fixed toolbar: a hairline marks the edge (a re-render only when it crosses 4 points).
  // `shownFlags` remembers what was last asked of React: the list reports its offset every 32ms, and a scroll event that
  // changes nothing on screen (nearly all of them) then renders nothing, where a fresh object every time re-rendered the
  // whole screen and every visible card about 30 times a second (toolbarFlags).
  const [scrollState, setScrollState] = useState<ToolbarFlags>(initialFlags);
  const shownFlags = useRef<ToolbarFlags>(initialFlags);
  const ownView = scrollState.view === views.count;
  const tucked = ownView && scrollState.tucked, raised = ownView && scrollState.raised;
  const scrolledView = useRef(0);
  // While the sheet is open the toolbar keeps its place behind the scrim (no slide under it, no slide back after).
  const canTuck = !reduced && !reader;
  const collapsed = tucked && canTuck && !searching && !short;
  const barHeight = useSharedValue(0);
  const lift = useSharedValue(0);
  useEffect(() => { barHeight.set(bar); }, [bar, barHeight]);
  useEffect(() => { lift.set(withTiming(collapsed ? 1 : 0, { duration: motionDuration.reveal, easing: EASE_OUT })); }, [collapsed, lift]);
  const liftStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -barHeight.get() * lift.get() }] }));
  function onListScroll(y: number) {
    // The first event after a new view only sets where scrolling starts from: the list it replaced can still report its
    // old offset once (the web does), and that jump is not her scrolling down.
    if (scrolledView.current !== views.count) { scrolledView.current = views.count; scrolled.current = { hidden: false, anchor: y, last: y, dir: 0 }; return; }
    if (jasmine && visible !== (y < 100)) setVisible(y < 100);
    const next = toolbarScroll(scrolled.current, y, bar);
    scrolled.current = next;
    const shown = toolbarFlags(shownFlags.current, views.count, next, y);
    if (shown !== shownFlags.current) { shownFlags.current = shown; setScrollState(shown); }
  }
  // The end of a pull to refresh she started: «تم التحديث» floats under the rail (iOS also shows «آخر تحديث» in the pull).
  const [pulled, setPulled] = useState(false);
  const [wasRefreshing, setWasRefreshing] = useState(refreshing);
  const [refreshes, setRefreshes] = useState(0);
  if (wasRefreshing !== refreshing) {
    setWasRefreshing(refreshing);
    if (wasRefreshing && !refreshing && pulled) { setPulled(false); if (!error) setRefreshes((count) => count + 1); }
  }
  const sound = useSound();
  // Her pull finished with fresh orders: the soft landing sound (a failed pull says so in words instead).
  useEffect(() => { if (refreshes) sound("refresh_done"); }, [refreshes]); // eslint-disable-line react-hooks/exhaustive-deps
  const updatedText = shownAt ? formatDate(new Date(shownAt).toISOString()) : "";
  // A new search, filter or sort starts its results from the top (a status chip remounts the list on its own).
  const listRef = useRef<FlashListRef<Order>>(null);
  useEffect(() => { listRef.current?.scrollToOffset({ offset: 0, animated: false }); }, [query, filters]);
  // Freeze the last scroll in the visibility commit, before WebKit can
  // report an intermediate offset. Native lists keep their own position.
  const [paneOffset] = useState(() => (Platform.OS === "web" ? createPaneOffset() : null));
  React.useLayoutEffect(() => {
    paneOffset?.visibility(active,
      offset => listRef.current?.scrollToOffset({ offset, animated: false }),
      () => listRef.current?.getScrollableNode()?.clientHeight ?? 0);
  }, [paneOffset, active]);
  // «بانتظار المخزون» joins the filters only while an order waits.
  const shownGroups = counts.stock || group === "stock" ? [...groups.slice(0, 2), { key: "stock", title: "بانتظار المخزون", matches: () => false, Icon: Hourglass }, ...groups.slice(2)] : groups;
  const openFilters = useCallback(() => { setDraft({ ...filters }); setFocus(undefined); setFilterError(""); }, [filters,setDraft,setFocus,setFilterError]);
  const editFilter = (key: string) => { setDraft({ ...filters }); setFocus(key === "area" ? "area" : "dates"); setFilterError(""); };
  // The sheet leaves with its own exit (closeRef), as from ✕, the scrim or Back; its onClose then forgets the draft. A wrong
  // range is said under the dates while she picks them, and the button waits (dateRangeProblem, applyButton).
  const filterSheet = useRef<(() => void) | null>(null);
  const rangeProblem = draft ? dateRangeProblem(draft.from, draft.until) : null;
  const apply = applyButton(draftCount, rangeProblem);
  function applyFilters() {
    if (!draft || rangeProblem) return false;
    try {
      setFilters({ ...draft, from: orderDate(draft.from), until: orderDate(draft.until) });
      setFilterError("");
      // The filters glyph tunes as the sheet leaves over it.
      setApplied((count) => count + 1);
      return true;
    } catch (problem) { setFilterError((problem as Error).message); return false; }
  }
  const showAll = () => { setTask(undefined); setQuery(""); setFilters((current) => clearOrderFilter(current, "all")); setGroup("all"); };
  const retry = () => { setPulled(true); sound("refresh_pull"); onRefresh(); };
  // The same renderItem and header while she scrolls: the toolbar's tuck and the hairline flip re-render this screen, and
  // a new function or element each time made FlashList redraw every visible card with it.
  const openQuick = useCallback((id:string) => setPanel({kind:"quick",id}),[]);
  const renderOrder = useCallback(({ item, index, target }: { item: Order; index:number; target?: string }) => {
    const card=<OrderCard order={item} customerReply={customerReplies?.[item.id]} shipping={shipping?.get(item.id)} density={density}
    products={products} more={jasmine ? () => openQuick(item.id) : undefined} pinned={marks[item.id]?.pinned}
    reminder={marks[item.id]?.due ? (marks[item.id].due! <= now ? "حان موعد المتابعة" : "تذكير · " + formatDate(new Date(marks[item.id].due!).toISOString())) : undefined}
    hideAmounts={hideAmounts} refreshRevision={updatedAt} hold={holds[item.id]} loadFollowup={target !== "Measurement"}
    open={() => { if (query.trim()) remember(query); open(item.id); }} />;
    return Platform.OS==="web" || reduced || index>=3 || target==="Measurement" ? card :
      <Landing from={{y:7}} start={.76} delay={index*24} ms={300+index*40}>{card}</Landing>
  }, [reduced,customerReplies, shipping, density, hideAmounts, updatedAt, holds, query, remember, open, products, jasmine, marks, now, openQuick]);
  const compactSummary = (width - 2 * space.lg) / textScale < 300;
  const wideToolbar = width / textScale >= 540;
  const sortShortcut = jasmine && (
    <Pressable accessibilityRole="button" accessibilityLabel={sortLabel(filters.sort)} onPress={openFilters}
      style={({ pressed }) => [rtlRow, { minHeight:44,paddingHorizontal:8,gap:4 }, pressed && orderStyles.pressed]}>
      <ArrowDownUp size={15} color={color.brand} />
      <Label size={12} bold tone="soft">{orderSortLabels[filters.sort]}</Label>
    </Pressable>
  );
  const jasmineFilters = jasmine && (
    <RailFilters chips={chips} removeChip={key => { tick(); setFilters(clearOrderFilter(filters,key as "area" | "dates")); }}
      clearChips={() => { tick(); setFilters(clearOrderFilter(filters,"all")); }} editChip={editFilter}
      presets={task ? [] : presets} applyPreset={applyPreset} />
  );
  const refreshAction = <WebRefreshButton quiet failed={!!error} refreshing={refreshing} onRefresh={retry} />;
  const offlineSince = offline && shownAt ? updatedText : "";
  const listHeader = useMemo(() => jasmine ? <>
    {!!offlineSince && <Banner tone="warning" message={"نسخة محفوظة على الهاتف · آخر تحديث " + offlineSince} />}
    {journal.failed && <Banner tone="warning" message="تعذّر الوصول للتفضيلات الخاصة بالطلبات على هذا الجهاز." />}
    {outbox}
    {!!convoy?.group.length && <DeliveryCard rows={convoy.group} profit={convoy.profit} active={active && visible && !reader && !menu && !panel && !draft && !searching}
      folded={folded} fold={() => setFolded(v => !v)} focus={delivery} select={setDelivery} products={products} density={density}
      holds={holds} marks={marks} now={now} revision={updatedAt}
      replies={customerReplies} hidden={hideAmounts} open={open} menu={openQuick} bill={id => setPanel({kind:"bill",id})}
      contact={id => setPanel({kind:"contact",id})} />}
  </> : <>
    <OrdersSummary sort={filters.sort} openSort={openFilters} openWalletOrders={openWalletOrders} compact={compactSummary}
      offline={offlineSince ? <Txt kind="caption" tone="warning">نسخة محفوظة على الهاتف · آخر تحديث {offlineSince}</Txt> : undefined} />
    {outbox}
  </>, [filters.sort, openFilters, openWalletOrders, compactSummary, offlineSince, outbox, jasmine, journal.failed, convoy, active, visible,
    reader, menu, panel, draft, searching, folded, delivery, products, density, customerReplies, hideAmounts, open, openQuick, holds, marks, now, updatedAt]);
  return (
    <View style={orderStyles.flex}>
      {/* A failed refresh says so with its way out (a phone can also pull; a computer has the toolbar's refresh). */}
      {!!error && <View style={orderStyles.heading}><Banner tone="danger" message={error} action={{ title: "إعادة المحاولة", onPress: retry }} /></View>}
      <View style={[orderStyles.flex, orderStyles.clip]} onLayout={(event) => setFrame(Math.round(event.nativeEvent.layout.height))}>
        {/* Taller than the window by the toolbar's height, so sliding it away hands that room to the list. */}
        <Animated.View style={[frame ? { height: frame + (canTuck ? bar : 0) } : orderStyles.flex, liftStyle]}>
          <View onLayout={(event) => setBar(Math.round(event.nativeEvent.layout.height))} pointerEvents={collapsed ? "none" : "auto"}
            accessibilityElementsHidden={collapsed} importantForAccessibility={collapsed ? "no-hide-descendants" : "auto"}>
            {jasmine ? <Toolbar wallet={openWalletOrders} customers={openCustomers} hidden={hideAmounts} setHidden={setHideAmounts}
              density={density} setDensity={setDensity ?? setManualDensity} active={chips.length}
              refresh={refreshAction} sort={wideToolbar && sortShortcut}
              openFilters={openFilters} query={query} setQuery={setQuery} input={searchInput} focus={searchFocus}
              submit={() => { if (list.length) remember(query); }} more={() => setMenu(true)} /> :
            <OrdersToolbar refresh={refreshAction}
              query={query} setQuery={setQuery} active={chips.length} choosing={!!draft} applied={applied}
              openFilters={openFilters} openCustomers={openCustomers} onFocusChange={searchFocus} inputRef={searchInput}
              onSubmit={() => { if (list.length) remember(query); }} />}
          </View>
          {/* Right after the field in reading order (it floats over the list, so nothing moves on screen). */}
          {showRecent && <View style={[orderStyles.recent, { top: bar }]}>
            <RecentSearches recent={recent} frequent={frequent} clear={forget} maxHeight={Math.max(120, frame - bar - keyboard - space.sm)} rows={height < 500 ? 2 : 3}
              pick={(text) => { setQuery(text); remember(text); searchInput.current?.focus(); }} />
          </View>}
          {(task || ((!jasmine || group === "follow" || group === "replies") && follow.some(r=>r.tasks.length>0)))&&<View>
          <RtlRail fade={color.ivory} contentContainerStyle={orderStyles.filters}>
          <Button title={task?"إلغاء المتابعة":"بحاجة متابعة · "+follow.filter(r=>r.tasks.length).length} variant="ghost" small onPress={()=>setTask(task?undefined:follow.find(r=>r.tasks.length)?.tasks[0])}/>
          {(Object.keys(followLabels) as FollowKey[]).map(k=>{
            const n=follow.filter(r=>r.tasks.includes(k)).length;
            return n||task===k?<StatusPill key={k} title={followLabels[k]} count={n} Icon={Clock3} selected={task===k} onPress={()=>{tick();setTask(task===k?undefined:k);}}/>:null;
          })}</RtlRail></View>}
          {!loading && <ResultsAnnouncer count={list.length} view={`${query.trim()}|${group}|${JSON.stringify(filters)}`} />}
          <View style={orderStyles.rail}>
            {jasmine ? <>
              <RtlRail fade={color.ivory} onContentSizeChange={setRailWidth}
                reveal={group === "all" && railWidth && railFrames.all
                  ? { x: railWidth - railFrames.all.width - 12, width: railFrames.all.width }
                  : railFrames[group]} fadingEdgeLength={24} contentContainerStyle={{ paddingHorizontal:12,gap:10,alignItems:"center" }}>
                {([["all","الكل"],["follow","للمتابعة"],["active","قيد التنفيذ"],["done","المسلّمة"],["enroute","قيد التوصيل"],
                  ["stock","المخزون"],["cancelled","الملغاة"],["returned","المرتجعة"],["shipped","الشحن"],["replies","ردود الزبائن"],
                  ["pinned","المثبّتة"],["due","التذكيرات"]] as const).map(([key,name]) =>
                  groups.some(g => g.key === key) || counts[key] || key === group ?
                    <React.Fragment key={key}>
                      <View onLayout={event => {
                        const {x,width} = event.nativeEvent.layout;
                        setRailFrames(old => old[key]?.x === x && old[key]?.width === width ? old : {...old,[key]:{x,width}});
                      }}><StatusTab travel={railFrames[previousStatus] && railFrames[key] ?
                          railFrames[previousStatus].x-railFrames[key].x+(railFrames[previousStatus].width-railFrames[key].width)/2:0}
                        name={name} title={shownGroups.find(g=>g.key===key)?.title} count={loading ? undefined : counts[key]}
                        attention={key === "follow"} selected={!task && group === key} choose={() => {rememberStatus(group);setTask(undefined);setGroup(key);}} /></View>
                      {key === "all" && chips.length > 0 && jasmineFilters}
                      {key === "all" && filters.sort !== "recent" && (
                        <Chip title={orderSortLabels[filters.sort] + " ×"} active onPress={() => setFilters({...filters,sort:"recent"})} />
                      )}
                    </React.Fragment> : null)}
                {exchanges}
                {!wideToolbar && sortShortcut}
                {!chips.length && jasmineFilters}
              </RtlRail>
            </> : <RtlRail fade={color.ivory} fadingEdgeLength={28} contentContainerStyle={orderStyles.filters}>
              {/* With a filter or a preset, the chosen status stays first (its count is the result), then that slot, then the rest. */}
              {(chips.length || presets.length ? railOrder(shownGroups, group) : shownGroups).map(({ key, title, Icon }, index) => (
                <React.Fragment key={key}>
                  <StatusPill title={title} count={loading ? undefined : counts[key]} Icon={Icon} selected={!task&&key === group} onPress={() => {rememberStatus(group);setTask(undefined);setGroup(key);}} />
                  {index === 0 && <RailFilters chips={chips} removeChip={(chip) => { tick(); setFilters((current) => clearOrderFilter(current, chip as "area" | "dates")); }}
                    clearChips={() => { tick(); setFilters((current) => clearOrderFilter(current, "all")); }} editChip={editFilter}
                    presets={presets} applyPreset={applyPreset} />}
                </React.Fragment>
              ))}
              {exchanges}
            </RtlRail>}
            <ScrollEdge raised={raised} />
          </View>
          <View style={orderStyles.flex}>
            <View key={task||group} style={orderStyles.flex}>
              {/* Keeping the first visible card in place across a new search, filter or sort jumped the list to wherever that
                  card landed (a reversed sort put it at the end): new results start from the top instead. */}
              <FlashList ref={listRef} data={displayed} extraData={holds}
                onEndReached={jasmine ? nextPage : undefined} onEndReachedThreshold={0.8} maintainVisibleContentPosition={{ disabled: true }}
                CellRendererComponent={listCell}
                // The offset inside the content: iOS bounces past either end, and a bounce back from the bottom is not
                // a scroll up that should bring the toolbar back.
                onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
                  paneOffset?.scrolled(contentOffset.y);
                  onListScroll(Math.max(0, Math.min(contentOffset.y, contentSize.height - layoutMeasurement.height)));
                }} scrollEventThrottle={32}
                onContentSizeChange={(_w, height) => setContent(Math.round(height))} onLayout={(event) => {
                  setViewport(Math.round(event.nativeEvent.layout.height));
                  paneOffset?.laidOut(event.nativeEvent.layout.height, (offset) => listRef.current?.scrollToOffset({ offset, animated: false }));
                }} keyExtractor={(order) => order.id} keyboardShouldPersistTaps="handled"
                refreshControl={<RefreshControl refreshing={refreshing} onRefresh={retry} tintColor={color.brand}
                  title={updatedText ? `آخر تحديث ${updatedText}` : undefined} titleColor={color.inkSoft} />}
                contentContainerStyle={{ ...orderStyles.records, paddingTop: inset.top + (jasmine ? 6 : 0), paddingHorizontal: jasmine ? 14 : space.lg, paddingBottom: space.lg + inset.bottom + (canTuck ? bar : 0) }}
                ListHeaderComponent={listHeader}
                ListFooterComponent={jasmine && list.length ? <Label size={12} tone="soft" style={{textAlign:"center",paddingVertical:8}}>
                  {displayed.length < rows.length ? (list.length - rows.length + displayed.length) + " / " + list.length :
                    ordersCount(list.length) + (updatedText ? " · آخر تحديث " + updatedText : "")}
                </Label> : null}
                ListEmptyComponent={list.length ? null : loading ? <OrdersTemplate density={density} />
                  : problem && !orders.length && retryLoad ? <RegionProblem title="تعذّر تحميل الطلبات" message={problem} retry={retryLoad} testID="orders-problem" />
                  // Never «لا توجد طلبات بعد» under a failure: the list is empty because it could not load.
                  : error && !orders.length ? <Empty title="تعذّر تحميل الطلبات" body="تحقّقي من الاتصال ثم أعيدي المحاولة. طلباتك محفوظة في النظام." action={{ title: "إعادة المحاولة", onPress: retry }} />
                  // The Jasmine toolbar lives above the scroll surface. Keep a visible pull target inside the
                  // empty list, with a direct action on touch devices where the desktop refresh is absent.
                  : <Empty icon={jasmine ? <JasmineIcon name="order" size={44} /> : undefined}
                    title={orders.length ? "لا توجد طلبات مطابقة" : "لا توجد طلبات بعد"}
                    body={orders.length ? "غيّري الفلتر أو كلمة البحث." : "عندما ترسلين أول طلب يظهر هنا مع حالته."}
                    action={orders.length && narrowed ? { title: "عرض كل الطلبات", onPress: showAll }
                      : jasmine && !orders.length && !showsWebRefresh() ? { title: "تحديث الطلبات", onPress: retry } : undefined} />}
                renderItem={renderOrder} />
            </View>
            {refreshes > 0 && <RefreshNote key={refreshes} label={`تم التحديث · ${updatedText.split(" · ")[1] ?? updatedText}`} />}
          </View>
        </Animated.View>
      </View>
      {jasmine && menu && <OrdersMenu title="خيارات طلباتي" close={() => setMenu(false)} choices={[
        {name:"تحديث الطلبات",icon:"repeat",note:updatedText,choose:retry},
        {name:"التصفية والترتيب",icon:"sliders",note:orderSortLabels[filters.sort],choose:openFilters},
        {name:"جولة المتابعة",icon:"clock",note:String(counts.follow),choose:() => { setGroup("follow");setTask(undefined); }},
        ...(counts.replies ? [{name:"ردود الزبائن",icon:"chat" as const,note:String(counts.replies),choose:() => {setGroup("replies");setTask(undefined);}}] : []),
        ...(counts.pinned ? [{name:"الطلبات المثبّتة",icon:"pin" as const,choose:() => {setGroup("pinned");setTask(undefined);}}] : []),
        ...(counts.due ? [{name:"تذكيرات المتابعة",icon:"calendar" as const,choose:() => {setGroup("due");setTask(undefined);}}] : []),
        {name:"عرض كل الطلبات",icon:"list",choose:() => {showAll();setFilters(defaultOrderFilters);}},
      ]} />}
      {jasmine && panel && targetOrder && (panel.kind === "bill"
        ? <InvoiceSheet order={targetOrder} offline={offline} products={products} shipping={shipping?.get(panel.id)}
            hideAmounts={hideAmounts} close={() => setPanel(undefined)} />
        : <OrderActions key={panel.kind + panel.id} order={targetOrder} shipping={shipping?.get(panel.id)} kind={panel.kind}
            open={() => open(panel.id)} show={setPanel} hidden={hideAmounts} repeat={offline ? undefined : repeatOrder}
            journal={journal} close={() => setPanel(undefined)} />)}
      {draft && <Sheet title="تصفية وترتيب الطلبات" closeRef={filterSheet} onClose={() => { setDraft(undefined); setFocus(undefined); }}
        footer={<Button testID="orders-apply-filters" title={apply.title} disabled={apply.disabled} onPress={() => { if (applyFilters()) filterSheet.current?.(); }} />}>
        <Txt kind="heading">الترتيب</Txt>
        <View style={orderStyles.options}>
          {(Object.entries(orderSortLabels) as [OrderSort, string][]).filter(([key]) => !jasmine || !hideAmounts || !key.startsWith("amount")).map(([sort, title]) =>
            <Chip key={sort} title={title} active={draft.sort === sort} onPress={() => setDraft({ ...draft, sort })} />)}
        </View>
        <FocusSection active={focus === "area"}>
          <SearchSelect label="منطقة التوصيل" options={[{ id: "", name: "كل المناطق" }, ...regions.map(([id, name]) => ({ id, name }))]} value={draft.area} onChange={(area) => setDraft({ ...draft, area })} />
          {!regions.length && <Txt kind="small" tone="soft">تتوفر تصفية المنطقة بعد تحميل سجل يحتوي على مناطق الطلبات.</Txt>}
        </FocusSection>
        <FocusSection active={focus === "dates"}>
        <Txt kind="small" tone="soft">تاريخ حالة الطلب بتوقيت دمشق. للطلب الجاري يُستخدم تاريخ إنشائه.</Txt>
        <View style={orderStyles.options}>
          <Chip title="اليوم" active={draft.from === recentDays(1).from && draft.until === recentDays(1).until} onPress={() => setDraft({ ...draft, ...recentDays(1) })} />
          <Chip title="آخر 7 أيام" active={draft.from === recentDays(7).from && draft.until === recentDays(7).until} onPress={() => setDraft({ ...draft, ...recentDays(7) })} />
          {jasmine && <Chip title="30 يوماً" active={draft.from === recentDays(30).from && draft.until === recentDays(30).until} onPress={() => setDraft({...draft,...recentDays(30)})} />}
          <Chip title="كل التواريخ" active={!draft.from && !draft.until} onPress={() => setDraft({ ...draft, from: "", until: "" })} />
        </View>
        <DateField label="من تاريخ" value={draft.from} onChange={(from) => { setDraft({ ...draft, from }); setFilterError(""); }} />
        <DateField label="حتى تاريخ" value={draft.until} onChange={(until) => { setDraft({ ...draft, until }); setFilterError(""); }} />
        {!!rangeProblem && <Banner tone="danger" message={rangeProblem} />}
        </FocusSection>
        {!!filterError && <Banner tone="danger" message={filterError} />}
        {jasmine && journal.ready && <>
          <Button title="حفظ هذا الفرز والتصفية" disabled={!!rangeProblem} variant="secondary" onPress={() => journal.saveFilters(draft)} />
          {journal.filters && <Button title="استخدام اختياري المحفوظ" variant="ghost" onPress={() => {setDraft(journal.filters);setFilterError("");}} />}
        </>}
        <Button title="إعادة ضبط التصفية" variant="ghost" onPress={() => { setDraft({ ...defaultOrderFilters }); setFilterError(""); }} />
      </Sheet>}
    </View>
  );
}

/** The chosen status first, the others in their usual order. */
function railOrder<T extends { key: string }>(shown: T[], group: string) {
  const chosen = shown.find(({ key }) => key === group);
  return chosen ? [chosen, ...shown.filter((item) => item !== chosen)] : shown;
}

/** The orders of one status group (or those waiting for stock). */
function inGroup(orders: Order[], group: string, holds: Record<string, OrderHold>) {
  if (group === "stock") return orders.filter((order) => holds[order.id]);
  const selected = groups.find(({ key }) => key === group) ?? groups[0];
  return orders.filter((order) => selected.matches(order.status));
}

const useOrderStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  destination: { flex: 1, textAlign: "left" },
  options: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  row: { ...rtlRow, justifyContent: "space-between", gap: space.sm },
  record: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.lg, ...continuous,
    padding: space.md, gap: space.sm, marginBottom: space.sm },
  pressed: { opacity: 0.74 },
  bold: { fontFamily: font.bold },
  date: { ...rtlRow, gap: space.xs },
  summary: { ...rtlRow, borderRadius: corners.md, ...continuous, gap: space.sm, padding: space.sm },
  header: { ...rtlRow, flexWrap: "wrap", rowGap: space.xs, justifyContent: "space-between", columnGap: space.sm },
  title: { flexShrink: 1 },
  contact: { flex: 1 },
  points: { minWidth: 44 },
  heading: { paddingHorizontal: space.lg, paddingBottom: space.xs },
  rtlScroll: { direction: "rtl" },
  filters: { paddingHorizontal: space.lg, paddingBottom: 6, gap: space.xs },
  records: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  clip: { overflow: "hidden" },
  rail: { zIndex: 1 },
  recent: { position: "absolute", left: 0, right: 0, zIndex: 20 },
  line: { borderBottomWidth: 1, borderColor: color.line, paddingBottom: space.sm, gap: space.xs },
}));

/** Two stages shaped like the real rows (a dot in the rail, a label and a date), so the card keeps its height and
 *  layout while the stages load, instead of a lone «جارٍ التحميل…» line that the rows then push down. */
function TimelineSkeleton() {
  return (
    <View accessible accessibilityLabel="جارٍ تحميل مراحل الطلب" accessibilityState={{ busy: true }} style={{ gap: space.md }}>
      {[0, 1].map((row) => (
        <View key={row} style={{ flexDirection: "row-reverse", gap: space.md, alignItems: "flex-start" }}>
          <View style={{ alignItems: "center", width: 14, paddingTop: 8 }}>
            <SkeletonBlock width={10} height={10} radius={5} />
          </View>
          <View style={{ flex: 1, gap: space.xs, alignItems: "flex-end" }}>
            <SkeletonBlock width="48%" height={14} />
            <SkeletonBlock width="30%" height={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Timeline({ order, shipping }: { order: Order; shipping?: ShippingOrder }) {
  const color = usePalette();
  const [events, setEvents] = useState<OrderEvent[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  // Reloaded whenever the order's status or contents change (after a refresh, a notification or her own edit).
  const content = `${order.status}:${order.total}:${order.customer_name}:${order.customer_phone}:${order.customer_address}:${order.customer_note ?? ""}:${order.payment?.method ?? ""}:${order.payment?.status ?? ""}:${order.returns?.length ?? 0}`;
  useEffect(() => {
    let active = true;
    service.orderEvents(order.id).then((e) => active && (setEvents(e), setFailed(false))).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [order.id, content, retry]);
  return (
    <Card>
      <Txt kind="heading">مراحل الطلب</Txt>
      {failed && <Banner tone="warning" message={events ? "تعذّر تحديث المراحل. تظهر آخر نسخة محمّلة." : "تعذّر تحميل مراحل الطلب."}
        action={{ title: "إعادة تحميل المراحل", onPress: () => { setFailed(false); setRetry((attempt) => attempt + 1); } }} />}
      {!events && !failed && <TimelineSkeleton />}
      {events?.length === 0 && <Txt tone="soft" kind="small">لا توجد مراحل مسجلة لهذا الطلب حتى الآن.</Txt>}
      {(expanded ? events : events?.slice(-2))?.map((e, index) => {
        const n = expanded ? index : Math.max(0, (events?.length ?? 0) - 2) + index;
        return (
        <Landing key={`${e.at}-${n}`}
          ms={240} play={n === (events?.length ?? 0) - 1}
          style={{ flexDirection: "row-reverse", gap: space.md, alignItems: "flex-start" }}>
          <View style={{ alignItems: "center", width: 14, paddingTop: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: e.kind === "partial_return" ? color.warning : e.status === "delivered" ? color.success :
              e.status === "cancelled" || (e.status === "returned" && !shipping?.returned_unclaimed) ? color.danger
              : n === (events?.length ?? 0) - 1 ? color.brand : color.lineStrong }} />
            {n < (events?.length ?? 0) - 1 && <View style={{ width: 2, height: 30, backgroundColor: color.line }} />}
          </View>
          <View style={{ flex: 1 }}>
            <Txt style={{ fontFamily: n === (events?.length ?? 0) - 1 ? "ArabicBold" : "Arabic" }}>
              {e.kind === "created" ? "أُرسل الطلب" : e.kind === "price" ? "تعديل سعر معتمد" : e.kind === "admin_cancel" ? "ألغته الإدارة"
                : e.kind === "edit" ? "عدّلتِ الطلب" : e.kind === "marketer_cancel" ? "ألغيتِ الطلب"
                : e.kind === "payment" ? "تم الدفع بشام كاش" : e.kind === "payment_method" ? "تغيّرت طريقة الدفع"
                : e.kind === "partial_return" ? "مرتجع جزئي · بقي الطلب مسلّماً"
                : (shipping && shippingEventLabel(e.status, shipping)) || orderStatusLabel(e.status)}
            </Txt>
            {e.kind === "payment_method" && !!e.note && <Txt kind="small" tone="soft">{e.note}</Txt>}
            <Txt kind="caption" tone="faint">{formatDate(e.at)}</Txt>
          </View>
        </Landing>
      ); })}
      {shipping?.reassigned && <ShippingOutcome shipping={shipping} />}
      {(events?.length ?? 0) > 2 && <Button title={expanded ? "اختصار المراحل" : `عرض كل المراحل (${events!.length})`} variant="ghost" small onPress={() => setExpanded(!expanded)} />}
    </Card>
  );
}

export function OrderDetail({ order: o, catalog, hideAmounts, onRefresh, busy, actionCards, manage, shipping, offline = false, revision = 0 }: {
  order: Order;
  catalog?: Catalog;
  /** Set when this is a shipping order: adds the shipping block and the calm outcome. */
  shipping?: ShippingOrder; offline?: boolean; hideAmounts: boolean; onRefresh: () => void; busy: boolean; actionCards?: React.ReactNode;
  /** The orders lane (Shell `lanes.ordersAt`): an unchanged order keeps its object across syncs, so the follow-up and the
   *  revisions re-read on this, not on the order's identity. */
  revision?: number;
  /** Edit or cancel before delivery starts (rendered only while the order still allows it). */
  manage?: React.ReactNode;
}) {
  const orderStyles = useOrderStyles();
  const jasmine = useJasmine();
  const products = useMemo(() => orderProducts(jasmine ? catalog?.products : undefined),[jasmine,catalog?.products]);
  const [billing,setBilling] = useState(false);
  const moment = latestOrderMoment(o);
  const followup = useOrderFollowup(o, revision);
  const hold = useHeldOrders()[o.id];
  const { info: serviceOrder, refresh: refreshService } = useServiceOrder(o.id,!offline && !shipping);
  return (
    <ScrollView contentContainerStyle={{ padding: space.md, gap: space.md }}>
      {jasmine && <>
        <OrderCover order={o} shipping={shipping} progress />
        <Card>
          <Txt kind="heading">المنتجات والعنوان</Txt>
          <OrderLines order={o} products={products} shipping={shipping} selectable />
          {!isShippingOutcome(shipping) && <Button title="الفاتورة والربح" variant="secondary" onPress={() => setBilling(true)} />}
        </Card>
      </>}
      <Card>
        {/* A long shipping stage at a large text size drops under the title instead of running off the card. */}
        {!jasmine && <View style={orderStyles.header}>
          <Txt kind="title" selectable style={orderStyles.title}>طلب {o.order_no}</Txt>
          {shipping ? <ShippingBadge shipping={shipping} /> : <StatusBadge status={o.status} attempt={o.attempt_result} />}
        </View>}
        <DuplicateMark variant="notice" orders={duplicateNumbers(o)} testID="order-duplicates"
          hint="رقم الزبون نفسه والمنتجات نفسها في طلب آخر لم يُسلَّم بعد. تواصلي مع الزبون أو الإدارة لإلغاء الطلب الزائد." />
        <TrustedMark variant="notice" trusted={isTrustedCustomer(o)} testID="order-trusted" />
        <PaymentTags payment={o.payment} closed={["delivered", "cancelled", "returned"].includes(o.status)} />
        {actionCards}
        {!!o.assignment_reason && o.status === "new" && <Banner tone="warning" message={o.assignment_reason} />}
        <Row label={moment.label} value={moment.date ? formatDate(moment.date) : "غير متاح"} tone="soft" />
        {moment.date !== o.created_at && <Row label="إنشاء الطلب" value={formatDate(o.created_at)} tone="soft" />}
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
          <View style={[orderStyles.contact, { flexDirection: "row-reverse", flexWrap: "wrap", columnGap: space.xs, minWidth: 0 }]}>
            <Txt selectable>{o.customer_name}</Txt>
            <SyrianMobileText value={o.customer_phone} testID="order-customer-phone" />
          </View>
          <ContactButtons name={o.customer_name} phone={o.customer_phone} orderNo={o.order_no} />
        </View>
        {(o.area || o.province) && <Row label="المنطقة" value={[o.province, o.area].filter(Boolean).join(" · ")} tone="soft" />}
        <Txt tone="soft" selectable>{o.customer_address}</Txt>
        {!!o.customer_note && <Row label="ملاحظة الطلب" value={o.customer_note} tone="soft" selectable stacked={o.customer_note.length > 24} />}
        {followup.value && <OrderFollowupView followup={followup.value} />}
        {followup.failed && <Banner tone="warning" message="تعذّر تحميل موعد التوصيل."
          action={{ title: "إعادة تحميل الموعد", onPress: followup.retry }} />}
      </Card>
      <OrderServiceStatus onRefresh={() => { refreshService(); onRefresh(); }} hideAmounts={hideAmounts} info={serviceOrder}/>
      {shipping && <ShippingBlock order={o} shipping={shipping} offline={offline} />}
      {hold && ["new", "assigned"].includes(o.status) && <OrderHoldCard hold={hold} />}
      <OrderReturnsCard order={o} hideAmounts={hideAmounts} />
      {o.payment?.method === "shamcash_prepaid" && <PrepaidCodeCard orderId={o.id} hideAmounts={hideAmounts} refreshKey={`${o.status}:${o.payment.status}`} />}
      {manage}
      <Timeline order={o} shipping={shipping} />
      <OrderRevisionsView order={o} hideAmounts={hideAmounts} revision={revision} shipping={!!shipping} />
      <InvoiceRows order={o} serviceOrder={serviceOrder} hideAmounts={hideAmounts} shipping={shipping} products={jasmine ? products : undefined} />
      {billing && jasmine && <Sheet expanded title="الفاتورة والربح" onClose={() => setBilling(false)}>
        <OrderCover order={o} shipping={shipping} />
        <InvoiceRows order={o} serviceOrder={serviceOrder} hideAmounts={hideAmounts} shipping={shipping} products={products} />
      </Sheet>}
      <Button variant="ghost" title="تحديث الحالة" loading={busy} onPress={onRefresh} />
    </ScrollView>
  );
}

/** An order line sold on a time-limited discount: the offer's tag by its title, and the customer's unit price with the
 *  regular one struck (as sold; null on a line without an offer, and on an older server). */
function OfferLineRow({ offer: raw, unit, hidden }: { offer: unknown; unit: number; hidden: boolean }) {
  const color = usePalette();
  const offer = readLineOffer(raw);
  // The paid pieces of a bundle, or the product that brings a gift (phase 5).
  const free = offer ? undefined : readFreeLineOffer(raw);
  // The half-price piece and a bundle's line (8 December 2026).
  const deal = offer || free ? undefined : dealLineTag(raw);
  if (!offer && !free && !deal) return null;
  const base = (offer ?? free)?.regular_unit_price ?? dealLineRegular(raw);
  const regular = base != null && base > unit ? formatAmount(base) : undefined;
  return (
    <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.xs }}
      testID={offer ? "order-offer-line" : free ? `order-${free.role}-line` : "order-deal-line"}>
      {offer ? <OfferLineTag offer={offer} /> : free ? <FreeLineTag offer={free} /> : <DealLineTag offer={raw} />}
      {hidden ? <Txt kind="small" tone="soft">سعر القطعة ••••</Txt>
        : <OfferPrice size="compact" label="سعر القطعة للزبون" color={color.inkSoft} amount={formatMoney(unit)} regular={regular} />}
    </View>
  );
}

type InvoiceProps = {
  order: Order; shipping?: ShippingOrder; hideAmounts: boolean; products?: OrderProducts;
};

function InvoiceSheet({ order, shipping, hideAmounts, products, close, offline }: InvoiceProps & {close: () => void; offline: boolean}) {
  const { info } = useServiceOrder(order.id,!offline && !shipping);
  return <Sheet title="الفاتورة والربح" expanded onClose={close}>
    <OrderCover order={order} shipping={shipping} />
    <InvoiceRows order={order} hideAmounts={hideAmounts} products={products} shipping={shipping} serviceOrder={info} />
  </Sheet>;
}

// The same invoice rows serve both the direct action and the complete order detail.
// A customer copy is built from an explicit allowlist rather than sharing the seller view.
function InvoiceRows({order:o, shipping, products, hideAmounts, serviceOrder}: InvoiceProps & {serviceOrder: ReturnType<typeof useServiceOrder>["info"]}) {
  const orderStyles = useOrderStyles();
  const [preview,setPreview] = useState(false);
  const [result,setResult] = useState<string | null>(null);
  const pr = orderProfit(o);
  const back = orderReturns(o);
  const points = deliveredPoints(o);
  const rate = profitRate(o);
  const outcome = isShippingOutcome(shipping);
  const reversed = !outcome && (o.status === "cancelled" || o.status === "returned");
  const hide = (n: number) => (hideAmounts ? "••••" : formatMoney(n));
  const receipt = products && !outcome ? customerReceipt(o, hideAmounts,serviceOrder?.fee,serviceOrder?.total) : "";
  if (products && outcome && shipping) return <ShippingOutcome shipping={shipping} />;
  return <>
      <Card>
        <Txt kind="heading">البنود</Txt>
        {o.items.map((i, n) => {
          // A free piece (phase 5): its value 0, the «هدية» tag, what brought it, and no price or profit rows.
          const free = readFreeLineOffer(i.offer);
          const gift = free?.role === "free";
          return (
          <View key={n} style={orderStyles.line} testID={gift ? "order-free-line" : undefined}>
            <View style={orderStyles.row}>
              {products && <OrderImage item={i} products={products} size={42} />}
              <View style={orderStyles.flex}><Row label={`${i.name} × ${i.qty}`} value={hide(gift ? 0 : i.unit_price * i.qty)} strong tone={gift ? "brand" : undefined} /></View>
            </View>
            {gift && free ? <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", alignItems: "center", gap: space.xs }}>
              <FreeLineTag offer={free} />
              <Txt kind="caption" tone="soft">{freeLineNote(free, o.items.find((x) => x.product_id === free.for_product && readFreeLineOffer(x.offer)?.role !== "free")?.name)}</Txt>
            </View> : <OfferLineRow offer={i.offer} unit={i.unit_price} hidden={hideAmounts} />}
            {!readLineOffer(i.offer) && !free && !dealLineTag(i.offer) && <Row label="سعر القطعة للزبون" value={hide(i.unit_price)} tone="soft" />}
            {!gift && <Row label="ربح القطعة المسجّل" value={hide(i.profit)} tone="soft" />}
            {free?.role === "paid" && <Txt kind="caption" tone="soft">قطع عرض {free.title} المدفوعة: بيع عادي بربحك ونقاطها.</Txt>}
            {Number(i.returned_qty ?? 0) > 0 && <Row label="عاد منه" value={`${i.returned_qty} من ${i.qty} · ${hide(i.unit_price * Number(i.returned_qty))}`} tone="danger" />}
            {o.status === "delivered" && i.points_per_unit != null && <Row label="نقاط هذا البند" value={String(i.points_per_unit * (i.qty - Number(i.returned_qty ?? 0)))} tone="success" />}
          </View>
          );
        })}
        {o.items_total != null && <Row label="قيمة المنتجات" value={hide(o.items_total)} /> }
        {!!back?.value && <Row label="قيمة القطع المعادة للزبون" value={hideAmounts ? "••••" : minus(formatMoney(back.value))} tone="danger" />}
        {!!back?.value && o.items_total != null && <Row label="صافي المنتجات بعد المرتجع" value={hide(o.items_total - back.value)} />}
        {/* A shipping order: the company carries it; with cash it collects the total, its collection fee included. */}
        <Row label={shipping ? "أجرة الشحن" : "أجرة التوصيل"} value={hide(serviceOrder?.fee ?? o.delivery_fee)} tone="soft" />
        <PaymentRows payment={o.payment} hide={hide} />
        {/* The basket tier the order took (stage C2): the company bears it; the total below is net. */}
        <OrderOfferRows source={o} money={hide} testID="order-offer-rows" />
        <Row valueTestID="motion-amount-total" label={totalLabel(o.payment?.method, !!shipping || o.payment?.fulfillment === "shipping", o.payment?.status === "paid")} value={hide(serviceOrder?.total ?? o.total)} strong tone="brand" />
      </Card>
      {outcome ? <Card><Txt kind="heading">نتيجة الطلب</Txt><Txt tone="soft">{shippingOutcomeText(shipping)}</Txt></Card> : <Card>
        <Txt kind="heading">ربحك من الطلب</Txt>
        <Row label={reversed ? "الربح المستحق" : o.status === "delivered" ? "ربح التسليم" : "الربح المتوقع"}
          value={hide(reversed ? 0 : serviceOrder?.payer==="profit" && serviceOrder.applied ? serviceOrder.profit : deliveredProfit(o))} tone={reversed ? "danger" : "success"} strong />
        {!reversed && <ReturnedProfit order={o} hideAmounts={hideAmounts} />}
        {rate != null && !reversed && <Row label="نسبة الربح من قيمة المنتجات" value={hideAmounts ? "••••" : `${rate}%`} tone="soft" />}
        {points != null && <Row label="النقاط المحصّلة بعد التسليم" value={String(points)} tone="success" /> }
        {o.status === "returned" && o.delivered_at && <Txt kind="caption" tone="soft">عُكست نقاط التسليم عند الإرجاع.</Txt>}
        {o.status === "delivered" && !!back?.points && <Txt kind="caption" tone="soft">عُكست {pointWord(back.points)} للقطع المرتجعة، وبقيت نقاط ما احتفظ به الزبون.</Txt>}
        {o.status !== "delivered" && !reversed && <Txt kind="caption" tone="soft">تُحتسب النقاط عند التسليم.</Txt>}
        {(o.adjustments ?? []).map((a, n) => <Banner key={n} tone="gold" message={`خُصم ${hide(a.amount)} من ربحك. السبب ${a.reason}`} />)}
        {!!o.adjustments?.length && <Row label="الربح قبل الخصم" value={hide(pr.before)} tone="soft" />}

      </Card>}
    {!!receipt && <Card>
      <Button title={preview ? "إخفاء نسخة الزبونة" : "معاينة فاتورة الزبونة"} variant="secondary" onPress={() => setPreview(!preview)} />
      {preview && <>
        <Txt selectable>{receipt}</Txt>
        <Button title="مشاركة فاتورة الزبونة" onPress={() => {
          void shareText(receipt,"NatureCare").then(value => setResult(textShareNotice(value))).catch(() => setResult("تعذّرت المشاركة، أعيدي المحاولة."));
        }} />
        {!!result && <Txt kind="small" accessibilityLiveRegion="polite">{result}</Txt>}
      </>}
    </Card>}
  </>;
}
