import { StockCount } from "./StockScreen";
import { Band, LineTab, SaleIntro, Tool } from "./FieldKit";
import { WorkSections } from "./WorkSections";
import { useOrderReplies } from "@naturecare/ui/src/useOrderConfirmation";
import { suggestion, repeatCart, previewCart, refreshCart } from "../domain/salePreset";
import { liveBus, watchReading, useLiveExpress } from "../services/liveBus";
import { Express } from "./Express";
import { pickupAttempt } from "../domain/pickupReceipt";
import { rememberPickup } from "../services/pickupAttempts";
import { useAnimatedValue } from "./animation";
import { ResultIcon, Pull, Stagger, TabIcon, UpdateBanner, type Refresh } from "./motion";

import { router, usePathname } from "expo-router";
import React, {
  useEffect,
  useEffectEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import {

  AppState,
  Animated,
  BackHandler,
  FlatList,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Dimensions,
  Keyboard,
  useWindowDimensions,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { BlurTargetView } from "expo-blur";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as Haptics from "expo-haptics";
import * as Updates from "expo-updates";
import * as SplashScreen from "expo-splash-screen";
import { useFonts } from "expo-font";
import {
  Text,
  Button,
  Card,
  Icon,
  Empty,
  Sheet,
  Motion,
  UiContext,
  BackBar,
  FlexSwitch,
  SegmentTabs,

  TabLabel,
  useTheme,
  useSystemReducedMotion,
  themes,
  type Anchor,
  type ScreenMotionKind,
} from "./primitives";
import { Login } from "./Login";
import { activeTab, backTarget, barTabs, hiddenDestinations, openedFrom, parseTabs, tabCatalog } from "../domain/navigation";
import { FinanceCenter, LedgerScreen as CustodyLedger, StatementScreen } from "./Finance";
import { RoundCloseScreen, roundLeft, useRoundClosed } from "./RoundClose";
import { FollowupPreferences } from "./FollowupPrefs";
import { AnimatedLogo, CaptainBoot } from "./AnimatedLogo";
import { KitBridge } from "./KitBridge";
import { BiometricGate } from "./BiometricGate";
import { CaptainTelecom } from "./CaptainTelecom";
import { biometric } from "../services/biometric";
import { LayoutOptions } from "./OrderLayout";
import { OrderCard } from "./OrderCard";
import { BasketBubble } from "./BasketBubble";
import { AreaOrderSheet } from "./AreaOrderSheet";
import { ArrangeHint, ArrangePanel, HoldToArrange, LensSheet, PlanSheet, type ArrangeItem } from "./OrderLens";
import {
  applyLens, isDefaultLens, lensKeyOf, lensLabels, orderBy, parseIdList, parseLenses, parseManual, planBadge, serializeLenses, serializeManual,
  sortChoices, type Lens,
} from "../domain/lens";
import { OrderDetails, PriceForm, StatusForm, Confirm, type AttemptExtra } from "./forms";
import {
  AccountScreen,
  StockScreen,
  LedgerScreen,
} from "./screens";
import { PreferencesScreen } from "./Preferences";
import { AnimatedLogo as KitLogo, StateGlyph, ChangeRow, basketChosen, basketGift, changesCount, PrefAction, PrefDraftFooter, PrefGroup, PrefRow, RefreshStrip, readBasket, readBasketTiers, readOrderTiers, type BasketTier, type OrderTier } from "@naturecare/ui";
import { BrandImage, useBrandSource } from "../services/branding";
import { NotificationsPanel, notificationUnread } from "./Notifications";
import { StockInvoices } from "./StockInvoices";
import { StockTransfers } from "./StockTransfers";
import { PeerTransfers } from "./PeerTransfers";
import { Dashboard } from "./Dashboard";
import { Basket } from "./Basket";
import { DeliveryConfirm } from "./DeliveryConfirm";
import { ShippingSheet } from "./ShippingSheet";
import { shippingCall } from "./shippingActions";
import { ShippingSection, shippingUrgent, useShippingCompanies, useShippingDue, type ShippingListMemory } from "./ShippingSection";
import { ModeStage, ShippingSwitcher } from "./ShippingSwitcher";
import { ShippingReassign } from "./ShippingReassign";
import { ShippingSettings } from "./ShippingSettings";
import { isResting } from "./shippingBadgeCore";
import { matchesRouteSearch } from "../domain/route-assistant";
import { AtDoor, CallReturn } from "./FieldStop";
import { planDraftKey } from "../domain/plan-draft";
import { pausedOrder, canReviewCall, deliveryChanged, phoneTarget } from "../domain/field-stop";
import { isShipping } from "../domain/shipping";
import { opTitles } from "../domain/shipping-flow";
import { findReassignableOrders, markReminded, remindedToday } from "../domain/shipping-match";
import { ApkUpdate } from "./ApkUpdate";
import { PreviewTools } from "./PreviewTools";
import { HandoffForm, IncomingHandoffs } from "./Handoff";
import { EditItemsForm } from "./EditItems";
import { StockHoldPanel } from "./StockHold";
import { SupplyScreen } from "./Supply";
import { holdsByOrder, type StockHold } from "../domain/supply";
import { ExchangeTasks } from "./ExchangeTasks";
import { clearedOrders, pickupCount, pickupList, waitByOrder } from "../domain/wait-supply";
import { PickupListView, WaitFollowEntry, WaitPanel } from "./WaitSupply";
import {ClubRewards} from "./ClubRewards";
import { InvestDepositsScreen } from "./InvestDeposits";
import { PaymentRequestsScreen } from "./PaymentRequests";
import { AffectingOrders, IncentivesScreen, type IncentiveAction } from "./Incentives";
import { IncentiveCelebrationWindow, SavedOrderWindow, useIncentiveCelebration } from "./IncentiveCelebration";
import { calmMoment, type OrdersGroup } from "../domain/incentives";
import { deviceId } from "../services/deviceReport";
import { ShippingSettlementScreen } from "./ShippingSettlement";
import { depositEntry } from "../domain/invest-deposits";
import { WithdrawalsScreen } from "./Withdrawals";
import { DeliveryReceipt } from "./Receipt";
import { SaleGallery, CartButton, CartForm, Flight, PrivateSection, PrivateProfits, PlusTab, type Rect } from "./PrivateSale";
import { isPrivate, privateOpen, cartTotals, cartPayload, type CartLine } from "../domain/operations";
import { privateQtyMax } from "../domain/offers";
import { randomUUID } from "expo-crypto";
import { useRoundUpdates } from "../services/useRoundUpdates";
import { useCaptain } from "../services/useCaptain";
import { LaunchIntro } from "../../../../packages/naturecare-ui/intro/Launch";
import { api, client as introClient, ConflictError } from "../services/api";
import { CallReminderSheet, DecisionSheet, OutcomeSheet, PostponeSheet, RevisionSheet, WhatsAppSheet } from "./OpsSheets";
import { ManagedPaymentSheet } from "./ManagedPaymentSheet";
import { PaymentConfirmSheet, PaymentMethodSheet } from "./PaymentSheets";
import type { PaymentResult } from "../services/api";
import { damascusDay, followupsByOrder, groupByArea, unseen, isDue, isPostponedAway, type Decision, type Followup, type Operations } from "../domain/operations34";
import { messageFor } from "../domain/whatsapp";
import { FlashFrame } from "./motion";
import { orderLink } from "../domain/orderNotice";
import { useExchangeNotice } from "../services/useExchangeNotice";
import type { ExchangeNotice } from "../domain/exchangeNotice";
import { push } from "../services/push";
import { ring } from "../services/ring";
import { RingLayer, useRingOffer } from "./RingLayer";
import { RingScreen } from "./RingScreen";
import { appVersion } from "../services/updates";
import { useUpdates } from "../services/useUpdates";
import { config } from "../services/config";
import {
  filterOrders,
  money,
  followupStatuses,
  type OrderFilter,
  openStatuses,
  orderActionAllowed,
  statusFilters,
  statuses,
  statusLook,
  subscriptionTitle,
  adminPayment,
  canOpenPayment,
  awaitingPayment,
  cashDue,
  cardTime,
} from "../domain/model";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { pickingRows, pickingCount, markPrepared } from "../domain/picking";
import type { CatalogProduct, Order, Snapshot, Status } from "../domain/types";
type Diagnostic = { error: string } | { permission: string; configured: boolean; bound: boolean; preview: boolean };
const permissionText = (p: string) =>
  p === "granted" ? "مسموح" : p === "denied" ? "مرفوض: اسمح بها من إعدادات الجهاز" : p === "undetermined" ? "لم يُطلب بعد" : p;
/** The header's way back, named after where it leads. */
const backLabelTo = (screen: string) =>
  ({ settings: "رجوع إلى الأمان والتحديثات", diagnostics: "رجوع إلى فحص الاتصال", hub: "رجوع إلى الأقسام", account: "رجوع إلى حسابي", orders: "رجوع إلى الطلبات", round: "رجوع إلى كشف الجولة" } as Record<string, string>)[screen] || "رجوع إلى اليوم";
type Screen =
  | "telecom"
  | "finance-log"
  | "statement"
  | "round"
  | "hub"
  | "home"
  | "orders"
  | "account"
  | "more"
  | "stock"
  | "stock-invoices"
  | "stock-transfers"
  | "peer-transfers"
  | "ledger"
  | "settings"
  | "preferences"
  | "diagnostics"
  | "ring"
  | "updates"
  | "sale"
  | "withdrawals"
  | "profits"
  | "exchanges"
  | "club-rewards"
  | "invest-deposits"
  | "payment-requests"
  | "incentives"
  | "incentive-orders"
  | "shipping-accounts"
  | "supply";
type Overlay =
  | { kind: "door" | "call-result"; order: Order; priceMode?: undefined; fromDetails?:boolean }
  | { kind: "profile" }
  | { kind: "my-sales" }
  | {
      kind: "details" | "status" | "price";
      order: Order;
      priceMode?: "request" | "direct";
      /** The status sheet opened on «ملغى» from a card, waiting for the reason. */
      initial?: Status;
    }
  | { kind: "notifications"; anchor?: Anchor }
  | { kind: "basket" }
  | { kind: "handoff" | "edit"; order: Order; priceMode?: undefined; to?: string }
  // «بانتظار التوفّر»: the routes of one order, and «قائمة الاستلام» of all of them.
  | { kind: "wait"; order: Order; priceMode?: undefined }
  | { kind: "pickup" }
  | { kind: "cart" }
  | { kind: "receipt"; order: Order; priceMode?: undefined }
  // `hold` is the one the sheet opened with: a background refresh that clears it mid-check does not swap the sheet away.
  | { kind: "hold"; order: Order; priceMode?: undefined; hold?: StockHold }
  | { kind: "call" | "postpone" | "outcome" | "decision" | "whatsapp" | "revision"; order: Order; priceMode?: undefined; conflict?: boolean }
  // 3.7: the captain's private note and planned time, when a delivery starts or later from the card.
  | { kind: "plan"; order: Order; start: boolean; priceMode?: undefined }
  // Shipping orders: hand-over to the company, its stages, delivery, and the returned parcel.
  | { kind: "shipping"; order: Order; priceMode?: undefined }
  // «استبدال المستلم»: give an uncollected parcel to a new confirmed order (or the reverse).
  | { kind: "reassign"; order: Order; priceMode?: undefined }
  // Sham Cash (20261202150000): confirm a prepaid payment (also when a delivery waits for it), or change the method.
  | { kind: "payment"; order: Order; forDelivery?: boolean; priceMode?: undefined }
  | { kind: "payment-method"; order: Order; priceMode?: undefined };
const opsKinds = ["call", "postpone", "outcome", "decision", "whatsapp", "revision"];
interface Confirmation {
  title: string;
  message: string;
  label: string;
  danger?: boolean;
  delivery?: Order;
  work: () => Promise<void> | void;
}
const primaryFilters: OrderFilter[] = ["assigned", "in_delivery", "followup", "delivered"];
const filters: { key: OrderFilter; label: string }[] = [
  ...statusFilters
    .slice(0, 2)
    .map((key) => ({ key, label: statuses[key].label })),
  { key: "followup", label: "للمتابعة" },
  { key: "postponed", label: "المؤجلة" },
  ...statusFilters.slice(2).map((key) => ({ key, label: statuses[key].label })),
];
let flightNumber=0;
function nextFlightKey(){return ++flightNumber;}
function AppContent() {
  const model = useCaptain(),
    data = model.snapshot,
    prefs = model.prefs,
    insets = useSafeAreaInsets(),
    root = useRef<React.ElementRef<typeof View> | null>(null),
    blurTarget = useRef<React.ElementRef<typeof View> | null>(null),
    bell = useRef<React.ElementRef<typeof View> | null>(null),
    list = useRef<FlatList<Order>>(null);
  const { colors, s } = themes[prefs.theme];
  const { width, fontScale } = useWindowDimensions();
  const systemReducedMotion = useSystemReducedMotion();
  const motion = prefs.motion === "full" && !systemReducedMotion;
  const updates = useUpdates(
    Boolean(data && !model.readonly && !model.gate && !model.stopped),
    prefs.autoDownload,
  );
  const { release } = updates;
  const path = usePathname();
  const route = path.slice(1);
  const screen: Screen = route === "more" ? "account" : (
    [
      "orders",
      "account",
      "more",
      "stock",
      "stock-invoices",
      "stock-transfers",
      "peer-transfers",
      "ledger",
      "settings",
      "preferences",
      "diagnostics",
      "ring",
      "updates",
      "sale",
      "withdrawals",
      "profits",
      "exchanges",
      "club-rewards",
      "invest-deposits",
      "payment-requests",
      "incentives",
      "incentive-orders",
      "shipping-accounts",
      "telecom",
      "finance-log",
      "statement",
      "round",
      "hub",
      "supply",
    ] as string[]
  ).includes(route)
    ? (route as Screen)
    : "home";
  const [pendingTransition,requestTransition] = useState<{ from: Screen; to: Screen; kind?: ScreenMotionKind } | null>(null);
  const [exchangeTarget, setExchangeTarget] = useState<ExchangeNotice & { owner: string; generation: number; request: number }>();
  const exchangeRequest = useRef(0);
  const setScreen = useCallback((to: Screen, kind?: ScreenMotionKind) => {
    if (to !== "exchanges") setExchangeTarget(undefined);
    requestTransition(to === screen ? null : { from: screen, to, kind });
    router.replace(to === "home" ? "/" : `/${to}`);
  }, [screen]);
  const [rapid,setRapid]=useState<import("./Express").RapidOrders>(()=>new Map());
  const [totalsOpen,showTotals]=useState(false);
  const [filter, setFilter] = useState<OrderFilter>("assigned"),
    [stockFilter, setStockFilter] = useState<"all" | "out" | "low">("all"),
    [query, setQuery] = useState(""),
    [limit, setLimit] = useState(100),
    [overlay, setOverlay] = useState<Overlay | null>(null),
    [confirmation, setConfirmation] = useState<Confirmation | null>(null),
    [ledger, setLedger] = useState<"orders" | "pay" | "fees">("orders"),
    [toast, setToast] = useState<{ text: string; error: boolean } | null>(null),
    [diagnostic, setDiagnostic] = useState<Diagnostic | null>(null),
    [diagBusy, setDiagBusy] = useState(false),
    [otaBusy, setOtaBusy] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [refreshed, setRefreshed] = useState(0),
    [confirmationError, setConfirmationError] = useState(""),
    [changingOrder, setChangingOrder] = useState<string | null>(null),
    [now, setNow] = useState(() => new Date().getTime()),
    [ledgerQuery, setLedgerQuery] = useState<{ from?: string; to?: string; kind?: string | null }>({}),
    [statementKind, setStatementKind] = useState<"all" | "pickups" | "payments" | "wages">("all"),
    [scrolling, setScrolling] = useState(false),
    [deep, setDeep] = useState(false),
    [baseline, setBaseline] = useState<{ key: string; known: Set<string> } | null>(null),
    [flash, setFlash] = useState<string | null>(null),
    [confirming, setConfirming] = useState(false),
    [basketError, setBasketError] = useState(""),
    [dismissedUpdate, setDismissedUpdate] = useState(0),
    [saleProducts, setSaleProducts] = useState<CatalogProduct[] | null>(null),
    [saleFamilies,setSaleFamilies]=useState<{name:string; total:number; available:number}[]>([]),
    // The live basket gift tiers, read with the private sale's catalogue (phase 6).
    [saleTiers, setSaleTiers] = useState<BasketTier[]>([]),
    // The tiers that take a discount off the private sale (stage C2).
    [saleOrderTiers, setSaleOrderTiers] = useState<OrderTier[]>([]),
    [saleDaily, setSaleDaily] = useState<unknown>(null),
    [saleError, setSaleError] = useState(""),
    [saleReturn,setSaleReturn]=useState(false),
    [saleNote,setSaleNote]=useState(""),
    [saleGift,setSaleGift]=useState<string|null>(null),
    [stockChanged,setStockChanged]=useState(false),
    [cart, setCart] = useState<CartLine[]>([]),
    [flight, setFlight] = useState<{ from: Rect; to: Rect; image?: string | null; label: string; key: number } | null>(null),
    [landing, setLanding] = useState<{ id: string; from: Rect | null } | null>(null),
    [saleBack, setSaleBack] = useState<Screen>("home"),
    [showMoreFilters, setShowMoreFilters] = useState(false),
    // 3.7: the lens sheet of the current state, and the arranging mode with its unsaved order.
    [lensOpen, setLensOpen] = useState(false),
    [areaOrderOpen, setAreaOrderOpen] = useState(false),
    [densityOpen, setDensityOpen] = useState(false),
    [arrangeHint, setArrangeHint] = useState<{ kind: "" | "hold" | "tap"; at: number }>({ kind: "", at: 0 }),
    [arrange, setArrange] = useState<null | {
      tab: "orders" | "areas" | "states"; orders: string[]; areas: string[]; states: string[];
      /** The order the captain started from: what «N تغييرات» counts against and «تجاهل» brings back. */
      initial: { orders: string[]; areas: string[]; states: string[] };
    }>(null),
    [arrangeReview, setArrangeReview] = useState(false),
    [arrangeError, setArrangeError] = useState(""),
    [arrangeSaving, setArrangeSaving] = useState(false);
  const [bioOwner, setBioOwner] = useState<string | null>(null);
  const [bioLocked, setBioLocked] = useState(false);
  const [incentiveTick, setIncentiveTick] = useState(0);
  const show = (text: string, error = false) => setToast({ text, error });
  const [bioChecked, setBioChecked] = useState<string>();
  const lastUnread = useRef(0);
  const cartAnchor = useRef<View | null>(null),
    saleRequest = useRef(randomUUID());
  const dismissUpdate = useCallback(() => {
    if (release) setDismissedUpdate(release.versionCode);
  }, [release]);
  const updatePrompt =
    release &&
    release.versionCode !== dismissedUpdate &&
    screen !== "updates" &&
    !overlay &&
    !confirmation &&
    !model.busy;
  // A sheet opened from «الطلبات المؤثرة» or «حوافز التوصيل» closed: the list and the numbers reload in place.
  const hadOverlay = useRef(false);
  useEffect(() => {
    if (overlay) { hadOverlay.current = true; return; }
    if (hadOverlay.current && (screen === "incentive-orders" || screen === "incentives")) setIncentiveTick((n) => n + 1);
    hadOverlay.current = false;
  }, [overlay, screen]);
  const confirmFlight = useRef(false);
  const refreshFlight = useRef(false);
  const overlayClose = useRef<(() => void) | null>(null);
  const navPos = useAnimatedValue(0),
    [navWidth, setNavWidth] = useState(0),
    shake = useAnimatedValue(0);
  // The captain's own bar (3.3.0): his four tabs in his order, with the «+» in the middle when he keeps it.
  const myTabs = parseTabs(prefs.navTabs, prefs.privateProfit);
  const tabs = barTabs(myTabs, prefs.navPlus);
  const tabCount = tabs.length;
  const active = activeTab(screen, myTabs);
  // A count rides with its tab wherever the captain put it.
  const badgeFor = (id: string) => (id === "orders" ? activeCount : id === "withdrawals" ? data?.withdrawals?.open.length || 0 : 0);
  const index = Math.max(0, tabs.length - 1 - tabs.findIndex(([id]) => id === active));
  const currency = data?.settings.currency || "";
  const business = data?.settings.business_name || "NatureCare";
  // An unset province is not shown as a warning in the header: the captain's phone stands in until the admin sets it.
  const province = data?.captain.province || "";
  const captainReach = data?.captain.phone || data?.captain.email || "";
  // While the launch copy waits for the server, the line under the title says so and names its time: the same height, so
  // nothing moves when the new data lands.
  const headerLine = model.opening && data?.keptAt
    ? "نسخة " + cardTime(new Date(data.keptAt).toISOString()) + " · يجري التحديث"
    : province || captainReach;
  const screenTitle=screen==="home"?"جولة اليوم":screen==="account"?"حسابي":screen==="orders"?"الطلبات":
    ["stock","stock-invoices","stock-transfers"].includes(screen)?"المخزون":"";
  const [hubQuery,findAction]=useState<string|null>(null);
  const hubSearch=hubQuery!==null;
  const captainContactLine = [province, captainReach].filter(Boolean).join(" · ");
  const brandSource = useBrandSource();
  // The actual action decides the direction, even when two screens can both be opened from the tab bar.
  const [seen, setSeen] = useState<{ screen: Screen; kind: ScreenMotionKind }>({ screen, kind: "fade" });
  if (seen.screen !== screen) {
    const request = pendingTransition;
    if(pendingTransition)requestTransition(null);
    const d = (x: string) => screenDepth[x] ?? 1;
    // An explicit kind wins (the bar's fade, every Back: each Back path passes "back" itself). Otherwise a bar
    // destination fades wherever it was opened from (tabs are peers: they never slide), and every other move is a push
    // from the left whatever the depths: settings → preferences (same depth), or the header bell opening «التحويلات»
    // (depth 1) from «تفضيلات الكابتن» or «حوافز التوصيل» (depth 2). Depth alone never makes a Back.
    const kind = request?.from === seen.screen && request.to === screen && request.kind
      ? request.kind
      : d(screen) === 0 ? "fade" : "forward";
    setSeen({ screen, kind });
  }
  const unread =
    data?.notifications.filter((n) => notificationUnread(n, data.captain.email))
      .length || 0;
  // Private sales live in their own section; the shared lists, counts and picking basket leave them out.
  const work = useMemo(() => (data?.orders || []).filter((o) => !isPrivate(o)), [data?.orders]);
  const privateOrders = useMemo(() => privateOpen(data?.orders || []), [data?.orders]);
  // The shipping officer: a captain with shipping orders or shipping areas also sees «طلبات الشحن», a screen of its own
  // beside «طلبات التوصيل» (the choice is remembered in his preferences).
  const shippingOrders = useMemo(() => work.filter(isShipping), [work]);
  const [shippingAreas, setShippingAreas] = useState<{ owner: string; count: number }>();
  const settingsOwner = data?.owner;
  useEffect(() => {
    if (!settingsOwner || model.readonly) return;
    let live = true;
    api.captainShippingSettings().then((result) => {
      if (live) setShippingAreas({ owner: settingsOwner, count: result.areas.length });
    }).catch(() => {});
    return () => { live = false; };
  }, [settingsOwner, model.readonly]);
  const scrollMemory=useMemo(()=>newScrollMemory(settingsOwner),[settingsOwner]);
  const deliveryHeaderHeight = useRef(0);
  const showShip = shippingOrders.length > 0 || Boolean(shippingAreas && shippingAreas.owner === settingsOwner && shippingAreas.count);
  const ordersMode = showShip ? prefs.ordersMode : "delivery";
  const deliveryVisible = screen === "orders" && ordersMode === "delivery" && !arrange;
  // The customer replies follow the live channel: re-read on each Express signal, and a 15-minute safety read while it
  // is covered (15 s otherwise, as before).
  const liveExpress = useLiveExpress();
  const customerReplies = useOrderReplies((deliveryVisible || screen==="home" || overlay?.kind==="details" || overlay?.kind==="door" || !!confirmation?.delivery || overlay?.kind==="call-result") && !config.quickPreview && !model.gate && !model.stopped ? data?.captain.id : undefined, String(data?.notifications[0]?.id) + ":" + liveExpress.tick, api.orderReplies, { every: liveExpress.period, paused:model.readonly });
  const [introTouched, setIntroTouched] = React.useState(false);
  const latestChanges=useRoundUpdates(data,customerReplies||undefined);
  const [areaFocus,focusArea]=useState("");
  const [deliveryState,setDeliveryState]=useState({visible:deliveryVisible,owner:settingsOwner,filter,initial:{x:0,y:0}});
  if(deliveryState.visible!==deliveryVisible||deliveryState.owner!==settingsOwner||deliveryState.filter!==filter){
    setDeliveryState({visible:deliveryVisible,owner:settingsOwner,filter,initial:{x:0,y:deliveryState.filter===filter?scrollMemory.offset():0}});
  }
  const shippingOnline = Boolean(data) && !model.readonly && showShip;
  const dueKey = useMemo(() => shippingOrders.map((o) => o.id + ":" + o.shipping_stage).join(","), [shippingOrders]);
  const shippingDue = useShippingDue(shippingOnline, dueKey);
  const shippingCompanies = useShippingCompanies(shippingOnline);
  const shippingMatches = useMemo(() => findReassignableOrders(shippingOrders), [shippingOrders]);
  // 3.4: follow-ups, edits and decisions per order. Due times move with a clock that holds still while the captain
  // touches or scrolls the list, so nothing reorders under his finger.
  const ops: Operations | undefined = data?.operations;
  const byOrder = useMemo(() => followupsByOrder(ops?.followups), [ops?.followups]);
  const revByOrder = useMemo(() => new Map((ops?.revisions || []).map((r) => [r.order_id, r])), [ops?.revisions]);
  const holdByOrder = useMemo(() => holdsByOrder(data?.holds), [data?.holds]);
  // «بانتظار التوفّر»: each order's products and routes, the pickup list, and the orders whose products just arrived
  // (they waited at the last read and no longer do while still open). Kept for this session until he hides them.
  const waitOrders = useMemo(() => waitByOrder(data?.waitSupply), [data?.waitSupply]);
  const pickup = useMemo(() => pickupList(data?.waitSupply), [data?.waitSupply]);
  const waitSeen = useRef<Set<string> | null>(null);
  const [readyOrders, setReadyOrders] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (!data?.waitSupply) return;
    const open = new Set(data.orders.filter((o) => openStatuses.includes(o.status)).map((o) => o.id));
    const cleared = waitSeen.current ? clearedOrders(waitSeen.current, waitOrders, open) : [];
    waitSeen.current = new Set(waitOrders.keys());
    if (cleared.length) setReadyOrders((r) => new Set([...r, ...cleared]));
  }, [data?.waitSupply, data?.orders, waitOrders]);
  const hideReady = (id: string) => setReadyOrders((r) => { const n = new Set(r); n.delete(id); return n; });
  const decByOrder = useMemo(() => {
    const m = new Map<string, Decision>();
    for (const d of ops?.decisions || []) if (!m.has(d.order_id)) m.set(d.order_id, d);
    return m;
  }, [ops?.decisions]);
  const areaById = useMemo(() => new Map((ops?.areas || []).map((a) => [a.id, a])), [ops?.areas]);
  // A postponed order leaves the current work until its window starts, then returns with its real status.
  const current = useMemo(() => work.filter((o) => !isPostponedAway(byOrder.get(o.id), now)), [work, byOrder, now]);
  const postponedList = useMemo(
    () => work.filter((o) => byOrder.get(o.id)?.postpone)
      .sort((a, b) => Date.parse(byOrder.get(a.id)!.postpone!.deliver_from!) - Date.parse(byOrder.get(b.id)!.postpone!.deliver_from!)),
    [work, byOrder],
  );
  const counts = useMemo(() => {
    const result: Partial<Record<OrderFilter, number>> = {};
    if (postponedList.length) result.postponed = postponedList.length;
    for (const order of current) {
      // With the officer's switch on, shipping orders live on their own screen and leave the delivery counts.
      if (showShip && isShipping(order)) continue;
      result[order.status] = (result[order.status] || 0) + 1;
      if (followupStatuses.includes(order.status))
        result.followup = (result.followup || 0) + 1;
    }
    return result;
  }, [current, postponedList, showShip]);
  // 3.7: each state shows through its own lens (area groups, a sort, or the captain's manual order).
  const lenses = useMemo(() => parseLenses(prefs.lenses), [prefs.lenses]);
  const manualOrders = useMemo(() => parseManual(prefs.manualOrders), [prefs.manualOrders]);
  const lensKey = lensKeyOf(filter);
  const lens = lenses[lensKey];
  const routeAreas = useMemo(() => new Set(work.filter((o) => o.status === "in_delivery" && o.area_id).map((o) => o.area_id as string)), [work]);
  const lensCtx = useMemo(() => ({ followups: byOrder, now, manual: manualOrders[lensKey] || [], routeAreas }), [byOrder, now, manualOrders, lensKey, routeAreas]);
  const filteredOrders = useMemo(() => {
    if (filter === "postponed" && !query.trim()) return applyLens(postponedList, lens.sort, lensCtx);
    if(query.trim())return work.filter(o=>(!showShip||!isShipping(o))&&matchesRouteSearch(o,query,areaById.get(o.area_id || "")?.name)).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
    const base = current;
    const list = filterOrders(showShip ? base.filter((o) => !isShipping(o)) : base, filter === "postponed" ? "followup" : filter, query, "newest");
    // A search reads across every state, newest first; a state reads through its lens.
    return applyLens(list, lens.sort, lensCtx);
  }, [work, current, postponedList, filter, query, lens.sort, lensCtx, showShip,areaById]);
  // «طلبات جديدة (N)»: orders that arrive while the captain works wait behind a badge; changes to orders already on
  // the list apply at once. The baseline is every order known when the list was last applied.
  const listKey = `${filter}|${query.trim()}|${prefs.lenses}|${prefs.manualOrders}|${prefs.areaOrder}`;
  const known = baseline?.key === listKey ? baseline.known : null;
  const shownOrders = useMemo(() => (known ? filteredOrders.filter((o) => known.has(o.id)) : filteredOrders), [known, filteredOrders]);
  const freshOrders = useMemo(() => (known ? filteredOrders.filter((o) => !known.has(o.id)) : []), [known, filteredOrders]);
  useEffect(() => {
    if (!data || baseline?.key === listKey) return;
    const ids = new Set(data.orders.map((o) => o.id));
    queueMicrotask(() => setBaseline({ key: listKey, known: ids }));
  }, [data, listKey, baseline?.key]);
  // The launch copy gave way to the server's data: its new orders belong to the list, not behind «طلبات جديدة».
  const { opening } = model;
  useEffect(() => {
    if (!opening) return;
    return () => { queueMicrotask(() => setBaseline(null)); };
  }, [opening]);
  useEffect(() => {
    if (scrolling) return;
    const t = setInterval(() => setNow(new Date().getTime()), 30_000);
    return () => clearInterval(t);
  }, [scrolling]);
  const followSummary = useMemo(() => {
    const today = damascusDay(now);
    let due = 0, todayN = 0, late = 0;
    const ids = new Set<string>();
    for (const o of work) {
      const f = byOrder.get(o.id);
      if (!f) continue;
      const d = isDue(f.call, now) || isDue(f.postpone, now);
      const from = f.postpone?.deliver_from ? Date.parse(f.postpone.deliver_from) : 0;
      if (d) due++;
      if (from && from <= now) late++;
      else if (from && damascusDay(from) === today) todayN++;
      if (d || (from && (from <= now || damascusDay(from) === today))) ids.add(o.id);
    }
    return { due, today: todayN, late, total: ids.size };
  }, [work, byOrder, now]);
  // An in-app notice when a follow-up falls due while the app is open (the phone notification may be off).
  const announced = useRef(new Set<string>());
  useEffect(() => {
    for (const f of ops?.followups || []) {
      const key = f.id + ":" + f.version;
      if (isDue(f, now) && !announced.current.has(key)) {
        announced.current.add(key);
        const o = data?.orders.find((x) => x.id === f.order_id);
        if (o) queueMicrotask(() => setToast({ text: f.kind === "call" ? `حان الاتصال بالطلب #${o.order_no}` : `الطلب المؤجل #${o.order_no} يحتاج إجراءك`, error: false }));
      }
    }
  }, [ops?.followups, now, data?.orders]);
  const dueCount = useMemo(
    () => (["no_answer", "closed", "followup", "postponed"].includes(filter)
      ? shownOrders.filter((o) => isDue(byOrder.get(o.id)?.call, now) || isDue(byOrder.get(o.id)?.postpone, now)).length : 0),
    [filter, shownOrders, byOrder, now],
  );
  const activeCount =
    openStatuses.reduce((sum, status) => sum + (counts[status] || 0), 0) +
    privateOrders.length;
  // The switch's live counts: open delivery orders (his private sales included) and shipping orders still on their way.
  const deliveryCount = useMemo(
    () => current.filter((o) => !isShipping(o) && openStatuses.includes(o.status)).length + privateOrders.length,
    [current, privateOrders],
  );
  const shippingCount = useMemo(() => shippingOrders.filter((o) => o.shipping_stage && !isResting(o.shipping_stage)).length, [shippingOrders]);
  const shippingNeedsYou = useMemo(() => shippingUrgent(shippingOrders, shippingDue.map), [shippingOrders, shippingDue.map]);
  // «ذكّر الزبائن»: who was reminded today (the mark expires at midnight, Damascus time).
  const remindedIds = useMemo(() => remindedToday(prefs.pickupReminded, damascusDay(now)), [prefs.pickupReminded, now]);
  const markReminder = (o: Order) =>
    void model.savePreferences({ pickupReminded: markReminded(prefs.pickupReminded, damascusDay(), o.id) }).catch(() => {});
  const chooseMode = (mode: "delivery" | "shipping") => {
    Keyboard.dismiss();
    void model.savePreferences({ ordersMode: mode }).catch((error) => show(error.message, true));
  };
  const showSwitcher = screen === "orders" && showShip && !arrange;
  const switchBelowHeader = width - insets.left - insets.right < 380 || fontScale > 1.15 || prefs.font === "large";
  const searchOnOwnRow = width - insets.left - insets.right < 307 || fontScale > 1.3;
  const orderSwitcher = showSwitcher ? (
    <ShippingSwitcher mode={ordersMode} onChange={chooseMode} deliveryCount={deliveryCount} shippingCount={shippingCount} shippingUrgent={shippingNeedsYou} />
  ) : null;
  const rows = useMemo(
      () => (data ? pickingRows(work, model.prepared) : []),
      [data, work, model.prepared],
    ),
    remaining = pickingCount(rows, prefs.basketCount);
  const preparationTotal =
    prefs.basketCount === "kinds"
      ? rows.length
      : rows.reduce((sum, row) => sum + row.quantity, 0);
  const markBasketHint = () => {
    if (!prefs.basketHintSeen) void model.savePreferences({ ...prefs, basketHintSeen: true });
  };
  const telecomBack = useRef<(() => boolean) | null>(null);
  // «إغلاق الجولة»: where it was opened from, and the statement as he left it for one of the pages it leads to. While it closes he
  // stays there until the answer; the phone's Back steps out of its inner pages first.
  const [roundBack, setRoundBack] = useState<Screen>("account"), [logBack, setLogBack] = useState<Screen>("account"), [pickupsBack, setPickupsBack] = useState<Screen>("home");
  const roundBusy = useRef(false), roundInnerBack = useRef<(() => boolean) | null>(null);
  const [roundWas] = useState(roundLeft);
  const roundClosed = useRoundClosed(data?.owner);
  const [prefTab,setPrefTab]=useState<"look"|"nav"|"sale"|"orders"|undefined>(undefined);
  const [preferencesBack, setPreferencesBack] = useState<Screen>("account");
  const [updatesBack, setUpdatesBack] = useState<Screen>("settings");
  const [ringBack, setRingBack] = useState<Screen>("settings");
  const [peerBack, setPeerBack] = useState<Screen>("hub");
  // Stock holds: where the supply screen returns to, and a transfer to open on arrival («استلام المناقلة»).
  const [supplyBack, setSupplyBack] = useState<Screen>("orders");
  // The account inbox stays visible when the deposits capability is present, even when the list is empty.
  const invest = depositEntry(data?.investDeposits);
  const [exchangeBack, setExchangeBack] = useState<Screen>("hub");
  const exchangeBusy = useRef(false);
  const [investBack, setInvestBack] = useState<Screen>("account");
  const [payBack, setPayBack] = useState<Screen>("account");
  const payBusy = useRef(false);
  // «حوافز التوصيل»: where it was opened from, the orders list on screen, a tick that reloads them after an action,
  // and this phone's id for the one-time celebration.
  const [incentiveBack, setIncentiveBack] = useState<Screen>("hub");
  const [incentiveList, setIncentiveList] = useState<{ cycle: string; span: string; group: OrdersGroup; open: boolean }>({ cycle: "", span: "", group: "affecting", open: true });
  /** The cycle on «حوافز التوصيل» (null: the latest), so the way back from its orders returns to it. */
  const [incentiveCycle, setIncentiveCycle] = useState<string | null>(null);
  const [phoneId, setPhoneId] = useState("");
  useEffect(() => { void deviceId().then(setPhoneId).catch(() => setPhoneId("device")); }, []);
  // «الشحن والتسوية» returns the same way: to «حسابي» or «متجرك», wherever it was opened from.
  const [shipBack, setShipBack] = useState<Screen>("account");
  const [transferTarget, setTransferTarget] = useState<string | undefined>();
  const openSupply = (from: Screen) => { setOverlay(null); setSupplyBack(from); navigate("supply"); };
  const openTransfer = (id?: string) => { setOverlay(null); setTransferTarget(id); navigate("stock-transfers"); };
  const [peerKind, setPeerKind] = useState<"cash" | "stock" | undefined>();
  const [peerId, setPeerId] = useState<string>();
  const [peerRequestId, setPeerRequestId] = useState<string>();
  // Without a kind the list opens on every kind, so an incoming stock transfer is never hidden behind a cash filter.
  const openPeerNow = (kind?: "cash" | "stock", id?: string, requestId?: string) => {
    setPeerKind(kind);
    setPeerId(id);
    setPeerRequestId(requestId);
    if (screen !== "peer-transfers") setPeerBack(screen);
    setOverlay(null);
    setScreen("peer-transfers");
  };
  // The preferences hold a draft: leaving them with changes not applied asks first (see Preferences.tsx). Every way
  // to another screen goes through it, the header bell's notifications included.
  const prefsGuard = useRef<((proceed: () => void) => boolean) | null>(null);
  const investBusy = useRef(false);
  // A carrier payment or its void is on its way: he stays on «الشحن والتسوية» until the answer shows there. The screen
  // answers the phone's Back before the app does (its open sheet steps back or closes itself), never a way out of it.
  const shipBusy = useRef(false);
  const shipScreenBack = useRef<(() => boolean) | null>(null);
  const openPeer = (kind?: "cash" | "stock", id?: string, requestId?: string) => {
    // The bell's panel closes first, so the question shows on the preferences.
    setOverlay(null);
    if (screen === "preferences" && prefsGuard.current?.(() => openPeerNow(kind, id, requestId))) return;
    openPeerNow(kind, id, requestId);
  };
  const setPrefsGuard = useCallback((guard: ((proceed: () => void) => boolean) | null) => {
    prefsGuard.current = guard;
  }, []);
  const go = (to: Screen, kind?: ScreenMotionKind) => {
    if(to==="hub")findAction(null);
    // The stock tab opens on everything, unless the home alert asked for what ran out (it sets the filter after this).
    if (to === "stock") setStockFilter("all");
    if (to === "sale" && screen === "sale") {
      setScreen(saleBack, "back");
      return;
    }
    if (to === "sale" && screen!=="preferences") setSaleBack(screen);
    if (to === "preferences" && screen !== "preferences") {
      setPrefTab(screen==="sale"?"sale":screen==="account"?"look":undefined);
      setPreferencesBack(screen);
    }
    if (to === "updates" && screen !== "updates") {
      setUpdatesBack(screen);
      dismissUpdate();
    }
    if (to === "ring" && screen !== "ring") setRingBack(screen);
    if (to === "exchanges" && screen !== "exchanges")
      setExchangeBack(screen === "orders" || screen === "home" || screen === "account" ? screen : "hub");
    if (to === "invest-deposits" && screen !== "invest-deposits")
      setInvestBack(openedFrom(screen));
    if (to === "shipping-accounts" && screen !== "shipping-accounts")
      setShipBack(openedFrom(screen));
    if (to === "payment-requests" && screen !== "payment-requests")
      setPayBack(openedFrom(screen));
    if (to === "finance-log" && screen !== "finance-log") setLogBack(screen === "round" ? "round" : "account");
    if (to === "withdrawals" && screen !== "withdrawals") setPickupsBack(screen === "round" ? "round" : "home");
    // Coming back to it from one of its own pages finds it as it was; opened anew, it begins from its first number.
    if (to === "round" && kind !== "back") {
      roundWas.keep(null);
      setRoundBack(openedFrom(screen));
    }
    if (to === "incentives" && screen !== "incentives" && screen !== "incentive-orders") {
      setIncentiveBack(screen === "orders" || screen === "home" || screen === "account" ? screen : "hub");
      setIncentiveCycle(null);
    }
    if (prefs.haptics && Platform.OS !== "web") void Haptics.selectionAsync();
    setScreen(to, kind);
  };
  const navigate = (to: Screen, kind?: ScreenMotionKind) => {
    // A deposit confirmation is on its way to the server: he stays on its screen until the answer (its receipt) shows.
    if (investBusy.current && screen === "invest-deposits" && to !== "invest-deposits") { show("انتظر لحظة: يُسجَّل الإيداع الآن وسيظهر وصله هنا."); return; }
    if (shipBusy.current && screen === "shipping-accounts" && to !== "shipping-accounts") { show("انتظر لحظة حتى يصل رد الخادم على الدفعة."); return; }
    if (exchangeBusy.current && screen === "exchanges" && to !== "exchanges") { show("انتظر حتى يصلك تأكيد المهمة."); return; }
    if (payBusy.current && screen === "payment-requests" && to !== "payment-requests") { show("انتظر لحظة: يُرسَل طلبك أو تُرفع صورته الآن."); return; }
    if (roundBusy.current && screen === "round" && to !== "round") { show("انتظر لحظة: تُغلق جولتك الآن."); return; }
    if (screen === "preferences" && to !== "preferences" && prefsGuard.current?.(() => go(to, kind))) return;
    go(to, kind);
  };
  const navigateBack = (to: Screen) => navigate(to, "back");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3600);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!motion) navPos.setValue((navWidth / tabCount) * index);
    else
      Animated.spring(navPos, {
        toValue: (navWidth / tabCount) * index,
        damping: 24,
        stiffness: 230,
        useNativeDriver: Platform.OS !== "web",
      }).start();
  }, [index, navWidth, motion, navPos, tabCount]);
  useEffect(() => {
    shake.setValue(0);
    // The bell swings once when a new notification arrives (Motion UI 6: ±24°, settles in 760 ms), not on a loop.
    const previous = lastUnread.current;
    lastUnread.current = unread;
    if (!unread || unread <= previous || !motion || overlay?.kind === "notifications") return;
    if (AppState.currentState !== "active") return;
    Animated.sequence(
      [1, -0.8, 0.55, -0.3, 0.1, 0].map((toValue) =>
        Animated.timing(shake, {
          toValue,
          duration: 126,
          useNativeDriver: Platform.OS !== "web",
          isInteraction: false,
        }),
      ),
    ).start();
    return () => shake.stopAnimation();
  }, [unread, motion, shake, overlay?.kind]);
  // Only a dial launched from an order, followed by a real foreground transition.
  // Never infer that a call connected, and never write on resume.
  const callTicket=useRef<{owner:string;epoch:number;id:string;when:number;left:boolean;phone:string}|null>(null);
  function dialOrder(o:Order){
    const phone=phoneTarget(o.customer_phone);
    if(!phone||!data){show("راجع رقم الزبون قبل الاتصال",true);return;}
    const ticket={owner:data.owner,epoch:model.accountEpoch,id:o.id,when:Date.now(),left:false,phone};
    callTicket.current=canReviewCall(o,data.captain.id,0)?ticket:null;
    void Linking.openURL("tel:"+phone).catch(()=>{
      if(callTicket.current===ticket)callTicket.current=null;
      show("تعذّر فتح الاتصال",true);
    });
  }
  // Session-scoped, encrypted resume hint. No payment state, amount, address or pending operation.
  const backgroundPlace=useEffectEvent(()=>{
    if(!data||model.gate||model.stopped||bioLocked||config.quickPreview||model.busy||confirmation||
       (screen!=="home"&&screen!=="orders"&&screen!=="stock")||
       (overlay&&overlay.kind!=="details"&&overlay.kind!=="door")) {
      model.rememberPlace(null);return;
    }
    const order=overlay?.order;
    model.rememberPlace({owner:data.owner,captain:data.captain.id,screen,at:Date.now(),
      order:order&&openStatuses.includes(order.status)?order.id:undefined});
  });
  const point=model.resumePoint;
  const pausedStop=point?.order?work.find(o=>o.id===point.order&&o.captain_id===data?.captain.id&&openStatuses.includes(o.status)):undefined;
  const returning=useEffectEvent(()=>{
    const ticket=callTicket.current;
    callTicket.current=null;
    if(!ticket?.left||!data||ticket.owner!==data.owner||ticket.epoch!==model.accountEpoch||
      model.gate||model.stopped||model.busy||confirmation||updatePrompt||
      (overlay&&(overlay.kind!=="details"||overlay.order.id!==ticket.id)))return;
    const o=data.orders.find(x=>x.id===ticket.id);
    if(o&&phoneTarget(o.customer_phone)===ticket.phone&&canReviewCall(o,data.captain.id,Date.now()-ticket.when)){
      setOverlay({kind:"call-result",order:o,fromDetails:!!overlay});
    }
  });
  useEffect(()=>{
    const sub=AppState.addEventListener("change",state=>{
      if(state==="background"){
        backgroundPlace();
        if(callTicket.current)callTicket.current.left=true;
      }
      if(state==="active"&&callTicket.current?.left)returning();
    });
    return ()=>sub.remove();
  },[]);
  const resetAccountUi = useEffectEvent(() => {
    callTicket.current=null;
    setExchangeTarget(undefined);focusArea("");
    setCart([]);setSaleGift(null);setSaleNote("");setSaleProducts(null);
    setSaleDaily(null);setSaleTiers([]);setSaleOrderTiers([]);setStockChanged(false);setSaleReturn(false);
    setSaleError("");saleRequest.current=randomUUID();
    if (!data) { setBioChecked(undefined); setBioOwner(null); setBioLocked(false); }
    setOverlay(null);
    setDensityOpen(false);
    setAreaOrderOpen(false);
    setConfirmation(null);
    setQuery("");
    setLimit(100);
    setRapid(new Map());showTotals(false);
    if (data) setScreen(prefs.home, "fade");
    if (data)
      setFilter(
        statusFilters.find(
          (k) =>
            openStatuses.includes(k) && data.orders.some((o) => o.status === k && !isShipping(o)),
        ) || "assigned",
      );
  });
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) resetAccountUi();
    });
    return () => {
      active = false;
    };
  }, [data?.owner]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (updatePrompt) {
        dismissUpdate();
        return true;
      }
      if (confirmation) {
        if (confirmFlight.current) return true;
        setConfirmation(null);
        return true;
      }
      if (overlay) {
        if (overlayClose.current) overlayClose.current();
        else setOverlay(null);
        return true;
      }
      if (screen === "peer-transfers") {
        setScreen(peerBack, "back");
        return true;
      }
      if (screen === "supply") {
        setScreen(supplyBack, "back");
        return true;
      }
      if (screen === "sale") {
        setScreen(saleBack, "back");
        return true;
      }
      if (screen === "preferences") {
        if (!prefsGuard.current?.(() => setScreen(preferencesBack, "back"))) setScreen(preferencesBack, "back");
        return true;
      }
      if (screen === "updates") {
        setScreen(updatesBack, "back");
        return true;
      }
      if (screen === "ring") {
        setScreen(ringBack, "back");
        return true;
      }
      if (screen === "invest-deposits") {
        setScreen(investBack, "back");
        return true;
      }
      if (screen === "exchanges") {
        if (!exchangeBusy.current) setScreen(exchangeBack, "back");
        return true;
      }
      if (screen === "payment-requests") {
        if (!payBusy.current) setScreen(payBack, "back");
        return true;
      }
      if (screen === "incentives") {
        setScreen(incentiveBack, "back");
        return true;
      }
      // The screen is asked first, from this one listener (it adds none of its own): a payment or a void on its way keeps
      // him there, and an open sheet steps back or closes. Only then does Back leave to where the screen was opened from.
      if (screen === "shipping-accounts") {
        if (shipBusy.current || shipScreenBack.current?.()) return true;
        setScreen(shipBack, "back");
        return true;
      }
      if (screen === "telecom" && telecomBack.current?.()) return true;
      if (screen === "round") {
        if (!roundBusy.current && !roundInnerBack.current?.()) setScreen(roundBack, "back");
        return true;
      }
      if (screen === "finance-log" || screen === "withdrawals") {
        setScreen(screen === "withdrawals" ? pickupsBack : logBack, "back");
        return true;
      }
      const parent = backTarget(screen);
      if (!parent) return false;
      setScreen(parent as Screen, "back");
      return true;
    });
    return () => sub.remove();
  }, [
    screen,
    overlay,
    confirmation,
    setScreen,
    preferencesBack,
    peerBack,
    updatesBack,
    ringBack,
    saleBack,
    supplyBack,
    investBack,
    exchangeBack,
    shipBack,
    payBack,
    roundBack,
    logBack,
    pickupsBack,
    incentiveBack,
    updatePrompt,
    dismissUpdate,
  ]);
  // «الطلبات المؤثرة»: each card's action opens the same sheet the order card does (call, WhatsApp, «ذكّرني أتصل»,
  // postpone, a decision from the administration) over the list, which stays where it was; closing reloads it.
  const actOnIncentiveOrder = async (kind: IncentiveAction, id: string) => {
    if (!data) return;
    try {
      const o = data.orders.find((o) => o.id === id) || (!model.readonly ? await api.order(id, data.captain.id) : null);
      if (!o) throw Error("هذا الطلب غير متاح لحسابك الحالي أو غير محفوظ على الجهاز");
      if (kind === "call") {
        dialOrder(o);
        return;
      }
      if (kind === "details") { setOverlay({ kind: "details", order: o }); return; }
      setOverlay({ kind: kind === "remind" ? "call" : kind, order: o });
    } catch (e) {
      show((e as Error).message, true);
    }
  };
  const openOrder = async (id: string) => {
    if (!data) return false;
    try {
      const o =
        data.orders.find((o) => o.id === id) ||
        (!model.readonly ? await api.order(id, data.captain.id) : null);
      if (!o)
        throw Error("هذا الطلب غير متاح لحسابك الحالي أو غير محفوظ على الجهاز");
      setOverlay({ kind: "details", order: o });
      return true;
    } catch (e) {
      show((e as Error).message, true);
      return false;
    }
  };
  // The ring of a fast order: its card stands over every page he can work on. Over the sign-in, the fingerprint lock and a closed
  // app the phone shows its own.
  const ringOffer = useRingOffer();
  /** The order's own page fills the screen and has its buttons at the foot, as high as the bottom bar: the card of an offer stands over them. */
  const orderPage = overlay?.kind === "details" && !!customerReplies?.[overlay.order.id] && overlay.order.fulfillment_type !== "shipping" && openStatuses.includes(overlay.order.status);
  const ringHere = !!data && !model.gate && !model.stopped && !bioLocked;
  const openRinging = (id: string) => {
    if (confirmFlight.current) return;
    setConfirmation(null);
    void openOrder(id);
  };
  const plainRing = prefs.theme === "sun", ringLetters = prefs.font === "large" ? 1.15 : 1;
  useEffect(() => { ring.look(ringLetters, !motion, plainRing); }, [ringLetters, motion, plainRing]);
  const [notice, setNotice] = useState<{ id: string; owner?: string; epoch: number }>();
  const pushOrder = useEffectEvent((id: string) => {
    setNotice({ id, owner: data?.owner, epoch: model.accountEpoch });
  });
  const pushRefresh = useEffectEvent(() => {
    void model.refresh();
  });
  const owner = data?.owner;
  useEffect(() => {
    if (!owner) return;
    return push.listen(
      (id) => pushOrder(id),
      () => pushRefresh(),
    );
  }, [owner]);
  useEffect(() => {
    if (!owner || model.readonly) return;
    void push.enable(false).catch(() => {});
    const back = AppState.addEventListener("change", (state) => { if (state === "active") void push.again().catch(() => {}); });
    return () => back.remove();
  }, [owner, model.readonly]);
  // Subscribe before session restoration, once per app mount. Never replay a
  // launch intent on account changes or let a late cold URL win over a new tap.
  useEffect(() => {
    let live = true, warm = false;
    const open = (url: string) => {
      const id = orderLink(url, config.appOrigin, config.quickPreview);
      if (id) pushOrder(id);
    };
    const listener = Linking.addEventListener("url", ({ url }) => {
      warm = true;
      open(url);
    });
    void Linking.getInitialURL().then((url) => {
      if (live && !warm && url) open(url);
    }).catch(() => {});
    return () => { live = false; listener.remove(); };
  }, []);
  // 3.4 list context: the first visible order (for switching views) and moving to a given order.
  const topVisible = useRef<string | null>(null);
  const onViewable = useCallback(({ viewableItems }: { viewableItems: { item: unknown }[] }) => {
    const first = viewableItems.find((v) => v.item && !("header" in (v.item as object)));
    topVisible.current = first ? (first.item as Order).id : topVisible.current;
  },[]);
  const scrollToOrder = (id: string, openGroup = false) => {
    focusArea("");
    if (openGroup && lens.group) {
      const o = data?.orders.find((x) => x.id === id), key = o?.area_id && areaById.has(o.area_id) ? o.area_id : "none";
      const folded = prefs.collapsedAreas.split(",").filter(Boolean);
      if (folded.includes(key)) void model.savePreferences({ ...prefs, collapsedAreas: folded.filter((k) => k !== key).join(",") });
    }
    setTimeout(() => {
      const items = (list.current as unknown as { props?: { data?: { id?: string }[] } })?.props?.data || [];
      const index = items.findIndex((x) => x && x.id === id);
      if (index >= 0) list.current?.scrollToIndex({ index, viewPosition: 0.15, animated: true });
    }, 80);
  };
  // 3.7: change the current state's lens; the order the captain was looking at stays in view.
  const setLens = (next: Lens) => {
    const anchor = deep ? topVisible.current : null;
    const target = anchor && data?.orders.find(o=>o.id===anchor);
    const key = target && (target.area_id && areaById.has(target.area_id) ? target.area_id : "none");
    const reopen = next.group && key && prefs.collapsedAreas.split(",").includes(key);
    void model.savePreferences({
      lenses: serializeLenses({ ...lenses, [lensKey]: next }),
      ...(reopen ? {collapsedAreas:prefs.collapsedAreas.split(",").filter(k=>k!==key).join(",")} : {}),
    }).then(() => {
      if (!next.group) focusArea("");
      if (anchor && !areaFocus) setTimeout(() => scrollToOrder(anchor), 120);
    }).catch(e=>show(e.message,true));
  };
  // 3.7: arranging starts from what the captain sees: this state's orders, its area groups, and the state chips.
  const startArrange = (tab: "orders" | "areas" | "states") => {
    const areaKeys = orderBy(groupByArea(shownOrders, ops?.areas, ops?.provinces), (g) => g.key, parseIdList(prefs.areaOrder)).map((g) => g.key);
    const start = {
      orders: shownOrders.map((o) => o.id),
      areas: areaKeys,
      states: orderBy(filters, (f) => f.key, parseIdList(prefs.statusOrder, 20)).map((f) => f.key),
    };
    setArrange({ tab: tab === "areas" && areaKeys.length < 2 ? "orders" : tab, ...start, initial: start });
  };
  const saveArrange = async () => {
    if (!arrange) return;
    const moved = arrange.orders.join(",") !== shownOrders.map((o) => o.id).join(",");
    await model.savePreferences({
      ...prefs,
      manualOrders: serializeManual({ ...manualOrders, [lensKey]: arrange.orders }),
      areaOrder: arrange.areas.join(","),
      statusOrder: arrange.states.join(","),
      // Moving orders by hand makes «ترتيبي اليدوي» this state's sort.
      lenses: moved ? serializeLenses({ ...lenses, [lensKey]: { ...lens, sort: "manual" } }) : prefs.lenses,
    });
    setArrangeReview(false);
    setArrange(null);
    show("حُفظ ترتيبك");
  };
  function renderArrange() {
    if (!arrange || !data) return null;
    const tabNames = { orders: "الطلبات", areas: "المناطق", states: "الحالات" } as const;
    const movedIn = (k: "orders" | "areas" | "states") => arrange[k].filter((id, i) => arrange.initial[k][i] !== id).length;
    const arrangeChanges = movedIn("orders") + movedIn("areas") + movedIn("states");
    const moved = (["orders", "areas", "states"] as const).filter((k) => movedIn(k) > 0);
    const undoTab = (k: "orders" | "areas" | "states") => {
      const next = { ...arrange, [k]: arrange.initial[k] };
      setArrange(next);
      if ((["orders", "areas", "states"] as const).every((t) => next[t].join(",") === next.initial[t].join(","))) setArrangeReview(false);
    };
    const discardAll = () => setArrange({ ...arrange, orders: arrange.initial.orders, areas: arrange.initial.areas, states: arrange.initial.states });
    const byId = new Map(shownOrders.map((o) => [o.id, o]));
    const areaGroups = new Map(groupByArea(shownOrders, ops?.areas, ops?.provinces).map((g) => [g.key, g]));
    const items: ArrangeItem[] =
      arrange.tab === "orders"
        ? arrange.orders.filter((id) => byId.has(id)).map((id) => {
            const o = byId.get(id)!;
            const area = o.area_id ? areaById.get(o.area_id)?.name : null;
            return { id, title: o.customer_name, subtitle: `#${o.order_no}${area ? " · " + area : ""}`, badge: planBadge(o, now)?.text || money(o.total, currency) };
          })
        : arrange.tab === "areas"
          ? arrange.areas.filter((k) => areaGroups.has(k)).map((k) => ({ id: k, title: areaGroups.get(k)!.area, subtitle: `${countAr(areaGroups.get(k)!.orders.length, ORDERS)} · ${countAr(areaGroups.get(k)!.pieces, PIECES)}` }))
          : arrange.states.map((k) => ({ id: k, title: filters.find((f) => f.key === k)?.label || k, badge: String(counts[k as OrderFilter] || 0) }));
    const tabs = [
      { key: "orders" as const, label: "الطلبات" },
      ...(arrange.areas.length > 1 ? [{ key: "areas" as const, label: "المناطق" }] : []),
      { key: "states" as const, label: "الحالات" },
    ];
    return (
      <Motion identity="arrange">
        <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={[s.content, { paddingBottom: 40 }]} testID="arrange-screen">
          <View style={[s.row, { justifyContent: "space-between", gap: 8 }]}>
            <Text accessibilityRole="header" style={[s.pageTitle, { flex: 1 }]}>ترتيبك</Text>
            <Button testID="arrange-close" label={arrangeChanges ? "إغلاق دون حفظ" : "إغلاق"} outline icon="x" onPress={() => setArrange(null)} />
          </View>
          <SegmentTabs items={tabs} value={arrange.tab} onChange={(k) => setArrange({ ...arrange, tab: k })} />
          <View style={[s.row, { gap: 8 }]}>
            <Icon name={prefs.reorder === "drag" ? "swap" : "chev"} size={16} color={colors.muted} />
            <Text style={[s.muted, { flex: 1, fontSize: 13 }]}>
              {arrange.tab === "orders" ? `«${lensLabels[lensKey]}»: ` : arrange.tab === "areas" ? "مجموعات المناطق: " : "شريط الحالات: "}
              {prefs.reorder === "drag" ? "اسحب من المقبض ≡ إلى المكان الذي تريد." : "حرّك بالسهمين للأعلى والأسفل."}
            </Text>
          </View>
          {items.length ? (
            <ArrangePanel
              key={arrange.tab}
              items={items}
              mode={prefs.reorder}
              onChange={(ids) => setArrange({ ...arrange, [arrange.tab]: ids })}
            />
          ) : (
            <Empty title="لا شيء لترتيبه هنا" detail="ستظهر هنا طلبات هذه الحالة عند توفرها." />
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="تغيير طريقة الترتيب من التفضيلات" onPress={() => { setArrange(null); navigate("preferences"); }}
            style={{ alignSelf: "center", minHeight: 40, justifyContent: "center" }}>
            <Text style={{ color: colors.action, fontWeight: "700", fontSize: 13 }}>
              {prefs.reorder === "drag" ? "تفضّل الأسهم؟ غيّرها من التفضيلات" : "تفضّل السحب؟ غيّره من التفضيلات"}
            </Text>
          </Pressable>
        </ScrollView>
        {/* «N تغييرات · تجاهل · مراجعة»: how many rows moved; the review lists them per tab and saves the order. */}
        <PrefDraftFooter testID="arrange-bar" changes={arrangeChanges} leaving={false} onStay={() => {}} onLeft={() => {}}
          onDiscard={discardAll} onReview={() => { setArrangeError(""); setArrangeReview(true); }} apply={() => saveArrange()} />
        {arrangeReview && (
          <Sheet title="مراجعة الترتيب" testID="arrange-review" closeDisabled={arrangeSaving} onClose={() => setArrangeReview(false)} footer={<View style={{ gap: 8 }}>
            {!!arrangeError && <Text accessibilityRole="alert" style={{ color: colors.red, fontWeight: "700" }}>{arrangeError}</Text>}
            <Button testID="arrange-apply" label={arrangeSaving ? "جارٍ الحفظ…" : "اعتماد الترتيب"} disabled={!arrangeChanges || arrangeSaving}
              onPress={() => {
                setArrangeError("");
                setArrangeSaving(true);
                saveArrange().then(() => setArrangeSaving(false), (problem: Error) => { setArrangeSaving(false); setArrangeError(problem.message); });
              }} />
            <Button label="تجاهل التغييرات" outline disabled={arrangeSaving} onPress={() => { discardAll(); setArrangeReview(false); }} />
          </View>}>
            <Text style={[s.muted, { fontSize: 14 }]}>لم يُحفظ الترتيب بعد. راجع ما تغيّر، أو أرجع أي قائمة إلى ترتيبها السابق.</Text>
            {moved.map((k, index) => (
              <ChangeRow key={k} index={index} disabled={arrangeSaving} onUndo={() => undoTab(k)}
                change={{ key: k, label: tabNames[k], before: "الترتيب السابق", after: `${changesCount(movedIn(k))} في الأماكن` }} />
            ))}
          </Sheet>
        )}
        </View>
      </Motion>
    );
  }
  const applyFresh = () => {
    if (!data) return;
    const first = freshOrders[0]?.id;
    setBaseline({ key: listKey, known: new Set(data.orders.map((o) => o.id)) });
    if (first) {
      setFlash(first);
      scrollToOrder(first, true);
      setTimeout(() => setFlash((f) => (f === first ? null : f)), 2200);
    }
  };
  /** Applies a server result to the follow-ups in the snapshot (and refreshes when that is not possible). */
  const patchOps = (fn: (o: Operations) => Operations) =>
    void model.mutate(async () => null, (snap) => (snap.operations ? { ...snap, operations: fn(snap.operations) } : snap)).catch(() => void model.refresh());
  const upsertFollowup = (f: Followup | null, removeId?: string) =>
    patchOps((o) => ({ ...o, followups: [...o.followups.filter((x) => x.id !== (f?.id || removeId)), ...(f && f.status === "open" ? [f] : [])] }));
  const resume = async (o: Order) => {
    const f = byOrder.get(o.id)?.postpone;
    await run(() => api.resumeOrder(o.id), "عاد الطلب إلى قائمة التوصيل", false, (snap) =>
      snap.operations ? { ...snap, operations: { ...snap.operations, followups: snap.operations.followups.filter((x) => x.id !== f?.id) } } : snap).catch(() => {});
  };
  async function run(
    work: () => Promise<unknown>,
    message: string,
    close = true,
    afterCommit?: (snapshot: Snapshot) => Snapshot,
    touched?: { kind: "order"; id: string },
  ) {
    try {
      // touched: the order this action writes; while live his app reads it once, from the write's own signal.
      await model.mutate(work, afterCommit, touched);
      if (close) setOverlay(null);
      show(message);
    } catch (e) {
      show((e as Error).message, true);
      throw e;
    }
  }
  function changeStatus(o: Order, status: Status, note = "", planned = false, reminder?: 15 | 30 | 60, attempt?: AttemptExtra) {
    if (model.busy || changingOrder) return;
    // A shipping order never starts delivery or confirms cash: it has its own steps.
    if (isShipping(o) && (status === "in_delivery" || status === "delivered")) {
      setOverlay({ kind: "shipping", order: o });
      return;
    }
    const confirmationState = customerReplies?.[o.id];
    if ((status === "in_delivery" || status === "delivered") && confirmationState &&
        (confirmationState.review || confirmationState.approval === "dispute" || confirmationState.approval === "unknown")) {
      show("التنفيذ والتحصيل موقوفان بانتظار مراجعة الطلب.",true);
      return;
    }
    // A cancellation always says why: a card's «إلغاء الطلب» opens the status sheet on «ملغى» with the reason field.
    if (status === "cancelled" && !note.trim()) {
      setOverlay({ kind: "status", order: o, initial: "cancelled" });
      return;
    }
    if (!orderActionAllowed(o, status)) {
      show(
        status === "assigned"
          ? "تعذّر استرجاع الطلب بحالته الحالية."
          : "ابدأ التوصيل أولًا لتحديد مصدر المنتجات.",
        true,
      );
      return;
    }
    // A managed payment must settle on the server. Delivery still requires a separate, deliberate action.
    if (status === "delivered" && awaitingPayment(o)) {
      setOverlay({ kind: "payment", order: o, forDelivery: true });
      return;
    }
    // 3.7: starting a delivery first offers the captain's private note and planned time (skippable, or off in his
    // preferences).
    if (status === "in_delivery" && o.status !== "in_delivery" && prefs.askPlan && !planned) {
      setOverlay({ kind: "plan", order: o, start: true });
      return;
    }
    const doIt = async () => {
      let deliveredAt: string | undefined;
      let scheduled: Followup | undefined;
      let missedReminder = false;
      let missedNote = false;
      let publicNote: string | null | undefined;
      const call = byOrder.get(o.id)?.call;
      setChangingOrder(o.id);
      try {
        await run(
          // Delivery confirms the revision the captain saw; a change in between is refused by the server (3.4).
          async () => {
            if (status !== "delivered") {
              await api.status(o.id, status, note, attempt?.result);
              // The note she reads on her order goes with the attempt; the attempt stays saved if it does not.
              if (attempt?.publicNote !== undefined) {
                try { publicNote = (await api.setPublicNote(o.id, attempt.publicNote)).public_note; }
                catch { missedNote = true; }
              }
              // Scheduling is optional and is never attempted before the status is accepted.
              // A failed reminder must not make the captain repeat an already committed status.
              if (reminder && messageFor(status) && !isShipping(o) && ops && data) {
                try {
                  if (!await model.validateAccount(data.owner, data.captain.id, model.accountEpoch)) {
                    missedReminder = true;
                    return;
                  }
                  scheduled = await api.setCallReminder(o.id, new Date(Date.now() + reminder * 60_000), randomUUID(), call?.version);
                } catch {
                  missedReminder = true;
                }
              }
              return;
            }
            const result = await api.deliver(o.id, o.content_revision, note, o.total);
            deliveredAt = result.delivered_at;
          },
          status === "delivered"
            ? "تم التسليم"
            : status === "in_delivery"
              ? "الطلب الآن قيد التوصيل"
              : status === "assigned" ? "تم استرجاع الطلب" : "تم حفظ الحالة",
          true,
          (snapshot) => ({
            ...snapshot,
            operations: scheduled && snapshot.operations ? {
              ...snapshot.operations,
              followups: [...snapshot.operations.followups.filter(f => f.id !== scheduled?.id && f.id !== call?.id), scheduled],
            } : snapshot.operations,
            orders: snapshot.orders.map((order) => {
              if (order.id !== o.id) return order;
              const captainNote =
                status === "assigned"
                  ? undefined
                  : status === "cancelled" || status === "delivered"
                    ? note.trim() || order.captain_note
                    : note.trim() || undefined;
              if (status === "assigned") {
                return { ...order, status, captain_note: captainNote, restored_at: new Date().toISOString(), fulfillment_warehouse_id: null };
              }
              const result = status === "no_answer" ? attempt?.result ?? "no_answer" : status === "closed" ? "phone_off" : null;
              return { ...order, status, captain_note: captainNote, attempt_result: result,
                ...(publicNote !== undefined ? { public_note: publicNote } : {}) };
            }),
          }),
          { kind: "order", id: o.id },
        );
        if (status === "delivered")
          setOverlay({ kind: "receipt", order: { ...o, status: "delivered", delivered_at: deliveredAt ?? new Date().toISOString() } });
        // A closed address has no WhatsApp text of its own: the note she reads on her order says it.
        else if (attempt?.result === "address_closed") {
          if (missedNote) show("حُفظ أن العنوان مغلق. تعذّر حفظ ملاحظة الزبون، أعد كتابتها من تفاصيل الطلب.", true);
          else if (missedReminder) show("حُفظت الحالة. تعذّر تأكيد التذكير، راجع «ذكّرني أتصل».", true);
        }
        // After «لم يتم الرد» or «الهاتف مغلق» is saved, offer the WhatsApp message once (only for this change).
        else if (messageFor(status)) {
          setOverlay({ kind: "whatsapp", order: { ...o, status } });
          if (missedReminder) show("حُفظت الحالة. تعذّر تأكيد التذكير، راجع «ذكّرني أتصل».", true);
        }
      } catch (e) {
        if (e instanceof ConflictError && e.detail.code === "revision_changed") {
          setConfirmation(null);
          setToast(null);
          await model.refresh().catch(() => {});
          setOverlay({ kind: "revision", order: o, conflict: true });
          return;
        }
        throw e;
      } finally {
        setChangingOrder(null);
      }
    };
    if (["delivered", "cancelled", "assigned"].includes(status)) {
      setConfirmationError("");
      setConfirmation({
        title:
          status === "delivered"
            ? "تأكيد التسليم"
            : status === "cancelled"
              ? "إلغاء الطلب"
              : "استرجاع الطلب",
        message:
          status === "cancelled"
            ? `هل تريد إلغاء هذا الطلب؟ السبب: «${note.trim()}»`
            : `سيعود الطلب رقم ${o.order_no} إلى طلباتك الجديدة.`,
        delivery: status === "delivered" ? o : undefined,
        label:
          status === "delivered"
            ? "نعم، تم التسليم"
            : status === "cancelled"
              ? "نعم، إلغاء"
              : "نعم، استرجاع",
        danger: status === "cancelled",
        work: async () => {
          await doIt();
        },
      });
    } else void doIt().catch(() => {});
  }
  // 3.7: start a delivery with the captain's plan. The note travels with the status; the time follows it. If only the
  // time fails, the delivery has started: the sheet stays open on the card's plan so he can save the time again.
  async function startWithPlan(o: Order, note: string, eta: string | null) {
    setChangingOrder(o.id);
    let planFailed: Error | null = null;
    try {
      await model.mutate(async () => {
        await api.status(o.id, "in_delivery", note);
        if (eta) await api.setPlan(o.id, note, eta).catch((e: Error) => { planFailed = e; });
      }, (snapshot) => ({
        ...snapshot,
        orders: snapshot.orders.map((x) => (x.id === o.id ? { ...x, status: "in_delivery", captain_note: note || undefined, captain_eta: planFailed ? null : eta } : x)),
      }), { kind: "order", id: o.id });
    } finally {
      setChangingOrder(null);
    }
    if (planFailed) {
      setOverlay({ kind: "plan", order: { ...o, status: "in_delivery", captain_note: note || undefined, captain_eta: null }, start: false });
      show("بدأ التوصيل، لكن لم يُحفظ الوقت: " + (planFailed as Error).message, true);
      return;
    }
    setOverlay(null);
    show(note || eta ? "الطلب الآن قيد التوصيل، وحُفظت خطتك" : "الطلب الآن قيد التوصيل");
  }
  /** Applies a payment result to the order in the snapshot; a confirmation asked by a delivery continues to it. */
  function paymentSaved(o: Order, r: PaymentResult, forDelivery = false, message?: string) {
    const next: Order = { ...o, payment_method: r.method, payment_status: r.status, tsa_managed: r.tsa_managed === true, tsa_review: false, paid_at: r.paid_at ?? (r.status === "paid" ? new Date().toISOString() : null),
      ...(r.fulfillment === "shipping" && r.collection_fee !== undefined ? { collection_fee: r.collection_fee } : {}) };
    setOverlay(null);
    show(r.status === "paid" ? "تم تأكيد الدفع؛ لا تحصيل عند الباب" : r.changed === false ? "لم تتغير طريقة الدفع" : message || "تغيّرت طريقة الدفع وأُبلغت الإدارة والمسوّقة");
    if (forDelivery && r.status === "paid") return next;
    // A shipping order's total and stage follow the method on the server (its fee, a new confirmation): read them back.
    if (r.fulfillment === "shipping") { void model.refresh(); return null; }
    void model.mutate(async () => null, (snap) => ({ ...snap, orders: snap.orders.map((x) => (x.id === o.id ? { ...x, ...next } : x)) }))
      .then(() => { if (r.changed !== undefined || r.tsa_managed !== undefined) void model.refresh(); })
      .catch(() => void model.refresh());
    return null;
  }
  /** The note the customer reads on her order; the order's card and details follow at once. */
  async function savePublicNote(o: Order, note: string) {
    const saved = await model.mutate(() => api.setPublicNote(o.id, note), (snapshot) => ({
      ...snapshot,
      orders: snapshot.orders.map((x) => (x.id === o.id ? { ...x, public_note: note.trim() || null } : x)),
    }), { kind: "order", id: o.id });
    show(saved?.public_note ? "حُفظت الملاحظة، ويراها الزبون الآن" : "مُسحت ملاحظة الزبون");
  }
  async function savePlan(o: Order, note: string, eta: string | null) {
    const saved = await model.mutate(() => api.setPlan(o.id, note, eta), (snapshot) => ({
      ...snapshot,
      orders: snapshot.orders.map((x) => (x.id === o.id ? { ...x, captain_note: note || undefined, captain_eta: eta } : x)),
    }), { kind: "order", id: o.id });
    setOverlay(null);
    show(saved?.captain_note || saved?.captain_eta ? "حُفظت خطتك" : "مُسحت خطتك");
  }
  const completeConfirmation = async () => {
    if (!confirmation || model.busy || confirmFlight.current) return;
    const before = confirmation.delivery;
    if (before) {
      const latest = data?.orders.find((order) => order.id === before.id);
      if (latest && !model.readonly && unseen(revByOrder.get(before.id))) {
        // Treat a revision already received on the device like a conflict returned by deliver().
        // The driver must review it and start a fresh confirmation. Never resubmit on acknowledgement.
        setConfirmation(null);
        setToast(null);
        setOverlay({ kind: "revision", order: latest, conflict: true });
        return;
      }
      if (
        !latest ||
        deliveryChanged(before,latest,customerReplies?.[before.id]) || model.readonly || holdByOrder.has(before.id) || !!waitOrders.get(before.id)?.length
      ) {
        setConfirmation(null);
        show("تغيّرت بيانات الطلب. افتحه مجددًا وراجع المبلغ والحالة.", true);
        return;
      }
    }
    confirmFlight.current = true;
    setConfirming(true);
    setConfirmationError("");
    try {
      await confirmation.work();
      setConfirmation(null);
    } catch (e) {
      setConfirmationError((e as Error).message);
    } finally {
      confirmFlight.current = false;
      setConfirming(false);
    }
  };
  const openBasket = () => {
    setBasketError("");
    setToast(null);
    setOverlay({ kind: "basket" });
  };
  const pick = async (key: string) => {
    if (!data) return;
    setBasketError("");
    try {
      await model.savePrepared((saved) => {
        const row = pickingRows(data.orders, saved).find(
          (item) => item.key === key,
        );
        return row ? markPrepared(row, saved, row.remaining > 0) : saved;
      });
      if (prefs.haptics && Platform.OS !== "web")
        void Haptics.selectionAsync().catch(() => {});
    } catch (e) {
      setBasketError((e as Error).message);
    }
  };
  const enablePush = async (announce = true) => {
    try {
      await model.mutate(() => push.enable(true));
      if (announce) show("الإشعارات مفعلة لهذا الحساب");
    } catch (e) {
      if (!announce) throw e;
      show((e as Error).message, true);
    }
  };
  const checkUpdates = async () => {
    try {
      const target = await updates.check();
      if (target) setDismissedUpdate(target.versionCode);
      else show("تطبيقك محدّث");
    } catch (e) {
      show((e as Error).message, true);
    }
  };
  const refreshData = async () => {
    if (refreshFlight.current) return;
    refreshFlight.current = true;
    setRefreshing(true);
    try {
      await model.refresh();
    } finally {
      refreshFlight.current = false;
      setRefreshing(false);
      setRefreshed((n) => n + 1);
    }
  };
  // Pulling to refresh also brings in the orders waiting behind «طلبات جديدة» (the header button keeps the list still).
  const refreshControl: Refresh = { refreshing, onRefresh: () => void refreshData().then(() => setBaseline(null)) };
  // Saved login with biometrics (3.2.0): checked once per launch for the signed-in account, and again after five
  // minutes in the background. Logout, another account or new fingerprints remove it.
  // «مبروك يا كابتن!»: one window per tier per month, asked for only at a calm moment.
  const celebration = useIncentiveCelebration({
    owner: data?.owner ?? null,
    device: phoneId || "device",
    haptics: prefs.haptics,
    calm: !!phoneId && calmMoment({
      loaded: !!data && !model.loading && !model.opening, readonly: model.readonly, gated: !!model.gate || !!model.stopped, locked: bioLocked,
      busy: model.busy, overlay: !!overlay, confirmation: !!confirmation, updatePrompt: !!updatePrompt, arranging: !!arrange || lensOpen || densityOpen || areaOrderOpen, screen,
    }),
  });
  const awayAt = useRef(0);
  useEffect(() => {
    if (!owner) return;
    let live = true;
    void biometric.owner().then((saved) => {
      if (!live) return;
      setBioChecked(owner);
      if (!saved) { setBioOwner(null); setBioLocked(false); return; }
      if (saved !== owner) {
        void biometric.disable();
        return;
      }
      setBioOwner(saved);
      setBioLocked(true);
    });
    return () => { live = false; };
  }, [owner]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") awayAt.current = Date.now();
      else if (state === "active" && bioOwner && bioOwner === owner && awayAt.current && Date.now() - awayAt.current > 5 * 60 * 1000) setBioLocked(true);
    });
    return () => sub.remove();
  }, [bioOwner, owner]);
  const exchangeReady = !!owner && bioChecked === owner && !bioLocked && !model.gate && !model.stopped;
  const noticeReady = exchangeReady && !model.loading && !model.opening && !model.busy && !confirmation && !updatePrompt &&
    !arrange && (!overlay || overlay.kind === "details");
  const readNotice = useEffectEvent(async (id: string, active: () => boolean) => {
    if (!data) return;
    const captain = data.captain.id;
    const current = () => model.validateAccount(data.owner, captain, model.accountEpoch);
    try {
      if (!await current() || !active()) return;
      // An old push may refer to a reassigned order. Refresh its assignment
      // online; offline, only use the signed-in captain's own snapshot.
      const order = model.readonly ? data.orders.find((o) => o.id === id) : await api.order(id, captain);
      if (!await current() || !active()) return;
      if (order?.id === id && order.captain_id === captain) setOverlay({ kind: "details", order });
      else show("هذا الطلب غير متاح لحسابك الحالي أو غير محفوظ على الجهاز", true);
    } catch {
      if (active()) show("تعذّر فتح الطلب. تحقّق من الاتصال ثم افتحه من الإشعارات.", true);
    }
  });
  useEffect(() => {
    if (!notice) return;
    const expired = notice.epoch !== model.accountEpoch || (notice.owner && notice.owner !== owner);
    if (!expired && !noticeReady) return;
    let live = true;
    void Promise.resolve().then(async () => {
      if (live && !expired) await readNotice(notice.id, () => live);
      if (live) setNotice((pending) => pending === notice ? undefined : pending);
    });
    return () => { live = false; };
  }, [notice, owner, model.accountEpoch, noticeReady]);
  const openExchange = (target: ExchangeNotice & { owner: string }) => {
    if (!exchangeReady || target.owner !== owner) return;
    if (exchangeBusy.current || investBusy.current || shipBusy.current || payBusy.current || roundBusy.current || confirming) {
      show("أكمل العملية الحالية ثم افتح المهمة من جرس الإشعارات.");
      return;
    }
    const proceed = () => {
      setExchangeTarget({ ...target, generation: model.accountEpoch, request: ++exchangeRequest.current });
      setOverlay(null);
      go("exchanges", "forward");
    };
    if (screen === "preferences" && prefsGuard.current?.(proceed)) return;
    proceed();
  };
  useExchangeNotice(owner, exchangeReady && !model.loading && !model.opening && !model.busy && !confirmation, openExchange);
  const signOut = async () => {
    await biometric.disable();
    setBioOwner(null);
    setBioLocked(false);
    await model.logout();
  };
  const toggleBiometric = async (on: boolean) => {
    if (!owner) return;
    try {
      if (on) {
        await biometric.enable(owner);
        setBioOwner(owner);
        show("حُفظ الدخول بالبصمة على هذا الجهاز");
      } else {
        await biometric.disable();
        setBioOwner(null);
        show("أُلغي حفظ الدخول بالبصمة");
      }
    } catch {
      show(on ? "لم يكتمل التحقق، فبقي حفظ الدخول متوقفاً" : "تعذّر إلغاء الحفظ", true);
    }
  };
  const openBell = () => {
    setToast(null);
    root.current?.measureInWindow((rootX, rootY) => {
      bell.current?.measureInWindow((x, y, width, height) =>
        setOverlay({
          kind: "notifications",
          anchor: { x: x - rootX, y: y - rootY, width, height },
        }),
      );
    });
  };
  /* ---- captain 3.x operations ---- */
  const loadSale = useCallback(() => {
    setSaleError("");
    setSaleProducts(null);
  }, []);
  const hasData = Boolean(data);
  const hasCart=cart.length>0;
  const saleCartKeys=JSON.stringify(cart.map(row=>row.product.id));
  useEffect(()=>{
    if(!saleProducts)return;
    return watchReading("stock",()=>{
      if(hasCart)setStockChanged(true);
      else loadSale();
    });
  },[saleProducts,hasCart,loadSale]);
  useEffect(()=>{
    if(screen==="preferences" || !saleReturn)return;
    let active=true;
    queueMicrotask(()=>{
      if(!active)return;
      setSaleReturn(false);
      if(screen==="sale"&&hasCart)setOverlay({kind:"cart"});
    });
    return ()=>{active=false;};
  },[screen,saleReturn,hasCart]);
  const configureSale=()=>{
    setSaleReturn(overlay?.kind==="cart");
    setOverlay(null);
    navigate("preferences");
  };
  useEffect(() => {
    if (screen !== "sale" || !hasData || saleProducts !== null || saleError || model.readonly) return;
    let live = true;
    api
      .saleCatalog(JSON.parse(saleCartKeys) as string[])
      .then((v) => { if (!live) return; setSaleFamilies(v.categories);setSaleProducts(v.products);
        setCart(lines=>lines.length?refreshCart(lines,v.products):lines);
        setStockChanged(false);
        setSaleTiers(readBasketTiers(v.basket_offers)); setSaleOrderTiers(readOrderTiers(v.order_offers)); setSaleDaily(v.daily_deals ?? null); })
      .catch((e) => live && setSaleError(e.message));
    return () => {
      live = false;
    };
  }, [screen, hasData, saleProducts, saleError, model.readonly,saleCartKeys]);
  const measure = (ref: React.RefObject<any>) =>
    new Promise<Rect | null>((resolve) => {
      const node = ref.current;
      if (!node?.measureInWindow) return resolve(null);
      node.measureInWindow((x: number, y: number, width: number, height: number) => resolve(width ? { x, y, width, height } : null));
    });
  const addToCart = async (p: CatalogProduct, from: Rect | null) => {
    if (cart.length >= 100 && !cart.some(l => l.product.id === p.id)) {
      show("الحد الأقصى 100 صنف في البيع الواحد", true);
      return;
    }
    setCart((c) =>
      c.some((l) => l.product.id === p.id)
        ? c.map((l) => (l.product.id === p.id ? { ...l, qty: Math.min(l.qty + 1, privateQtyMax(p)) } : l))
        : [...c, { product: p, qty: 1, profit: suggestion(p,prefs) }],
    );
    if (prefs.haptics && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {});
    if (!motion || !from) return;
    const window = Dimensions.get("window");
    const origin = (await measure(root)) || { x: 0, y: 0, width: 0, height: 0 };
    const to = (await measure(cartAnchor)) || { x: 34, y: window.height - insets.bottom - 150, width: 36, height: 36 };
    const shift = (r: Rect) => ({ ...r, x: r.x - origin.x, y: r.y - origin.y });
    setFlight({ from: shift(from), to: shift(to), image: p.image, label: p.name, key: nextFlightKey() });
  };
  const submitSale = async (note: string, gift: string | null) => {
    try {
      const from = await measure(cartAnchor);
      const result = await model.mutate(() => api.submitSale(saleRequest.current, cartPayload(cart, prefs.privateProfit), note, gift));
      saleRequest.current = randomUUID();
      setCart([]);
      setSaleGift(null); setSaleNote(""); setStockChanged(false);
      setOverlay(null);
      setSaleProducts(null);
      if (!prefs.saleAgain) {
        setLanding({ id: result.order_id, from });
        setQuery("");
        navigate("orders");
        list.current?.scrollToOffset({ offset: 0, animated: false });
      }
      // With the basket gift the server gave it (its own word, after the sale).
      const added = basketChosen(readBasket(result.basket));
      show(added ? `أُنشئ الطلب الخاص #${result.order_no} مع هدية السلة: ${basketGift({ get_qty: added.get_qty, gift_name: added.name })}` : `أُنشئ الطلب الخاص #${result.order_no}`);
    } catch (e) {
      show((e as Error).message, true);
    }
  };
  // A refusal is said inside the sheet, by its save button, in the server's own words (an offer's condition, for one):
  // the sheet throws it back to the form instead of a passing toast.
  const saveEdit = async (o: Order, items: { product_id: string; qty: number }[], note: string, dropGifts = false) => {
    const r = await model.mutate(() => api.editOrder(o.id, items, note, dropGifts), undefined, { kind: "order", id: o.id });
    setOverlay(null);
    const gifts = !!r.gifts_removed?.length;
    show(r.request ? `حُفظ التعديل؛ منتجات بانتظار تسعير المسوّقة${gifts ? "، وأُزيلت القطع المجانية" : ""}`
      : gifts ? "حُفظ التعديل وأُزيلت القطع المجانية" : r.changed ? "حُفظ تعديل المنتجات" : "لا تغييرات على المنتجات");
  };
  const nextAfter = (done: Order) =>
    work
      .filter((o) => o.id !== done.id && ["in_delivery", "assigned"].includes(o.status))
      .sort((a, b) => Number(b.status === "in_delivery") - Number(a.status === "in_delivery") || Date.parse(a.created_at) - Date.parse(b.created_at))[0];
  const salesLoad = useCallback((days: number) => api.salesSummary(days), []);
  const quiet = (work: () => Promise<unknown>, message: string) => run(work, message, false).catch(() => {});
  const cartSum = cartTotals(cart, prefs.privateProfit);
  const stockActions = (
      <Band style={{...s.row,paddingHorizontal:3,paddingVertical:2,gap:0}}>
        {data?.holds!==undefined&&!model.readonly&&
          <Pressable testID="stock-supply" accessibilityLabel="طلب من مسؤول التوريد" accessibilityRole="button"
            style={[s.row,{flex:1,minHeight:48,justifyContent:"center",gap:5}]} onPress={()=>openSupply(screen==="stock-transfers"||screen==="stock-invoices"?screen:"stock")}>
            <Icon name="truck" size={17} color={colors.accent}/><Text style={{color:"#fff",fontWeight:"700",fontSize:13,flexShrink:1}}>طلب توريد{data.holds.length?" "+data.holds.length:""}</Text>
          </Pressable>}
        {data?.peerAvailable&&<Pressable testID="peer-new-stock" accessibilityLabel="مناقلة لكابتن" accessibilityRole="button" onPress={()=>openPeer("stock")}
          style={[s.row,{flex:1,minHeight:48,justifyContent:"center",gap:7,borderRightWidth:1,borderRightColor:"#ffffff40"}]}>
          <Icon name="swap" size={16} color={colors.accent}/><Text style={{fontWeight:"700",color:"#fff",fontSize:14}}>مناقلة</Text>
        </Pressable>}
        {data&&<StockCount key={data.captain.id} data={data}/>}
      </Band>
  );
  const stockHeader = (
    <View style={{gap:7}}>
      <View accessibilityRole="tablist" style={[s.row,{gap:0,borderBottomWidth:1,borderBottomColor:colors.border}]}>
        {([["stock","الجرد","الجرد"],["stock-transfers","الوارد","المناقلات الواردة"],["stock-invoices","الفواتير","فواتير المنتجات"]] as const).map(([key,title,label])=>
          <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected:screen===key}}
            onPress={()=>{setTransferTarget(undefined);navigate(key,"fade")}}
            style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",borderBottomColor:screen===key?colors.primary:"transparent",borderBottomWidth:3}}>
            <Text style={{fontWeight:"700",fontSize:14,color:screen===key?colors.primary:colors.muted}}>{title}</Text>
          </Pressable>)}
      </View>
      {screen!=="stock"&&stockActions}
      {!!data?.waitSupply?.length&&<Button testID="stock-pickup" label={`قائمة الاستلام · ${pickupCount(pickup) ? pickupCount(pickup) + " للاستلام" : waitOrders.size + " بانتظار التوفّر"}`}
          icon="boxes" outline onPress={() => setOverlay({ kind: "pickup" })} />}
    </View>
  );
  let page: React.ReactNode = null;
  if (data) {
    const renderStop=(item:Order,joined?:"last"|"middle",lead=false)=>(
            <OrderCard
              key={item.id + prefs.cards}
              order={item} express={rapid.get(item.id)}
              stock={data.stock}
              onDoor={(o)=>setOverlay({kind:"door",order:o})}
              onDial={dialOrder}
              joined={joined} lead={lead} showArea={screen==="home"||!lens.group||!!query.trim()}
              customerReply={customerReplies?.[item.id]}
              // The list is filtered to this state already (outside a search): the card does not repeat «جديد».
              statusShown={screen==="home" || !!query.trim() || statusLook(item).label !== filters.find((f) => f.key === filter)?.label}
              currency={currency}
              business={business}
              country={data.settings.phone_country || ""}
              captain={data.captain.name}
              requests={data.prices}
              changing={changingOrder === item.id}
              actionsDisabled={
                model.busy || model.readonly || Boolean(changingOrder)
              }
              onAction={(o, k) => changeStatus(o, k)}
              onDetail={(o) => setOverlay({ kind: "details", order: o })}
              onStatus={(o) => setOverlay({ kind: "status", order: o })}
              onHandoff={(o) => setOverlay({ kind: "handoff", order: o })}
              onEdit={(o) => setOverlay({ kind: "edit", order: o })}
              onError={(m) => show(m, true)}
              ops={ops ? {
                call: byOrder.get(item.id)?.call, postpone: byOrder.get(item.id)?.postpone, revision: revByOrder.get(item.id),
                decision: decByOrder.get(item.id), area: item.area_id ? areaById.get(item.area_id)?.name : null,
                province: item.area_id ? areaById.get(item.area_id)?.province : null, now,
              } : undefined}
              onOps={ops ? (kind, o) => (kind === "resume" ? void resume(o) : setOverlay({ kind, order: o })) : undefined}
              onPlan={model.readonly ? undefined : (o) => setOverlay({ kind: "plan", order: o, start: false })}
              hold={holdByOrder.get(item.id)}
              onHold={(o) => setOverlay({ kind: "hold", order: o, hold: holdByOrder.get(o.id) })}
              wait={waitOrders.get(item.id)}
              onWait={(o) => setOverlay({ kind: "wait", order: o })}
              ready={readyOrders.has(item.id)}
              onReady={(o) => hideReady(o.id)}
              onPayment={model.readonly ? undefined : (kind, o) => setOverlay(kind === "confirm" ? { kind: "payment", order: o } : { kind: "payment-method", order: o })}
            />
    );
    if (screen === "home") {
      page = (
        <Dashboard onRapidChange={setRapid} onRing={() => navigate("ring")} roundClosedAt={roundClosed.at} onRound={() => navigate("round")}
          dueCall={o=>isDue(byOrder.get(o.id)?.call,now)}
          postponed={o=>!!byOrder.get(o.id)?.postpone}
          hasCall={o=>!!byOrder.get(o.id)?.call||isDue(byOrder.get(o.id)?.postpone,now)}
          hasBlock={o=>holdByOrder.has(o.id)||waitOrders.has(o.id)||unseen(revByOrder.get(o.id))}
          renderStop={renderStop} replies={customerReplies||undefined} readonly={model.readonly} areas={ops?.areas} provinces={ops?.provinces}
          onSale={()=>navigate("sale")} separateShipping={showShip}
          followups={followSummary}
          onFollowups={(f) => { setQuery(""); setFilter(f); setLimit(100); navigate("orders"); }}
          data={data}
          remaining={remaining}
          preparationTotal={preparationTotal}
          hideBalance={prefs.hideBalance}
          refresh={refreshControl}
          onOrders={(status) => {
            setQuery("");
            setFilter(status);
            setLimit(100);
            navigate("orders");
          }}
          onAccount={() => navigate("account")}
          onStock={(f) => {
            navigate("stock");
            setStockFilter(f);
          }}
          onBasket={openBasket}
          onOrder={(order) => setOverlay({ kind: "details", order })}
          onAction={(order, to) => changeStatus(order, to)}
          top={
            <>
              {!!data.exchangeAttention && <WorkAction label={"مهام تبديل بانتظارك (" + data.exchangeAttention + ")"} icon="swap" onPress={() => navigate("exchanges")} testID="home-exchanges"/>}
              {!!data.peerAttention && <WorkAction label={`عمليات بانتظارك (${data.peerAttention})`} icon="inbox" onPress={() => openPeer()}/>}
              <WaitFollowEntry orders={waitOrders.size} products={pickupCount(pickup)} ready={readyOrders.size} onPress={() => setOverlay({ kind: "pickup" })} />
              <IncomingHandoffs
                items={data.workbench?.incoming || []}
                currency={currency}
                busy={model.busy || model.readonly}
                onDecide={(h, accept) =>
                  void quiet(() => api.decideHandoff(h.id, accept), accept ? `قبلت الطلب #${h.order_no}؛ صار في طلباتك` : "رفضت الإسناد")
                }
              />
              {!!data.withdrawals?.open.length &&
                <WorkAction label={`طلبات القبض معك (${data.withdrawals.open.length})`} icon="cash" onPress={() => navigate("withdrawals")}/>}
              {/* Cash to collect for a wallet: the opposite direction of a pickup, so its own mark and words. */}
              {invest.open > 0 &&
                <WorkAction label={`إيداعات محفظة بانتظار استلامك (${invest.open})`} icon="walletin" onPress={() => navigate("invest-deposits")} testID="home-invest-deposits"/>}
            </>
          }
        />
      );
    } else if (screen === "orders" && arrange) {
      page = renderArrange();
    } else if (screen === "orders" && ordersMode === "shipping") {
      page = (
        <ShippingSection
          key={settingsOwner}
          orders={work}
          due={shippingDue}
          companies={shippingCompanies}
          country={data.settings.phone_country || ""}
          template={prefs.pickupReminderTemplate}
          reminded={remindedIds}
          matches={shippingMatches}
          areas={ops?.areas}
          provinces={ops?.provinces}
          readonly={model.readonly}
          refresh={refreshControl}
          currency={currency}
          onRemind={markReminder}
          onReassign={(o) => setOverlay({ kind: "reassign", order: o })}
          onOpenShipping={(o) => setOverlay({ kind: "shipping", order: o })}
          onOpenOrder={(id) => void openOrder(id)}
          onError={(m) => show(m, true)}
          renderCard={(o, extra) => (
            <OrderCard
              key={o.id + prefs.cards}
              order={o} express={rapid.get(o.id)}
              currency={currency}
              business={business}
              country={data.settings.phone_country || ""}
              captain={data.captain.name}
              requests={data.prices}
              changing={changingOrder === o.id}
              actionsDisabled={model.busy || model.readonly || Boolean(changingOrder)}
              onAction={(x, k) => changeStatus(x, k)}
              onDetail={(x) => setOverlay({ kind: "details", order: x })}
              onStatus={(x) => setOverlay({ kind: "status", order: x })}
              onError={(m) => show(m, true)}
              {...extra}
            />
          )}
          initialList={scrollMemory.shipping()}
          onRememberList={scrollMemory.remember}
        />
      );
    } else if (screen === "orders") {
      const filtered = shownOrders;
      const freshBadge = freshOrders.length > 0 ? (
        <Pressable testID="fresh-orders" accessibilityRole="button" accessibilityLabel={`طلبات جديدة (${freshOrders.length})، اضغط لعرضها`}
          onPress={applyFresh}
          style={({ pressed }) => [s.row, { gap: 5, minHeight: 48, paddingHorizontal: 10, borderRadius: 16,
            maxWidth: "100%", backgroundColor: colors.navy, opacity: pressed ? 0.85 : 1 }]}
        >
          <Icon name="inbox" size={16} color="#fff" />
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ flexShrink: 1, color: "#fff", fontWeight: "700", fontSize: 13 }}>
            {freshOrders.length===1?"طلب جديد · اضغط لعرضه":"طلبات جديدة ("+freshOrders.length+")"}
          </Text>
        </Pressable>
      ) : null;
      // «حسب المنطقة» in every state (3.7): headers by the real area and province ids, in the captain's own order of
      // areas when he arranged them; folded groups remembered.
      const grouped = lens.group && !query.trim();
      const folded = new Set(prefs.collapsedAreas.split(",").filter(Boolean));
      const groups = grouped ? orderBy(groupByArea(filtered, ops?.areas, ops?.provinces), (g) => g.key, parseIdList(prefs.areaOrder)) : [];
      const focusIndex=groups.findIndex(g=>g.key===areaFocus);
      const visibleGroups=focusIndex>=0?[groups[focusIndex]]:groups;
      const selectedOrders=focusIndex>=0?groups[focusIndex].orders:filtered;
      const collectable=(o:Order)=>{
        const r=customerReplies?.[o.id];
        return isShipping(o)||r?.approval==="unknown"||r?.approval==="dispute"||r?.review?0:cashDue(o);
      };
      const amountDue=selectedOrders.reduce((n,o)=>n+collectable(o),0);
      const pieces=selectedOrders.reduce((n,o)=>n+o.order_items.reduce((v,i)=>v+Number(i.qty),0),0);
      const paused=selectedOrders.filter(o=>collectable(o)===0&&cashDue(o)>0&&!isShipping(o)).length;
      const fieldList=!query.trim()&&!!customerReplies&&!!selectedOrders.length&&selectedOrders.some(o=>customerReplies[o.id])&&selectedOrders.every(o=>!isShipping(o)&&openStatuses.includes(o.status));
      const basketInHeader = !query.trim() && filter!=="in_delivery" && rows.length > 0;
      type Row = Order | { header: true; rank:number; key: string; area: string; province: string | null; showProvince: boolean; count: number; pieces: number; due: number; open: boolean };
      const rowsData: Row[] = grouped
        ? visibleGroups.flatMap((g,i) => [{ header: true as const, rank:(focusIndex>=0?focusIndex:i)+1, key: "area-" + g.key, area: g.area, province: g.province, showProvince: g.showProvince,
            count: g.orders.length, pieces: g.pieces, due: g.orders.reduce((n, o) => n + collectable(o), 0), open: focusIndex>=0||!folded.has(g.key) }, ...(focusIndex<0&&folded.has(g.key) ? [] : g.orders)])
        : filtered.slice(0, limit);
      // A section forms one continuous card. Only join groups whose rows all
      // have a reply so that a legacy/shipping row keeps its original spacing.
      const joinedRows = new Map<string,"middle"|"last">();
      const joinedHeaders = new Set<string>();
      if (grouped && lens.joined && customerReplies) {
        for (const g of visibleGroups) {
          if (!g.orders.every(o => customerReplies[o.id] && !isShipping(o) && openStatuses.includes(o.status))) continue;
          joinedHeaders.add("area-" + g.key);
          g.orders.forEach((o,k) => joinedRows.set(o.id,k===g.orders.length - 1 ? "last" : "middle"));
        }
      }
      const orderedFilters = orderBy(filters, f=>f.key, parseIdList(prefs.statusOrder,20));
      const slots=(width<388||prefs.font==="large"||fontScale>1.16||orderedFilters.some(f=>(counts[f.key]||0)>99))?2:width<540?3:4;
      const front=orderedFilters.filter(f=>primaryFilters.includes(f.key)||f.key==="postponed"&&!!counts[f.key]).slice(0,slots);
      const picked=orderedFilters.find(f=>f.key===filter);
      if(picked&&!front.includes(picked)) front.splice(slots-1,1,picked);
      const selectStatus = (key:OrderFilter)=>{
        setShowMoreFilters(false);setFilter(key); focusArea(""); showTotals(false);
        setLimit(100); list.current?.scrollToOffset({offset:0,animated:false});
      };
      const statusRow=(label:string,count:number,key:OrderFilter)=>{
        const selected=filter===key;
        return <Pressable key={key} accessibilityRole="button" accessibilityState={{selected}}
          testID={"filter-"+key} accessibilityLabel={"حالة "+label}
          onPress={()=>selectStatus(key)} style={({pressed})=>[s.row,{gap:10,minHeight:52,borderRadius:14,paddingHorizontal:14,paddingVertical:7,
          backgroundColor:selected||pressed?colors.soft:colors.card}]}>
          <View style={{width:22,height:22,borderRadius:11,alignItems:"center",justifyContent:"center",borderColor:selected?colors.primary:colors.border,borderWidth:1.5}}>
          {selected&&<View style={{height:12,width:12,borderRadius:6,backgroundColor:colors.primary}}/>}</View>
          <Text style={{flex:1,fontWeight:selected?"700":"500",color:selected?colors.primary:colors.text,fontSize:15}}>{label}</Text>
          <Text style={{fontWeight:"700",color:colors.primary,fontSize:15}}>{count}</Text>
        </Pressable>;
      };
      const allFolded = groups.length>0 && groups.every(g=>folded.has(g.key));
      const foldVisible=()=>{
        const next=new Set(folded);
        for(const g of groups) {
          if(allFolded)next.delete(g.key);else next.add(g.key);
        }
        void model.savePreferences({collapsedAreas:[...next].join(",")});
      };
      const toggleArea = (key: string) => {
        if(focusIndex>=0){focusArea("");return;}
        const k = key.replace(/^area-/, ""), next = new Set(folded);
        if (next.has(k)) next.delete(k); else next.add(k);
        void model.savePreferences({ ...prefs, collapsedAreas: [...next].join(",") });
      };
      page = (
        <Pull refresh={refreshControl}>
        <View style={{ flex: 1 }}>
        <FlatList
          // A status switch starts at the top. Do not anchor the new area headers to a removed
          // row from the previous status. Searches and live events keep the same list and focus.
          key={Platform.OS === "android" ? filter : "orders"}
          ref={list}
          testID="orders-list"
          // On Android a sticky section turns clipping off internally. Keep it off even when
          // temporarily empty so the next header and its rows aren't left detached.
          removeClippedSubviews={false}
          windowSize={9} initialNumToRender={7} maxToRenderPerBatch={6}
          data={rowsData as Order[]}
          stickyHeaderIndices={grouped ? rowsData.flatMap((r,n)=>"header" in r?[n+1]:[]) : undefined}
          keyExtractor={(o) => ("header" in o ? (o as unknown as { key: string }).key : o.id)}
          extraData={[prefs, ops, now, flash, customerReplies,rapid]}
          // The card the captain looks at keeps its place when cards above it change or leave (3.4).
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
          onScrollBeginDrag={() => setScrolling(true)}
          onMomentumScrollEnd={() => setScrolling(false)}
          onScrollEndDrag={() => setTimeout(() => setScrolling(false), 400)}
          contentOffset={deliveryState.initial}
          onScroll={(e) => {
            scrollMemory.scroll(e.nativeEvent.contentOffset.y);
            const d = scrollMemory.offset() > Math.max(320, deliveryHeaderHeight.current);
            if (d !== deep) setDeep(d);
          }}
          scrollEventThrottle={64}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={[
            s.content,
            { gap: 0, paddingHorizontal:12,paddingTop:4, paddingBottom: filter === "in_delivery" ? 112 : 32 },
          ]}
          ItemSeparatorComponent={({leadingItem}:{leadingItem:Row}) => {
            if ("header" in leadingItem && leadingItem.open && joinedHeaders.has(leadingItem.key)) return null;
            if (!("header" in leadingItem) && joinedRows.get(leadingItem.id)==="middle")
              return <View style={{backgroundColor:colors.card,borderColor:colors.primary,borderLeftWidth:1,borderRightWidth:1,paddingHorizontal:10}}>
                <View style={{height:1,backgroundColor:colors.border}}/>
              </View>;
            return <View style={{height:"header" in leadingItem?5:10}}/>;
          }}
          ListHeaderComponent={
            <View style={{ gap: fieldList?3:5, marginBottom: fieldList?4:6 }} onLayout={(e) => {
              deliveryHeaderHeight.current = e.nativeEvent.layout.height;
              setDeep(scrollMemory.offset() > Math.max(320, deliveryHeaderHeight.current));
            }}>
              <Express mode="jobs" onRing={() => navigate("ring")} hideBalance={prefs.hideBalance} onRapidChange={setRapid} orders={data.orders} disabled={model.readonly} open={id=>void openOrder(id)} refresh={refreshControl.onRefresh}/>
              <PrivateSection
                orders={privateOrders}
                currency={currency}
                landing={landing}
                onLanded={() => setLanding(null)}
                busy={model.busy || model.readonly || Boolean(changingOrder)}
                onDeliver={(o) => changeStatus(o, "delivered")}
                onOpen={(o) => setOverlay({ kind: "details", order: o })}
              />
              {!!data.exchangeAttention && <WorkAction label={"مهام تبديل بانتظارك (" + data.exchangeAttention + ")"} icon="swap" onPress={() => navigate("exchanges")} testID="orders-exchanges"/>}
              {showSwitcher&&!switchBelowHeader&&<View accessible accessibilityRole="header" accessibilityLabel="الطلبات" style={{ position: "absolute", top: 0, right: 0, width: 1, height: 1 }} />}
              <View style={[s.row, { gap: 4, flexWrap: searchOnOwnRow ? "wrap" : "nowrap" }]}>
                <View
                  style={[
                    s.row,
                    s.input,
                    { flex: 1, minWidth: searchOnOwnRow ? "100%" : 0, minHeight: 48, backgroundColor: colors.card, paddingVertical: 0, paddingHorizontal: 8, gap: 4 },
                  ]}
                >
                  <Icon name="search" color={colors.muted} />
                  <TextInput
                    testID="orders-search"
                    accessibilityLabel="بحث في الطلبات"
                    accessibilityHint="اسم الزبون أو المنطقة أو المنتج أو الهاتف أو رقم الطلب"
                    placeholder={width<365?"ابحث عن طلب":"رقم، اسم أو منطقة"}
                    placeholderTextColor={colors.muted}
                    value={query}
                    onChangeText={(v) => {
                      setQuery(v);
                      setLimit(100);
                    }}
                    style={{
                      flex: 1,
                      textAlign: "right",
                      minWidth: 0,
                      fontSize: 15,
                      color: colors.text,
                      minHeight: 44,
                    }}
                  />
                  {query && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="مسح البحث"
                      onPress={() => setQuery("")}
                      style={s.iconButton}
                    >
                      <Icon name="x" size={18} />
                    </Pressable>
                  )}
                </View>
                <View style={[s.row, { gap: 4 }]}>
                  {/* 3.7: hold two seconds to arrange; the state's sort is the labelled chip under the states. */}
                  {!fieldList && !query.trim() && filter !== "postponed" && lensKey !== "done" && (
                    <HoldToArrange testID="arrange-hold" onHint={(kind, at = 0) => setArrangeHint({ kind, at })} onStart={() => startArrange(grouped && lens.sort !== "manual" ? "areas" : "orders")} />
                  )}
                  {!query.trim()&&<Pressable
                    accessibilityRole="button" testID="orders-view"
                    accessibilityLabel="تخصيص عرض الطلبات"
                    onPress={() => setDensityOpen(true)}
                    style={[s.iconButton,s.row,{width:width<360?48:86,justifyContent:"center",gap:6,borderColor:colors.primary}]}
                  >
                    <Icon name="sliders" size={18} />
                    {width>=360&&<Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>العرض</Text>}
                  </Pressable>}
                  {basketInHeader && <Pressable testID="orders-picking" accessibilityRole="button"
                    accessibilityLabel={remaining ? "سلة المنتجات · " + remaining : "سلة المنتجات · جاهزة"}
                    onPress={openBasket} style={({ pressed }) => [s.iconButton, pressed && {backgroundColor:colors.soft}]}>
                    <View style={{marginTop:5,marginRight:4}}><Icon name="cart" size={21} /></View>
                    <View style={{position:"absolute",top:4,right:3,minWidth:18,height:18,paddingHorizontal:3,borderRadius:9,
                      alignItems:"center",justifyContent:"center",backgroundColor:remaining?colors.accent:colors.successFill}}>
                      {remaining ? <Text style={{fontWeight:"700",fontSize:11,lineHeight:14,color:colors.onAccent}}>{remaining>99?"99+":remaining}</Text>
                        : <Icon name="checkc" size={15} color={colors.green}/>}
                    </View>
                  </Pressable>}
                </View>
              </View>
              {!query.trim()&&<>
                <View style={[s.row,{gap:5}]}>
                  {front.map(({key,label})=><LineTab key={key} label={label} accessibleName={"حالة "+label} active={filter===key} count={counts[key]||0} fit select={()=>selectStatus(key)}/>)}
                  <Pressable accessibilityRole="button" accessibilityLabel="المزيد من الحالات"
                    testID="all-statuses" aria-expanded={showMoreFilters} accessibilityState={{expanded:showMoreFilters}} onPress={()=>setShowMoreFilters(true)}
                    style={({pressed})=>[s.row,{gap:4,minHeight:48,paddingHorizontal:6,borderRadius:12,backgroundColor:pressed||showMoreFilters?colors.soft:"transparent"}]}>
                    <Text style={{fontWeight:"700",fontSize:13,color:colors.primary}}>{width<355&&prefs.font==="large"?"المزيد":"الحالات"}</Text>
                    <Icon name="chev" size={14}/>
                  </Pressable>
                </View>
                {showMoreFilters&&<Modal visible transparent onRequestClose={()=>setShowMoreFilters(false)}><Sheet edge title="حالات الطلبات" testID="filter-list" onClose={()=>setShowMoreFilters(false)}>
                  <View style={{gap:4}}>
                    {orderedFilters.map(({key,label})=>statusRow(label,counts[key]||0,key))}
                  </View>
                </Sheet></Modal>}
              </>}
              {fieldList?<><Band style={{paddingVertical:6,paddingHorizontal:12}}>
                <Pressable testID="orders-amount" accessibilityRole="button" aria-expanded={totalsOpen} accessibilityState={{expanded:totalsOpen}}
                  accessibilityHint="عرض تفاصيل التحصيل وأدوات ترتيب الجولة" onPress={()=>showTotals(!totalsOpen)}
                  style={({pressed})=>[s.row,{minHeight:50,gap:8,justifyContent:"space-between",opacity:pressed?.78:1}]}>
                  <View style={{flex:1,gap:1}}>
                    <Text style={{fontSize:13,color:colors.headerText}}>التحصيل المتوقّع</Text>
                    <Text testID="due-value" style={{color:"#fff",fontSize:width<355||prefs.font==="large"||amountDue>=10000000?17:22,fontWeight:"700",fontVariant:["tabular-nums"]}}>
                      {prefs.hideBalance?"••••":<>{money(amountDue,"")}<Text style={{fontWeight:"700",fontSize:13,color:"#fff"}}>{" "+currency}</Text></>}
                    </Text>
                  </View>
                  <View style={{maxWidth:width<360?"46%":"52%",gap:2}}>
                    <Text style={{fontSize:13,fontWeight:"700",color:"#fff"}}>{countAr(selectedOrders.length,ORDERS)}{width>=350&&prefs.font!=="large"?" · "+countAr(pieces,PIECES):""}</Text>
                    <View style={[s.row,{gap:6}]}>
                      <Icon name="sort" size={15} color={colors.accent}/>
                      <Text style={{fontSize:13,color:"#fff",flexShrink:1}}>{width<355?(totalsOpen?"طيّ":"تفاصيل"):totalsOpen?"طيّ التفاصيل":"تفاصيل وترتيب"}</Text>
                      <View style={{transform:[{rotate:totalsOpen?"180deg":"0deg"}]}}><Icon name="chev" size={13} color="#fff"/></View>
                    </View>
                  </View>
                </Pressable>
              </Band>
              {totalsOpen&&<View style={[s.card,{padding:11,gap:6}]}>
                {(width<350||prefs.font==="large")&&<Text style={s.muted}>مجموع القطع · {countAr(pieces,PIECES)}</Text>}
                {groups.length>1&&visibleGroups.map(g=><View key={g.key} style={[s.row,{justifyContent:"space-between",gap:6}]}>
                  <Text style={{flex:1,fontSize:14}}>{g.area}{g.showProvince?" · "+g.province:""}</Text>
                  <Text style={{fontWeight:"700",fontSize:14}}>{prefs.hideBalance?"••••":money(g.orders.reduce((n,o)=>n+collectable(o),0),currency)}</Text>
                </View>)}
                {!!paused&&<Text style={[s.muted,{color:colors.warning}]}>استُبعد من التحصيل {countAr(paused,ORDERS)} بانتظار المراجعة</Text>}
                <View style={[s.row,{gap:4,flexWrap:"wrap",justifyContent:"space-between"}]}>
                  <Pressable testID="group-area" accessibilityRole="switch" accessibilityLabel="تجميع حسب المنطقة"
                    aria-checked={grouped} accessibilityState={{checked:grouped}} onPress={()=>setLens({...lens,group:!lens.group})}
                    style={[s.row,{paddingHorizontal:7,gap:5,minHeight:48,borderRadius:12,backgroundColor:grouped?colors.soft:colors.bg}]}>
                    <Icon name={grouped?"checkc":"pin"} size={16}/>
                    <Text style={{color:colors.primary,fontSize:13,fontWeight:"700"}}>حسب المنطقة</Text>
                  </Pressable>
                  <Tool testID="lens-open" icon="sort" caption="ترتيب الطلبات" label="ترتيب الطلبات" onPress={()=>setLensOpen(true)}/>
                  {filter!=="postponed"&&lensKey!=="done"&&<Tool icon="swap" label="ترتيب يدوي" caption="ترتيب يدوي" onPress={()=>startArrange("orders")}/>}
                </View>
              </View>}
              {!deep&&freshBadge}
              </>:<>
              {/* Wraps when the sort's name does not fit beside the area switch (320dp, large text): the chip moves to its
                  own line instead of being cut. */}
              <View style={[s.row, { justifyContent: "space-between", minHeight: 48, gap: 8, rowGap: 4, flexWrap: "wrap" }]}>
                {!query.trim() && (
                  // Area is the first choice in every state (owner's decision): one tap, remembered per state.
                  <Pressable
                    testID="group-area"
                    accessibilityRole="switch"
                    accessibilityLabel="تجميع حسب المنطقة"
                    aria-checked={lens.group} accessibilityState={{ checked: lens.group }}
                    onPress={() => setLens({ ...lens, group: !lens.group })}
                    // A switch, drawn as one (a knob in a track), so it does not read as a fifth state chip.
                    style={[s.chip, { minHeight: 48, paddingHorizontal: width < 360 ? 8 : 10, gap: width < 360 ? 6 : 8, backgroundColor: lens.group ? colors.soft : colors.card, borderWidth: 1, borderColor: lens.group ? colors.primary : colors.border }]}
                  >
                    <View style={{ width: 30, height: 18, borderRadius: 9, padding: 2, backgroundColor: lens.group ? colors.primary : colors.border, alignItems: lens.group ? "flex-start" : "flex-end" }}>
                      <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: "#fff" }} />
                    </View>
                    <Text style={{ fontWeight: "700", fontSize: 13, color: colors.text }}>{width < 360 ? "المنطقة" : "حسب المنطقة"}</Text>
                  </Pressable>
                )}
                {!deep && freshBadge ? (
                  <View style={{ flex: 1, minWidth: 0, alignItems: "flex-start" }}>{freshBadge}</View>
                ) : query.trim() ? (
                  <Text style={[s.muted, { flex: 1, fontSize: 13 }]} numberOfLines={1}>نتائج البحث في جميع الحالات</Text>
                ) : (
                  // The sort says itself and opens its choices (it was plain text beside an unlabelled sort icon).
                  <Pressable
                    testID="lens-open"
                    accessibilityRole="button"
                    accessibilityLabel={`ترتيب «${lensLabels[lensKey]}»: ${(lens.group ? "حسب المنطقة، " : "") + (sortChoices[lensKey].find((c) => c.key === lens.sort)?.label || "")}`}
                    onPress={() => setLensOpen(true)}
                    hitSlop={{ top: 4, bottom: 4 }}
                    style={({ pressed }) => [s.row, { flexShrink: 0, maxWidth: "100%", minHeight: 40, gap: 4, paddingHorizontal: 8, borderRadius: 20, backgroundColor: pressed ? colors.soft : "transparent" }]}
                  >
                    <Icon name="sort" size={16} color={colors.primary} />
                    <Text style={{ fontSize: 13, lineHeight: 17, fontWeight: "700", color: colors.primary, flexShrink: 1 }}>
                      {sortChoices[lensKey].find((c) => c.key === lens.sort)?.label}
                    </Text>
                    {!isDefaultLens(lensKey, lens) && <View testID="lens-dot" style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent }} />}
                  </Pressable>
                )}
                <Text style={[s.muted, { fontWeight: "700" }]}>
                  {countAr(filtered.length, ORDERS)}
                </Text>
              </View>
              </>}
              {groups.length>1&&focusIndex>=0&&<View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
                <Button outline label="السابق" disabled={focusIndex===0} onPress={()=>focusArea(groups[focusIndex-1].key)}/>
                <Button outline label="كل المناطق" onPress={()=>focusArea("")}/>
                <Button outline label="التالي" disabled={focusIndex===groups.length-1} onPress={()=>focusArea(groups[focusIndex+1].key)}/>
              </View>}
              {(groups.length>1||fieldList)&&grouped&&(!fieldList||totalsOpen)&&focusIndex<0&&<View style={[s.row,{gap:4,flexWrap:"wrap",justifyContent:"space-between"}]}>
                <Tool testID="area-sort" icon="sort" label="ترتيب المناطق" selected caption="ترتيب المناطق" onPress={()=>setAreaOrderOpen(true)}/>
                {groups.length>1&&<Tool testID="area-focus" plain icon="focus" label="تركيز" caption="منطقة واحدة" onPress={()=>focusArea(groups[0].key)}/>}

                <Pressable testID="area-fold" accessibilityRole="button" onPress={foldVisible} style={[s.row,{minHeight:48,gap:4,paddingHorizontal:5}]}>
                  <View style={{transform:[{rotate:allFolded?"0deg":"180deg"}]}}><Icon name="chev" size={14} color={colors.primary}/></View>
                  <Text style={{fontWeight:"700",fontSize:14,color:colors.primary}}>{allFolded?"فتح الكل":"طيّ الكل"}</Text>
                </Pressable>
              </View>}
            </View>
          }
          onViewableItemsChanged={onViewable}
          viewabilityConfig={{ itemVisiblePercentThreshold: 40 }}
          onScrollToIndexFailed={(info) => setTimeout(() => list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: true }), 60)}
          renderItem={({ item, index }) => "header" in item ? (() => {
            const h = item as unknown as { rank:number; key: string; area: string; province: string | null; showProvince: boolean; count: number; pieces: number; due: number; open: boolean };
            const joined = h.open && joinedHeaders.has(h.key);
            const amended=groups[h.rank-1]?.orders.filter(o=>unseen(revByOrder.get(o.id))).length;
            const compactHeader = h.open && fieldList && !joined && visibleGroups.length===1;
            const ink = joined ? "#fff" : colors.primary;
            const subInk = joined ? "#e1edf2" : colors.muted;
            const dueText=prefs.hideBalance?"••••":money(h.due,currency);
            const availableWidth=(width-insets.left-insets.right)/(Math.max(1,fontScale)*(prefs.font==="large"?1.15:1));
            const stackTotal=!compactHeader&&(availableWidth<350 || availableWidth<405&&
              (dueText.length>14||h.area.length>16||h.showProvince));
            const collection=!compactHeader&&<View style={stackTotal?[s.row,{gap:6,flexWrap:"wrap",paddingTop:2}]:{alignItems:"flex-end",maxWidth:"45%",flexShrink:1}}>
              <Text style={{fontSize:12,color:subInk}}>للتحصيل</Text>
              <Text adjustsFontSizeToFit minimumFontScale={.8} numberOfLines={1}
                style={{color:ink,fontSize:dueText.length>14?13:15,fontWeight:"700",fontVariant:["tabular-nums"]}}>{dueText}</Text>
            </View>;
            return (
              <Pressable
                testID={h.key}
                accessibilityRole="button"
                accessibilityState={{ expanded: h.open }}
                accessibilityLabel={`${h.area}${h.showProvince && h.province ? "، " + h.province : ""}: ${countAr(h.count, ORDERS)}، ${countAr(h.pieces, PIECES)}${h.due > 0 && !prefs.hideBalance ? "، للتحصيل " + money(h.due, currency) : ""}`}
                onPress={() => toggleArea(h.key)} onLongPress={()=>focusArea(focusIndex>=0?"":h.key.slice(5))}
                style={({pressed})=>[s.row,{minHeight:compactHeader?49:67,paddingHorizontal:10,paddingVertical:compactHeader?5:9,borderRadius:17,gap:width<360?6:9,marginTop:index?6:2,
                  backgroundColor:joined?colors.primary:pressed||h.open?colors.soft:colors.card,borderWidth:1,borderColor:h.open&&!compactHeader?colors.primary:colors.border,opacity:pressed?.85:1},
                  joined&&{borderBottomLeftRadius:0,borderBottomRightRadius:0}]}>
                <View style={{backgroundColor:joined?colors.accent:h.open?colors.card:colors.soft,width:34,height:compactHeader?34:43,borderRadius:12,justifyContent:"center",alignItems:"center"}}>
                  {!compactHeader&&<Icon name="pin" size={14} color={joined?colors.onAccent:colors.primary}/>}
                  <Text style={{color:joined?colors.onAccent:colors.primary,fontSize:14,fontWeight:"700"}}>{h.rank}</Text>
                </View>
                <View style={{flex:1,minWidth:0,gap:1}}>
                  <Text style={{fontWeight:"700",fontSize:16,color:ink}}>{h.area}{h.showProvince&&h.province?" · "+h.province:""}</Text>
                  <View style={[s.row,{gap:4,flexWrap:"wrap"}]}>
                    {!compactHeader&&<Text style={{fontSize:12,color:subInk}}>{countAr(h.count, ORDERS)+" · "+countAr(h.pieces, PIECES)}</Text>}
                    {!!amended&&<Text style={{fontSize:12,paddingHorizontal:5,borderRadius:6,backgroundColor:colors.warningFill,color:colors.warning,fontWeight:"700"}}>{amended} معدّل</Text>}
                  </View>
                  {stackTotal&&collection}
                </View>
                {compactHeader?<Text style={{color:subInk,fontSize:13,fontWeight:"700"}}>{countAr(h.count,ORDERS)}</Text>:
                  !stackTotal&&collection}
                <View style={{width:26,height:28,borderRadius:9,alignItems:"center",justifyContent:"center",backgroundColor:joined?"#ffffff20":h.open?colors.card:colors.bg,transform:[{rotate:h.open?"180deg":"0deg"}]}}><Icon name="chev" size={15} color={ink}/></View>
              </Pressable>
            );
          })() : (
            <Stagger index={index} group="orders">
            <FlashFrame on={flash === item.id}>
            {renderStop(item,joinedRows.get(item.id))}
            </FlashFrame>
            </Stagger>
          )}
          ListEmptyComponent={
            <View style={{ gap: 12 }}>
              <Empty
                title={query.trim() ? "لا نتائج مطابقة" : "لا توجد طلبات"}
                detail={
                  query.trim()
                    ? "جرّب اسمًا آخر أو رقم الموبايل أو رقم الطلب."
                    : "ستظهر طلبات هذه الحالة هنا عند توفرها."
                }
              />
              {query.trim() && (
                <Button
                  label="مسح البحث"
                  outline
                  onPress={() => setQuery("")}
                />
              )}
            </View>
          }
          ListFooterComponent={
            !grouped && filtered.length > limit ? (
              <Button
                label={`عرض المزيد (${filtered.length - limit})`}
                outline
                onPress={() => setLimit(limit + 100)}
              />
            ) : undefined
          }
        />
        {/* Dock below the app header once the list header has scrolled out of view. */}
        {deep && (freshBadge || dueCount > 0) && (
          <View pointerEvents="box-none" style={{ position: "absolute", top: 8, left: 0, right: 0, alignItems: "center", zIndex: 5 }}>
            <View style={[s.row, { gap: 8 }]}>
              {freshBadge}
              {dueCount > 0 && (
                <Pressable testID="due-followups" accessibilityRole="button" accessibilityLabel={`متابعات مستحقة (${dueCount})، اضغط للانتقال إليها`}
                  onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })}
                  style={({ pressed }) => [s.row, { gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: colors.accent, opacity: pressed ? 0.85 : 1,
                    shadowColor: "#000", shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6 }]}>
                  <Icon name="hourglass" size={16} color={colors.onAccent} />
                  <Text style={{ color: colors.onAccent, fontWeight: "700", fontSize: 14 }}>متابعات مستحقة ({dueCount})</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
        </View>
        </Pull>
      );
    } else if (screen === "sale") {
      page = (
        <SaleGallery key={data.owner+":"+data.captain.id}
          goBack={()=>navigateBack(saleBack)} sales={()=>setOverlay({kind:"my-sales"})}
          scope={data.owner+":"+data.captain.id} orders={data.orders}
          customize={configureSale} notify={m=>show(m,true)}
          repeat={(order,currentProducts)=>{
            if(cart.length||!saleProducts)return;
            const result=repeatCart(order,currentProducts,prefs);
            if(result.problem){show(result.problem,true);return;}
            setCart(result.lines); setSaleGift(null); setSaleNote("");
            setOverlay({kind:"cart"});
            show("راجع الكميات بأسعار اليوم. لم تُنسخ الملاحظة أو الهدية.");
          }}
          products={saleProducts} families={saleProducts?saleFamilies:[]} offline={model.readonly}
          daily={saleDaily}
          error={model.readonly && saleProducts === null ? "قائمة المنتجات تحتاج اتصالًا بالخادم" : saleError}
          withProfit={prefs.privateProfit}
          currency={currency}
          cart={cart}
          onAdd={(p, from) => void addToCart(p, from)}
          onRetry={loadSale}
        />
      );
    } else if (screen === "withdrawals") {
      page = (
        <WithdrawalsScreen
          key={data.owner + ":" + data.captain.id + ":" + model.accountEpoch}
          scope={data.owner + ":" + data.captain.id}
          book={data.withdrawals}
          currency={currency}
          prefs={prefs}
          readonly={model.readonly}
          busy={model.busy}
          hideBalance={prefs.hideBalance}
          refresh={refreshControl}
          onStage={(w, stage, note) => run(() => api.withdrawalStage(w.id, stage, note), "حُفظت حالة طلب القبض", false)}
          onCancel={(w, reason) => run(() => api.cancelWithdrawal(w.id, reason), "أُلغي طلب القبض وعاد المبلغ لرصيد المسوّقة", false)}
          onAssign={(w, peer, note) => run(() => api.assignWithdrawal(w.id, peer.id, note), `أُسند طلب القبض إلى ${peer.name}`, false)}
          onOpenAccount={() => navigate("account")}
          onDeliver={async (w) => {
            try {
              const receipt = await model.mutate(async () => {
                const attempt = pickupAttempt(w);
                await rememberPickup(data.owner + ":" + data.captain.id, attempt);
                if (!await model.validateAccount(data.owner, data.captain.id, model.accountEpoch))
                  throw Error("تغيّر الحساب. راجع سجل طلبات القبض قبل المتابعة.");
                return api.deliverWithdrawal(attempt);
              });
              show("سُلّم مبلغ القبض");
              return receipt;
            } catch (e) {
              show((e as Error).message, true);
              // A refused delivery may mean the recipient changed: show the current request.
              void model.refresh().catch(() => {});
              throw e;
            }
          }}
        />
      );
    } else if (screen === "exchanges") {
      const target = exchangeTarget?.owner === data.owner && exchangeTarget.generation === model.accountEpoch ? exchangeTarget : undefined;
      page = <ExchangeTasks key={data.owner + ":" + data.captain.id + ":" + (target?.request ?? "")}
        target={target} unlocked={exchangeReady}
        validate={() => model.validateAccount(data.owner, data.captain.id, model.accountEpoch)}
        prefs={prefs} currency={currency} readonly={model.readonly}
        backLabel={backLabelTo(exchangeBack)} onBack={() => navigateBack(exchangeBack)} busyRef={exchangeBusy}
        onChanged={() => void model.refresh().catch(() => {})} />;
    } else if (screen === "club-rewards") {
      page=<ClubRewards prefs={prefs} readonly={model.readonly} onBack={() => navigateBack("hub")}/>;
    } else if (screen === "invest-deposits") {
      page = (
        <InvestDepositsScreen
          key={data.owner}
          book={data.investDeposits}
          currency={currency}
          prefs={prefs}
          readonly={model.readonly}
          hideBalance={prefs.hideBalance}
          backLabel={backLabelTo(investBack)}
          onBack={() => navigateBack(investBack)}
          onOpenAccount={() => navigate("account")}
          onChanged={() => void model.refresh().catch(() => {})}
          onBusy={(busy) => { investBusy.current = busy; }}
          onNotice={(text, error) => show(text, error)}
        />
      );
    } else if (screen === "payment-requests") {
      page = (
        <PaymentRequestsScreen
          api={api}
          key={data.owner}
          currency={currency}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          backLabel={backLabelTo(payBack)}
          onBack={() => navigateBack(payBack)}
          onChanged={() => void model.refresh().catch(() => {})}
          onBusy={(busy) => { payBusy.current = busy; }}
          onNotice={(text, error) => show(text, error)}
        />
      );
    } else if (screen === "incentives") {
      page = (
        <IncentivesScreen
          key={data.owner}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          backLabel={backLabelTo(incentiveBack)}
          onBack={() => navigateBack(incentiveBack)}
          cycle={incentiveCycle}
          onCycle={setIncentiveCycle}
          onOrders={(cycle, span, group, open) => { setIncentiveCycle(cycle); setIncentiveList({ cycle, span, group, open }); navigate("incentive-orders"); }}
          onNotice={(text, error) => show(text, error)}
          refreshKey={incentiveTick}
        />
      );
    } else if (screen === "incentive-orders") {
      page = incentiveList.cycle ? (
        <AffectingOrders
          key={data.owner + incentiveList.cycle}
          cycle={incentiveList.cycle}
          span={incentiveList.span}
          open={incentiveList.open}
          initial={incentiveList.group}
          readonly={model.readonly}
          backLabel="رجوع إلى حوافز التوصيل"
          onBack={() => navigateBack("incentives")}
          onAction={(kind, id) => void actOnIncentiveOrder(kind, id)}
          onNotice={(text, error) => show(text, error)}
          refreshKey={incentiveTick}
        />
      ) : (
        <IncentivesScreen
          key={data.owner}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          backLabel={backLabelTo(incentiveBack)}
          onBack={() => navigateBack(incentiveBack)}
          cycle={incentiveCycle}
          onCycle={setIncentiveCycle}
          onOrders={(cycle, span, group, open) => setIncentiveList({ cycle, span, group, open })}
          onNotice={(text, error) => show(text, error)}
          refreshKey={incentiveTick}
        />
      );
    } else if (screen === "shipping-accounts") {
      page = (
        <ShippingSettlementScreen
          currency={currency}
          captain={data.captain.name}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          backLabel={backLabelTo(shipBack)}
          onBack={() => navigateBack(shipBack)}
          onOrder={(id) => void openOrder(id)}
          onNotice={(text, error) => show(text, error)}
          onBusy={(busy) => { shipBusy.current = busy; }}
          backRef={shipScreenBack}
        />
      );
    } else if (screen === "profits") {
      page = <PrivateProfits load={salesLoad} currency={currency} hideBalance={prefs.hideBalance} />;
    } else if (screen === "account" && data.operations)
      page = (
        <FinanceCenter
          captain={data.captain.name}
          currency={currency}
          hidden={prefs.hideBalance}
          refresh={refreshControl}
          onToggleHidden={() => void model.savePreferences({ hideBalance: !prefs.hideBalance }).catch((e) => show(e.message, true))}

          onLedger={(q) => { setLedgerQuery(q); navigate("finance-log"); }}
          onStatement={(k) => { setStatementKind(k || "all"); navigate("statement"); }}
          onRound={() => navigate("round")}
          onPickups={() => navigate("withdrawals")}
          onPeer={data.peerAvailable ? () => openPeer("cash") : undefined}
          pickupsOpen={badgeFor("withdrawals")}
          onInvestDeposits={invest.visible ? () => navigate("invest-deposits") : undefined}
          onIncentives={() => navigate("incentives")}
          investOpen={invest.open}
          onOrder={(id) => void openOrder(id)}
          onPeerTransfer={(id) => openPeer("cash", id)}
          onShippingAccounts={() => navigate("shipping-accounts")}
          onTelecom={!model.readonly ? () => navigate("telecom") : undefined}
          onPaymentRequest={() => navigate("payment-requests")}
        />
      );
    else if (screen === "telecom")
      page = model.readonly || !exchangeReady ? (
        <View style={{ padding: 18 }}>
          <Text style={s.muted}>الخدمة تتطلب اتصالاً وحساباً مفتوحاً.</Text>
          <Pressable accessibilityRole="button" onPress={() => navigateBack("account")} style={s.iconButton}>
            <Text style={s.muted}>رجوع</Text>
          </Pressable>
        </View>
      ) :
        <CaptainTelecom key={data.owner} owner={data.owner} hidden={prefs.hideBalance} sounds={prefs.telecomSounds}
          haptics={prefs.haptics} verify={bioOwner===data.owner} registerBack={f=>{telecomBack.current=f}}
          onExit={()=>navigateBack("account")} onChanged={()=>{void model.refresh().catch(()=>{})}}
          onStatement={()=>{setLedgerQuery({kind:"telecom"});navigate("finance-log")}}/>;
    else if (screen === "finance-log")
      page = <CustodyLedger key={JSON.stringify(ledgerQuery)} currency={currency} hidden={prefs.hideBalance} start={ledgerQuery} investDeposits={invest.visible} backLabel={backLabelTo(logBack)} onBack={() => navigateBack(logBack)} onOrder={(id) => void openOrder(id)} onPeer={(id) => openPeer("cash", id)} />;
    else if (screen === "statement")
      page = <StatementScreen onLedger={q=>{setLedgerQuery(q);navigate("finance-log")}} key={statementKind} currency={currency} hidden={prefs.hideBalance} start={statementKind} onBack={() => navigateBack("account")} />;
    else if (screen === "round")
      page = (
        <RoundCloseScreen
          key={data.owner}
          owner={data.owner}
          currency={currency}
          hidden={prefs.hideBalance}
          onToggleHidden={() => void model.savePreferences({ hideBalance: !prefs.hideBalance }).catch((e) => show(e.message, true))}
          readonly={model.readonly}
          orders={work}
          stock={data.stock}
          followups={ops?.followups}
          pickups={data.withdrawals?.open}
          left={roundWas}
          refresh={{ ...refreshControl, done: refreshed }}
          backLabel={backLabelTo(roundBack)}
          onBack={() => navigateBack(roundBack)}
          covered={!!overlay}
          onOrder={openOrder}
          onLedger={(q) => { setLedgerQuery(q); navigate("finance-log"); }}
          onPayments={() => navigate("payment-requests")}
          onPeer={data.peerAvailable ? (kind, id) => openPeer(kind, id) : undefined}
          onPickups={() => navigate("withdrawals")}
          onClosed={roundClosed.keep}
          registerBack={(back) => { roundInnerBack.current = back; }}
          onBusy={(busy) => { roundBusy.current = busy; }}
        />
      );
    else if (screen === "hub")
      page = (
        <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" testID="hub-screen" stickyHeaderIndices={[0]}>
          <View style={[s.row,{backgroundColor:colors.bg,gap:4,paddingVertical:1}]}>
            <Pressable testID="store-card" accessibilityLabel="الملف الشخصي" accessibilityRole="button" onPress={()=>setOverlay({kind:"profile"})} style={[s.row,{flex:1,minHeight:48}]}>
              <BrandImage style={{width:39,height:39,borderRadius:12}}/>
              <View testID="captain-header-identity" style={{flex:1,minWidth:0}}>
                <Text accessibilityRole="header" style={s.pageTitle}>الأقسام</Text>
                <View style={[s.row,{gap:3}]}><Text style={{fontSize:12,color:colors.muted,flexShrink:1}} numberOfLines={1}>{data.captain.name}</Text><Text style={{fontSize:12,color:colors.muted}}>·</Text><Text style={{fontSize:12,color:colors.muted,flexShrink:1}} numberOfLines={1}>{headerLine}</Text></View>
              </View>
            </Pressable>
            <Tool icon={hubSearch?"x":"search"} label="بحث في الأقسام" onPress={()=>findAction(hubSearch?null:"")}/>
            <Tool testID="hub-preferences" icon="gear" caption="الإعدادات" label="تفضيلات الكابتن" onPress={()=>navigate("preferences")}/>
          </View>
          {!hubSearch&&<SaleIntro pieces={cartSum.pieces}
            start={()=>{navigate("sale");if(cart.length)setOverlay({kind:"cart"});}}
            sales={()=>setOverlay({kind:"my-sales"})}
            profits={()=>{if(prefs.privateProfit)navigate("profits");else{navigate("preferences");setPrefTab("sale");}}}/>}
          <WorkSections query={hubQuery} search={findAction}>
            <PrefAction testID="hub-exchanges" icon={<Icon name="swap" size={18}/>} title="مهام التبديل" detail="استلام الأصل وتسليم البديل" badge={data.exchangeAttention} onPress={() => navigate("exchanges")} />
            <PrefAction testID="hub-club-rewards" icon={<Icon name="gift" size={18}/>} title="جوائز NatureCare Plus" detail="تسليم هدايا المسوّقات" onPress={() => navigate("club-rewards")} />
            {!model.readonly&&<PrefAction icon={<Icon name="phone" size={18}/>} title="خدمات الاتصالات" detail="شحن رصيد أو دفع فاتورة" onPress={()=>navigate("telecom")}/>}
            {data.peerAvailable&&<PrefAction testID="hub-send-stock" title="مناقلة مخزون" detail="إرسال أصناف إلى كابتن آخر" icon={<Icon name="boxes" size={18}/>} onPress={()=>openPeer("stock")}/>}
              {hiddenDestinations(myTabs, prefs.privateProfit).map((id) => (
                <PrefAction key={id} testID={"hub-" + id} icon={<Icon name={tabCatalog[id].icon} size={18} color={colors.primary} />}
                  title={id === "withdrawals" ? "طلبات القبض" : tabCatalog[id].label} detail={tabCatalog[id].hint}
                  badge={id === "withdrawals" ? data.withdrawals?.open.length || 0 : 0} onPress={() => navigate(id as Screen)} />
              ))}
            {invest.visible && <PrefAction testID="hub-invest-deposits" icon={<Icon name="walletin" size={18} color={colors.primary} />} title="إيداعات المحفظة" detail="نقد تستلمه لمحفظة صاحبة الطلب ويزيد عهدتك"
              badge={invest.open} onPress={() => navigate("invest-deposits")} />}
            <PrefAction testID="hub-incentives" icon={<Icon name="star" size={18} color={colors.primary} />} title="حوافز التوصيل" detail="باقتك في الدورة، حافز الطلب والطلبات المؤثرة"
              onPress={() => navigate("incentives")} />
            <PrefAction testID="hub-payment-requests" icon={<Icon name="payout" size={18} color={colors.primary} />} title="تسجيل دفعة" detail="تحويل للشركة أو مصاريف عمل، تؤكدها الإدارة"
              onPress={() => navigate("payment-requests")} />
            {showShip && <PrefAction testID="hub-shipping-accounts" icon={<Icon name="truck" size={18} color={colors.primary} />} title="الشحن والتسوية" detail="حساباتك مع شركات الشحن: المقبوض وغير المقبوض والدفعات"
              onPress={() => navigate("shipping-accounts")} />}
            {data.peerAvailable && <PrefAction testID="hub-peer" badge={data.peerAttention} icon={<Icon name="swap" size={18} color={colors.primary} />} title="عمليات بين الكباتن" detail="تحويل عهدة أو مخزون إلى كابتن آخر، وما يصلك" onPress={() => openPeer()} />}
            <PrefAction testID="hub-round" icon={<Icon name="lock" size={18}/>} title="إغلاق الجولة" detail="كشف يومك وعدّ نقدك" onPress={()=>navigate("round")}/>
            <PrefAction testID="hub-log" icon={<Icon name="wallet" size={18}/>} title="حركات العهدة" onPress={()=>{setLedgerQuery({});navigate("finance-log");}}/>
            <PrefAction testID="hub-statement" icon={<Icon name="receipt" size={18}/>} title="كشف حساب" onPress={()=>{setStatementKind("all");navigate("statement");}}/>
            <PrefAction testID="hub-wages" icon={<Icon name="star" size={18}/>} title="أجوري" onPress={()=>{setStatementKind("wages");navigate("statement");}}/>
            <PrefAction testID="hub-bell" icon={<Icon name="bell" size={18}/>} title="التنبيهات" onPress={openBell}/>
            <PrefAction testID="hub-updates" icon={<Icon name="refresh" size={18}/>} title="تحديث التطبيق" onPress={()=>navigate("updates")}/>
          </WorkSections>
          <View style={[s.row,{justifyContent:"center",flexWrap:"wrap",paddingTop:8}]}>
            <Tool icon="refresh" label="تحديث البيانات" onPress={()=>void refreshData()} disabled={refreshing}/>
            <Tool icon="back" label="رجوع إلى حسابي" onPress={()=>navigateBack("account")}/>
            <Tool icon="shield" testID="hub-settings" label="الأمان والتحديثات" onPress={()=>navigate("settings")}/>
            <Tool icon="grid" testID="hub-customize-bar" label="تخصيص الشريط" onPress={()=>{navigate("preferences");setPrefTab("nav");}}/>
          </View>
        </ScrollView>
      );
    else if (screen === "account")
      page = (
        <AccountScreen
          data={data}
          hideBalance={prefs.hideBalance}
          onToggleBalance={() =>
            void model
              .savePreferences({ hideBalance: !prefs.hideBalance })
              .catch((e) => show(e.message, true))
          }
          refresh={refreshControl}
          onLedger={(key) => {
            setLedger(key);
            navigate("ledger");
          }}
          onStock={() => navigate("stock")}
          footer={
            <View style={{ gap: 12 }}>
              {<WorkAction label={data.withdrawals?.open.length ? `طلبات القبض (${data.withdrawals.open.length})` : "طلبات القبض"} icon="handcash" onPress={() => navigate("withdrawals")}/>}
              {invest.visible && <WorkAction label={invest.open ? `إيداعات المحفظة (${invest.open})` : "إيداعات المحفظة"} icon="walletin" onPress={() => navigate("invest-deposits")} testID="account-invest-deposits"/>}
              {!model.readonly && <WorkAction label={"خدمات الاتصالات"} icon="phone" onPress={() => navigate("telecom")} testID="account-telecom"/>}
              {<WorkAction label={"تسجيل دفعة: تحويل أو مصاريف عمل"} icon="payout" onPress={() => navigate("payment-requests")} testID="account-payment-requests"/>}
              {!prefs.navPlus && <WorkAction label={"بيع خاص: إضافة طلب لصالحك"} icon="plus" onPress={() => navigate("sale")}/>}
              {prefs.privateProfit && <WorkAction label={"أرباحي الخاصة"} icon="chart" onPress={() => navigate("profits")}/>}
              {<WorkAction label={"تفضيلات الكابتن"} icon="sparkle" onPress={() => navigate("preferences")}/>}
              {<WorkAction label={"الأقسام والإعدادات"} icon="grid" onPress={() => navigate("hub")} testID="open-hub"/>}
              <Card style={s.row}>
                <BrandImage style={{ width: 48, height: 48, borderRadius: 14 }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "700" }}>{data.captain.name}</Text>
                  <Text style={s.muted}>{captainContactLine}</Text>
                </View>
              </Card>
              <Text style={[s.muted, { textAlign: "center" }]}>
                NatureCare · {appVersion}
                {config.preview ? " · معاينة" : ""}
              </Text>
            </View>
          }
        />
      );
    else if (screen === "stock")
      page = <StockScreen onSupply={data.holds!==undefined&&!model.readonly?()=>openSupply("stock"):undefined} actions={stockActions} key={stockFilter} data={data} header={stockHeader} refresh={refreshControl} readonly={model.readonly} initialFilter={stockFilter} onRestock={() => navigate("stock-invoices")} />;
    else if (screen === "stock-invoices")
      page = data.captain.warehouse_id ? <StockInvoices
        key={data.owner+":"+data.captain.warehouse_id}
        owner={data.owner}
        warehouse={data.captain.warehouse_id}
        readonly={model.readonly}
        header={stockHeader}
        stamp={data.savedAt}
      /> : <View style={s.content}>
        {stockHeader}
        <Empty title="يلزم ربط مستودع" detail="راجع الإدارة لربط مستودعك." />
      </View>;
    else if (screen === "peer-transfers")
      page = <PeerTransfers key={data.owner + ":" + data.captain.id} captainId={data.captain.id}
        ownerId={data.owner} readonly={model.readonly} hidden={prefs.hideBalance} initialKind={peerKind} initialId={peerId}
        initialRequestId={peerRequestId}
        onBack={() => navigateBack(peerBack)} onChanged={() => { void model.refresh(); }} />;
    else if (screen === "supply")
      page = data.captain.warehouse_id ? <SupplyScreen key={data.owner} warehouse={data.captain.warehouse_id} captain={data.captain.id} readonly={model.readonly} onBack={() => navigateBack(supplyBack)}
        onTransfer={(id) => openTransfer(id)} /> : <View style={s.content}><Empty title="يلزم ربط مستودع" detail="راجع الإدارة لربط مستودعك." /></View>;
    else if (screen === "stock-transfers")
      page = data.captain.warehouse_id ? <StockTransfers
        key={data.owner+":"+data.captain.warehouse_id+":"+(transferTarget||"")}
        initialId={transferTarget}
        readonly={model.readonly}
        header={stockHeader}
        stamp={data.savedAt}
        onStockChanged={()=>{void model.refresh();}}
      /> : <View style={s.content}>
        {stockHeader}
        <Empty title="يلزم ربط مستودع" detail="راجع الإدارة لربط مستودعك." />
      </View>;
    else if (screen === "ledger")
      page = (
        <LedgerScreen
          data={data}
          section={ledger}
          readonly={model.readonly}
          onBack={() => navigateBack("account")}
          onOrder={(id) => void openOrder(id)}
        />
      );
    else if (screen === "preferences")
      page = (
        <PreferencesScreen
          start={prefTab} currency={currency} cart={cart}
          security={()=>navigate("settings")} profile={()=>setOverlay({kind:"profile"})}
          signOut={()=>setConfirmation({title:"تسجيل الخروج",message:"هل تريد الخروج من حسابك؟",label:"نعم، خروج",danger:true,work:()=>signOut()})}
          preview={destination=>navigate(destination)}
          value={prefs}
          // The shipping keys are saved by their own cards (the reminder message, the mode switch, the reminded marks), so the
          // draft never writes back a stale copy of them.
          save={(next) => { const { pickupReminderTemplate: _t, pickupReminded: _r, ordersMode: _m, ...rest } = next; return model.savePreferences(rest).then(()=>{setCart(lines=>previewCart(lines,prefs,next));}); }}
          onBack={() => go(preferencesBack, "back")}
          onGuard={setPrefsGuard}
          followups={ops ? (order) => <FollowupPreferences order={order} settings={ops.settings || {}} captain={data.captain.name} onSaved={(st) => patchOps((x) => ({ ...x, settings: st }))} /> : undefined}
          shipping={showShip ? <ShippingSettings prefs={prefs} readonly={model.readonly} onSave={(c) => model.savePreferences(c)} /> : undefined}
          backLabel={
            preferencesBack === "sale" ? "رجوع إلى البيع" : preferencesBack === "home"
              ? "رجوع إلى اليوم"
              : preferencesBack === "orders"
                ? "رجوع إلى الطلبات"
                : preferencesBack === "settings"
                  ? "رجوع إلى الأمان والتحديثات"
                  : preferencesBack === "hub"
                    ? "رجوع إلى الأقسام"
                    : "رجوع إلى حسابي"
          }
        />
      );
    else if (screen === "settings")
      // Settings as three groups: the app, the security of this phone, and the account (signing out is the one red row).
      page = (
        <ScrollView contentContainerStyle={s.content} testID="settings-screen">
          <BackBar label="رجوع إلى الأقسام" onPress={() => navigateBack("hub")} title="الأمان والتحديثات" />
          <PrefGroup order={0} title="التطبيق">
            <PrefAction icon={<Icon name="sliders" size={18} color={colors.primary} />} title="تفضيلات الكابتن" detail="المظهر والتنقل والبطاقات والطلبات والتسليم" onPress={() => navigate("preferences")} />
            <PrefAction icon={<Icon name="bell" size={18} color={colors.primary} />} title="الإشعارات وفحص الاتصال" detail="تأكد أن الإشعارات تصل إلى هذا الهاتف"
              onPress={() => { navigate("diagnostics"); setDiagnostic(null); }} />
            {ring.supported && <PrefAction testID="settings-ring" icon={<Icon name="motorcycle" size={18} color={colors.primary} />} title="رنين الطلب السريع" detail="يرن دقيقة كاملة حتى تقبل أو تعتذر"
              onPress={() => navigate("ring")} />}
            <PrefAction icon={<Icon name="refresh" size={18} color={colors.primary} />} title="تحديث التطبيق" detail={release ? "إصدار أحدث متاح للتثبيت" : "أنت على آخر إصدار متاح"}
              value={appVersion} badge={release ? 1 : 0} onPress={() => navigate("updates")} />
          </PrefGroup>
          {biometric.available() && (
            <PrefGroup order={1} title="الأمان على هذا الهاتف">
              <PrefRow icon={<Icon name="lock" size={18} color={colors.primary} />} title="الدخول بالبصمة" detail="يفتح التطبيق ببصمتك بدل كلمة المرور. يُلغى عند الخروج أو تغيير بصمات الجهاز.">
                <FlexSwitch testID="pref-biometric" label="الدخول بالبصمة على هذا الجهاز" value={bioOwner === owner && !!owner} onChange={(v) => void toggleBiometric(v)} />
              </PrefRow>
            </PrefGroup>
          )}
          <PrefGroup order={2} title="الحساب">
            <PrefRow icon={<Icon name="user" size={18} color={colors.primary} />} title={data.captain.name} detail={captainContactLine} />
            <PrefAction testID="sign-out" tone="danger" icon={<Icon name="logout" size={18} color={colors.red} />} title="تسجيل الخروج" detail="تحتاج كلمة المرور للدخول مجدداً"
              onPress={() => setConfirmation({ title: "تسجيل الخروج", message: "هل تريد الخروج من حسابك؟", label: "نعم، خروج", danger: true, work: () => signOut() })} />
          </PrefGroup>
        </ScrollView>
      );
    else if (screen === "ring")
      page = <RingScreen backLabel={backLabelTo(ringBack)} onBack={() => navigateBack(ringBack)} enable={() => enablePush(false)} />;
    else if (screen === "diagnostics")
      // Two groups: what the captain can do for notifications on this phone, then a check that lists each link
      // (permission, Firebase in this build, the account binding) as a row with its own state.
      page = (
        <ScrollView contentContainerStyle={s.content} testID="diagnostics-screen">
          <BackBar label="رجوع إلى الأمان والتحديثات" onPress={() => navigateBack("settings")} title="الإشعارات وفحص الاتصال" />
          <Text style={s.muted}>تصل إشعارات الطلبات إلى هذا الهاتف وحسابك فقط، وتفتح الطلب المرتبط بها.</Text>
          <PrefGroup order={0} title="الإشعارات على هذا الهاتف">
            <PrefAction testID="diag-enable" icon={<Icon name="bell" size={18} color={colors.primary} />} title="تفعيل إشعارات الجهاز" detail="يطلب الإذن ويربط هذا الهاتف بحسابك"
              disabled={model.busy || model.readonly} onPress={() => void enablePush()} />
            <PrefAction testID="diag-test" icon={<Icon name="msg" size={18} color={colors.primary} />} title="إرسال إشعار تجريبي" detail="يصلك خلال ثوانٍ إن كان الاتصال سليماً"
              disabled={model.busy || model.readonly} onPress={() => void run(() => push.test(), "تم إرسال الاختبار لهذا الجهاز", false).catch(() => {})} />
            <PrefAction icon={<Icon name="sliders" size={18} color={colors.primary} />} title="فتح إعدادات الجهاز" detail="للسماح بالإشعارات إن رفضتها سابقاً"
              onPress={() => void Linking.openSettings()} />
            {ring.supported && <PrefAction testID="diag-ring" icon={<Icon name="motorcycle" size={18} color={colors.primary} />} title="رنين الطلب السريع" detail="هل يرن هاتفك وهو مقفل؟ افحصه وجرّبه"
              onPress={() => navigate("ring")} />}
          </PrefGroup>
          <PrefGroup order={1} title="فحص الاتصال">
            {diagnostic && "error" in diagnostic && (
              <PrefRow icon={<Icon name="xc" size={18} color={colors.red} />} title="تعذّر الفحص" detail={diagnostic.error} />
            )}
            {diagnostic && !("error" in diagnostic) && (
              <>
                <PrefRow icon={<Icon name={diagnostic.permission === "granted" ? "checkc" : "xc"} size={18} color={diagnostic.permission === "granted" ? colors.green : colors.red} />}
                  title="إذن الإشعارات" detail={permissionText(diagnostic.permission)} />
                <PrefRow icon={<Icon name={diagnostic.configured ? "checkc" : "xc"} size={18} color={diagnostic.configured ? colors.green : colors.red} />}
                  title="خدمة الإشعارات" detail={diagnostic.configured ? "مضمّنة في هذا البناء" : "غير مضمّنة في هذا البناء"} />
                <PrefRow icon={<Icon name={diagnostic.bound ? "checkc" : "xc"} size={18} color={diagnostic.bound ? colors.green : colors.red} />}
                  title="ربط الهاتف بحسابك" detail={diagnostic.bound ? "محفوظ" : "غير محفوظ: اضغط «تفعيل إشعارات الجهاز»"} />
                {diagnostic.preview && <PrefRow icon={<Icon name="info" size={18} color={colors.primary} />} title="نسخة معاينة" detail="حزمة مستقلة عن التطبيق المنشور" />}
              </>
            )}
            <PrefAction testID="diag-check" icon={<Icon name="refresh" size={18} color={colors.primary} />}
              title={diagBusy ? "جارٍ الفحص…" : diagnostic ? "إعادة الفحص" : "فحص الحالة"} detail={diagnostic ? undefined : "يعرض كل حلقة في وصول الإشعار وحالتها"}
              disabled={diagBusy}
              onPress={() => {
                setDiagBusy(true);
                void push.diagnostics()
                  .then((d) => setDiagnostic({ permission: d.permission, configured: d.configured, bound: d.bound, preview: d.preview }))
                  .catch((e) => setDiagnostic({ error: e.message }))
                  .finally(() => setDiagBusy(false));
              }} />
          </PrefGroup>
        </ScrollView>
      );
    else if (screen === "updates")
      // The version first, then the app's own update (automatic download, a search with its waiting label, the APK
      // ready to install), then the interface update delivered over the air.
      page = (
        <ScrollView contentContainerStyle={s.content} testID="updates-screen">
          <BackBar label={backLabelTo(updatesBack)} onPress={() => navigateBack(updatesBack)} title="تحديث التطبيق" />
          <View style={[s.card, s.row, { gap: 14, padding: 16 }]}>
            <View style={{ width: 56, height: 56, borderRadius: 18, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: colors.soft }}>
              <KitLogo size={56} image={brandSource} label={"شعار " + business} once="captain-card" />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={s.muted}>الإصدار الحالي</Text>
              <Text style={{ fontWeight: "700", fontSize: 18, fontVariant: ["tabular-nums"] }}>{appVersion}{config.preview ? " · معاينة" : ""}</Text>
              <Text style={{ fontSize: 13, fontWeight: "700", color: release ? colors.action : colors.green }}>{release ? "إصدار أحدث متاح للتثبيت" : "أنت على آخر إصدار متاح"}</Text>
            </View>
          </View>
          {updates.supported && (
            <PrefGroup order={0} title="التطبيق">
              <PrefRow icon={<Icon name="flash" size={18} color={colors.primary} />} title="تنزيل التحديثات تلقائياً" detail="عبر Wi-Fi فقط، ثم يسألك قبل التثبيت">
                <FlexSwitch label="تنزيل التحديثات تلقائيًا عبر Wi-Fi" value={prefs.autoDownload}
                  onChange={(autoDownload) => void model.savePreferences({ autoDownload }).catch((e) => show(e.message, true))} />
              </PrefRow>
              <PrefAction testID="updates-check" icon={<Icon name="search" size={18} color={colors.primary} />}
                title={updates.checking ? "جارٍ البحث…" : "البحث عن تحديث"} disabled={updates.checking || updates.downloading} onPress={() => void checkUpdates()} />
            </PrefGroup>
          )}
          {release && <ApkUpdate release={release} updates={updates} busy={model.busy} />}
          {Updates.isEnabled && !config.quickPreview && (
            <PrefGroup order={1} title="الواجهات">
              <PrefAction icon={<Icon name="refresh" size={18} color={colors.primary} />} title={otaBusy ? "جارٍ التحقق…" : "التحقق من تحديث الواجهات"}
                detail="تحديث صغير يصل دون تثبيت جديد" disabled={otaBusy || model.busy}
                onPress={() => {
                  setOtaBusy(true);
                  void Updates.checkForUpdateAsync()
                    .then(async (r) => {
                      if (!r.isAvailable) {
                        show("الواجهات محدثة");
                        return;
                      }
                      await Updates.fetchUpdateAsync();
                      setConfirmation({
                        title: "تحديث الواجهات جاهز",
                        message: "حفظ التحديث. إعادة تشغيل التطبيق لتطبيقه؟",
                        label: "إعادة التشغيل",
                        work: async () => {
                          if (model.busy) throw Error("انتظر اكتمال العملية");
                          await Updates.reloadAsync();
                        },
                      });
                    })
                    .catch((e) => show(e.message, true))
                    .finally(() => setOtaBusy(false));
                }} />
            </PrefGroup>
          )}
        </ScrollView>
      );
    // The mode animates only the list; the switch lives in the fixed header.
    if (showSwitcher) page = <ModeStage mode={ordersMode}>{page}</ModeStage>;
  }
  function renderOverlay() {
    if (!data || !overlay) return null;
    if (overlay.kind==="profile")return <Sheet title="الملف الشخصي" onClose={()=>setOverlay(null)}>
      <Card style={s.row} testID="profile-identity">
        <KitLogo size={48} once="captain-card" image={brandSource} label={"شعار "+business}/>
        <View style={{flex:1}}><Text style={s.heading}>{data.captain.name}</Text><Text style={s.muted}>{captainContactLine}</Text></View>
      </Card>
      <Text>{business} · كابتن توصيل{showShip?" وشحن":""}</Text>
      <Text style={s.muted}>{appVersion} · توقيت دمشق</Text>
    </Sheet>;
    if (overlay.kind==="my-sales") {
      const sales=data.orders.filter(x=>x.order_source==="captain_sale").sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
      return <Sheet title="مبيعاتي" onClose={()=>setOverlay(null)}>
        {sales.length===0&&<Text style={s.muted}>لا مبيعات خاصة حتى الآن</Text>}
        {sales.map(o=><Pressable key={o.id} accessibilityRole="button" onPress={()=>setOverlay({kind:"details",order:o})}
          style={[s.row,{minHeight:60,borderBottomWidth:1,borderColor:colors.border}]}>
          <View style={{flex:1}}><Text style={{fontWeight:"700"}}>طلب خاص #{o.order_no}</Text><Text style={s.muted}>{statusLook(o).label}</Text></View>
          <Text>{prefs.hideBalance?"••••":money(o.total,currency)}</Text><Icon name="chev" size={16}/>
        </Pressable>)}
      </Sheet>;
    }
    if(overlay.kind==="door"||overlay.kind==="call-result"){
      const o=data.orders.find(x=>x.id===overlay.order.id);
      if(!o||isShipping(o)||!openStatuses.includes(o.status)||o.captain_id!==data.captain.id)
        return <Sheet title="تغيّر الطلب" onClose={()=>setOverlay(null)}><Text>لم يعد هذا الطلب ضمن جولتك النشطة.</Text></Sheet>;
      const close=()=>setOverlay(overlay.fromDetails?{kind:"details",order:o}:null);
      const blocked=pausedOrder(customerReplies?.[o.id])||holdByOrder.has(o.id)||!!waitOrders.get(o.id)?.length||unseen(revByOrder.get(o.id));
      const locked=model.readonly||model.busy||!!changingOrder;
      if(overlay.kind==="call-result")return <CallReturn order={o} onClose={close} locked={locked} canPlan={!!ops}
        blocked={blocked} onStatus={initial=>setOverlay({kind:"status",order:o,initial})}
        onTiming={kind=>setOverlay(kind==="plan"?{kind,order:o,start:false}:{kind,order:o})}/>;
      if(deliveryChanged(overlay.order,o)){
        return <Sheet title="راجع التعديل" onClose={close}>
          <Text>تغيّر الطلب أثناء المراجعة. تأكد من المنتجات والدفع قبل المتابعة.</Text>
          <Text>السابق {money(overlay.order.total,currency)} · الحالي {money(o.total,currency)}</Text>
          <Button label="عرض الطلب المحدّث" onPress={()=>setOverlay({...overlay,order:o})}/>
        </Sheet>;
      }
      return <AtDoor key={o.id} order={o} stock={data.stock} currency={currency} blocked={blocked} locked={locked}
        onClose={close} onPayment={()=>setOverlay({kind:"payment-method",order:o})}
        onNote={()=>setOverlay({kind:"plan",order:o,start:false})}
        onPrimary={()=>changeStatus(o,o.status==="in_delivery"?"delivered":"in_delivery")}/>;
    }
    if (overlay.kind === "plan") {
      const o = data.orders.find((x) => x.id === overlay.order.id && x.captain_id === data.captain.id);
      if (!o || !openStatuses.includes(o.status) || (overlay.start && o.status === "in_delivery"))
        return <Sheet title="تغيّر الطلب" onClose={() => setOverlay(null)}>
          <Text>لم تعد هذه الخطة متاحة. راجع حالة الطلب في القائمة.</Text>
        </Sheet>;
      const recent = [...new Set(data.orders.filter((x) => x.status === "in_delivery" && x.captain_note).map((x) => x.captain_note!.trim()))].slice(0, 5);
      return (
        <PlanSheet
          key={planDraftKey(o)+String(overlay.start)}
          readNote={model.readNote}
          keepNote={model.keepNote}
          draftError={model.draftError}
          order={o}
          start={overlay.start}
          area={o.area_id ? areaById.get(o.area_id)?.name : null}
          recent={recent}
          onClose={() => setOverlay(null)}
          onSkip={overlay.start ? () => { setOverlay(null); changeStatus(o, "in_delivery", "", true); } : undefined}
          onSave={(note, eta) => (overlay.start ? startWithPlan(o, note, eta) : savePlan(o, note, eta))}
        />
      );
    }
    if (overlay.kind === "shipping" || (overlay.kind === "status" && isShipping(overlay.order))) {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order;
      return (
        <ShippingSheet
          key={o.id}
          order={o}
          currency={currency}
          readonly={model.readonly}
          onClose={() => setOverlay(null)}
          onRun={(op, p) => run(() => shippingCall(o.id, op, p), `${opTitles[op]}: تم`, false)}
          onReassign={() => setOverlay({ kind: "reassign", order: o })}
          onChangeMethod={model.readonly ? undefined : () => setOverlay({ kind: "payment-method", order: o })}
          reassignAvailable={shippingMatches.has(o.id)}
          due={shippingDue.map[o.id] ?? null}
          pickupTemplate={prefs.pickupReminderTemplate}
          company={o.shipping_company_id ? shippingCompanies[o.shipping_company_id] : undefined}
          phoneCountry={data.settings.phone_country || undefined}
          onReceiptUpdated={async () => { await model.refresh(); }}
        />
      );
    }
    if (overlay.kind === "reassign") {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order;
      return (
        <Sheet title="استبدال المستلم" onClose={() => setOverlay(null)}>
          <ShippingReassign
            key={o.id}
            order={o}
            currency={currency}
            onClose={() => setOverlay(null)}
            onConfirm={(source, target, note) => run(() => api.shippingReassign(source, target, note), "تم تحويل الشحنة إلى الطلب الجديد", false)}
          />
        </Sheet>
      );
    }
    if (overlay.kind === "wait") {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order, lines = waitOrders.get(o.id), hold = holdByOrder.get(o.id);
      return (
        <Sheet title="توفير منتجات الطلب" onClose={() => setOverlay(null)}>
          {lines?.length ? (
            <WaitPanel key={o.id} orderNo={o.order_no} lines={lines} readonly={model.readonly}
              onAssign={(c) => setOverlay({ kind: "handoff", order: o, to: c.id })}
              onPickup={() => setOverlay({ kind: "pickup" })}
              onCheck={hold ? () => setOverlay({ kind: "hold", order: o, hold }) : undefined} />
          ) : (
            <View testID="wait-cleared" style={{ alignItems: "center", gap: 8, paddingVertical: 12 }}>
              <StateGlyph meaning="done" size={52} />
              <Text style={{ fontWeight: "700" }}>تم تأكيد توفّر المنتجات</Text>
              <Button label="إغلاق" outline onPress={() => setOverlay(null)} />
            </View>
          )}
        </Sheet>
      );
    }
    if (overlay.kind === "pickup") {
      return (
        <Sheet title="قائمة الاستلام" onClose={() => setOverlay(null)}>
          <PickupListView list={pickup} captainName={data.captain.name} onError={(m) => show(m, true)}
            onOrder={(no) => { const o = data.orders.find((x) => x.order_no === no); if (o) setOverlay({ kind: "details", order: o }); else show("هذا الطلب غير محفوظ على الجهاز", true); }} />
        </Sheet>
      );
    }
    if (overlay.kind === "hold") {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order, hold = holdByOrder.get(o.id) ?? overlay.hold;
      return (
        <Sheet title="توفر المخزون" onClose={() => setOverlay(null)}>
          {hold ? (
            <StockHoldPanel key={o.id} hold={hold} readonly={model.readonly} confirm={() => api.confirmStock(o.id)}
              onSupply={() => openSupply(screen)} onTransfer={(id) => openTransfer(id)}
              onInvoice={() => { setOverlay(null); navigate("stock-invoices"); }}
              onCleared={() => { setOverlay(null); show(`اكتمل مخزون الطلب #${o.order_no}`); void model.refresh(); }} />
          ) : (
            <View style={{ alignItems: "center", gap: 8, paddingVertical: 12 }}>
              <Text style={{ fontWeight: "700" }}>لم يعد الطلب ينتظر مخزوناً</Text>
              <Button label="إغلاق" outline onPress={() => setOverlay(null)} />
            </View>
          )}
        </Sheet>
      );
    }
    if (overlay.kind === "payment" || overlay.kind === "payment-method") {
      const o = data.orders.find((x) => x.id === overlay.order.id && x.captain_id === data.captain.id);
      const close = () => setOverlay(null);
      if (!o || (adminPayment(o) !== adminPayment(overlay.order)) ||
        (adminPayment(o) && (!canOpenPayment(o) || o.content_revision !== overlay.order.content_revision ||
          Number(overlay.order.total) !== Number(o.total) || o.payment_method !== overlay.order.payment_method ||
          (overlay.kind === "payment-method" && (o.tsa_review || o.payment_status === "paid"))))) {
        return <Sheet title="تغيّر الطلب" onClose={close}>
          <Text>أغلق النافذة وراجع الطلب المحدّث قبل أي إجراء. لا تحصّل مبلغاً آخر.</Text>
        </Sheet>;
      }
      if (overlay.kind === "payment" && adminPayment(o)) {
        return <ManagedPaymentSheet request={api.tsaPayment} key={o.id} source={{ order: o, onMethod: () => setOverlay({ kind: "payment-method", order: o }) }}
          hidden={prefs.hideBalance} readonly={model.readonly} onUpdated={() => { void model.refresh(); }} onClose={() => {
            close(); void model.refresh();
          }} />;
      }
      return overlay.kind === "payment"
        ? <PaymentConfirmSheet key={o.id} order={o} currency={currency} forDelivery={overlay.forDelivery} onClose={close}
            onDone={(r) => {
              // A confirmation asked by a delivery continues to the delivery confirmation with the paid order.
              const paid = paymentSaved(o, r, overlay.forDelivery);
              if (paid) changeStatus(paid, "delivered");
            }} onChangeMethod={() => setOverlay({ kind: "payment-method", order: o })} />
        : <PaymentMethodSheet key={o.id} order={o} currency={currency} onClose={close} onDone={(r, message) => paymentSaved(o, r, false, message)} />;
    }
    if (opsKinds.includes(overlay.kind) && "order" in overlay) {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order, f = byOrder.get(o.id), close = () => setOverlay(null);
      const settings = ops?.settings || {};
      switch (overlay.kind) {
        case "call":
          return <CallReminderSheet order={o} current={f?.call} onClose={close} onSaved={(n) => { upsertFollowup(n, f?.call?.id); close(); show(n ? "سيذكّرك التطبيق بالاتصال" : "أُلغي التذكير"); }} />;
        case "postpone":
          return <PostponeSheet order={o} current={f?.postpone} settings={settings} onClose={close} onSaved={(n) => {
            patchOps((x) => ({ ...x, followups: [...x.followups.filter((y) => y.id !== n.id && !(y.order_id === o.id && y.kind === "call")), n] }));
            close(); show("أُجّل الطلب ويبقى في «المؤجلة» حتى موعده");
          }} />;
        case "outcome": {
          const target = f?.postpone || f?.call;
          if (!target) return null;
          return <OutcomeSheet order={o} followup={target} onClose={close} onSaved={(n) => { upsertFollowup(n); close(); show("حُفظت نتيجة المتابعة"); }}
            onResume={() => { close(); void resume(o); }} />;
        }
        case "whatsapp": {
          const kind = messageFor(overlay.order.status);
          if (!kind) return null;
          return <WhatsAppSheet order={o} kind={kind} captain={data.captain.name} country={data.settings.phone_country || ""} settings={settings}
            onClose={close} onCustomize={() => { close(); navigate("preferences");setPrefTab("orders"); }}
            onRemind={ops&&!model.readonly?()=>setOverlay({kind:"call",order:o}):undefined} />;
        }
        case "decision":
          return <DecisionSheet order={o} current={decByOrder.get(o.id)} onClose={close}
            onSaved={(d) => { patchOps((x) => ({ ...x, decisions: [d, ...x.decisions.filter((y) => y.id !== d.id)] })); close(); show("أُرسل طلبك للإدارة"); }}
            onSeen={(d) => patchOps((x) => ({ ...x, decisions: x.decisions.map((y) => (y.id === d.id ? d : y)) }))} />;
        case "revision":
          return <RevisionSheet order={o} currency={currency} conflict={overlay.conflict} onClose={close} onAck={async (rev) => {
            await api.ackRevision(o.id, rev);
            patchOps((x) => ({ ...x, revisions: x.revisions.map((r) => (r.order_id === o.id ? { ...r, seen: rev, changes: [] } : r)) }));
          }} />;
      }
    }
    if (overlay.kind === "cart")
      return (
        <CartForm closeRef={overlayClose} onClose={()=>setOverlay(null)}
          note={saleNote} setNote={setSaleNote} giftId={saleGift} setGiftId={setSaleGift}
          customize={configureSale} reload={loadSale}
          stale={saleError||(!saleProducts?"بانتظار تحديث الأسعار والكميات":stockChanged?"تغيّر المخزون. حدّث السلة وراجع الكميات والأسعار قبل الإنشاء.":undefined)}
          lines={cart}
          tiers={saleTiers}
          orderTiers={saleOrderTiers}
          withProfit={prefs.privateProfit}
          currency={currency}
          readonly={model.readonly}
          onChange={lines=>{setCart(lines);if(!lines.length){setSaleGift(null);setSaleNote("");}}}
          onSubmit={submitSale}
        />
      );
    // The product edit owns its sheet: its bar, review buttons and leave question sit in the sheet's footer.
    if (overlay.kind === "edit")
      return (
        <EditItemsForm
          key={overlay.order.id}
          title={`تعديل منتجات الطلب #${overlay.order.order_no}`}
          order={overlay.order}
          currency={currency}
          readonly={model.readonly}
          onSave={(items, note, dropGifts) => saveEdit(overlay.order, items, note, dropGifts)}
          onClose={() => setOverlay(null)}
        />
      );
    if (overlay.kind==="details"||overlay.kind==="status") {
      const currentOrder=data.orders.find(row=>row.id===overlay.order.id)??overlay.order;
      const frame={
        closeRef:overlayClose,onClose:()=>setOverlay(null),snapshot:data,customerReply:customerReplies?.[currentOrder.id],
        onNote:currentOrder.status==="in_delivery"&&!model.readonly?()=>setOverlay({kind:"plan",order:currentOrder,start:false}):undefined,
        onOpenOrder:(id:string)=>void openOrder(id),
      };
      if(overlay.kind==="status") return <StatusForm {...frame}
            key={currentOrder.id}
            order={currentOrder}
            initial={overlay.initial} currency={currency}
            busy={model.busy || model.readonly}
            onSave={(status, note, reminder, attempt) => changeStatus(currentOrder, status, note, false, reminder, attempt)}
          />
      return <OrderDetails {...frame}
            onDial={()=>dialOrder(currentOrder)}
            onDoor={!isShipping(currentOrder)&&openStatuses.includes(currentOrder.status)&&data.orders.some(x=>x.id===currentOrder.id)
              ?()=>setOverlay({kind:"door",order:currentOrder,fromDetails:true}):undefined}
            key={currentOrder.id}
            order={currentOrder}
            readonly={model.readonly}
            onStatus={() =>
              setOverlay({ kind: "status", order: currentOrder })
            }
            onPrice={(mode) =>
              setOverlay({
                kind: "price",
                order: currentOrder,
                priceMode: mode,
              })
            }
            onEdit={() => setOverlay({ kind: "edit", order: currentOrder })}
            onHold={() => setOverlay({ kind: "hold", order: currentOrder, hold: holdByOrder.get(currentOrder.id) })}
            onWaitAssign={(to) => setOverlay({ kind: "handoff", order: currentOrder, to })}
            onPickup={() => setOverlay({ kind: "pickup" })}
            onPayment={model.readonly ? undefined : (kind) => setOverlay(kind === "confirm" ? { kind: "payment", order: currentOrder } : { kind: "payment-method", order: currentOrder })}
            onHandoff={() => setOverlay({ kind: "handoff", order: currentOrder })}
            onWithdrawHandoff={(id) => void quiet(() => api.withdrawHandoff(id), "سُحب عرض الإسناد")}
            onWithdrawEdit={(id) => void quiet(() => api.withdrawEdit(id), "سُحب طلب التسعير")}
            onError={(m) => show(m, true)}
            onPublicNote={model.readonly ? undefined : (note) => savePublicNote(currentOrder, note)}
          />
    }
    return (
      <Sheet
        key={overlay.kind}
        closeRef={overlayClose}
        title={
          overlay.kind === "notifications"
            ? "الإشعارات"
            : overlay.kind === "basket"
              ? "سلة المنتجات"
                : overlay.kind === "handoff"
                  ? "إسناد الطلب لكابتن آخر"
                  : overlay.kind === "receipt"
                    ? "إيصال التسليم"
                    : overlay.priceMode === "direct"
                      ? "تعديل أسعار المنتجات"
                      : "طلب تعديل الإجمالي"
        }
        anchor={overlay.kind === "notifications" ? overlay.anchor : undefined}
        onClose={() => setOverlay(null)}
      >
        {overlay.kind === "notifications" ? (
          <NotificationsPanel
            changes={latestChanges} maskAmounts={prefs.hideBalance||prefs.hideNotificationAmounts}
            data={data}
            busy={model.busy}
            readonly={model.readonly}
            onRead={async (ids) => {
              // read_by has no fingerprint in the live digest: the read mark is applied here, with no reload.
              const me = (data.captain.email || "").toLowerCase();
              await model.mutate(() => api.markRead(ids), (snap) => ({
                ...snap,
                notifications: snap.notifications.map((n) => (ids.includes(n.id) && !(n.read_by || []).includes(me) ? { ...n, read_by: [...(n.read_by || []), me] } : n)),
              }), "patched");
            }}
            onOrder={(id) => void openOrder(id)}
            onPeer={(id) => openPeer("cash", id)}
            onStockRequest={(id) => openPeer("stock", undefined, id)}
            onTransfer={() => { setOverlay(null); navigate("stock-transfers"); }}
            onInvoice={() => { setOverlay(null); navigate("stock-invoices"); }}
            onInvestDeposits={invest.visible ? () => { setOverlay(null); navigate("invest-deposits"); } : undefined}
            onExchanges={(n) => {
              if (n.exchange_id) openExchange({ owner: data.owner, event: n.id, exchange: n.exchange_id });
              else { setExchangeTarget(undefined); setOverlay(null); navigate("exchanges"); }
            }}
            onIncentives={() => { setOverlay(null); navigate("incentives"); }}
            onEnable={() => enablePush(false)}
          />
        ) : overlay.kind === "basket" ? (
          <Basket
            draft={model.packingDraft} onApply={model.applyPackingDraft} setDraft={model.setPackingDraft} draftError={model.draftError}
            key={data.owner} orders={work} prepared={model.prepared} onSave={model.savePrepared}
            rows={rows}
            ordersCount={counts.in_delivery || 0}
            remaining={remaining}
            total={preparationTotal}
            prefs={prefs}
            disabled={model.readonly}
            onPick={(key) => void pick(key)}
            error={basketError}
          />
        ) : overlay.kind === "handoff" ? (
          <HandoffForm
            key={overlay.order.id}
            order={overlay.order}
            readonly={model.readonly}
            preselect={overlay.to}
            onSend={async (id, to, note) => {
              await run(() => api.offerHandoff(id, overlay.order.id, to.id, note), `أُرسل الطلب إلى ${to.name} بانتظار قبوله`).catch(() => {});
            }}
          />

        ) : overlay.kind === "receipt" ? (
          <DeliveryReceipt
            order={overlay.order}
            currency={currency}
            captain={data.captain.name}
            hasNext={Boolean(nextAfter(overlay.order))}
            onNext={() => {
              const n = nextAfter(overlay.order);
              setOverlay(n ? { kind: "details", order: n } : null);
            }}
            onClose={() => setOverlay(null)}
          />
        ) : (
          <PriceForm
            key={overlay.order.id + overlay.priceMode}
            order={overlay.order}
            mode={overlay.priceMode || "request"}
            busy={model.busy || model.readonly}
            currency={currency}
            onSave={async (p) => {
              await run(
                () =>
                  overlay.priceMode === "direct"
                    ? api.prices(overlay.order.id, p.prices, p.reason)
                    : api.requestPrice(overlay.order, p.total, p.reason),
                "تم حفظ الطلب",
              );
            }}
          />
        )}
      </Sheet>
    );
  }
  return (
    <UiContext.Provider value={{ prefs, motion, blurTarget }}>
      <KitBridge topInset={insets.top}>
      <View
        ref={root}
        collapsable={false}
        onTouchStart={() => setIntroTouched(true)}
        testID={"captain-theme-" + prefs.theme}
        style={{
          flex: 1,
          direction: "ltr",
          backgroundColor:
            !data && !model.stopped && !model.gate ? colors.navy : colors.bg,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        <StatusBar
          style={
            colors.dark || (!data && !model.stopped && !model.gate)
              ? "light"
              : "dark"
          }
        />
        <PreviewTools locked={model.busy||confirming||Boolean(overlay||confirmation)}/>
        {(model.loading && !data) || model.gate === "checking" ? (
          <CaptainBoot/>
        ) : model.stopped || model.gate ? (
          <View style={[s.content, { flex: 1, justifyContent: "center" }]}>
            <Card style={{ gap: 15, alignItems: "center" }}>
              <Icon name="lock" size={44} />
              <Text style={s.heading}>
                {model.stopped
                  ? subscriptionTitle(model.stopped.reason)
                  : model.gate === "expired"
                    ? "انتهى اشتراك الشركة"
                    : model.gate === "offline"
                      ? "يلزم اتصال لتحديث الجلسة"
                      : model.gate === "access"
                        ? "تعذّر التحقق من صلاحية الحساب"
                        : "تعذّر تحميل بيانات الكابتن"}
              </Text>
              <Text style={{ textAlign: "center" }}>
                {model.gate === "offline"
                  ? "اتصل بالإنترنت حتى يتابع التطبيق تحديث جلسة العمل."
                  : "أعد التحقق من الاتصال والحساب. إذا استمرت المشكلة تواصل مع الإدارة."}
              </Text>
              {model.stopped?.valid_until && (
                <Text>صالح لغاية {model.stopped.valid_until}</Text>
              )}
              <Button
                label="إعادة التحقق"
                icon="refresh"
                disabled={refreshing}
                onPress={() => void refreshData()}
              />
              <Button
                label="تسجيل الخروج"
                outline
                onPress={() =>
                  void signOut().catch((e) => show(e.message, true))
                }
              />
            </Card>
          </View>
        ) : !data ? (
          <Login
            busy={model.busy}
            error={model.error}
            onLogin={(id, pw) => void model.login(id, pw)}
          />
        ) : (
          <>
            <BlurTargetView
              ref={blurTarget}
              style={{ flex: 1 }}
              importantForAccessibility={
                overlay || confirmation || updatePrompt
                  ? "no-hide-descendants"
                  : "auto"
              }
              accessibilityElementsHidden={Boolean(
                overlay || confirmation || updatePrompt,
              )}
            >
              {/* The blur target is a native Android view that clips each child to its own box, so whatever rose out
                  of the bar (the raised «+», the circular indicator) was cut at the bar's top edge on the phone, at
                  any elevation. One plain React Native view in between lets the bar draw above itself; it must not
                  be flattened away. */}
              <View collapsable={false} style={{ flex: 1 }}>
              {!["telecom","hub","preferences","sale"].includes(screen) && <View
                style={{
                  paddingHorizontal: 12,
                  paddingTop: 5,
                  paddingBottom: 2,
                  width: "100%",
                  maxWidth: 760,
                  minWidth: 0,
                  overflow: "hidden",
                  alignSelf: "center",
                }}
              >
                <View style={[s.row,{gap:4}]}>
                  <Pressable accessibilityRole="button" accessibilityLabel="الملف الشخصي" style={{width:44,minHeight:48,justifyContent:"center",alignItems:"center"}} onPress={()=>setOverlay({kind:"profile"})}>
                    <BrandImage accessibilityLabel="NatureCare كابتن التوصيل" style={{width:39,height:39,borderRadius:12}}/>
                  </Pressable>
                  {showSwitcher && !switchBelowHeader ? orderSwitcher : <View testID="captain-header-identity" style={{flex:1,minWidth:0}}>
                    <Text accessibilityRole="header" style={{fontSize:screenTitle?19:16,fontWeight:"700",color:colors.text}} numberOfLines={1}>
                      {screenTitle||data.captain.name}
                    </Text>
                    <View style={[s.row,{gap:3,minWidth:0}]}>
                      {!!screenTitle && !model.opening && <Text style={{fontSize:12,lineHeight:18,color:colors.muted,flexShrink:1}} numberOfLines={1}>{data.captain.name}</Text>}
                      {!!screenTitle && !model.opening && !!headerLine && <Text style={{fontSize:12,lineHeight:18,color:colors.muted}}>·</Text>}
                      {!!headerLine && <Text style={{fontSize:12,lineHeight:18,color:colors.muted,flexShrink:1}} numberOfLines={1}>{headerLine}</Text>}
                    </View>
                  </View>}
                  {screen==="account"&&!!data.operations&&<Tool icon="sliders" testID="account-preferences" label="تفضيلات الكابتن" onPress={()=>{navigate("preferences");setPrefTab("look");}}/>}
                  {screen==="home"&&<Tool icon="search" label="بحث في الطلبات" onPress={()=>navigate("orders")}/>}
                  <View ref={bell} collapsable={false}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="الإشعارات"
                      accessibilityHint={
                        unread ? unread + " غير مقروء" : undefined
                      }
                      accessibilityState={{
                        expanded: overlay?.kind === "notifications",
                      }}
                      testID="notifications-button"
                      onPress={openBell}
                      style={[s.iconButton,{backgroundColor:"transparent",borderWidth:0}]}
                    >
                      <Animated.View
                        testID="bell-indicator"
                        style={{
                          transform: [
                            {
                              rotate: shake.interpolate({
                                inputRange: [-1, 1],
                                outputRange: ["-24deg", "24deg"],
                              }),
                            },
                          ],
                        }}
                      >
                        <Icon name="bell" color={colors.text} />
                      </Animated.View>
                      {unread > 0 && (
                        <View
                          style={{
                            position: "absolute",
                            right: 1,
                            top: 6,
                            minWidth: 19,
                            minHeight: 22,
                            borderRadius: 10,
                            backgroundColor: colors.accent,
                            alignItems: "center",
                            justifyContent: "center",
                            paddingHorizontal: 4,
                          }}
                        >
                          <Text
                            style={{
                              color: colors.onAccent,
                              fontSize: 12,
                              lineHeight: 18,
                              fontWeight: "700",
                            }}
                          >
                            {unread > 99 ? "99+" : unread}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  </View>
                  {screen==="account"&&!!data.operations?<Tool icon="grid" testID="open-hub" caption="الأقسام" label="الأقسام والإعدادات" onPress={()=>navigate("hub")}/>:<Pressable
                    accessibilityRole="button"
                    accessibilityLabel="تحديث البيانات"
                    onPress={() => void refreshData()}
                    disabled={refreshing || model.opening}
                    accessibilityState={{ busy: refreshing || model.opening }}
                    style={[s.iconButton,{backgroundColor:"transparent",borderWidth:0}]}
                  >
                    {refreshing || model.opening ? (
                      <AnimatedLogo size={29} variant="fetch" mode="wait" />
                    ) : (
                      <Icon name="refresh" color={colors.text} />
                    )}
                  </Pressable>}
                  {screen==="home"&&width>=360&&<Tool icon="sliders" label="تفضيلات الكابتن" onPress={()=>navigate("preferences")}/>}
                </View>
                {switchBelowHeader && orderSwitcher && <View style={{ marginTop: 6, minHeight: 54 }}>{orderSwitcher}</View>}
              </View>}
              {point&&!overlay&&!confirmation&&!bioLocked&&screen===prefs.home&&now-point.at<900000&&
                (pausedStop||(!point.order&&screen!==point.screen))&&
                <View style={[s.row,{paddingHorizontal:10,backgroundColor:colors.soft}]}>
                  <Pressable accessibilityRole="button" onPress={()=>{
                    model.rememberPlace(null);
                    navigate(point.screen);
                    if(pausedStop)setOverlay({kind:"details",order:pausedStop});
                  }} style={[s.row,{minHeight:46,flex:1}]}>
                    <Icon name="replyHistory" size={18}/>
                    <Text style={{fontWeight:"700"}}>{pausedStop?"متابعة الطلب #"+pausedStop.order_no:point.screen==="stock"?"متابعة الجرد":point.screen==="orders"?"متابعة الطلبات":"متابعة اليوم"}</Text>
                  </Pressable>
                  <Tool label="إخفاء المتابعة" icon="x" onPress={()=>model.rememberPlace(null)}/>
                </View>}
              {!model.opening && (model.readonly || model.error) && (
                <Pressable
                  onPress={() => void refreshData()}
                  style={{
                    backgroundColor: model.readonly
                      ? colors.warningFill
                      : colors.dangerFill,
                    padding: 10,
                  }}
                >
                  <Text
                    style={{
                      textAlign: "center",
                      fontSize: 13,
                      color: model.readonly ? colors.warning : colors.red,
                    }}
                  >
                    {model.error ||
                      "وضع القراءة دون اتصال — اضغط لإعادة الاتصال"}
                    {model.readonly&&!!data.savedAt&&" · آخر نسخة محفوظة "+new Date(data.keptAt??data.savedAt).toLocaleString("ar-SY-u-nu-latn",{timeZone:"Asia/Damascus",day:"numeric",month:"numeric",hour:"numeric",minute:"2-digit"})}
                  </Text>
                </Pressable>
              )}
              {release && screen !== "updates" && (
                <UpdateBanner
                  label={updates.installing ? "جارٍ فتح التثبيت" : updates.downloading ? "جارٍ تنزيل التحديث" : updates.isReady ? "جاهز للتثبيت" : "تحديث متاح"}
                  version={release.versionName}
                  active={!updates.downloading && !updates.installing && !overlay && !confirmation && !updatePrompt}
                  onPress={() => navigate("updates")}
                />
              )}
              <View
                style={{
                  flex: 1,
                  width: "100%",
                  maxWidth: 760,
                  minWidth: 0,
                  overflow: "hidden",
                  alignSelf: "center",
                }}
              >
                {model.opening && <RefreshStrip/>}
                {/* A sheet inside this target cannot use it as its Android blur backdrop. */}
                <UiContext.Provider value={{ prefs, motion, blurTarget: null }}>
                  <Motion testID="captain-screen-motion" identity={screen} kind={seen.kind}>{page}</Motion>
                </UiContext.Provider>
                {/* Content fades into the bar instead of being cut by its edge. */}
                {screen !== "preferences" && screen !== "telecom" && /^#[0-9a-f]{6}$/i.test(colors.bg) && (
                  <LinearGradient pointerEvents="none" colors={[colors.bg + "00", colors.bg]}
                    style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 14 }} />
                )}
              </View>
              {/* The preferences are a task of their own, like the marketer's sheet: their footer is the last thing on the
                  screen, never under the raised «+» or the circular indicator; the way out is «رجوع» or Android back, both
                  guarded while changes are not applied. */}
              {screen !== "preferences" && screen !== "telecom" && (
              <View
                onLayout={(e) =>
                  setNavWidth(Math.min(520, e.nativeEvent.layout.width - 16))
                }
                // Above the page, so what rises out of the bar (the raised «+», the circular indicator) is not covered
                // by it. The clipping seen on phones came from the blur target; see the plain view above.
                style={{
                  backgroundColor: colors.card,
                  borderTopWidth: 1,
                  borderColor: colors.border,
                  paddingVertical: 4,
                  paddingHorizontal: 8,
                  alignItems: "center",
                  overflow: "visible",
                  zIndex: 20,
                  elevation: 16,
                  shadowColor: colors.navy,
                  shadowOpacity: 0.08,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: -3 },
                }}
              >
                <View
                  style={{
                    width: "100%",
                    maxWidth: 520,
                    flexDirection: "row-reverse",
                    overflow: "visible",
                  }}
                >
                  {prefs.navStyle === "orb" ? (
                    // Circular indicator (Code & Chill, Codea con Horacio): the active icon rides a raised circle whose
                    // ring in the bar colour reads as a notch in the edge, and the circle slides to the chosen tab.
                    <Animated.View
                      pointerEvents="none"
                      testID="nav-orb-indicator"
                      style={{
                        position: "absolute",
                        left: 0,
                        top: -26,
                        width: navWidth / tabs.length,
                        alignItems: "center",
                        opacity: 1,
                        transform: [{ translateX: navPos }],
                        zIndex: 2,
                      }}
                    >
                      <View style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 5, borderColor: colors.card, backgroundColor: colors.action, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.16, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 5 }}>
                        <Icon name={tabs.find((t) => t[0] === active)?.[2] || "home"} size={22} color="#fff" />
                      </View>
                    </Animated.View>
                  ) : prefs.navStyle === "classic" ? (
                    <Animated.View
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: navWidth / tabs.length,
                        borderRadius: 14,
                        backgroundColor: colors.soft,
                        opacity: active === "sale" ? 0 : 1,
                        transform: [{ translateX: navPos }],
                      }}
                    />
                  ) : null}
                  {tabs.map(([id, label, icon]) => id === "sale" ? (
                    <PlusTab
                      key={id}
                      inline
                      on={screen === "sale"}
                      label={label}
                      count={cart.reduce((n, l) => n + l.qty, 0)}
                      onPress={() => navigate("sale")}
                    />
                  ) : (
                    <Pressable
                      key={id}
                      testID={"tab-" + id}
                      accessibilityRole="tab"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: active === id }}
                      onPress={() => navigate(id, "fade")}
                      style={{
                        flex: 1,
                        alignItems: "center",
                        justifyContent: prefs.navStyle === "orb" ? "flex-end" : "center",
                        minHeight: prefs.navStyle === "compact" ? 50 : 58,
                        gap: prefs.navStyle === "compact" ? 1 : 3,
                      }}
                    >
                      {/* In the circular style the active icon sits in the circle; its slot keeps the label. */}
                      {prefs.navStyle === "orb" && active === id ? (
                        <View style={{ height: 24 }} />
                      ) : (
                        <TabIcon on={active === id} destination={id}>
                          <Icon
                            name={icon}
                            color={active === id ? colors.primary : colors.muted}
                            size={prefs.navStyle === "compact" ? 19 : 21}
                          />
                        </TabIcon>
                      )}
                      <TabLabel size={prefs.navStyle === "compact" ? 11 : 12} color={active === id ? colors.primary : colors.muted}>
                        {label}
                      </TabLabel>
                      {badgeFor(id) > 0 && (
                        <View
                          style={{
                            position: "absolute",
                            top: 0,
                            right: Math.max(1, navWidth / tabs.length / 2 - 29),
                            backgroundColor: colors.accent,
                            borderRadius: 9,
                            minWidth: 18,
                            paddingHorizontal: 4,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 11,
                              lineHeight: 17,
                              color: colors.onAccent,
                              textAlign: "center",
                            }}
                          >
                            {badgeFor(id) > 99 ? "99+" : badgeFor(id)}
                          </Text>
                        </View>
                      )}
                    </Pressable>
                  ))}
                </View>
              </View>
              )}
              </View>
            </BlurTargetView>
            {screen === "sale" && (
              <CartButton
                count={cart.reduce((n, l) => n + l.qty, 0)}
                total={cartSum.total}
                currency={currency}
                anchor={cartAnchor}
                bottom={insets.bottom + 92}
                onPress={() => setOverlay({ kind: "cart" })}
              />
            )}
            {flight && (
              <Flight
                key={flight.key}
                from={flight.from}
                to={flight.to}
                image={flight.image}
                label={flight.label}
                onEnd={() => setFlight(null)}
              />
            )}
            {screen === "orders" &&
              !arrange &&
              ordersMode === "delivery" &&
              filter === "in_delivery" &&
              rows.length > 0 && (
                // 3.7: the basket as a small living logo the captain can drag anywhere (saved), never a pill over the cards.
                <BasketBubble
                  remaining={remaining}
                  total={preparationTotal}
                  side={prefs.basketSide}
                  y={prefs.basketY}
                  insets={insets}
                  label={remaining ? "سلة المنتجات · " + remaining : "سلة المنتجات · جاهزة"}
                  onOpen={openBasket}
                  onPlace={(side, y) => void model.savePreferences({ ...prefs, basketSide: side, basketY: Math.round(y * 1000) / 1000 })}
                  showHint={!prefs.basketHintSeen}
                  onHintSeen={markBasketHint}
                />
              )}
            {renderOverlay()}
            {areaOrderOpen && screen === "orders" && ordersMode==="delivery" && data && (
              <AreaOrderSheet key={data.owner} saved={prefs.areaOrder}
                groups={groupByArea(shownOrders,ops?.areas,ops?.provinces)}
                onSave={order=>model.savePreferences({areaOrder:order})}
                onClose={()=>setAreaOrderOpen(false)}/>
            )}
            {densityOpen && screen === "orders" && ordersMode==="delivery" && <Modal visible transparent onRequestClose={()=>setDensityOpen(false)}><Sheet edge title="عرض الطلبات" testID="orders-view-sheet" onClose={()=>setDensityOpen(false)}>
              <Text style={{fontWeight:"700",fontSize:15}}>شكل القائمة · {lensLabels[lensKey]}</Text>
              <LayoutOptions lens={lens} onSelect={next=>{setDensityOpen(false);setLens(next)}}/>
              <Text style={{fontWeight:"700",fontSize:15}}>كثافة البطاقة</Text>
              <View style={[s.row,{gap:6,flexWrap:"wrap"}]}>
                {([["comfortable","مريح"],["compact","متوازن"],["dense","مكثّف"]] as const).map(([key,title])=>{
                  const checked=prefs.cardDensity===key;
                  return <Pressable key={key} accessibilityRole="radio" aria-checked={checked} accessibilityState={{checked}} accessibilityLabel={title}
                    testID={"density-"+key} onPress={()=>{
                      setDensityOpen(false);
                      if (!checked) void model.savePreferences({cardDensity:key}).catch(e=>show(e.message,true));
                    }} style={{flex:1,minWidth:74,minHeight:48,alignItems:"center",justifyContent:"center",backgroundColor:checked?colors.primary:colors.soft,borderRadius:12}}>
                    <Text style={{fontSize:14,fontWeight:"700",color:checked?"#fff":colors.primary}}>{title}</Text>
                  </Pressable>;
                })}
              </View>
              <Text style={s.muted}>الكثافة لكل الحالات. يمكنك تغيير شكل القائمة دون تغيير حجم البطاقة.</Text>
              <Button outline icon="sliders" label="تفضيلات الكابتن" onPress={()=>{setDensityOpen(false);navigate("preferences");}}/>
              <Button label="رجوع إلى الطلبات" onPress={()=>setDensityOpen(false)}/>
            </Sheet></Modal>}
            {lensOpen && screen === "orders" && ordersMode === "delivery" && data && (
              <LensSheet
                key={lensKey}
                lensKey={lensKey}
                lens={lens}
                orders={filter === "postponed" ? postponedList : filterOrders(current, filter, "", "newest")}
                ctx={lensCtx}
                onClose={() => setLensOpen(false)}
                onApply={(next) => { setLensOpen(false); setLens(next); show("طُبّق الترتيب على «" + lensLabels[lensKey] + "»"); }}
                onArrange={() => { setLensOpen(false); startArrange("orders"); }}
              />
            )}
            {confirmation && (
              <Sheet
                title={confirmation.title}
                closeDisabled={confirming}
                onClose={() => {
                  if (!confirmFlight.current) setConfirmation(null);
                }}
              >
                {confirmation.delivery ? (
                  <DeliveryConfirm
                    order={confirmation.delivery}
                    currency={currency}
                    prefs={prefs}
                    pending={confirming || model.busy || model.readonly}
                    error={confirmationError}
                    onCancel={() => setConfirmation(null)}
                    onConfirm={() => void completeConfirmation()}
                  />
                ) : (
                  <Confirm
                    error={confirmationError}
                    pending={confirming || model.busy}
                    message={confirmation.message}
                    label={
                      confirming || model.busy
                        ? "جارٍ التنفيذ…"
                        : confirmation.label
                    }
                    danger={confirmation.danger}
                    cancel={() => {
                      if (!confirmFlight.current) {
                        setConfirmation(null);
                        setConfirmationError("");
                      }
                    }}
                    confirm={() => void completeConfirmation()}
                  />
                )}
              </Sheet>
            )}
          </>
        )}
        {/* Above the bottom bar and the basket button: never under the finger, never clipped by the header. */}
        <ArrangeHint kind={arrangeHint.kind} at={arrangeHint.at} bottom={insets.bottom + 150} />
        {toast && !arrangeHint.kind && !updatePrompt && !confirmation && (!overlay || toast.error) && (
          <View
            pointerEvents="none"
            accessibilityLiveRegion="polite"
            style={{
              position: "absolute",
              // On «طلبات القبض» the custody counter and its falling amount sit at the bottom: the notice goes to the top there,
              // so the captain sees the old amount, the drop and the new custody (owner, 2 December 2026).
              // «الشحن والتسوية» too: its sheets keep their main button at the bottom.
              // Always across from the card of a fast order that rings.
              ...((ringOffer ? !overlay : overlay) || screen === "withdrawals" || screen === "invest-deposits" || screen === "shipping-accounts" || screen === "payment-requests"
                ? { top: insets.top + 10 }
                : { bottom: insets.bottom + 90 }),
              left: 20,
              right: 20,
              maxWidth: 600,
              alignSelf: "center",
              backgroundColor: toast.error ? colors.dangerAction : colors.navy,
              padding: 14,
              borderRadius: 16,
              elevation: 30,
            }}
          >
            <View style={[s.row,{gap:9,alignItems:"center",justifyContent:"center"}]}>
              <ResultIcon key={toast.text} error={!!toast.error} success={!toast.error}/>
              <Text style={{ color: "#fff", fontSize: 14, flexShrink:1, textAlign: "center" }}>{toast.text}</Text>
            </View>
          </View>
        )}
        {updatePrompt && release && (
          <Sheet title="تحديث جديد متاح" onClose={dismissUpdate}>
            <ApkUpdate
              release={release}
              updates={updates}
              busy={model.busy}
              later={dismissUpdate}
            />
          </Sheet>
        )}
        {celebration.current && (
          <IncentiveCelebrationWindow
            celebration={celebration.current}
            visible={celebration.visible}
            hiddenAmounts={prefs.hideBalance || prefs.hideNotificationAmounts}
            onShown={celebration.shown}
            onClose={celebration.close}
            onHidden={celebration.hidden}
            onOpen={() => navigate("incentives")}
          />
        )}
        {celebration.saved && (
          <SavedOrderWindow
            moment={celebration.saved}
            visible={celebration.visible}
            onShown={celebration.shown}
            onClose={celebration.close}
            onHidden={celebration.hidden}
            onOpen={() => navigate("incentives")}
          />
        )}
        {!config.quickPreview && <LaunchIntro app="captain" client={introClient}
          waiting={model.loading || model.opening || model.gate === "checking"}
          blocked={!!(introTouched || model.stopped || (model.gate && model.gate !== "checking") || bioLocked ||
            overlay || confirmation || updatePrompt || ringOffer || updates.downloading || updates.installing || work.some(o=>o.status==="in_delivery"))} />}
        {ringHere && (
          <RingLayer {...((overlay && !orderPage) || confirmation || updatePrompt || areaOrderOpen || densityOpen || lensOpen ? { edge: "top", inset: insets.top + 10 } : { edge: "bottom", inset: insets.bottom + 92 })}
            top={insets.top + 10}
            aside={!!confirmation?.delivery || (!!overlay && ["door", "call-result", "payment", "payment-method"].includes(overlay.kind))}
            onOpen={openRinging} onEnd={(id) => { liveBus.emit("express", id); void model.refresh(); }} />
        )}
        {bioLocked && data && (
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, elevation: 100 }}>
            <BiometricGate
              owner={data.owner}
              name={data.captain.name}
              onOpen={() => setBioLocked(false)}
              onPassword={() => void signOut().catch((e) => show(e.message, true))}
            />
          </View>
        )}
      </View>
      </KitBridge>
    </UiContext.Provider>
  );
}
void SplashScreen.preventAutoHideAsync().catch(() => {});
/** How deep each screen sits, for the direction of its transition: the bar's destinations, then what opens from them. */
const screenDepth: Record<string, number> = {
  home: 0, orders: 0, stock: 0, account: 0, withdrawals: 0, "stock-transfers": 0, "stock-invoices": 0, profits: 0, sale: 0,
  telecom: 1, hub: 1, ledger: 1, "finance-log": 1, statement: 1, round: 1, "peer-transfers": 1, arrange: 1,
  settings: 2, preferences: 2, exchanges: 2, "club-rewards": 2, "invest-deposits": 2, "payment-requests": 2, incentives: 2, "incentive-orders": 3,
  updates: 3, diagnostics: 3, ring: 4,
};
export default function CaptainApp({
  children,
}: {
  children?: React.ReactNode;
}) {
  // The NatureCare Arabic face (Noto Sans Arabic, OFL) is ready before the first frame; the splash covers the wait.
  const [fontsReady, fontError] = useFonts({
    Arabic: require("../../assets/fonts/Arabic-Regular.ttf"),
    ArabicBold: require("../../assets/fonts/Arabic-Bold.ttf"),
  });
  useEffect(() => {
    if (fontsReady || fontError) void SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady, fontError]);
  if (!fontsReady && !fontError) return null;
  return (
    <SafeAreaProvider>
      {children}
      <AppContent />
    </SafeAreaProvider>
  );
}

// Per-account list positions. Scroll events update the buffer without rerendering the entire captain tree.
function newScrollMemory(owner:ShippingListMemory["owner"]) {
  let list:ShippingListMemory={owner,query:"",toggled:{},filters:{},limits:{},offset:0};
  let y=0;
  return {
    shipping:()=>list,
    remember:(patch:Partial<Omit<ShippingListMemory,"owner">>)=>{list={...list,...patch};},
    scroll:(value:number)=>{y=value;},
    offset:()=>y,
  };
}

function WorkAction({label,icon,onPress,testID}:{label:string;icon:string;onPress:()=>void;testID?:string}){
  const {s,colors}=useTheme();
  return (
    <Pressable
      key={label}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[s.card, s.row, { minHeight: 52, paddingVertical:6 }]}
    >
      <View
        style={{ backgroundColor: colors.soft, padding: 8, borderRadius: 14 }}
      >
        <Icon name={icon} size={20} />
      </View>
      <Text style={{ fontWeight: "700", flex: 1 }}>{label}</Text>
      <Text style={{ color: colors.muted }}>‹</Text>
    </Pressable>
  );
}
