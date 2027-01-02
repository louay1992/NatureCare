import { askStock, NoWarehouse, rememberPictures, StockStrip, type StockTab } from "./goodsParts";
import { StockTools, type StockWork } from "./StockWindows";
import { StockProduct } from "./StockProduct";
import { localStockPage, type NamedProduct } from "../domain/stock";
import { kinds } from "../domain/goods";
import { useIncoming } from "./useIncoming";
import { useOrderReplies } from "@naturecare/ui/src/useOrderConfirmation";
import { suggestion, repeatCart, previewCart } from "../domain/salePreset";
import { saleAfter, settleCart } from "../domain/sales";
import { liveBus, watchReading, useLiveExpress } from "../services/liveBus";
import { pickupAttempt } from "../domain/pickupReceipt";
import { rememberPickup } from "../services/pickupAttempts";
import { useAnimatedValue } from "./animation";
import { type Refresh } from "./motion";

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
  Linking,
  Platform,
  Dimensions,
  Keyboard,
  View,
} from "react-native";
import { BlurTargetView } from "expo-blur";
import {
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import * as Updates from "expo-updates";
import { useFonts } from "expo-font";
import {
  Icon,
  UiContext,
  useSystemReducedMotion,
  themes,
  type ScreenMotionKind,
} from "./primitives";
import { Login } from "./Login";
import { activeTab, backLabel as backLabelTo, backTarget, isPlace, mateOf, openedFrom, parseTabs, placeOf, placeOrder, tabCatalog } from "../domain/navigation";
import { dayCount } from "../domain/day";
import { Pocket } from "./Pocket";
import { bagWord, nameParts, placeOf as placeOfOrder } from "../domain/pocket";
import { BesidePage, StripProvider, useAppWidth } from "./beside";
import { ChooseHere, HouseToolsProvider, NEWS_ASIDE, NEWS_OVER_BAR, NEWS_OVER_EDGE, Shell, type Beside } from "./Shell";
import { ItemRecord } from "./StockItem";
import { FinanceCenter, type AccountWays } from "./Finance";
import { AccountScreen, LedgerScreen } from "./FinanceBefore";
import { LedgerScreen as CustodyLedger } from "./FinanceLog";
import { StatementScreen } from "./FinanceStatement";
import { innerBack } from "./InnerPages";
import type { PaymentsStart } from "./PaymentRequests";
import type { RoundStart } from "./RoundClose";
import { RoundCloseScreen, roundLeft, useRoundClosed } from "./RoundClose";
import { Doorway } from "./Stops";
import { Opening } from "./Opening";
import { SignOut } from "./SignOut";
import { KitBridge } from "./KitBridge";
import { fontFiles } from "./fonts";
import { BiometricGate } from "./BiometricGate";
import { CaptainTelecom, TelecomGate } from "./CaptainTelecom";
import { biometric } from "../services/biometric";
import { ArrangePage, OrdersPage, StatesSheet, ViewSheet, type ListHandle } from "./Orders";
import { stateOf } from "../domain/order-list";
import { useDay, type DayWindow, type Stand } from "./useDay";
import { useExpress } from "./useExpress";
import { ownWork } from "../domain/fast";
import { forgetShamAccount } from "./useShamAccount";
import {
  applyLens, lensKeyOf, orderBy, parseIdList, parseLenses, parseManual, serializeLenses, serializeManual,
  sortChoices, type Lens,
} from "../domain/lens";
import { StatusForm, type AttemptExtra } from "./StatusForm";
import { PriceSheet } from "./PriceForm";
import { PublicNoteSheet } from "./PublicNote";
import { ReplyPage, type ReplyStart } from "./ReplyPage";
import { PlanSheet } from "./PlanSheet";
import { CallReturn } from "./CallReturn";
import { ConfirmSheet } from "./Confirm";
import { GoneSheet, who } from "./WindowParts";
import { reminderMoment, statusSaved, type Reminder } from "../domain/order-windows";
import { StockScreen } from "./StockScreen";
import { PreferencesScreen } from "./Preferences";
import { basketChosen, basketGift, drawPhoneBars, usePhoneBars, RefreshStrip, readBasket, readBasketTiers, readOrderTiers, FeetProvider, LeafToast, makeFeet, NetStrip, PageTool, SideGroup, BagFan, flowerPlace, railFlower, litLeaves, type FanBag, type Holding, type BasketTier, type Kept, type OrderTier, TWO_PAGES, WIDE, type BarStyle } from "@naturecare/ui";
import { NotificationsPage } from "./Notifications";
import { Hub } from "./Hub";
import { ProfilePage } from "./Profile";
import { hubGroups } from "../domain/hub";
import type { SettingSection } from "../domain/settings";
import { ago } from "../domain/stand";
import { noticeUnread, type NoticeWay } from "../domain/notices";
import { useNoticesQuestion, usePhoneNotices } from "../services/usePhoneNotices";
import { StockInvoices } from "./StockInvoices";
import { StockTransfers } from "./StockTransfers";
import { PeerTransfers } from "./PeerTransfers";
import type { Wanted } from "../domain/peers";
import { ShippingSheet } from "./ShippingSheet";
import { ShippingSection, shippingUrgent, useShippingCompanies, useShippingDue, type ShippingListMemory } from "./ShippingSection";
import { areaOf, type StepAct } from "../domain/shipping-desk";
import { ShippingReassign } from "./ShippingReassign";
import { ShippingStock } from "./ShippingStock";
import { ShippingSettings } from "./ShippingSettings";
import { isResting } from "./shippingBadgeCore";
import { matchesRouteSearch } from "../domain/route-assistant";
import { planDraftKey } from "../domain/plan-draft";
import { worthAsking } from "../domain/entry";
import { pausedOrder, canReviewCall, phoneTarget } from "../domain/field-stop";
import { isShipping } from "../domain/shipping";
import { findReassignableOrders, markReminded, remindedToday } from "../domain/shipping-match";
import { UpdatePrompt, UpdatesPage } from "./ApkUpdate";
import { NoticesAsk, PermissionsPage, ReachPage } from "./PhonePages";
import { PreviewTools } from "./PreviewTools";
import { HandoffSheet } from "./Handoff";
import { EditItemsForm } from "./EditItems";
import { HoldWindow } from "./StockHold";
import { SupplyScreen } from "./Supply";
import { holdsByOrder, type StockHold } from "../domain/supply";
import { ExchangeTasks } from "./ExchangeTasks";
import { clearedOrders, pickupCount, pickupList, waitByOrder } from "../domain/wait-supply";
import { PickupPage, WaitWindow } from "./WaitSupply";
import {ClubRewards} from "./ClubRewards";
import { InvestDepositsScreen } from "./InvestDeposits";
import { PaymentRequestsScreen } from "./PaymentRequests";
import { AffectingOrders, IncentivesScreen, type GroupCounts, type IncentiveAction } from "./Incentives";
import { IncentiveCelebrationNote, SavedOrderNote, useIncentiveCelebration } from "./IncentiveCelebration";
import { calmMoment, type OrdersGroup } from "../domain/incentives";
import { deviceId } from "../services/deviceReport";
import { ShippingSettlementScreen } from "./ShippingSettlement";
import { depositEntry } from "../domain/invest-deposits";
import { WithdrawalsScreen } from "./Withdrawals";
import { SaleGallery } from "./sale/Gallery";
import { CartPage, type Sending } from "./sale/Cart";
import { Flight } from "./sale/Flight";
import { MySales } from "./sale/MySales";
import { PrivateProfits } from "./sale/Profits";
import { RepeatWindow } from "./sale/Repeat";
import { SalePage, type Trouble } from "./sale/Sale";
import type { Rect } from "./sale/Products";
import { countAr, ORDERS, PIECES } from "../domain/arabic";
import { isPrivate, privateOpen, cartTotals, cartPayload, type CartLine } from "../domain/operations";
import { privateQtyMax, saleBasket, saleOrderOffer } from "../domain/offers";
import { randomUUID } from "expo-crypto";
import { useRoundUpdates } from "../services/useRoundUpdates";
import { useCaptain } from "../services/useCaptain";
import { LaunchIntro } from "../../../../packages/naturecare-ui/intro/Launch";
import { api, client as introClient, ConflictError, NetworkError } from "../services/api";
import { CallReminderSheet, DecisionSheet, OutcomeSheet, PostponeSheet, RevisionSheet, WhatsAppSheet, type Outcome } from "./OpsSheets";
import { ManagedPaymentSheet } from "./ManagedPaymentSheet";
import { PaymentConfirmSheet, PaymentMethodSheet } from "./PaymentSheets";
import type { PaymentResult } from "../services/api";
import { periodRange } from "../domain/money-view";
import { damascusDay, followupsByOrder, groupByArea, unseen, isDue, isPostponedAway, type CaptainSettings, type Decision, type Followup, type Operations } from "../domain/operations34";
import { messageFor, waLink, waNumber } from "../domain/whatsapp";
import { orderLink } from "../domain/orderNotice";
import { useExchangeNotice } from "../services/useExchangeNotice";
import type { ExchangeNotice } from "../domain/exchangeNotice";
import { push } from "../services/push";
import { ring } from "../services/ring";
import { drawBars } from "../services/native";
import { liftFirstWindow } from "./firstWindow";
import { RingLayer, useRingOffer } from "./RingLayer";
import { RingScreen } from "./RingScreen";
import { appVersion } from "../services/updates";
import { useUpdates } from "../services/useUpdates";
import { config } from "../services/config";
import {
  walletPaid,
  filterOrders,
  money,
  followupStatuses,
  type OrderFilter,
  openStatuses,
  orderActionAllowed,
  statusFilters,
  adminPayment,
  canOpenPayment,
  whatsapp,
} from "../domain/model";
import type { CatalogProduct, Notice, Order, Snapshot, Status } from "../domain/types";
const version = config.preview ? `${appVersion}، معاينة` : appVersion;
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
  | "preferences"
  | "diagnostics"
  | "permissions"
  | "notifications"
  | "profile"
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
/** The moment of a press. */
const stamp = () => Date.now();
type Overlay =
  | { kind: "pocket"; order?: undefined; priceMode?: undefined }
  // The windows of the captain's day (./useDay): the order's menu, how a sum was made, the bags, the fast delivery.
  | { kind: "day"; day: DayWindow; order?: undefined; priceMode?: undefined }
  // «details» and «door» are the two faces of the page of one order; it stays under the windows that it opens (`stop`).
  | { kind: "door" | "call-result"; order: Order; priceMode?: undefined }
  | { kind: "my-sales" }
  // One sale of his: just written down (`fresh`), or opened from «مبيعاتي», which stays under it.
  | { kind: "sale"; id: string; no: number; total?: number; fresh?: boolean; mine?: boolean }
  | {
      kind: "details" | "status" | "price";
      order: Order;
      priceMode?: "request" | "direct";
      /** The status sheet opened on «ملغى» from a card, waiting for the reason. */
      initial?: Status;
    }
  | { kind: "states" } | { kind: "orders-view" } | { kind: "arrange"; /** How it was before he touched it. */ before: { manualOrders: string; lenses: string } }
  | { kind: "handoff" | "edit"; order: Order; priceMode?: undefined; to?: string }
  // «بانتظار التوفّر»: the routes of one order, and «قائمة الاستلام» of all of them.
  | { kind: "wait"; order: Order; priceMode?: undefined }
  | { kind: "pickup" }
  // One product's page of the stock, over the sale it was asked from.
  | { kind: "product"; product: NamedProduct }
  | { kind: "cart" }
  | { kind: "receipt"; order: Order; priceMode?: undefined }
  // `hold` is the one the sheet opened with: a background refresh that clears it mid-check does not swap the sheet away.
  | { kind: "hold"; order: Order; priceMode?: undefined; hold?: StockHold }
  | { kind: "call" | "postpone" | "outcome" | "decision" | "whatsapp" | "revision"; order: Order; priceMode?: undefined; conflict?: boolean; /** What he said already, coming back from the call. */ outcome?: Outcome }
  // What the customer reads on the order's page, and the customer's own answer: its log, its page, the link and a dispute settled.
  | { kind: "public-note"; order: Order; priceMode?: undefined }
  // The customer's answer: its page, the link that is sent to him, or how an objection was settled.
  | { kind: "reply"; order: Order; start?: ReplyStart; priceMode?: undefined }
  // 3.7: the captain's private note and planned time, when a delivery starts or later from the card.
  | { kind: "plan"; order: Order; start: boolean; priceMode?: undefined }
  // Shipping orders: hand-over to the company, its stages, delivery, and the returned parcel.
  | { kind: "shipping"; order: Order; /** What he pressed on the list: its window stands open at once. */ act?: StepAct; /** Its parcel has just come to it. */ taken?: boolean; priceMode?: undefined }
  // «استبدال المستلم»: give an uncollected parcel to a new confirmed order (or the reverse).
  | { kind: "reassign"; order: Order; priceMode?: undefined }
  // Sham Cash (20261202150000): confirm a prepaid payment (also when a delivery waits for it), or change the method.
  | { kind: "payment"; order: Order; priceMode?: undefined }
  | { kind: "payment-method"; order: Order; priceMode?: undefined };
/** His account keeps nothing of his own yet. */
const NO_SETTINGS: CaptainSettings = {};
const opsKinds = ["call", "postpone", "outcome", "decision", "whatsapp", "revision"];
interface Confirmation {
  title: string;
  message: string;
  label: string;
  danger?: boolean;
  /** Under the title, the way out by what it keeps, and the icon of the act. */
  detail?: string; keep?: string; icon?: string;
  work: () => Promise<void> | void;
}
let flightNumber=0;
/** Where a page of this name stood when he left it. */
const keptAt = (places: Map<string, number>, id: string): Kept => ({ read: () => places.get(id) ?? 0, keep: (y) => { places.set(id, y); } });
/** The last seven days, for a log that is opened on one kind of movement. */
const lastWeek = () => periodRange("week", { from: "", to: "" }, damascusDay());
function nextFlightKey(){return ++flightNumber;}
function AppContent() {
  const model = useCaptain(),
    data = model.snapshot,
    prefs = model.prefs,
    insets = useSafeAreaInsets(),
    root = useRef<React.ElementRef<typeof View> | null>(null),
    blurTarget = useRef<React.ElementRef<typeof View> | null>(null),
    /** The bags that come out of the flower he holds. */ fan = useRef<Holding | null>(null);
  const { colors } = themes[prefs.theme];
  // From here on two pages lie side by side: the place with the bar at the right, and what he opens from it at its left.
  const width = useAppWidth(), narrow = width <= 345, wide = width >= WIDE, duo = width >= TWO_PAGES;
  const systemReducedMotion = useSystemReducedMotion();
  const motion = prefs.motion === "full" && !systemReducedMotion;
  const updates = useUpdates(
    Boolean(data && !model.readonly && !model.gate && !model.stopped),
    prefs.autoDownload,
  );
  const { release } = updates;
  const path = usePathname();
  const route = path.slice(1);
  const screen: Screen = route === "more" ? "account" : route === "settings" ? "preferences" : (
    [
      "orders",
      "account",
      "more",
      "stock",
      "stock-invoices",
      "stock-transfers",
      "peer-transfers",
      "ledger",
      "preferences",
      "diagnostics",
      "notifications",
      "profile",
      "ring",
      "permissions",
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
    // Said only when it is not the usual way: a word that changes nothing would draw the whole app once more before the page comes.
    requestTransition(to === screen || !kind ? null : { from: screen, to, kind });
    router.replace(to === "home" ? "/" : `/${to}`);
  }, [screen]);
  // The list of orders: what he opened last, and the order that has just left it.
  const listRef = useRef<ListHandle>(null), [opened, setOpened] = useState<string[]>([]), [trace, setTrace] = useState<{ id: string; after: string | null; filter: OrderFilter; seen?: boolean } | null>(null);
  const [filter, setFilter] = useState<OrderFilter>("assigned"),
    [stockFilter, setStockFilter] = useState<"all" | "out" | "low">("all"),
    [query, setQuery] = useState<string | null>(null),
    [top, setTop] = useState<Overlay | null>(null),
    [stop, setStop] = useState<Stand | null>(null),
    [confirmation, setConfirmation] = useState<Confirmation | null>(null),
    [ledger, setLedger] = useState<"orders" | "pay" | "fees">("orders"),
    [toast, setToast] = useState<{ text: string; error: boolean; /** Said over a page that lies on the others too. */ over?: boolean; icon?: string; action?: { label: string; onPress: () => void }; /** What it offers belongs to the page that said it, and goes with it. */ here?: boolean } | null>(null),
    /** The page that asks for the notices of the phone. */ [asking, setAsking] = useState(false),
    [otaBusy, setOtaBusy] = useState(false),
    [refreshing, setRefreshing] = useState(false),
    [refreshed, setRefreshed] = useState(0),
    [confirmationError, setConfirmationError] = useState(""),
    [changingOrder, setChangingOrder] = useState<string | null>(null),
    [now, setNow] = useState(() => new Date().getTime()),
    [ledgerQuery, setLedgerQuery] = useState<{ from?: string; to?: string; kind?: string | null }>({}),
    [statementKind, setStatementKind] = useState<"all" | "pickups" | "payments" | "wages">("all"),
    [scrolling, setScrolling] = useState(false),
    [baseline, setBaseline] = useState<{ key: string; known: Set<string> } | null>(null),
    [flash, setFlash] = useState<string | null>(null),
    [confirming, setConfirming] = useState(false),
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
    // A sale on its way: `lost` is one whose answer never came. It is asked for again with the same number and the same lines, never a second time.
    [saleSending, setSaleSending] = useState<Sending>("idle"),
    [saleRefusal, setSaleRefusal] = useState(""),
    [saleTrouble, setSaleTrouble] = useState<Trouble>(null),
    [repeating, setRepeating] = useState<Order | null>(null),
    [profitBack, setProfitBack] = useState<Screen>("account"),
    [saleBack, setSaleBack] = useState<Screen>("home");
  // The page of one order stays under every window that it opens: closing the window finds it as he left it.
  const overlay = useMemo<Overlay | null>(() => top ?? (stop ? { kind: stop.face === "customer" ? "door" : "details", order: stop.order } : null), [top, stop]);
  const [bioOwner, setBioOwner] = useState<string | null>(null);
  const [bioLocked, setBioLocked] = useState(false);
  const [incentiveTick, setIncentiveTick] = useState(0);
  const show = (text: string, error = false, more?: { over?: boolean; icon?: string; action?: { label: string; onPress: () => void } }) => setToast({ text, error, ...more, action: more?.action && { ...more.action, onPress: () => { setToast(null); more.action!.onPress(); } } });
  // One word at a time: what a page of its own says takes the place of what the app was saying.
  const [feet] = useState(makeFeet), hush = useCallback(() => setToast(null), []);
  const [bioChecked, setBioChecked] = useState<string>();
  const lastUnread = useRef(0);
  const cartAnchor = useRef<React.ElementRef<typeof View> | null>(null),
    saleRequest = useRef(randomUUID()),
    saleSent = useRef<{ items: ReturnType<typeof cartPayload>; note: string; gift: string | null } | null>(null),
    saleInnerBack = useRef<(() => boolean) | null>(null), exchangeInnerBack = useRef<(() => boolean) | null>(null);
  const dismissUpdate = useCallback(() => {
    if (release) setDismissedUpdate(release.versionCode);
  }, [release]);
  const updatePrompt =
    release &&
    release.versionCode !== dismissedUpdate &&
    screen !== "updates" &&
    !model.busy &&
    worthAsking({ inRound: data?.orders.filter((o) => o.status === "in_delivery").length ?? 0, locked: bioLocked, signedIn: !!data, gate: !!(model.stopped || model.gate), window: !!(overlay || confirmation) });
  // A sheet opened from «الطلبات المؤثرة» or «حوافز التوصيل» closed: the list and the numbers reload in place.
  const hadOverlay = useRef(false);
  useEffect(() => {
    if (overlay) { hadOverlay.current = true; return; }
    if (hadOverlay.current && (screen === "incentive-orders" || screen === "incentives")) setIncentiveTick((n) => n + 1);
    hadOverlay.current = false;
  }, [overlay, screen]);
  const confirmFlight = useRef(false);
  const refreshFlight = useRef(false);
  const overlayClose = useRef<(() => void) | null>(null), stopClose = useRef<(() => void) | null>(null);
  const ownIds = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => { ownIds.current = new Set(data?.orders.map((o) => o.id)); }, [data?.orders]);
  const onOffer = useRef<string[]>([]);
  const setOverlay = useCallback((next: Overlay | null) => {
    // Whatever leads to an order that waits for his acceptance leads to the offer: its page is for what is his.
    if ((next?.kind === "details" || next?.kind === "door") && onOffer.current.includes(next.order.id)) setTop({ kind: "day", day: { kind: "offer", id: next.order.id } });
    else if (next?.kind === "details" || next?.kind === "door" || next?.kind === "receipt") { setStop({ order: next.order, face: next.kind === "details" ? "order" : "customer", listed: ownIds.current.has(next.order.id) }); setTop(null); }
    else setTop(next);
  }, []);
  const shake = useAnimatedValue(0);
  // His four places, and the page that stands now: one of them on the leaf, or a page that lies over them with a way back.
  const myTabs = parseTabs(prefs.navTabs, prefs.privateProfit);
  const place = isPlace(screen, myTabs), pageId = placeOf(screen, myTabs);
  // Before any page speaks for itself: the leaf of the start and of the lock, or his paper.
  const under = colors.dark || !data || model.gate || model.stopped || bioLocked ? "light" : "dark";
  usePhoneBars(under, under);
  /** The place he is in, or the one that a page over it was opened from. On an open phone it stays in sight, and goes on working. */
  const [stood, setStood] = useState<Screen>("home"), base: Screen = place ? screen : isPlace(stood, myTabs) ? stood : "home", front = duo ? base : screen;
  if (base !== stood) setStood(base);
  const active = activeTab(base, myTabs);
  const badgeFor = (id: string) => (id === "orders" ? unseenNew : id === "withdrawals" ? data?.withdrawals?.open.length || 0 : 0);
  const currency = data?.settings.currency || "";
  const business = data?.settings.business_name || "NatureCare";
  // An unset province is not shown as a warning in the header: the captain's phone stands in until the admin sets it.
  const province = data?.captain.province || "";
  const captainReach = data?.captain.phone || data?.captain.email || "";
  const [hubQuery,findAction]=useState("");
  const captainContactLine = [province, captainReach].filter(Boolean).join(" · ");
  // The actual action decides the direction, even when two screens can both be opened from the tab bar.
  const [seen, setSeen] = useState<{ screen: Screen; kind: ScreenMotionKind }>({ screen, kind: "fade" });
  if (seen.screen !== screen) {
    const request = pendingTransition;
    if(pendingTransition)requestTransition(null);
    // An explicit kind wins (every Back says so itself). Otherwise every move is a push: the places of the bar decide among
    // themselves which side they come from, and never lie over one another (`moveOf` of the kit).
    const kind = request?.from === seen.screen && request.to === screen && request.kind
      ? request.kind
      : "forward";
    setSeen({ screen, kind });
  }
  const unread =
    data?.notifications.filter((n) => noticeUnread(n, data.captain.email))
      .length || 0;
  // Private sales live in their own section; the shared lists, counts and picking basket leave them out.
  // One that is only offered to him stands in the place of the fast delivery alone, and enters all of these once he has accepted it.
  const fast = useExpress({ disabled: model.readonly || !data, active: front === "home" || front === "orders" || overlay?.kind === "day" || !!stop, refresh: () => void refreshControl.onRefresh?.() }), offered = fast.offered;
  const work = useMemo(() => ownWork((data?.orders || []).filter((o) => !isPrivate(o)), offered), [data?.orders, offered]);
  useEffect(() => { onOffer.current = offered.split(","); }, [offered]);
  // The reading that says so may come after the page of the order has opened, as from a notice that opened the app: the page gives way to the offer.
  const early = stop && offered.split(",").includes(stop.order.id) ? stop.order.id : "";
  useEffect(() => {
    if (early) queueMicrotask(() => { setStop(null); setTop({ kind: "day", day: { kind: "offer", id: early } }); });
  }, [early]);
  const privateOrders = useMemo(() => privateOpen(data?.orders || []), [data?.orders]);
  // The shipping officer: a captain with shipping orders or shipping areas also sees «طلبات الشحن», a screen of its own
  // beside «طلبات التوصيل» (the choice is remembered in his preferences).
  const shippingOrders = useMemo(() => work.filter(isShipping), [work]);
  const settingsOwner = data?.owner;
  const { shippingAreas, shippingCompanies, shippingCall } = useShippingCompanies(
    model.readonly ? undefined : data, shippingOrders, refreshed, overlay?.kind === "shipping" ? overlay.order.id : null, screen === "orders");
  const scrollMemory=useMemo(()=>newScrollMemory(settingsOwner),[settingsOwner]);
  const showShip = shippingOrders.length > 0 || Boolean(shippingAreas && shippingAreas.owner === settingsOwner && shippingAreas.count);
  const ordersMode = showShip ? prefs.ordersMode : "delivery";
  const deliveryVisible = front === "orders" && ordersMode === "delivery";
  // The customer replies follow the live channel: re-read on each Express signal, and a 15-minute safety read while it
  // is covered (15 s otherwise, as before).
  const liveExpress = useLiveExpress();
  // What was read stays known on every page: only the reading rests where nothing shows it.
  const watchesReplies = deliveryVisible || front === "home" || screen === "hub" || !!stop || overlay?.kind === "reply" || overlay?.kind === "call-result";
  const customerReplies = useOrderReplies(!config.quickPreview && !model.gate && !model.stopped ? data?.captain.id : undefined, String(data?.notifications[0]?.id) + ":" + liveExpress.tick, api.orderReplies, { every: liveExpress.period, paused: model.readonly || !watchesReplies });
  const [introTouched, setIntroTouched] = React.useState(false);
  const latestChanges=useRoundUpdates(data,customerReplies||undefined);
  const shippingOnline = Boolean(data) && !model.readonly && showShip;
  const dueKey = useMemo(() => shippingOrders.map((o) => o.id + ":" + o.shipping_stage).join(","), [shippingOrders]);
  const shippingDue = useShippingDue(shippingOnline, dueKey);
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
  // «وصلت منتجاته» has done its work once he has opened the order and come back.
  const readyOpen = stop && readyOrders.has(stop.order.id) ? stop.order.id : "";
  useEffect(() => {
    if (readyOpen) return () => setReadyOrders((r) => { const n = new Set(r); n.delete(readyOpen); return n; });
  }, [readyOpen]);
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
  const filteredOrders = useMemo(() => applyLens(filter === "postponed" ? postponedList : filterOrders(showShip ? current.filter((o) => !isShipping(o)) : current, filter, "", "newest"), lens.sort, lensCtx),
    [current, postponedList, filter, lens.sort, lensCtx, showShip]);
  /** A search reads across every state, the newest first. */
  const findOrders = (text: string) => work.filter((o) => (!showShip || !isShipping(o)) && matchesRouteSearch(o, text, areaById.get(o.area_id || "")?.name)).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  // «طلبات جديدة (N)»: orders that arrive while the captain works wait behind a badge; changes to orders already on
  // the list apply at once. The baseline is every order known when the list was last applied.
  const listKey = `${filter}|${prefs.lenses}|${prefs.manualOrders}|${prefs.areaOrder}`;
  const known = baseline?.key === listKey ? baseline.known : null;
  const shownOrders = useMemo(() => (known ? filteredOrders.filter((o) => known.has(o.id)) : filteredOrders), [known, filteredOrders]);
  const freshOrders = useMemo(() => (known ? filteredOrders.filter((o) => !known.has(o.id)) : []), [known, filteredOrders]);
  // Known in the same drawing: a moment later it would draw the whole app a second time under the finger.
  if (data && baseline?.key !== listKey) setBaseline({ key: listKey, known: new Set(data.orders.map((o) => o.id)) });
  // The launch copy gave way to the server's data: its new orders belong to the list, not behind «طلبات جديدة».
  const { opening } = model;
  useEffect(() => {
    if (!opening) return;
    return () => { queueMicrotask(() => setBaseline(null)); };
  }, [opening]);
  // What he was given and has not looked at yet counts on the bar until he opens the list of new orders. A fast one he accepted himself.
  const newKey = current.filter((o) => o.status === "assigned" && !isShipping(o)).map((o) => o.id).join(","), looking = deliveryVisible && filter === "assigned" && !freshOrders.length, [seenNew, setSeenNew] = useState<ReadonlySet<string> | null>(null);
  const unseenNew = seenNew && newKey ? newKey.split(",").filter((id) => !seenNew.has(id) && !fast.job(id)).length : 0, loaded = !!data && !opening;
  useEffect(() => {
    if (loaded && (!seenNew || (looking && unseenNew))) queueMicrotask(() => setSeenNew(new Set(newKey.split(","))));
  }, [loaded, seenNew, looking, unseenNew, newKey]);
  // The orders he opened last, for the search.
  if (stop && opened[0] !== stop.order.id) setOpened([stop.order.id, ...opened.filter((id) => id !== stop.order.id)].slice(0, 5));
  if (trace && (front !== "orders" || trace.filter !== filter || (overlay && trace.seen))) setTrace(null);
  else if (trace && !overlay && !trace.seen) setTrace({ ...trace, seen: true });
  useEffect(() => {
    if (scrolling) return;
    const t = setInterval(() => setNow(new Date().getTime()), 30_000);
    return () => clearInterval(t);
  }, [scrolling]);
  // An in-app notice when a follow-up falls due while the app is open (the phone notification may be off).
  const announced = useRef(new Set<string>());
  useEffect(() => {
    for (const f of ops?.followups || []) {
      const key = f.id + ":" + f.version;
      if (isDue(f, now) && !announced.current.has(key)) {
        announced.current.add(key);
        const o = data?.orders.find((x) => x.id === f.order_id);
        if (o) queueMicrotask(() => setToast({ text: f.kind === "call" ? `حان الاتصال: ${o.customer_name}، الطلب ${o.order_no}` : `حان موعد الطلب المؤجل ${o.order_no}، ${o.customer_name}`, error: false }));
      }
    }
  }, [ops?.followups, now, data?.orders]);
  // Shipping orders still on their way, and those that wait for him.
  const shippingCount = useMemo(() => shippingOrders.filter((o) => o.shipping_stage && !isResting(o.shipping_stage)).length, [shippingOrders]);
  const shippingNeedsYou = useMemo(() => shippingUrgent(shippingOrders, shippingDue.map), [shippingOrders, shippingDue.map]);
  // «ذكّر الزبائن»: who was reminded today (the mark expires at midnight, Damascus time).
  const remindedIds = useMemo(() => remindedToday(prefs.pickupReminded, damascusDay(now)), [prefs.pickupReminded, now]);
  const shippingContext = useMemo(() => ({ due: shippingDue.map, reminded: remindedIds, matches: shippingMatches, areas: ops?.areas ?? [], provinces: ops?.provinces ?? [] }), [shippingDue.map, remindedIds, shippingMatches, ops?.areas, ops?.provinces]);
  // His pieces at the companies stand over the shipping list, and an order of theirs over them.
  const [shipStock, setShipStock] = useState(false);
  /** The company whose account he asked for from his parcels, until that page has opened. */
  const [shipAccount, setShipAccount] = useState<string | null>(null);
  if (shipStock && (front !== "orders" || ordersMode !== "shipping")) setShipStock(false);
  const productImages = useMemo(() => Object.fromEntries((data?.stock ?? []).filter((s) => s.image).map((s) => [s.product_id, s.image!])), [data?.stock]);
  const markReminder = (o: Order) =>
    void model.savePreferences({ pickupReminded: markReminded(prefs.pickupReminded, damascusDay(), o.id) }).catch(() => {});
  const chooseMode = (mode: "delivery" | "shipping") => {
    Keyboard.dismiss();
    void model.savePreferences({ ordersMode: mode }).catch((error) => show(error.message, true));
  };
  const telecomBack = useRef<(() => boolean) | null>(null);
  // «إغلاق الجولة»: where it was opened from, and the statement as he left it for one of the pages it leads to. While it closes he
  // stays there until the answer; the phone's Back steps out of its inner pages first.
  const [roundBack, setRoundBack] = useState<Screen>("account"), [logBack, setLogBack] = useState<Screen>("account"), [pickupsBack, setPickupsBack] = useState<Screen>("home");
  const roundBusy = useRef(false);
  const [roundWas] = useState(roundLeft);
  const roundClosed = useRoundClosed(data?.owner);
  const [leaving, setLeaving] = useState<{ settings: number; password?: boolean } | null>(null);
  const [prefTab,setPrefTab]=useState<SettingSection|undefined>(undefined);
  // The setting he searched for, the section that stood open when he went to one of the phone's pages, and where he left each of them.
  const [prefLight, setPrefLight] = useState<string | undefined>(), [prefWas] = useState(() => new Map<"open", SettingSection | null>()), [prefPlaces] = useState(() => new Map<string, number>());
  const [preferencesBack, setPreferencesBack] = useState<Screen>("account");
  const [updatesBack, setUpdatesBack] = useState<Screen>("preferences");
  const [ringBack, setRingBack] = useState<Screen>("preferences");
  // «كل الأقسام», «الإشعارات», «بطاقتي» and «وصول الإشعارات» go back to where they were opened from.
  const [aside, setAside] = useState<{ hub: Screen; notifications: Screen; profile: Screen; diagnostics: Screen; permissions: Screen }>({ hub: "account", notifications: "home", profile: "preferences", diagnostics: "preferences", permissions: "preferences" });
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
  // Which page of his payments and of his round he asked for; opened by their names, both begin at their own first page.
  const [payStart, setPayStart] = useState<PaymentsStart>("list"), [roundStart, setRoundStart] = useState<RoundStart>("now");
  // «حوافز التوصيل»: where it was opened from, the orders list on screen, a tick that reloads them after an action,
  // and this phone's id for the one-time celebration.
  const [incentiveBack, setIncentiveBack] = useState<Screen>("hub");
  const [incentiveList, setIncentiveList] = useState<{ cycle: string; span: string; group: OrdersGroup; open: boolean; counts?: GroupCounts }>({ cycle: "", span: "", group: "affecting", open: true });
  /** The cycle on «حوافز التوصيل» (null: the latest), so the way back from its orders returns to it. */
  const [incentiveCycle, setIncentiveCycle] = useState<string | null>(null);
  const [phoneId, setPhoneId] = useState("");
  useEffect(() => { void deviceId().then(setPhoneId).catch(() => setPhoneId("device")); }, []);
  // «الشحن والتسوية» returns the same way: to «حسابي» or «متجرك», wherever it was opened from.
  const [shipBack, setShipBack] = useState<Screen>("account");
  const [transferTarget, setTransferTarget] = useState<string | undefined>();
  // A product he asks for from its own page comes to «طلب من الشركة» already chosen.
  const [supplyProduct, setSupplyProduct] = useState<string>();
  // «أضفه إلى بيع خاص» from a product's page: the sale opens, and the product goes into the basket with the price the server gives it then.
  const [salePick, setSalePick] = useState<string | null>(null);
  const openSupply = (from: Screen, product?: string) => { setOverlay(null); setSupplyBack(from); setSupplyProduct(product); navigate("supply"); };
  const openTransfer = (id?: string) => { setOverlay(null); setTransferTarget(id); navigate("stock-transfers"); };
  const [peerKind, setPeerKind] = useState<"cash" | "stock" | undefined>();
  const [peerId, setPeerId] = useState<string>();
  const [peerRequestId, setPeerRequestId] = useState<string>();
  // «أعطه لكابتن» and «اطلبه من كابتن»: a new operation, with the product he came from already in it.
  const [peerStart, setPeerStart] = useState<{ way: "give" | "ask"; product?: Wanted }>();
  // Without a kind the list opens on every kind, so an incoming stock transfer is never hidden behind a cash filter.
  const openPeerNow = (kind?: "cash" | "stock", id?: string, requestId?: string, start?: typeof peerStart) => {
    setPeerStart(start);
    setPeerKind(kind);
    setPeerId(id);
    setPeerRequestId(requestId);
    if (screen !== "peer-transfers") setPeerBack(screen);
    setOverlay(null); setStop(null);
    setScreen("peer-transfers");
  };
  // The preferences hold a draft: leaving them with changes not applied asks first (see Preferences.tsx). Every way
  // to another screen goes through it, the header bell's notifications included.
  const prefsGuard = useRef<((proceed: () => void) => boolean) | null>(null);
  const investBusy = useRef(false), clubBusy = useRef(false);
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
    setStop(null);
    // Coming back to the sections finds what he searched for as he left it.
    if (to === "hub" && kind !== "back") findAction("");
    if ((to === "hub" ? isPlace(screen, myTabs) : to === "notifications" || to === "profile" || to === "diagnostics" || to === "permissions") && to !== screen && kind !== "back") setAside((was) => ({ ...was, [to]: screen }));
    // The stock tab opens on everything, unless the home alert asked for what ran out (it sets the filter after this).
    if (to === "stock") setStockFilter("all");
    if (to !== "sale") setSalePick(null);
    if (to === "sale" && screen === "sale") {
      setScreen(saleBack, "back");
      return;
    }
    // The sale and its profits open each other: the one he came from first stays the way out of both.
    if (to === "sale" && screen!=="preferences" && !(screen==="profits" && profitBack==="sale")) setSaleBack(screen);
    if (to === "profits" && !(screen==="sale" && saleBack==="profits")) setProfitBack(screen);
    if (to === "preferences" && screen !== "preferences" && kind !== "back") {
      setPrefTab(screen==="sale"?"sale":undefined);
      setPrefLight(undefined);
      prefWas.clear();
      prefPlaces.clear();
      setPreferencesBack(screen);
    }
    if (to === "updates" && screen !== "updates") {
      setUpdatesBack(screen);
      dismissUpdate();
    }
    if (to === "ring" && screen !== "ring") setRingBack(screen);
    if (to === "exchanges" && screen !== "exchanges")
      setExchangeBack(screen === "orders" || screen === "home" || screen === "account" || screen === "notifications" ? screen : "hub");
    if (to === "invest-deposits" && screen !== "invest-deposits")
      setInvestBack(openedFrom(screen));
    if (to === "shipping-accounts" && screen !== "shipping-accounts")
      setShipBack(openedFrom(screen));
    if (to === "payment-requests" && screen !== "payment-requests")
      setPayBack(openedFrom(screen));
    if (to === "finance-log" && screen !== "finance-log") setLogBack(screen === "round" || screen === "withdrawals" || screen === "invest-deposits" ? screen : "account");
    if (to === "withdrawals" && screen !== "withdrawals" && kind !== "back") setPickupsBack(screen === "round" ? "round" : openedFrom(screen));
    // Coming back to it from one of its own pages finds it as it was; opened anew, it begins from its first number.
    if (to === "round" && kind !== "back") {
      roundWas.keep(null);
      setRoundBack(openedFrom(screen));
    }
    if (to === "incentives" && screen !== "incentives" && screen !== "incentive-orders") {
      setIncentiveBack(screen === "orders" || screen === "home" || screen === "account" || screen === "notifications" ? screen : "hub");
      setIncentiveCycle(null);
    }
    if (to === "payment-requests" && kind !== "back") setPayStart("list");
    if (to === "round" && kind !== "back") setRoundStart("now");
    if (prefs.haptics && Platform.OS !== "web") void Haptics.selectionAsync();
    setScreen(to, kind);
  };
  const navigate = (to: Screen, kind?: ScreenMotionKind) => {
    // A deposit confirmation is on its way to the server: he stays on its screen until the answer (its receipt) shows.
    if (investBusy.current && screen === "invest-deposits" && to !== "invest-deposits") { show("انتظر لحظة: يُسجَّل الإيداع الآن وسيظهر إيصاله هنا."); return; }
    if (clubBusy.current && screen === "club-rewards" && to !== "club-rewards") { show("انتظر حتى تظهر نتيجة التسليم."); return; }
    if (shipBusy.current && screen === "shipping-accounts" && to !== "shipping-accounts") { show("انتظر لحظة حتى يصل رد الخادم على الدفعة."); return; }
    if (exchangeBusy.current && screen === "exchanges" && to !== "exchanges") { show("انتظر حتى يصلك تأكيد المهمة."); return; }
    if (payBusy.current && screen === "payment-requests" && to !== "payment-requests") { show("انتظر لحظة: يُرسَل طلبك أو تُرفع صورته الآن."); return; }
    if (roundBusy.current && screen === "round" && to !== "round") { show("انتظر لحظة: تُغلق جولتك الآن."); return; }
    if (screen === "preferences" && to !== "preferences" && prefsGuard.current?.(() => go(to, kind))) return;
    go(to, kind);
  };
  const navigateBack = (to: Screen) => navigate(to, "back");
  const openPayments = (start: PaymentsStart = "list") => { navigate("payment-requests"); setPayStart(start); };
  const openRound = (start: RoundStart = "now") => { navigate("round"); setRoundStart(start); };
  /** A setting found by its name, or named by another page: its section opens on it. */
  const openSetting = (section: SettingSection, id: string) => { navigate("preferences"); setPrefTab(section); setPrefLight(id); };
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.action ? 6500 : 3600);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    shake.setValue(0);
    // The bell swings once when a new notification arrives (Motion UI 6: ±24°, settles in 760 ms), not on a loop.
    const previous = lastUnread.current;
    lastUnread.current = unread;
    if (!unread || unread <= previous || !motion || screen === "notifications") return;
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
  }, [unread, motion, shake, screen]);
  // Only a dial launched from an order, followed by a real foreground transition.
  // Never infer that a call connected, and never write on resume.
  const callTicket=useRef<{owner:string;epoch:number;id:string;when:number;left:boolean;phone:string}|null>(null);
  function dialOrder(o:Order){
    const phone=phoneTarget(o.customer_phone);
    if(!phone||!data){show("راجع رقم الزبون قبل الاتصال",true);return;}
    const ticket={owner:data.owner,epoch:model.accountEpoch,id:o.id,when:stamp(),left:false,phone};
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
  const away = point && !overlay && !confirmation && !bioLocked && screen === prefs.home && now - point.at < 900000 && (pausedStop || (!point.order && screen !== point.screen)) ? point : null, placeAt = away?.at;
  // The way back is offered for a moment, like any word with an action.
  useEffect(() => {
    if (!placeAt) return;
    const t = setTimeout(() => model.rememberPlace(null), 6500);
    return () => clearTimeout(t);
  }, [placeAt]); // eslint-disable-line react-hooks/exhaustive-deps -- the model is new at every render; the moment belongs to the place he left
  const returning=useEffectEvent(()=>{
    const ticket=callTicket.current;
    callTicket.current=null;
    if(!ticket?.left||!data||ticket.owner!==data.owner||ticket.epoch!==model.accountEpoch||
      model.gate||model.stopped||model.busy||confirmation||updatePrompt||
      top||(stop&&stop.order.id!==ticket.id))return;
    const o=data.orders.find(x=>x.id===ticket.id);
    if(o&&phoneTarget(o.customer_phone)===ticket.phone&&canReviewCall(o,data.captain.id,Date.now()-ticket.when)){
      setOverlay({kind:"call-result",order:o});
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
    forgetShamAccount();
    callTicket.current=null;
    setExchangeTarget(undefined); setOpened([]); setTrace(null); setSeenNew(null);
    setCart([]);setSaleGift(null);setSaleNote("");setSaleProducts(null);
    setSaleDaily(null);setSaleTiers([]);setSaleOrderTiers([]);setStockChanged(false);setSaleReturn(false);
    setSaleError("");saleRequest.current=randomUUID();saleSent.current=null;
    setSaleSending("idle");setSaleRefusal("");setSaleTrouble(null);setRepeating(null);
    if (!data) { setBioChecked(undefined); setBioOwner(null); setBioLocked(false); }
    setOverlay(null); setStop(null);
    setConfirmation(null);
    setQuery(null);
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
  // Where the page that stands now goes back to: the arrow of its head and the phone's button say and do the same.
  const backOf: Partial<Record<Screen, Screen>> = {
    "peer-transfers": peerBack, supply: supplyBack, sale: saleBack, profits: profitBack, preferences: preferencesBack, updates: updatesBack, ring: ringBack, "invest-deposits": investBack,
    exchanges: exchangeBack, "payment-requests": payBack, incentives: incentiveBack, "shipping-accounts": shipBack, round: roundBack, "finance-log": logBack, withdrawals: pickupsBack, ...aside,
  };
  const before = backOf[screen] ?? (backTarget(screen) as Screen | null);
  /** One step back. A page is asked first: what is on its way to the server keeps him there, and an open part of it closes before the page does. */
  const stepBack = (): boolean => {
    if (screen === "exchanges" && (exchangeBusy.current || exchangeInnerBack.current?.())) return true;
    if (screen === "payment-requests" && payBusy.current) return true;
    if (screen === "invest-deposits" && investBusy.current) return true;
    if (screen === "club-rewards" && clubBusy.current) return true;
    if (screen === "shipping-accounts" && (shipBusy.current || shipScreenBack.current?.())) return true;
    if (screen === "telecom" && telecomBack.current?.()) return true;
    if (screen === "sale" && saleInnerBack.current?.()) return true;
    if (screen === "round" && roundBusy.current) return true;
    if (innerBack()) return true;
    if (!before) return false;
    const leave = () => setScreen(before, "back");
    if (screen === "preferences" && prefsGuard.current?.(leave)) return true;
    leave();
    return true;
  };
  const stepBackNow = useRef(stepBack);
  useEffect(() => { stepBackNow.current = stepBack; });
  const count = dayCount(work, { closedAt: roundClosed.at, postponed: (o) => isPostponedAway(byOrder.get(o.id), now), now });
  const headBack = useCallback(() => { stepBackNow.current(); }, []);
  // A place of the bar, and a page he comes back to, stand where he left them. A page he opens begins at its top.
  const [places] = useState(() => new Map<string, number>());
  const leftAt = screen, kept = useMemo(() => keptAt(places, leftAt), [places, leftAt]), listKept = useMemo(() => keptAt(places, base), [places, base]);
  const forget = useEffectEvent(() => { for (const id of [...places.keys()]) if (id !== leftAt && !isPlace(id, myTabs) && id !== before) places.delete(id); });
  useEffect(() => { forget(); }, [leftAt]);
  useEffect(() => { places.clear(); }, [places, data?.owner]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      // A window that asks stands over the page: it closes first, unless it is at work.
      if ((asking || leaving) && innerBack()) return true;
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
        if (!top && stop) { if (stopClose.current) stopClose.current(); else setStop(null); return true; }
        if (overlayClose.current) overlayClose.current();
        else setOverlay(null);
        return true;
      }
      return stepBackNow.current();
    });
    return () => sub.remove();
  }, [
    overlay, top, stop, setOverlay,
    confirmation,
    updatePrompt,
    dismissUpdate,
    asking,
    leaving,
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
  const ringHere = !!data && !model.gate && !model.stopped && !bioLocked;
  const openRinging = (id: string, his: boolean) => {
    if (confirmFlight.current || day.sending) return;
    setConfirmation(null);
    if (his) void openOrder(id);
    else openDay({ kind: "offer", id });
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
  /** Brings an order of the list into view; its area opens for it. */
  const toOrder = (id: string) => {
    const o = data?.orders.find((x) => x.id === id), key = o?.area_id && areaById.has(o.area_id) ? o.area_id : "none", folded = prefs.collapsedAreas.split(",").filter(Boolean);
    if (folded.includes(key)) void model.savePreferences({ collapsedAreas: folded.filter((k) => k !== key).join(",") }).catch(() => {});
    setTimeout(() => listRef.current?.to(id), 120);
  };
  const setLens = (next: Lens) => void model.savePreferences({ lenses: serializeLenses({ ...lenses, [lensKey]: next }) }).catch((e) => show(e.message, true));
  /** His own order of the open list, kept at once. null: the way it was when he began. */
  const saveArranged = async (ids: string[] | null) => {
    const before = overlay?.kind === "arrange" ? overlay.before : { manualOrders: prefs.manualOrders, lenses: prefs.lenses };
    await model.savePreferences(ids ? { manualOrders: serializeManual({ ...manualOrders, [lensKey]: ids }), lenses: serializeLenses({ ...lenses, [lensKey]: { ...lens, sort: "manual" } }) } : before);
  };
  const applyFresh = () => {
    if (!data) return;
    const first = freshOrders[0]?.id;
    setBaseline({ key: listKey, known: new Set(data.orders.map((o) => o.id)) });
    if (!first) return;
    setFlash(first);
    toOrder(first);
    setTimeout(() => setFlash((f) => (f === first ? null : f)), 2200);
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
  /** An act of a window that says itself why it failed: no passing word over it as well. */
  async function settle(work: () => Promise<unknown>, message: string, close = true) {
    await model.mutate(work);
    if (close) setOverlay(null);
    show(message);
  }
  function changeStatus(o: Order, status: Status, note = "", planned = false, reminder?: Reminder, attempt?: AttemptExtra, message?: string | null) {
    if (model.busy || changingOrder) return;
    // A shipping order never starts delivery or confirms cash: it has its own steps.
    if (isShipping(o) && (status === "in_delivery" || status === "delivered")) {
      setOverlay({ kind: "shipping", order: o });
      return;
    }
    // A delivery is recorded at the customer, where the bag and the money are seen first.
    if (status === "delivered") { setOverlay({ kind: "door", order: o }); return; }
    const confirmationState = customerReplies?.[o.id];
    if (status === "in_delivery" && confirmationState &&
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
    // 3.7: starting a delivery first offers the captain's private note and planned time (skippable, or off in his
    // preferences).
    if (status === "in_delivery" && o.status !== "in_delivery" && prefs.askPlan && !planned) {
      setOverlay({ kind: "plan", order: o, start: true });
      return;
    }
    const doIt = async () => {
      let scheduled: Followup | undefined;
      let missedReminder = false;
      let missedNote = false;
      let publicNote: string | null | undefined;
      const call = byOrder.get(o.id)?.call;
      setChangingOrder(o.id);
      try {
        await run(
          async () => {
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
                  scheduled = await api.setCallReminder(o.id, reminderMoment(reminder), randomUUID(), call?.version);
                } catch {
                  missedReminder = true;
                }
              }
          },
          status === "in_delivery"
              ? "الطلب الآن قيد التوصيل"
              : status === "assigned" ? "تم استرجاع الطلب" : status === "cancelled" ? `أُلغي الطلب ${o.order_no}` : statusSaved(o.order_no, status, attempt?.result),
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
                  : status === "cancelled"
                    ? note.trim() || order.captain_note
                    : note.trim() || undefined;
              if (status === "assigned") {
                return { ...order, status, captain_note: captainNote, restored_at: new Date().toISOString(), fulfillment_warehouse_id: null };
              }
              const result = status === "no_answer" ? attempt?.result ?? "no_answer" : status === "closed" ? "phone_off" : null;
              const at = new Date().toISOString();
              return { ...order, status, captain_note: captainNote, attempt_result: result, attempt_at: result ? at : null, ...(status !== order.status ? { status_at: at } : {}),
                ...(publicNote !== undefined ? { public_note: publicNote } : {}) };
            }),
          }),
          { kind: "order", id: o.id },
        );
        leaves(o, status);
        // It left his round, or waits for another time: its page goes with it, and a word leads to where it is now.
        if (["no_answer", "closed", "other", "cancelled"].includes(status)) setStop(null);
        // A closed address has no WhatsApp text of its own: the note she reads on her order says it.
        if (attempt?.result === "address_closed") {
          if (missedNote) show("حُفظ أن العنوان مغلق. تعذّر حفظ ملاحظة الزبون، أعد كتابتها من تفاصيل الطلب.", true);
          else if (missedReminder) show("حُفظت الحالة. تعذّر تأكيد التذكير، راجع «ذكّرني أن أتصل».", true);
        }
        // After «لم يرد» or «هاتفه مغلق» is saved: the message he read there opens in WhatsApp; where nothing was said about one, its window offers it.
        else if (messageFor(status)) {
          const offer = () => setOverlay({ kind: "whatsapp", order: { ...o, status } }), number = waNumber(o.customer_phone, data?.settings.phone_country || "963");
          if (message === undefined || (message && !number)) offer();
          else if (message) void Linking.openURL(waLink(number!, message)).catch(offer);
          if (missedReminder) show("حُفظت الحالة. تعذّر تأكيد التذكير، راجع «ذكّرني أن أتصل».", true);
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
    if (["cancelled", "assigned"].includes(status)) {
      setConfirmationError("");
      setConfirmation({
        title:
          status === "cancelled"
              ? `إلغاء الطلب ${o.order_no}؟`
              : `استرجاع الطلب ${o.order_no}؟`,
        detail: o.customer_name || undefined,
        message:
          status === "cancelled"
            ? `السبب: ${note.trim()}.\nيخرج من جولتك، ولا تحصّل قيمته.`
            : "يعود إلى طلباتك الجديدة، ولا تبدأ جولته قبل أن تبدأ توصيله.",
        label:
          status === "cancelled"
              ? `ألغِ الطلب ${o.order_no}`
              : "أعده إلى الجديدة",
        keep: status === "cancelled" ? "أبقِ الطلب" : "أبقه ملغى",
        icon: status === "cancelled" ? "xc" : "undo",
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
    show(note || eta ? "الطلب الآن قيد التوصيل، ومعه ملاحظتك ووقتك" : "الطلب الآن قيد التوصيل");
  }
  /** Applies a payment result to the order in the snapshot. */
  function paymentSaved(o: Order, r: PaymentResult, message?: string) {
    const next: Order = { ...o, payment_method: r.method, payment_status: r.status, tsa_managed: r.tsa_managed === true, tsa_review: false, paid_at: r.paid_at ?? (r.status === "paid" ? new Date().toISOString() : null),
      ...(r.fulfillment === "shipping" && r.collection_fee !== undefined ? { collection_fee: r.collection_fee } : {}) };
    setOverlay(null);
    show(r.status === "paid" ? "تأكّد الدفع. لا تحصّل شيئاً من الزبون" : r.changed === false ? "لم تتغير طريقة الدفع" : message || "تغيّرت طريقة الدفع وأُبلغت الإدارة والمسوّقة");
    // A shipping order's total and stage follow the method on the server (its fee, a new confirmation): read them back.
    if (r.fulfillment === "shipping") { void model.refresh(); return; }
    void model.mutate(async () => null, (snap) => ({ ...snap, orders: snap.orders.map((x) => (x.id === o.id ? { ...x, ...next } : x)) }))
      .then(() => { if (r.changed !== undefined || r.tsa_managed !== undefined) void model.refresh(); })
      .catch(() => void model.refresh());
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
    show(saved?.captain_note || saved?.captain_eta ? "حُفظت ملاحظتك ووقتك" : "مُسحت ملاحظتك ووقتك");
  }
  const completeConfirmation = async () => {
    if (!confirmation || model.busy || confirmFlight.current) return;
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
      else setToast({ text: "لا يوجد إصدار أحدث", error: false, icon: "checkc" });
    } catch { /* The page itself says that the search did not get through. */ }
  };
  /** The small updates of the screens, which come without installing: brought first, and applied only when he says so. */
  const checkScreens = () => {
    setOtaBusy(true);
    void Updates.checkForUpdateAsync()
      .then(async (r) => {
        if (!r.isAvailable) {
          setToast({ text: "لا يوجد تحديث صغير جديد", error: false, icon: "checkc" });
          return;
        }
        await Updates.fetchUpdateAsync();
        setConfirmation({
          title: "التحديث الصغير جاهز",
          message: "يُعاد فتح التطبيق الآن ليعمل به.",
          label: "أعد فتح التطبيق",
          work: async () => {
            if (model.busy) throw Error("انتظر اكتمال العملية");
            await Updates.reloadAsync();
          },
        });
      })
      .catch((e) => show(e.message, true))
      .finally(() => setOtaBusy(false));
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
      busy: model.busy, overlay: !!overlay || asking, confirmation: !!confirmation, updatePrompt: !!updatePrompt, arranging: false, screen,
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
    !top && (!stop || stop.face === "order");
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
    if (exchangeBusy.current || investBusy.current || clubBusy.current || shipBusy.current || payBusy.current || roundBusy.current || confirming) {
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
  // Leaving the account asks first, from the settings, from a stop and from the lock alike: what only this phone holds goes with it.
  const signOut = async () => {
    await biometric.disable();
    setBioOwner(null);
    setBioLocked(false);
    await model.logout();
    setLeaving(null);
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
    navigate("notifications");
  };
  // Whether this phone lets the app notify him; asked where it is said (the sections, the notices, the settings), and again when he comes back.
  const phoneNotices = usePhoneNotices(!!data && (screen === "hub" || screen === "notifications" || screen === "preferences"));
  const noticesDone = (on: boolean) => {
    setAsking(false);
    setToast({ text: on ? "الإشعارات مفعّلة على هذا الهاتف" : "بقيت متوقفة. تجد التفعيل في الإعدادات متى أردت", error: false, icon: "bell" });
    void phoneNotices.again();
  };
  const inRound = data?.orders.filter((o) => o.status === "in_delivery").length ?? 0;
  useNoticesQuestion(data?.owner, !place || model.busy || model.loading || model.opening || model.readonly || !worthAsking({ inRound, locked: bioLocked, signedIn: !!data, gate: !!(model.stopped || model.gate), window: !!(overlay || confirmation || updatePrompt || leaving || ringOffer || celebration.current) }), asking, () => setAsking(true));
  const savedAt = data ? (data.keptAt ?? data.savedAt) : undefined;
  /** A notice, touched: what it is about. */
  const openNotice = (way: NoticeWay, notice?: Notice) => {
    if (!data) return;
    switch (way.to) {
      case "order": return void openOrder(way.id!);
      case "exchange": if (way.id) return openExchange({ owner: data.owner, event: notice?.id ?? way.id, exchange: way.id }); setExchangeTarget(undefined); return navigate("exchanges");
      case "peer": return openPeer("cash", way.id);
      case "stock-request": return openPeer("stock", undefined, way.id);
      case "transfers": return navigate("stock-transfers");
      case "invoices": return navigate("stock-invoices");
      case "deposits": return navigate("invest-deposits");
      case "incentives": return navigate("incentives");
    }
  };
  /** A section of «كل الأقسام», by its name in domain/hub.ts. */
  const openSection = (id: string) => {
    switch (id) {
      // An offer that waits for him comes first; else where he says from which areas and until when they reach him.
      case "express": return openDay(day.fast.offers.length ? { kind: "offer", id: day.fast.offers[0].id } : { kind: "fast" });
      case "follow": return openDay({ kind: "replies" });
      case "orders": if (showShip) chooseMode("delivery"); return navigate("orders");
      case "shipping": chooseMode("shipping"); return navigate("orders");
      case "basket": return openDay({ kind: "bags" });
      case "peer": return openPeer();
      case "supply": return openSupply("hub");
      case "sale": navigate("sale"); if (cart.length) setOverlay({ kind: "cart" }); return;
      case "my-sales": return setOverlay({ kind: "my-sales" });
      case "profits": if (prefs.privateProfit) return navigate("profits"); navigate("preferences"); return setPrefTab("sale");
      case "finance-log": setLedgerQuery({}); return navigate("finance-log");
      case "statement": setStatementKind("all"); return navigate("statement");
      case "settings": return navigate("preferences");
      default: return navigate(id as Screen);
    }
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
  },[screen,saleReturn,hasCart,setOverlay]);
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
        setCart(lines=>lines.length?settleCart(lines,v.products):lines);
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
  const putPick = useEffectEvent((found: CatalogProduct | undefined, problem?: string) => {
    setSalePick(null);
    if (saleSending !== "idle") { show("تحقّق من البيع الأخير أولاً", true); return; }
    if (!found || !privateQtyMax(found)) { show(problem ? "لم يُضف المنتج إلى البيع. " + problem : "لا تستطيع بيع هذا الصنف الآن", true); return; }
    void addToCart(found, null); show(`أُضيف إلى البيع: ${found.name}`);
  });
  useEffect(() => {
    if (!salePick || screen !== "sale" || !saleProducts) return;
    let live = true;
    api.saleSelection({ ids: [salePick] }).then((page) => { if (live) putPick(page.products.find((x) => x.id === salePick)); }, (e: Error) => { if (live) putPick(undefined, e.message); });
    return () => { live = false; };
  }, [salePick, screen, saleProducts]);
  /** Says something over the sale's own pages too, with what takes it back. */
  const sayOver = (text: string, icon?: string, action?: { label: string; onPress: () => void }) => show(text, false, { icon, action, over: true });
  const piecesOf = (lines: CartLine[]) => countAr(lines.reduce((n, l) => n + l.qty, 0), PIECES);
  /** The cart as he left it. A product that went out of it can come back with one press, and an empty cart keeps no note or gift for the next one. */
  const writeCart = (lines: CartLine[]) => {
    const gone = cart.find((l) => !lines.some((x) => x.product.id === l.product.id)), was = { saleGift, saleNote };
    setCart(lines); setSaleRefusal("");
    if (!lines.length) { setSaleGift(null); setSaleNote(""); }
    if (gone) sayOver("حذفت " + gone.product.name, "trash", { label: "تراجع", onPress: () => {
      setCart((c) => (c.some((l) => l.product.id === gone.product.id) ? c : [...c, gone]));
      if (!lines.length) { setSaleGift(was.saleGift); setSaleNote(was.saleNote); }
    } });
  };
  const changeCart = (p: CatalogProduct, count: number) => writeCart(cart.map((l) => (l.product.id === p.id ? { ...l, qty: Math.max(0, Math.min(count, privateQtyMax(p))) } : l)).filter((l) => l.qty > 0));
  const emptyCart = () => {
    const was = { cart, saleGift, saleNote };
    setCart([]); setSaleGift(null); setSaleNote(""); setSaleRefusal("");
    sayOver("أفرغت السلة: " + piecesOf(cart), "trash", { label: "تراجع", onPress: () => setCart((now) => { if (now.length) return now; setSaleGift(was.saleGift); setSaleNote(was.saleNote); return was.cart; }) });
  };
  const submitSale = async (note: string, gift: string | null) => {
    if (saleSending === "busy" || saleSending === "checking") return;
    const before = saleSending === "lost" ? "lost" : "idle";
    // Asked again, a sale goes as it went the first time: the same number, lines, note and gift.
    const sale = before === "lost" && saleSent.current ? saleSent.current : { items: cartPayload(cart, prefs.privateProfit), note, gift };
    saleSent.current = sale;
    setSaleRefusal(""); setSaleSending(before === "lost" ? "checking" : "busy");
    let sent = false;
    try {
      const result = await model.mutate(() => { sent = true; return api.submitSale(saleRequest.current, sale.items, sale.note, sale.gift); });
      saleRequest.current = randomUUID(); saleSent.current = null;
      setSaleSending("idle"); setCart([]);
      setSaleGift(null); setSaleNote(""); setStockChanged(false);
      setSaleProducts(null); setSaleTrouble(null);
      setOverlay(prefs.saleAgain ? null : { kind: "sale", id: result.order_id, no: result.order_no, total: result.total, fresh: true });
      // With the basket gift the server gave it (its own word, after the sale).
      const added = basketChosen(readBasket(result.basket)), gave = added ? ` مع هدية السلة: ${basketGift({ get_qty: added.get_qty, gift_name: added.name })}` : "";
      if (prefs.saleAgain || before === "lost" || gave) sayOver(before === "lost" ? `البيع ${result.order_no} مسجّل مرة واحدة. لا تُعد تسجيله` : `سُجّل البيع ${result.order_no}${gave}. سلّمه حين تقبض ثمنه`);
    } catch (e) {
      const after = saleAfter(before, { sent, answered: !(e instanceof NetworkError) });
      if (after === "idle") saleSent.current = null;
      setSaleSending(after);
      if (after === "idle") setSaleRefusal((e as Error).message); else if (!sent) show((e as Error).message, true);
    }
  };
  /** The pieces are with the customer and the money is with him. The hold on the page is his word for it; nothing asks a second time. */
  const deliverSale = async (o: Order) => {
    if (model.busy || changingOrder) return;
    let sent = false, at: string | undefined;
    setSaleTrouble(null); setChangingOrder(o.id);
    try {
      await model.mutate(async () => { sent = true; at = (await api.deliver(o.id, o.content_revision, "", o.total)).delivered_at; },
        (snapshot) => ({ ...snapshot, orders: snapshot.orders.map((x) => (x.id === o.id ? { ...x, status: "delivered", delivered_at: at ?? new Date().toISOString() } : x)) }), { kind: "order", id: o.id });
    } catch (e) {
      if (e instanceof ConflictError && e.detail.code === "revision_changed") {
        await model.refresh().catch(() => {});
        setSaleTrouble({ kind: "refused", text: "تغيّر هذا البيع قبل التأكيد. راجعه ثم أكّد من جديد." });
      } else setSaleTrouble(sent && e instanceof NetworkError ? { kind: "lost", text: "انقطع الردّ بعد الإرسال. قد يكون التسليم سُجّل، فلا تكرره." } : { kind: "refused", text: (e as Error).message });
    } finally { setChangingOrder(null); }
  };
  /** Resolves when it is cancelled, or when the answer never came: the page then says so in place of the window. */
  const cancelSale = async (o: Order, why: string) => {
    if (model.busy || changingOrder) throw Error("تعمل على عملية أخرى. انتظر قليلاً ثم أعد المحاولة.");
    let sent = false;
    setSaleTrouble(null); setChangingOrder(o.id);
    try {
      await model.mutate(() => { sent = true; return api.status(o.id, "cancelled", why); },
        (snapshot) => ({ ...snapshot, orders: snapshot.orders.map((x) => (x.id === o.id ? { ...x, status: "cancelled", captain_note: why } : x)) }), { kind: "order", id: o.id });
      sayOver("أُلغي البيع " + o.order_no, "xc");
    } catch (e) {
      if (!sent || !(e instanceof NetworkError)) throw e;
      setSaleTrouble({ kind: "lost", text: "انقطع الردّ بعد الإرسال. قد يكون الإلغاء سُجّل، فلا تكرره." });
    } finally { setChangingOrder(null); }
  };
  /** After an unanswered hand-over the sale itself is read again: handed over it says so, still open it may be confirmed once more. */
  const checkSale = async (o: Order) => {
    setChangingOrder(o.id);
    try {
      await model.refresh();
      setSaleTrouble({ kind: "refused", text: "البيع ما زال بانتظار التسليم. يمكنك المتابعة الآن." });
    } catch (e) { show((e as Error).message, true); }
    finally { setChangingOrder(null); }
  };
  const readSale = async (id: string) => {
    setChangingOrder(id);
    try { await model.refresh(); }
    catch (e) { show((e as Error).message, true); }
    finally { setChangingOrder(null); }
  };
  const repeatSale = (order: Order) => {
    if (saleSending !== "idle") { show("تحقّق من البيع الأخير أولاً", true); return; }
    if (model.readonly) { show("التكرار يقرأ أسعار اليوم، ويحتاج اتصالاً", true); return; }
    setRepeating(order);
  };
  const startRepeat = (order: Order, products: CatalogProduct[]) => {
    const go = () => {
      const { problem, lines } = repeatCart(order, products, prefs);
      if (problem) { show(problem, true); return; }
      setRepeating(null); setCart(lines); setSaleGift(null); setSaleNote(""); setSaleRefusal("");
      if (screen !== "sale") navigate("sale");
      setOverlay({ kind: "cart" });
      sayOver("سلة جديدة بأسعار اليوم. لم تُنسخ الملاحظة ولا الهدية", "info");
    };
    if (!cart.length) { go(); return; }
    setRepeating(null);
    setConfirmation({ title: "في سلتك منتجات أخرى", message: `${piecesOf(cart)} لم تبعها بعد. التكرار يستبدلها.`, label: "استبدلها", work: go });
  };
  const enableProfit = () => void model.savePreferences({ privateProfit: true }).then(() => { setCart((lines) => previewCart(lines, prefs, { ...prefs, privateProfit: true })); sayOver("أضف ربحك إلى السعر من سلة البيع", "chart"); }).catch((e) => show((e as Error).message, true));
  const newSale = () => { setSaleTrouble(null); setOverlay(null); if (screen !== "sale") navigate("sale"); };
  // A refusal is said inside the sheet, by its save button, in the server's own words (an offer's condition, for one):
  // the sheet throws it back to the form instead of a passing toast.
  const saveEdit = async (o: Order, items: { product_id: string; qty: number }[], note: string, dropGifts = false) => {
    const r = await model.mutate(() => api.editOrder(o.id, items, note, dropGifts), undefined, { kind: "order", id: o.id });
    setOverlay(null);
    const gifts = !!r.gifts_removed?.length;
    show(r.request ? `حُفظ التعديل؛ منتجات بانتظار تسعير المسوّقة${gifts ? "، وأُزيلت القطع المجانية" : ""}`
      : gifts ? "حُفظ التعديل وأُزيلت القطع المجانية" : r.changed ? "حُفظ تعديل المنتجات" : "لا تغييرات على المنتجات");
  };
  const salesLoad = useCallback((days: number) => api.salesSummary(days), []);
  const quiet = (work: () => Promise<unknown>, message: string) => run(work, message, false).catch(() => {});
  const cartSum = cartTotals(cart, prefs.privateProfit), cartGift = saleGift ? saleBasket(cart, saleTiers)?.gifts.find((g) => g.product_id === saleGift)?.tier_id ?? null : null;
  const saleTotal = cartSum.total - (saleOrderOffer(cart, saleOrderTiers, cartGift)?.discount ?? 0);
  // A window that names a product (what an order lacks, what he picks up) shows it with the picture his stock gives it.
  const ownStock = data?.stock;
  useEffect(() => { if (ownStock) rememberPictures(ownStock); }, [ownStock]);
  const sentToHim = useIncoming(data?.owner, !!data?.captain.warehouse_id && !model.readonly && ["home", "stock", "stock-invoices", "stock-transfers", "peer-transfers"].includes(screen), data?.savedAt);
  // The three parts of «المخزون» are pages of one place: this strip stands on the leaf of each.
  const incoming = sentToHim && sentToHim.length + (data?.peerAttention ?? 0);
  const stockTab = (key: StockTab) => { if (key === screen) return; setTransferTarget(undefined); navigate(key, "fade"); };
  const stockStrip = <StockStrip value={base === "stock-transfers" || base === "stock-invoices" ? base : "stock"} incoming={incoming} onChange={stockTab} />;
  const asksCompany = data?.holds !== undefined && !model.readonly, withPeers = !!data?.peerAvailable && !model.readonly;
  const stockWork: StockWork = {
    supply: asksCompany ? { waiting: data!.holds!.length, open: () => openSupply("stock") } : undefined,
    give: data?.peerAvailable ? () => openPeerNow("stock", undefined, undefined, { way: "give" }) : undefined,
    ask: withPeers ? () => openPeerNow("stock", undefined, undefined, { way: "ask" }) : undefined,
    invoice: () => { askStock(data!.owner, "invoice"); if (screen !== "stock-invoices") navigate("stock-invoices"); },
    pickup: data?.waitSupply?.length ? { note: pickupCount(pickup) ? `${kinds(pickupCount(pickup))} للاستلام` : `${countAr(waitOrders.size, ORDERS)} بانتظار التوفّر`, open: () => setOverlay({ kind: "pickup" }) } : undefined,
  };
  /** What he can do from a product's page, in the stock or over the sale. The company's request comes back to the one he asked from. */
  const productWays = {
    onRestock: stockWork.invoice, onSupply: asksCompany ? (product?: string) => openSupply(screen, product) : undefined,
    onGive: withPeers ? (product: Wanted) => openPeerNow("stock", undefined, undefined, { way: "give", product }) : undefined, onAsk: withPeers ? (product: Wanted) => openPeerNow("stock", undefined, undefined, { way: "ask", product }) : undefined,
  };
  const onHand = useMemo(() => Object.fromEntries((data?.stock ?? []).map((x) => [x.product_id, x.qty])), [data?.stock]);
  const stockTools = data ? <StockTools owner={data.owner} work={stockWork} onStock={() => stockTab("stock")} /> : null;
  // «حسابي» leads to these; a way he does not have is not offered.
  const accountWays: AccountWays = {
    onPay: () => openPayments("pay"), onExpense: () => openPayments("expense"), onPayments: () => openPayments(), onCount: () => openRound("count"), onRound: () => openRound(), onRounds: () => openRound("past"),
    onPickups: () => navigate("withdrawals"), onIncentives: () => navigate("incentives"), onGifts: () => navigate("club-rewards"), onHub: () => navigate("hub"),
    onPreferences: () => navigate("preferences"),
    onInvestDeposits: invest.visible ? () => navigate("invest-deposits") : undefined, onPeer: data?.peerAvailable ? () => openPeer("cash") : undefined,
    onShippingAccounts: () => navigate("shipping-accounts"), onTelecom: !model.readonly ? () => navigate("telecom") : undefined,
  };
  // «وضوح أعلى تحت الشمس»: for the order he stands at, until he leaves its page.
  const [sunFor, setSunFor] = useState(""), sunny = !!sunFor && stop?.order.id === sunFor;
  // The same value while nothing in it changed: a new one would draw every page again, also the one that is leaving.
  const uiHere = useMemo(() => ({ prefs, motion, blurTarget: null, narrow }), [prefs, motion, narrow]), uiOver = useMemo(() => ({ prefs: sunny ? { ...prefs, theme: "sun" as const } : prefs, motion, blurTarget, narrow }), [prefs, sunny, motion, blurTarget, narrow]);
  const openDay = (day: DayWindow | null) => setOverlay(day ? { kind: "day", day } : null);
  const toOrders = (to: OrderFilter) => { setOverlay(null); setQuery(null); setFilter(to); navigate("orders"); };
  const day = useDay({
    data: data ?? undefined, work, prefs, now, readonly: model.readonly, busy: model.busy, changing: changingOrder ?? "", currency, showShip, closedAt: roundClosed.at, live: front === "home" || overlay?.kind === "day" || deliveryVisible || !!stop, fast,
    replies: customerReplies || undefined, followups: byOrder, revisions: revByOrder, holds: holdByOrder, waits: waitOrders, decisions: decByOrder, ready: readyOrders, products: pickupCount(pickup), deposits: invest.open, shipping: showShip ? shippingNeedsYou : 0, transfers: sentToHim, areas: areaById,
    packing: { prepared: model.prepared, save: model.savePrepared, draft: model.packingDraft, setDraft: model.setPackingDraft, draftError: model.draftError, apply: model.applyPackingDraft },
    open: openDay, savePrefs: (patch) => model.savePreferences(patch).catch((e) => { show((e as Error).message, true); throw e; }), refresh: refreshControl, say: show, mutate: model.mutate, reread: model.refresh, delivered: (o) => leaves(o, "delivered"), savedAt, sun: sunny, onSun: () => setSunFor(sunny ? "" : stop?.order.id ?? ""), covered: !!top, stop, onStop: setStop, two: duo, beside: duo && !stop && (screen === "home" || (deliveryVisible && place)),
    go: {
      details: (order) => setOverlay({ kind: "details", order }), customer: (order) => setOverlay({ kind: "door", order }), status: (order) => setOverlay({ kind: "status", order }), plan: (order) => setOverlay({ kind: "plan", order, start: false }),
      give: (order) => setOverlay({ kind: "handoff", order }), edit: (order) => setOverlay({ kind: "edit", order }), receipt: (order) => setOverlay({ kind: "receipt", order }), ops: (kind, order) => setOverlay({ kind, order }),
      payment: (order, kind) => setOverlay(kind === "confirm" ? { kind: "payment", order } : { kind: "payment-method", order }), hold: (order) => setOverlay({ kind: "hold", order, hold: holdByOrder.get(order.id) }), wait: (order) => setOverlay({ kind: "wait", order }),
      dial: dialOrder, whatsapp: (o) => void Linking.openURL(whatsapp(o, data?.captain.name || "", business, currency, data?.settings.phone_country || "963")).catch(() => show("تعذّر فتح واتساب", true)),
      resume: (o) => void resume(o), start: (o) => changeStatus(o, "in_delivery"), restore: (o) => changeStatus(o, "assigned"),
      decide: (h, accept) => quiet(() => api.decideHandoff(h.id, accept), accept ? `الطلب ${h.order_no} صار في طلباتك` : `أعدت الطلب ${h.order_no} إلى ${h.from}`), orders: (to) => toOrders(to as OrderFilter),
      page: (to) => (to === "supply" ? openSupply("home") : navigate(to)), peers: () => openPeer(), count: () => openRound("count"), past: () => openRound("past"), pickup: () => setOverlay({ kind: "pickup" }), returns: () => toOrders("returned"),
      shipping: () => { chooseMode("shipping"); navigate("orders"); }, transfer: openTransfer, stock: (part) => { navigate("stock"); setStockFilter(part); }, again: () => { void refreshControl.onRefresh?.(); },
      price: (order, mode) => setOverlay({ kind: "price", order, priceMode: mode }), publicNote: (order) => setOverlay({ kind: "public-note", order }), reply: (order, start) => setOverlay({ kind: "reply", order, start }),
      ack: async (order, revision) => {
        try { await api.ackRevision(order.id, revision); } catch (e) { show((e as Error).message, true); throw e; }
        patchOps((x) => ({ ...x, revisions: x.revisions.map((r) => (r.order_id === order.id ? { ...r, seen: revision, changes: [] } : r)) }));
      },
      withdrawGive: (id) => void quiet(() => api.withdrawHandoff(id), "سُحب العرض، والطلب معك"), withdrawEdit: (id) => void quiet(() => api.withdrawEdit(id), "سُحب طلب التسعير"),
    },
  });
  useEffect(() => { stopClose.current = day.stopBack; });
  // The open list as it stands: the order in which he walks his round is the round's own.
  const walk = new Map(day.route.list.map((o, n) => [o.id, n])), step = (o: Order) => walk.get(o.id) ?? 1e6, inOrder = filter === "in_delivery" && lens.sort === "plan" ? [...shownOrders].sort((x, y) => step(x) - step(y)) : shownOrders;
  /** It has just left the list under his eyes: its line stays where it stood, and a word leads to where the order is now. */
  const leaves = (o: Order, status: Status) => {
    const n = deliveryVisible ? inOrder.findIndex((x) => x.id === o.id) : -1, together = lens.group || prefs.cardDensity === "dense";
    if (n >= 0) setTrace({ id: o.id, filter, after: inOrder.slice(0, n).reverse().find((x) => !together || (x.area_id ?? "") === (o.area_id ?? ""))?.id ?? null });
    if (status !== "delivered") setToast({ text: `الطلب ${o.order_no} صار في «${stateOf(status).label}»`, error: false, action: { label: "عرضه", onPress: () => { setToast(null); toOrders(status); } } });
  };
  const ledgerWays = { currency, hidden: prefs.hideBalance, investDeposits: invest.visible, onOrder: (id: string) => void openOrder(id), onPeer: (id: string) => openPeer("cash", id), onPayments: () => openPayments() };
  // On an open phone two pages are drawn: the place he is in, and the one he opened from it.
  const shown = duo && !place ? [base, screen] : [screen], pages: Partial<Record<Screen, React.ReactNode>> = {};
  if (data) for (const screen of shown) {
    let page: React.ReactNode = null;
    if (screen === "home") {
      page = day.home();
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
          hidden={prefs.hideBalance}
          captain={data.captain.name}
          business={business}
          density={prefs.cardDensity}
          onDensity={(key) => void model.savePreferences({ cardDensity: key }).catch((e) => show(e.message, true))}
          deliveryDot={(counts.assigned || 0) > 0}
          onMode={chooseMode}
          onRemind={markReminder}
          onReassign={(o) => setOverlay({ kind: "reassign", order: o })}
          onOpenShipping={(o, act) => setOverlay({ kind: "shipping", order: o, act })}
          onStock={() => setShipStock(true)}
          onDetails={(o) => setOverlay({ kind: "details", order: o })}
          onHandoff={(o) => setOverlay({ kind: "handoff", order: o })}
          onDecision={ops ? (o) => setOverlay({ kind: "decision", order: o }) : undefined}
          onPayment={model.readonly ? undefined : (o) => setOverlay({ kind: "payment", order: o })}
          onAccounts={(company) => { setShipAccount(company ?? null); navigate("shipping-accounts"); }}
          onSettings={() => { navigate("preferences"); setPrefTab("shipping"); }}
          onDeliverySearch={(q) => { setQuery(q); chooseMode("delivery"); }}
          onError={(m) => show(m, true)}
          onNotice={(m) => show(m)}
          initialList={scrollMemory.shipping()}
          onRememberList={scrollMemory.remember}
        />
      );
    } else if (screen === "orders") {
      // One he has just finished stays where it stood until the list is covered again.
      const listed = [...inOrder], gone = trace && data.orders.find((o) => o.id === trace.id);
      if (gone && !listed.some((o) => o.id === gone.id)) listed.splice(listed.findIndex((o) => o.id === trace.after) + 1, 0, gone);
      const byArea = orderBy(groupByArea(listed, ops?.areas, ops?.provinces), (g) => g.key, parseIdList(prefs.areaOrder)), ahead = filter === "in_delivery" && day.route.pinned ? byArea.find((g) => g.orders.some((o) => o.id === day.route.pinned)) : undefined;
      page = (
        <OrdersPage key={settingsOwner} handle={listRef} day={day} prefs={prefs} switcher={showShip ? { dot: shippingNeedsYou > 0, onShipping: () => chooseMode("shipping") } : undefined}
          filter={filter} counts={counts} onFilter={setFilter} query={query} onQuery={setQuery} onKeep={(words) => setQuery((open) => (open === null ? null : words))} find={findOrders} recent={opened.flatMap((id) => work.find((o) => o.id === id && !isShipping(o)) ?? [])}
          orders={listed} groups={ahead ? [ahead, ...byArea.filter((g) => g !== ahead)] : byArea} lens={lens} replies={customerReplies || undefined} waiting={freshOrders.length} onWaiting={applyFresh} left={gone?.id}
          collapsed={prefs.collapsedAreas} onCollapsed={(collapsedAreas) => model.savePreferences({ collapsedAreas })} flash={flash} onTouching={setScrolling} onView={() => setOverlay({ kind: "orders-view" })} onStates={() => setOverlay({ kind: "states" })}
          onAreas={() => openDay({ kind: "areas" })} onBags={() => openDay({ kind: "bags" })} sales={privateOrders.length} onSales={() => setOverlay({ kind: "my-sales" })} fresh={counts.assigned || 0} refresh={refreshControl}
          dense={prefs.denseHintSeen ? undefined : { onShow: () => void model.savePreferences({ cardDensity: "dense" }).catch((e) => show(e.message, true)), onHide: () => void model.savePreferences({ denseHintSeen: true }).catch(() => {}) }} />
      );
    } else if (screen === "sale") {
      page = (
        <SaleGallery key={data.owner+":"+data.captain.id}
          scope={data.owner+":"+data.captain.id} orders={data.orders} currency={currency} withProfit={prefs.privateProfit}
          products={saleProducts} families={saleProducts?saleFamilies:[]} daily={saleDaily} offline={model.readonly} error={saleError}
          cart={cart} total={saleTotal} lost={saleSending!=="idle"} innerBack={saleInnerBack} cartAnchor={cartAnchor}
          onAdd={(p, from) => void addToCart(p, from)} onChange={changeCart} onCart={()=>setOverlay({kind:"cart"})}
          onSales={()=>setOverlay({kind:"my-sales"})} onSale={(o)=>{setSaleTrouble(null);setOverlay({kind:"sale",id:o.id,no:o.order_no});}} onProfits={()=>navigate("profits")}
          onRepeat={repeatSale} onSettings={configureSale} onRetry={loadSale} notify={(text,error)=>error?show(text,true):sayOver(text)}
          onMoves={data.captain.warehouse_id ? (id, { name, category, image, barcode }) => setOverlay({ kind: "product", product: { id, name, category, image, barcode } }) : undefined}
          onPrefs={(change)=>void model.savePreferences(change).catch((e)=>show((e as Error).message,true))}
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
          onToggleHidden={() => void model.savePreferences({ hideBalance: !prefs.hideBalance }).catch((e) => show(e.message, true))}
          refresh={refreshControl}
          // What the server refuses is said in the window it was asked from.
          onStage={async (w, stage, note) => { await model.mutate(() => api.withdrawalStage(w.id, stage, note)); show("حُفظت حالة طلب القبض"); }}
          onCancel={async (w, reason) => { await model.mutate(() => api.cancelWithdrawal(w.id, reason)); show("أُلغي طلب القبض وعاد المبلغ لرصيد المسوّقة"); }}
          onAssign={async (w, peer, note) => { await model.mutate(() => api.assignWithdrawal(w.id, peer.id, note)); show(`أُسند طلب القبض إلى ${peer.name}`); }}
          onLedger={() => { setLedgerQuery({ ...lastWeek(), kind: "pickup_payout" }); navigate("finance-log"); }}
          onDeliver={async (w) => {
            try {
              return await model.mutate(async () => {
                const attempt = pickupAttempt(w);
                await rememberPickup(data.owner + ":" + data.captain.id, attempt);
                if (!await model.validateAccount(data.owner, data.captain.id, model.accountEpoch))
                  throw Error("تغيّر الحساب. راجع سجل طلبات القبض قبل المتابعة.");
                return api.deliverWithdrawal(attempt);
              });
            } catch (e) {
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
        say={(text, icon) => setToast({ text, error: false, over: true, icon })} innerBack={exchangeInnerBack} busyRef={exchangeBusy}
        onChanged={() => void model.refresh().catch(() => {})} />;
    } else if (screen === "club-rewards") {
      page = <ClubRewards key={data.owner} prefs={prefs} currency={currency} readonly={model.readonly} onBusy={(busy) => { clubBusy.current = busy; }} onChanged={() => void model.refresh().catch(() => {})} />;
    } else if (screen === "invest-deposits") {
      page = (
        <InvestDepositsScreen
          key={data.owner}
          book={data.investDeposits}
          currency={currency}
          prefs={prefs}
          readonly={model.readonly}
          hideBalance={prefs.hideBalance}
          onLedger={() => { setLedgerQuery({ ...lastWeek(), kind: "invest_deposit" }); navigate("finance-log"); }}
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
          onToggleHidden={() => void model.savePreferences({ hideBalance: !prefs.hideBalance }).catch((e) => show(e.message, true))}
          start={payStart}
          pickups={data.withdrawals?.open}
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
          cycle={incentiveCycle}
          onCycle={setIncentiveCycle}
          onOrders={(cycle, span, group, open, counts) => { setIncentiveCycle(cycle); setIncentiveList({ cycle, span, group, open, counts }); navigate("incentive-orders"); }}
          onOrder={(id) => void openOrder(id)}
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
          counts={incentiveList.counts}
          orders={data.orders}
          hidden={prefs.hideBalance}
          currency={currency}
          readonly={model.readonly}
          onAction={(kind, id) => void actOnIncentiveOrder(kind, id)}
          onNotice={(text, error) => show(text, error)}
          refreshKey={incentiveTick}
        />
      ) : (
        <IncentivesScreen
          key={data.owner}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          cycle={incentiveCycle}
          onCycle={setIncentiveCycle}
          onOrders={(cycle, span, group, open, counts) => setIncentiveList({ cycle, span, group, open, counts })}
          onOrder={(id) => void openOrder(id)}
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
          onOrder={(id) => void openOrder(id)}
          onNotice={(text, error) => show(text, error)}
          onBusy={(busy) => { shipBusy.current = busy; }}
          backRef={shipScreenBack}
          start={shipAccount}
          onStarted={() => setShipAccount(null)}
          onPay={() => navigate("payment-requests")}
          onLedger={() => { setLedgerQuery({}); navigate("finance-log"); }}
          onSettings={() => { navigate("preferences"); setPrefTab("shipping"); }}
        />
      );
    } else if (screen === "profits") {
      page = <PrivateProfits load={salesLoad} currency={currency} offline={model.readonly} onSales={() => setOverlay({ kind: "my-sales" })} onEnable={enableProfit}
        onHide={() => void model.savePreferences({ hideBalance: true }).then(() => sayOver("أخفيت المبالغ في كل التطبيق", "eyeoff", { label: "تراجع", onPress: () => void model.savePreferences({ hideBalance: false }).catch(() => {}) })).catch((e) => show((e as Error).message, true))} />;
    } else if (screen === "account" && data.operations)
      page = (
        <FinanceCenter
          key={data.owner + ":" + data.captain.id}
          owner={data.owner + ":" + data.captain.id}
          currency={currency}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          refresh={refreshControl}
          onToggleHidden={() => void model.savePreferences({ hideBalance: !prefs.hideBalance }).catch((e) => show(e.message, true))}
          onLedger={(q) => { setLedgerQuery(q); navigate("finance-log"); }}
          onStatement={(k) => { setStatementKind(k || "all"); navigate("statement"); }}
          pickupsOpen={badgeFor("withdrawals")}
          investOpen={invest.open}
          onOrder={(id) => void openOrder(id)}
          onPeerTransfer={(id) => openPeer("cash", id)}
          {...accountWays}
        />
      );
    else if (screen === "telecom")
      page = !exchangeReady ? <TelecomGate /> :
        <CaptainTelecom key={data.owner} owner={data.owner} offline={model.readonly} hidden={prefs.hideBalance} prefs={prefs} currency={currency}
          verify={bioOwner===data.owner} registerBack={f=>{telecomBack.current=f}} say={(text, icon) => setToast({ text, error: false, over: true, icon })}
          onChanged={()=>{void model.refresh().catch(()=>{})}}
          onStatement={()=>{setLedgerQuery({kind:"telecom"});navigate("finance-log")}}/>;
    else if (screen === "finance-log")
      page = <CustodyLedger key={JSON.stringify(ledgerQuery)} {...ledgerWays} start={ledgerQuery} backLabel={backLabelTo(logBack)} onBack={() => navigateBack(logBack)} />;
    else if (screen === "statement")
      page = <StatementScreen onLedger={q=>{setLedgerQuery(q);navigate("finance-log")}} key={statementKind} currency={currency} hidden={prefs.hideBalance} captain={data.captain.name} start={statementKind} onBack={() => navigateBack("account")}
        onOrder={(id) => void openOrder(id)} onPeer={(id) => openPeer("cash", id)} />;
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
          start={roundStart}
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
          onBusy={(busy) => { roundBusy.current = busy; }}
        />
      );
    else if (screen === "hub")
      page = (
        <Hub query={hubQuery} onQuery={findAction} onOpen={openSection} onSettings={() => navigate("preferences")}
          onSetting={(setting) => openSetting(setting.section, setting.id)}
          onWay={(way) => (way === "sign-out" ? setLeaving({ settings: 0 }) : way === "shipping" ? (navigate("preferences"), setPrefTab("shipping")) : navigate(way))}
          can={{ shipping: showShip, messages: !!ops, lock: biometric.available() }}
          bar={myTabs.map((id) => tabCatalog[id].label).join("، ")} onBar={() => { navigate("preferences"); setPrefTab("nav"); }}
          fresh={{ busy: refreshing, note: refreshing ? "نجلب آخر ما سجّلته الإدارة" : model.readonly ? "بلا اتصال الآن" : savedAt ? (now - Number(new Date(savedAt)) < 60000 ? "محدّثة الآن" : "آخر تحديث " + ago(savedAt, now)) : "نجلب آخر ما سجّلته الإدارة" }}
          onFresh={() => void refreshControl.onRefresh()} lock={bioOwner && bioOwner === owner ? () => setBioLocked(true) : undefined} refresh={refreshControl}
          groups={hubGroups({
            left: counts.in_delivery || 0, fresh: counts.assigned || 0, offers: day.fast.offers.length, rapid: day.fast.jobs.find((job) => job.phase === "accepted" || job.phase === "moving")?.number || 0, receives: day.fast.snapshot ? day.fast.ready : undefined,
            follow: day.follow, bags: day.bags, pickups: data.withdrawals?.open.length || 0, exchanges: data.exchangeAttention || 0,
            online: !model.readonly, telecom: true, empty: data.stock.filter((x) => Number(x.qty) - Number(x.reserved || 0) <= 0).length, holds: data.holds?.length || 0, supply: data.holds !== undefined && !model.readonly,
            peers: !!data.peerAvailable, peerWaits: data.peerAttention || 0, cart: cartSum.pieces, unsold: privateOrders.length, profit: prefs.privateProfit, deposits: invest.open, wallet: invest.visible,
            shipping: showShip, going: shippingCount, urgent: shippingNeedsYou, unread,
            update: updates.isReady ? { step: "ready" } : updates.downloading ? { step: "loading", percent: updates.progress } : release ? { step: "found" } : null, noticesOff: phoneNotices.off,
          })} />
      );
    else if (screen === "notifications")
      page = (
        <NotificationsPage data={data} changes={latestChanges} hideAmounts={prefs.hideBalance || prefs.hideNotificationAmounts} now={now} locked={model.busy || model.readonly} off={phoneNotices.off} refresh={refreshControl}
          can={{ exchanges: true, peers: true, stock: true, deposits: invest.visible, incentives: true }} onOpen={openNotice} onReach={() => navigate("diagnostics")} onTurnOn={() => setAsking(true)}
          onRead={async (ids) => {
            // read_by has no fingerprint in the live digest: the read mark is applied here, with no reload.
            const me = (data.captain.email || "").toLowerCase();
            await model.mutate(() => api.markRead(ids), (snap) => ({
              ...snap,
              notifications: snap.notifications.map((n) => (ids.includes(n.id) && !(n.read_by || []).includes(me) ? { ...n, read_by: [...(n.read_by || []), me] } : n)),
            }), "patched");
          }} />
      );
    else if (screen === "profile")
      page = <ProfilePage data={data} shipping={showShip} version={appVersion} onCopy={(text, said) => void Clipboard.setStringAsync(text).then(() => show(said)).catch(() => show("تعذّر النسخ", true))} />;
    else if (screen === "account")
      page = (
        <AccountScreen
          data={data}
          hidden={prefs.hideBalance}
          onToggleHidden={() => void model.savePreferences({ hideBalance: !prefs.hideBalance }).catch((e) => show(e.message, true))}
          refresh={refreshControl}
          onLedger={(key) => { setLedger(key); navigate("ledger"); }}
          pickupsOpen={data.withdrawals?.open.length}
          investOpen={invest.open}
          contact={captainContactLine}
          version={`NatureCare ${appVersion}${config.preview ? "، معاينة" : ""}`}
          {...accountWays}
          onSale={!prefs.navPlus ? () => navigate("sale") : undefined}
          onProfits={prefs.privateProfit ? () => navigate("profits") : undefined}
        />
      );
    else if (["stock", "stock-transfers", "stock-invoices", "supply"].includes(screen) && !data.captain.warehouse_id)
      page = <NoWarehouse supply={screen === "supply"} />;
    else if (screen === "stock")
      page = <StockScreen key={stockFilter} data={data} tab="stock" incoming={incoming} onTab={stockTab} work={stockWork} refresh={refreshControl} readonly={model.readonly} initialFilter={stockFilter}
        {...productWays} onSell={(product) => { setSalePick(product); navigate("sale"); }} />;
    else if (screen === "stock-invoices")
      page = <StockInvoices tools={stockTools} onHand={onHand} key={data.owner + ":" + data.captain.warehouse_id} owner={data.owner} warehouse={data.captain.warehouse_id!} readonly={model.readonly} strip={stockStrip} refresh={refreshControl} stamp={data.savedAt} />;
    else if (screen === "peer-transfers")
      page = <PeerTransfers key={data.owner + ":" + data.captain.id} captainId={data.captain.id}
        ownerId={data.owner} readonly={model.readonly} hidden={prefs.hideBalance} initialKind={peerKind} initialId={peerId}
        initialRequestId={peerRequestId} start={peerStart} company={sentToHim?.length} onHand={onHand} onCompany={data.captain.warehouse_id ? () => openTransfer() : undefined}
        onBack={() => navigateBack(peerBack)} onChanged={() => { void model.refresh(); }} />;
    else if (screen === "supply")
      page = <SupplyScreen key={data.owner} warehouse={data.captain.warehouse_id!} captain={data.captain.id} readonly={model.readonly} product={supplyProduct} onBack={() => navigateBack(supplyBack)}
        onTransfer={(id) => openTransfer(id)} />;
    else if (screen === "stock-transfers")
      page = <StockTransfers owner={data.owner} tools={stockTools} key={data.owner + ":" + data.captain.warehouse_id + ":" + (transferTarget || "")} initialId={transferTarget} readonly={model.readonly} strip={stockStrip} refresh={refreshControl} stamp={data.savedAt}
        peers={data.peerAvailable ? { waiting: data.peerAttention ?? 0, open: () => openPeer() } : undefined} onStockChanged={() => { void model.refresh(); }} />;
    else if (screen === "ledger")
      page = (
        <LedgerScreen
          data={data}
          section={ledger}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          onBack={() => navigateBack("account")}
          onOrder={(id) => void openOrder(id)}
        />
      );
    else if (screen === "preferences")
      page = (
        <PreferencesScreen value={prefs} start={prefTab} light={prefLight} was={{ section: prefWas.get("open") ?? null, places: prefPlaces }} onSection={(section) => { prefWas.set("open", section); }}
          // The shipping keys are saved by their own cards (the reminder message, the mode switch, the reminded marks), so the
          // draft never writes back a stale copy of them.
          save={(next) => { const { pickupReminderTemplate: _t, pickupReminded: _r, ordersMode: _m, ...rest } = next; return model.savePreferences(rest).then(()=>{setCart(lines=>previewCart(lines,prefs,next));}); }}
          account={ops ? ops.settings || NO_SETTINGS : undefined} saveAccount={async (patch) => { const next = await api.saveSettings(patch); patchOps((x) => ({ ...x, settings: next })); }} online={!model.readonly}
          shipping={showShip ? <ShippingSettings prefs={prefs} readonly={model.readonly} orders={data.orders} onSave={(c) => model.savePreferences(c)} onNotice={show} /> : undefined}
          captain={data.captain.name} currency={currency} cart={cart} say={(text, more) => setToast({ text, error: false, ...more, here: true })}
          lock={biometric.available() ? { on: bioOwner === owner && !!owner, turn: toggleBiometric, now: () => setBioLocked(true) } : null}
          phone={{ off: phoneNotices.off, ring: ring.supported, version: appVersion, found: release?.versionName, me: [data.captain.name, data.captain.phone].filter(Boolean).join("، ") }}
          onTurnOn={() => setAsking(true)} onWay={navigate} onSignOut={(settings) => setLeaving({ settings })}
          onGuard={setPrefsGuard} onGone={() => setToast((was) => (was?.here && was.action ? null : was))} />
      );
    else if (screen === "ring")
      page = <RingScreen enable={() => enablePush(false)} />;
    else if (screen === "diagnostics")
      page = (
        <ReachPage online={!model.readonly} asking={asking} hidden={prefs.hideNotificationAmounts} locked={model.busy} onProbe={refreshData} onAsk={() => setAsking(true)} onBind={() => enablePush(false)}
          say={(text, icon) => setToast({ text, error: false, icon })} onRing={() => navigate("ring")} onAmounts={() => openSetting("money", "notices")} onPermissions={() => navigate("permissions")} />
      );
    else if (screen === "permissions")
      page = <PermissionsPage asking={asking} onAsk={() => setAsking(true)} onReach={() => navigate("diagnostics")} onRing={() => navigate("ring")} />;
    else if (screen === "updates")
      page = (
        <UpdatesPage updates={updates} version={version} busy={model.busy} online={!model.readonly} round={inRound} auto={prefs.autoDownload}
          onAuto={(autoDownload) => void model.savePreferences({ autoDownload }).catch((e) => show(e.message, true))} onSearch={() => void checkUpdates()}
          screens={Updates.isEnabled && !config.quickPreview ? { busy: otaBusy, onCheck: checkScreens } : undefined} />
      );
    pages[screen] = page;
  }
  const bagSignals = (o: Order) => ({ stopped: pausedOrder(customerReplies?.[o.id]), held: holdByOrder.has(o.id) || !!waitOrders.get(o.id)?.length, changed: unseen(revByOrder.get(o.id)) });
  /** The finger has come to another thing it can let go on. */
  const tickOver = () => { if (prefs.haptics && Platform.OS !== "web") void Haptics.selectionAsync().catch(() => {}); };
  const areaName = (o: Order) => (o.area_id ? areaById.get(o.area_id)?.name : null);
  function renderOverlay() {
    // The page of an order draws itself (./OrderPage); here are the windows.
    if (!data || !top || !overlay) return null;
    if (overlay.kind === "day") return day.window(overlay.day);
    if (overlay.kind === "states") return <StatesSheet filter={filter} counts={counts} onPick={(to) => { setFilter(to); setOverlay(null); }} onClose={() => setOverlay(null)} />;
    if (overlay.kind === "orders-view") {
      const keys = groupByArea(shownOrders, ops?.areas, ops?.provinces).map((g) => g.key), folded = new Set(prefs.collapsedAreas.split(",").filter(Boolean)), all = keys.every((key) => folded.has(key));
      return <ViewSheet filter={filter} lensKey={lensKey} lens={lens} density={prefs.cardDensity} folded={prefs.cardDensity !== "dense" && lens.group && keys.length > 1 ? all : undefined} onLens={setLens} onDensity={(cardDensity) => void model.savePreferences({ cardDensity }).catch((e) => show(e.message, true))}
        onArrange={sortChoices[lensKey].some((sort) => sort.key === "manual") ? () => setOverlay({ kind: "arrange", before: { manualOrders: prefs.manualOrders, lenses: prefs.lenses } }) : undefined} onAreas={() => openDay({ kind: "areas" })}
        onFold={(shut) => { for (const key of keys) if (shut) folded.add(key); else folded.delete(key); void model.savePreferences({ collapsedAreas: [...folded].join(",") }).catch((e) => show(e.message, true)); setOverlay(null); }} onPrefs={() => { setOverlay(null); navigate("preferences"); }} onClose={() => setOverlay(null)} />;
    }
    if (overlay.kind === "arrange") {
      return <ArrangePage filter={filter} orders={inOrder} groups={orderBy(groupByArea(inOrder, ops?.areas, ops?.provinces), (g) => g.key, parseIdList(prefs.areaOrder))} grouped={filter === "in_delivery" || lens.group || prefs.cardDensity === "dense"} day={day} replies={customerReplies || undefined}
        onSave={saveArranged} onAreas={() => openDay({ kind: "areas" })} arrows={prefs.reorder === "arrows"} onHow={(reorder) => void model.savePreferences({ reorder }).catch(() => {})} onClose={() => setOverlay(null)} />;
    }
    if (overlay.kind === "pocket") return <Pocket orders={work.filter((o) => !isPrivate(o))} haptics={prefs.haptics} sale={prefs.navPlus ? { count: cart.length } : null}
      current={day.route.lead?.id} area={areaName} money={(n) => (prefs.hideBalance ? "••••" : money(n, currency))}
      signals={bagSignals}
      onCustomer={(o) => setOverlay({ kind: "door", order: o })} onOrder={(o) => setOverlay({ kind: "details", order: o })} onReceipt={(o) => setOverlay({ kind: "receipt", order: o })}
      onSale={() => { setOverlay(null); navigate("sale"); }} onSections={() => { setOverlay(null); navigate("hub"); }} onClose={() => setOverlay(null)} />;
    if (overlay.kind === "my-sales" || overlay.kind === "sale") {
      const sale = overlay.kind === "sale" ? overlay : null, list = !sale || sale.mine;
      return (
        <React.Fragment key="sales">
          {list && <MySales key="mine" orders={data.orders} currency={currency} closeRef={sale ? undefined : overlayClose} onClose={() => setOverlay(null)} onNew={newSale} onProfits={() => { setOverlay(null); navigate("profits"); }}
            onOpen={(o) => { setSaleTrouble(null); setOverlay({ kind: "sale", id: o.id, no: o.order_no, mine: true }); }} />}
          {sale && <SalePage key={sale.id} order={data.orders.find((o) => o.id === sale.id)} title={"البيع " + sale.no} total={sale.total} fresh={sale.fresh} currency={currency} offline={model.readonly} pending={changingOrder === sale.id} trouble={saleTrouble}
            closeRef={overlayClose} onClose={() => setOverlay(sale.mine ? { kind: "my-sales" } : null)} onDeliver={(o) => void deliverSale(o)} onCheck={() => { const o = data.orders.find((x) => x.id === sale.id); if (o) void checkSale(o); }} onRead={() => void readSale(sale.id)}
            onCancel={cancelSale} onNew={newSale} onRepeat={repeatSale} onLater={(o) => sayOver(`البيع ${o.order_no} محفوظ في مبيعاتك حتى تسلّمه`, "hourglass")} say={(text) => show(text, true)} />}
        </React.Fragment>
      );
    }
    if(overlay.kind==="call-result"){
      const o=data.orders.find(x=>x.id===overlay.order.id);
      if(!o||isShipping(o)||!openStatuses.includes(o.status)||o.captain_id!==data.captain.id)
        return <GoneSheet onClose={()=>setOverlay(null)}>لم يعد هذا الطلب في جولتك.</GoneSheet>;
      const close=()=>setOverlay(null);
      const blocked=pausedOrder(customerReplies?.[o.id])||holdByOrder.has(o.id)||!!waitOrders.get(o.id)?.length||unseen(revByOrder.get(o.id));
      const locked=model.readonly||model.busy||!!changingOrder;
      const answer = customerReplies?.[o.id];
      return <CallReturn order={o} reply={answer} postpone={byOrder.get(o.id)?.postpone} onClose={close} locked={locked} canPlan={!!ops} blocked={blocked} onAnswer={(key) => {
        if (key === "start") changeStatus(o, "in_delivery");
        else if (key === "resume") { close(); void resume(o); }
        else if (key === "ack") { close(); if (answer) void quiet(() => api.deliveryAction(o.id, answer.revision, "ack", { choice: answer.readiness, at: answer.ready_at }), "سُجّل أنك اتصلت به").then(() => void refreshControl.onRefresh?.()); }
        else if (key === "plan") setOverlay({ kind: "plan", order: o, start: o.status !== "in_delivery" });
        else if (key === "settle") setOverlay({ kind: "reply", order: o, start: "settle" });
        else if (key === "no_answer" || key === "closed") setOverlay({ kind: "status", order: o, initial: key });
        else if (key === "kept" || key === "missed") setOverlay({ kind: "outcome", order: o, outcome: key === "kept" ? "agreed" : "no_answer" });
        else setOverlay({ kind: key === "remind" ? "call" : "postpone", order: o });
      }} />;
    }
    if (overlay.kind === "plan") {
      const o = data.orders.find((x) => x.id === overlay.order.id && x.captain_id === data.captain.id);
      if (!o || !openStatuses.includes(o.status) || (overlay.start && o.status === "in_delivery"))
        return <GoneSheet onClose={() => setOverlay(null)}>تغيّرت حالة الطلب. راجعه في القائمة قبل أن تكتب له ملاحظة أو وقتاً.</GoneSheet>;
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
          orders={shippingOrders}
          currency={currency}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          country={data.settings.phone_country || ""}
          template={prefs.pickupReminderTemplate}
          context={shippingContext}
          companies={shippingCompanies}
          images={productImages}
          start={overlay.kind === "shipping" ? overlay.act : "events"}
          taken={overlay.kind === "shipping" && overlay.taken}
          onClose={() => setOverlay(null)}
          // The page says itself what was saved, refused or left without an answer, where he pressed.
          onRun={async (op, p) => { await model.mutate(() => shippingCall(o.id, op, p)); }}
          onCheck={async () => { const fresh = await api.order(o.id, data.captain.id); await model.refresh(); return fresh ?? null; }}
          onReassign={() => setOverlay({ kind: "reassign", order: o })}
          onChangeMethod={model.readonly ? undefined : () => setOverlay({ kind: "payment-method", order: o })}
          onReceiptUpdated={async () => { await model.refresh(); }}
          onRestore={model.readonly || !orderActionAllowed(o, "assigned") ? undefined : async () => { await model.mutate(() => api.status(o.id, "assigned", "")); }}
          onRemind={markReminder}
          onDetails={() => setOverlay({ kind: "details", order: o })}
          onEdit={model.readonly ? undefined : () => setOverlay({ kind: "edit", order: o })}
          onHandoff={model.readonly ? undefined : () => setOverlay({ kind: "handoff", order: o })}
          onDecision={ops && !model.readonly && openStatuses.includes(o.status) ? () => setOverlay({ kind: "decision", order: o }) : undefined}
          onPayment={model.readonly ? undefined : () => setOverlay({ kind: "payment", order: o })}
          onAccounts={(company) => { setOverlay(null); setShipAccount(company ?? null); navigate("shipping-accounts"); }}
          onMarked={() => void shippingDue.refresh()}
          onOpen={(next) => setOverlay({ kind: "shipping", order: next })}
          onSay={(text, error) => (error ? show(text, true) : sayOver(text))}
        />
      );
    }
    if (overlay.kind === "reassign") {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order;
      return (
        <ShippingReassign
          key={o.id}
          order={o}
          orders={shippingOrders}
          currency={currency}
          hidden={prefs.hideBalance}
          readonly={model.readonly}
          company={shippingCompanies[o.shipping_company_id ?? ""]?.name ?? "شركة الشحن"}
          place={areaOf(o, shippingContext).province}
          days={shippingDue.map[o.id]?.days}
          onClose={() => setOverlay(null)}
          onConfirm={(source, target, note) => model.mutate(() => api.shippingReassign(source, target, note))}
          onCheck={async (id) => { const fresh = await api.order(id, data.captain.id); await model.refresh(); return fresh ?? null; }}
          onDone={(id) => { const now = data.orders.find((x) => x.id === id); setOverlay(now ? { kind: "shipping", order: now, taken: true } : null); }}
        />
      );
    }
    if (overlay.kind === "wait") {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order, hold = holdByOrder.get(o.id);
      return <WaitWindow key={o.id} orderNo={o.order_no} customer={o.customer_name} lines={waitOrders.get(o.id)} readonly={model.readonly} onClose={() => setOverlay(null)}
        onAssign={(c) => setOverlay({ kind: "handoff", order: o, to: c.id })} onPickup={() => setOverlay({ kind: "pickup" })} onCheck={hold ? () => setOverlay({ kind: "hold", order: o, hold }) : undefined} />;
    }
    // «رصيده وحركاته» from the sale: closing it leaves the sale where he had reached, with its cart.
    if (overlay.kind === "product")
      return <StockProduct data={data} product={overlay.product} readonly={model.readonly} onClose={() => setOverlay(null)} {...productWays} onSell={setSalePick} />;
    if (overlay.kind === "pickup") {
      return <PickupPage list={pickup} captainName={data.captain.name} customerOf={(no) => data.orders.find((x) => x.order_no === no)?.customer_name ?? undefined} onClose={() => setOverlay(null)}
        onIncoming={data.captain.warehouse_id ? () => openTransfer() : undefined}
        onOrder={(no) => { const o = data.orders.find((x) => x.order_no === no); if (o) setOverlay({ kind: "details", order: o }); else show("هذا الطلب غير محفوظ على الجهاز", true); }} />;
    }
    if (overlay.kind === "hold") {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order;
      return <HoldWindow key={o.id} hold={holdByOrder.get(o.id) ?? overlay.hold} customer={o.customer_name} readonly={model.readonly} confirm={() => api.confirmStock(o.id)} onClose={() => setOverlay(null)}
        onSupply={() => openSupply(screen)} onTransfer={(id) => openTransfer(id)} onInvoice={() => { setOverlay(null); navigate("stock-invoices"); }}
        onCleared={() => { setOverlay(null); show(`اكتمل مخزون الطلب ${o.order_no}`); void model.refresh(); }} />;
    }
    if (overlay.kind === "payment" || overlay.kind === "payment-method") {
      const o = data.orders.find((x) => x.id === overlay.order.id && x.captain_id === data.captain.id);
      const close = () => setOverlay(null);
      if (!o || (adminPayment(o) !== adminPayment(overlay.order)) ||
        (adminPayment(o) && (!canOpenPayment(o) || o.content_revision !== overlay.order.content_revision ||
          Number(overlay.order.total) !== Number(o.total) || o.payment_method !== overlay.order.payment_method ||
          (overlay.kind === "payment-method" && (o.tsa_review || o.payment_status === "paid"))))) {
        return <GoneSheet onClose={close}>تغيّر الطلب وأنت هنا. راجعه من جديد قبل أي إجراء، ولا تحصّل مبلغاً آخر.</GoneSheet>;
      }
      if (overlay.kind === "payment" && adminPayment(o)) {
        return <ManagedPaymentSheet request={api.tsaPayment} key={o.id} source={{ order: o, onMethod: day.known(o).locked ? undefined : () => setOverlay({ kind: "payment-method", order: o }), onDecide: () => setOverlay({ kind: "decision", order: o }) }}
          hidden={prefs.hideBalance} readonly={model.readonly} onUpdated={() => { void model.refresh(); }} onClose={() => {
            close(); void model.refresh();
          }} />;
      }
      return overlay.kind === "payment"
        ? <PaymentConfirmSheet key={o.id} order={o} currency={currency} hidden={prefs.hideBalance} onClose={close}
            onDone={(r) => paymentSaved(o, r)} onChangeMethod={day.known(o).locked ? undefined : () => setOverlay({ kind: "payment-method", order: o })} />
        : <PaymentMethodSheet key={o.id} order={o} currency={currency} hidden={prefs.hideBalance} onClose={close} onDone={(r, message) => paymentSaved(o, r, message)} />;
    }
    if (opsKinds.includes(overlay.kind) && "order" in overlay) {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order, f = byOrder.get(o.id), close = () => setOverlay(null);
      const settings = ops?.settings || {};
      switch (overlay.kind) {
        case "call":
          return <CallReminderSheet order={o} current={f?.call} onClose={close} onSaved={(n) => { upsertFollowup(n, f?.call?.id); close(); show(n ? "سنذكّرك بالاتصال" : "أُلغي التذكير"); }} />;
        case "postpone":
          return <PostponeSheet order={o} current={f?.postpone} settings={settings} onClose={close} onResume={() => { close(); void resume(o); }} onSaved={(n) => {
            patchOps((x) => ({ ...x, followups: [...x.followups.filter((y) => y.id !== n.id && !(y.order_id === o.id && y.kind === "call")), n] }));
            close(); show("أُجّل الطلب ويبقى في «المؤجلة» حتى موعده");
          }} />;
        case "outcome": {
          const target = f?.postpone || f?.call;
          if (!target) return <GoneSheet title="انتهت هذه المتابعة" onClose={close}>سُجّلت نتيجتها من مكان آخر. لا يلزمك شيء.</GoneSheet>;
          return <OutcomeSheet key={o.id} order={o} followup={target} initial={overlay.outcome} onClose={close} onSaved={(n, outcome) => {
            upsertFollowup(n); if (outcome === "cancel_requested") setOverlay({ kind: "status", order: o, initial: "cancelled" }); else close();
            // The reminder is closed and the order waits where it was: one touch starts it again.
            show("حُفظت نتيجة المتابعة", false, outcome === "agreed" && target.kind === "call" && o.status !== "in_delivery" ? { action: { label: o.status === "assigned" ? "ابدأ التوصيل" : "أعده إلى الجولة", onPress: () => changeStatus(o, "in_delivery") } } : undefined);
          }}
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
          return <RevisionSheet order={o} currency={currency} conflict={overlay.conflict} locked={day.known(o).locked} onClose={close} onAck={async (rev) => {
            await api.ackRevision(o.id, rev);
            patchOps((x) => ({ ...x, revisions: x.revisions.map((r) => (r.order_id === o.id ? { ...r, seen: rev, changes: [] } : r)) }));
          }} />;
      }
    }
    if (overlay.kind === "cart")
      return (
        <CartPage closeRef={overlayClose} onClose={() => setOverlay(null)} lines={cart} tiers={saleTiers} orderTiers={saleOrderTiers} withProfit={prefs.privateProfit} currency={currency} offline={model.readonly}
          prices={saleError ? "failed" : !saleProducts ? (model.readonly ? "ready" : "reading") : stockChanged ? "moved" : "ready"} onReload={loadSale}
          sending={saleSending} refusal={saleRefusal} note={saleNote} setNote={setSaleNote} giftId={saleGift} setGiftId={setSaleGift}
          onChange={writeCart}
          onEmpty={emptyCart} onSubmit={(note, gift) => void submitSale(note, gift)} onProfit={enableProfit} say={(text) => show(text, true)} />
      );
    // The product edit owns its sheet: its bar, review buttons and leave question sit in the sheet's footer.
    if (overlay.kind === "edit")
      return (
        <EditItemsForm
          key={overlay.order.id}
          order={overlay.order}
          currency={currency}
          readonly={model.readonly}
          stock={data.stock}
          pending={data.workbench?.edits?.find((e) => e.order_id === overlay.order.id && e.status === "pending")}
          onWithdraw={(id) => settle(() => api.withdrawEdit(id), "سُحب طلب التسعير", false)}
          onSave={(items, note, dropGifts) => saveEdit(overlay.order, items, note, dropGifts)}
          onClose={() => setOverlay(null)}
        />
      );
    if (overlay.kind==="status") {
      const currentOrder=data.orders.find(row=>row.id===overlay.order.id)??overlay.order;
      const frame={
        closeRef:overlayClose,onClose:()=>setOverlay(null),snapshot:data,customerReply:customerReplies?.[currentOrder.id],
        onNote:currentOrder.status==="in_delivery"&&!model.readonly?()=>setOverlay({kind:"plan",order:currentOrder,start:false}):undefined,
        onOpenOrder:(id:string)=>void openOrder(id),
      };
      return <StatusForm {...frame}
            key={currentOrder.id}
            order={currentOrder}
            initial={overlay.initial}
            busy={model.busy || !!changingOrder} readonly={model.readonly}
            onSave={(status, note, reminder, attempt, message) => changeStatus(currentOrder, status, note, false, reminder, attempt, message)} arrival={day.arrive(currentOrder)}
          />
    }
    if (overlay.kind === "handoff") {
      const o = overlay.order;
      return <HandoffSheet key={o.id} order={o} readonly={model.readonly} preselect={overlay.to} onClose={() => setOverlay(null)}
        onSend={(id, to, note) => settle(() => api.offerHandoff(id, o.id, to.id, note), `أُرسل الطلب إلى ${to.name} بانتظار قبوله`)} />;
    }
    if (overlay.kind === "public-note") {
      const o = data.orders.find((x) => x.id === overlay.order.id) || overlay.order;
      return <PublicNoteSheet key={o.id} order={o} onSave={(note) => savePublicNote(o, note)} onClose={() => setOverlay(null)} />;
    }
    if (overlay.kind === "reply") {
      const o = data.orders.find((x) => x.id === overlay.order.id && x.captain_id === data.captain.id), answer = o && customerReplies?.[o.id];
      if (!o || !answer) return <GoneSheet title="رد الزبون" detail={who(overlay.order)} onClose={() => setOverlay(null)}>لا رد للزبون على هذا الطلب الآن. حدّث الطلب ثم أعد المحاولة.</GoneSheet>;
      return <ReplyPage key={o.id} order={o} reply={answer} disabled={model.readonly} hidden={prefs.hideBalance} start={overlay.start} onClose={() => setOverlay(null)} onDone={(message) => { setOverlay(null); show(message); }}
        info={{ number: o.order_no, total: o.total, paid: o.payment_status === "paid", area: data.operations?.areas?.find((a) => a.id === o.area_id)?.name, order: o, currency, locked: day.known(o).locked }} />;
    }
    if (overlay.kind === "price") {
      const o = overlay.order;
      return <PriceSheet key={o.id + overlay.priceMode} order={o} mode={overlay.priceMode || "request"} readonly={model.readonly} currency={currency} onClose={() => setOverlay(null)}
        canDirect={data.settings.captain_can_edit_price === "true" && o.order_source !== "marketer_app" && !walletPaid(o)}
        onSave={(mode, p) => settle(() => (mode === "direct" ? api.prices(o.id, p.prices, p.reason) : api.requestPrice(o, p.total, p.reason)), mode === "direct" ? "حُفظ السعر الجديد" : "أُرسل طلب تعديل الإجمالي إلى الإدارة")} />;
    }
    return null;
  }
  const netNote = model.readonly && savedAt ? "نسخة " + new Date(savedAt).toLocaleString("ar-SY-u-nu-latn", { timeZone: "Asia/Damascus", ...(damascusDay(savedAt) === damascusDay(now) ? {} : { day: "numeric", month: "numeric" }), hour: "numeric", minute: "2-digit" }) : undefined;
  // Where he was when the app went behind: said once, with one press to go back there.
  // The word stands over the foot of what he reads, as high as that foot is, and over the bar where there is none. Only across from the card of a
  // fast order that rings does it come from above.
  const newsHigh = !!ringOffer && !top, newsPlace = { at: newsHigh ? "head" as const : "foot" as const, feet, aside: wide && !top ? NEWS_ASIDE : 0,
    inset: newsHigh ? insets.top + 10 : insets.bottom + (place && !wide && !stop && !top ? NEWS_OVER_BAR : NEWS_OVER_EDGE) };
  const silent = !!updatePrompt || asking || !!confirmation || (!!top && !toast?.error && !toast?.over), saying = !silent && !!(toast || away);
  const news = silent ? null : toast ?? (away ? {
    text: pausedStop ? "كنت عند الطلب " + pausedStop.order_no : point!.screen === "stock" ? "كنت في الجرد" : point!.screen === "orders" ? "كنت في الطلبات" : "كنت في الجولة", icon: "back",
    action: { label: "عد إليه", onPress: () => { model.rememberPlace(null); navigate(away.screen); if (pausedStop) setOverlay({ kind: "details", order: pausedStop }); } },
  } : null);
  /** The first of his round, as they come out of the flower he holds. */
  const fanBags = (): FanBag[] => {
    const mine = day.route.list.filter((o) => o.status === "in_delivery" && !isPrivate(o)), names = work.map((o) => o.customer_name);
    return mine.map((o) => ({ id: o.id, no: o.order_no, name: nameParts(o.customer_name, names), place: placeOfOrder(o, areaName(o)), tone: bagWord(o, bagSignals(o)).tone }));
  };
  /** Where that flower stands on this screen. */
  const fanFlower = (height: number) => {
    const foot = wide ? null : flowerPlace(bar.bar, width), side = foot ? null : railFlower(bar.bar, myTabs.length, { width, height, top: insets.top, bottom: insets.bottom });
    return { lit: bar.flower.lit, size: foot?.size ?? side!.size, x: insets.left + (side?.x ?? width / 2), y: side?.y ?? height - insets.bottom - foot!.up };
  };
  const bar = {
    tabs: myTabs.map((id) => ({ key: id, label: tabCatalog[id].label, icon: tabCatalog[id].icon, count: badgeFor(id) || undefined, testID: "tab-" + id })), bar: (prefs.navStyle === "orb" || prefs.navStyle === "compact" ? prefs.navStyle : "classic") as BarStyle,
    flower: { lit: litLeaves(count.delivered, count.all), ...count, cart: cart.length, onPress: () => setOverlay({ kind: "pocket" }),
      hold: { open: () => fan.current?.open() ?? false, move: (finger: { x: number; y: number }) => fan.current?.move(finger), end: (lost: boolean) => fan.current?.end(lost) } },
  };
  // The quiet note of a new tier stands over the foot of the page, and over a passing word that is there.
  const momentRoom = insets.bottom + (place ? NEWS_OVER_BAR : NEWS_OVER_EDGE) + (toast || away ? 74 : 0);
  /** The page in the house of the design, with what stands at the end of its head on more than one of them. */
  const framed = (page: React.ReactNode, id: string, onLeaf: boolean) => {
    const bell = <PageTool key="bell" testID="notifications-button" icon="bell" label="الإشعارات" hint={unread ? unread + " غير مقروء" : undefined} count={unread || undefined} onPress={openBell}>
      <Animated.View testID="bell-indicator" style={{ transform: [{ rotate: shake.interpolate({ inputRange: [-1, 1], outputRange: ["-24deg", "24deg"] }) }] }}><Icon name="bell" size={24} color={onLeaf ? "#fff" : colors.primary} /></Animated.View>
    </PageTool>;
    const hub = <PageTool key="hub" testID="open-hub" icon="grid" label="كل الأقسام" onPress={() => navigate("hub")} />;
    const settings = <PageTool key="settings" testID="account-preferences" icon="sliders" label="تفضيلات الكابتن" onPress={() => navigate("preferences")} />;
    // The three parts of «المخزون» are pages of their own, and lie beside each other under its names; so do «توصيل» and «شحن».
    const part = (["stock", "stock-transfers", "stock-invoices"] as Screen[]).indexOf(duo ? base : screen), within = part >= 0 && id === placeOf("stock", myTabs), orders = (duo ? base : screen) === "orders" && id === placeOf("orders", myTabs);
    return <HouseToolsProvider key={id} value={{ bell, hub, settings }}>{within || orders ? <SideGroup at={within ? part : ordersMode === "shipping" ? 1 : 0}>{page}</SideGroup> : page}</HouseToolsProvider>;
  };
  const listId = placeOf(base, myTabs), barHere = { ...bar, active, insets, onTab: (id: string) => { if (day.sending) show("انتظر حتى تظهر نتيجة التسليم"); else { setOverlay(null); navigate(id as Screen); } } };
  /** Beside the list on an open phone: the page he opened from it, else the one that belongs there. The page of an order draws itself over this. */
  const besideList = (): Beside => {
    if (!place) return { id: pageId, page: framed(pages[screen], pageId, false), opened: true, kept };
    const mate = mateOf(screen), short = mate === "item" && data ? localStockPage(data.stock, Number(data.settings.low_stock || 3)).rows[0] : undefined;
    if (mate === "ledger" && data?.operations) return { id: "ledger", page: <CustodyLedger {...ledgerWays} /> };
    if (short && data) return { id: "item-" + short.product_id, page: <ItemRecord owner={data.owner} item={short} start="moves" /> };
    return { id: "choose", page: <ChooseHere /> };
  };
  return (
    <UiContext.Provider value={uiOver}>
      <KitBridge topInset={insets.top} place={newsPlace} quiet={saying} onShow={hush}><FeetProvider value={feet}>
      <View
        ref={root}
        onLayout={liftFirstWindow}
        collapsable={false}
        onTouchStart={() => setIntroTouched(true)}
        testID={"captain-theme-" + prefs.theme}
        style={{
          flex: 1,
          direction: "ltr",
          backgroundColor:
            !data || model.stopped || model.gate ? colors.leaf : colors.bg,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
      >
        <PreviewTools locked={model.busy||confirming||Boolean(overlay||confirmation)}/>
        {(model.loading && !data) || model.stopped || model.gate ? (
          <Doorway stopped={model.stopped} gate={model.gate} kept={!!data} refresh={refreshData} onEnter={() => setLeaving({ settings: 0, password: true })} onLeave={() => setLeaving({ settings: 0 })} />
        ) : !data ? (
          <Login busy={model.busy} problem={model.entry} onLogin={(id, pw) => void model.login(id, pw)} />
        ) : (
          <BesidePage.Provider value={wide ? barHere : null}>
          <StripProvider strip={!model.opening && (model.readonly || model.error) ? (testID) => (
            <NetStrip testID={testID} title={model.readonly ? "بلا اتصال" : model.error} note={netNote} action="أعد المحاولة" tone={model.readonly ? "wait" : "bad"} icon={model.readonly ? "clock" : "info"} busy={refreshing} onRetry={() => void refreshData()} />
          ) : undefined}>
            <BlurTargetView
              ref={blurTarget}
              style={{ flex: 1 }}
              importantForAccessibility={
                (duo ? top : overlay) || confirmation || updatePrompt || asking
                  ? "no-hide-descendants"
                  : "auto"
              }
              accessibilityElementsHidden={Boolean(
                (duo ? top : overlay) || confirmation || updatePrompt || asking,
              )}
            >
              {/* A sheet inside this target cannot use it as its Android blur backdrop. */}
              <UiContext.Provider value={uiHere}>
                <Shell id={duo ? listId : pageId} place={duo || place} kind={seen.kind} order={placeOrder(myTabs)} {...bar} active={active} onTab={barHere.onTab} onSlide={tickOver}
                  back={headBack} backLabel={backLabelTo(before)} kept={duo ? listKept : kept} beside={duo ? besideList() : undefined} insets={{ ...insets, left: 0, right: 0 }}
                  over={model.opening && <View pointerEvents="none" style={{ position: "absolute", top: insets.top, left: 0, right: 0, height: 3 }}><RefreshStrip/></View>}>
                  {framed(pages[duo ? base : screen], duo ? listId : pageId, duo || place)}
                </Shell>
              </UiContext.Provider>
            </BlurTargetView>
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
            {shipStock && data && <ShippingStock readonly={model.readonly} images={productImages} asleep={!!overlay || !!confirmation} onClose={() => setShipStock(false)}
              onOpenOrder={(id) => { const o = shippingOrders.find((x) => x.id === id); if (o) setOverlay({ kind: "shipping", order: o }); else void openOrder(id); }} />}
            {day.stop()}
            {renderOverlay()}
            {repeating && <RepeatWindow order={repeating} currency={currency} onClose={() => setRepeating(null)} onRepeat={startRepeat} />}
            {confirmation && <ConfirmSheet ask={confirmation} error={confirmationError} pending={confirming || model.busy} onConfirm={() => void completeConfirmation()}
              onClose={() => { if (!confirmFlight.current) { setConfirmation(null); setConfirmationError(""); } }} />}
          </StripProvider>
          </BesidePage.Provider>
        )}
        <BagFan ref={fan} bags={fanBags()} side={wide ? "left" : "up"} edges={insets} flower={fanFlower} onPick={(id) => { const o = work.find((x) => x.id === id); if (o) setOverlay({ kind: "door", order: o }); }}
          onTick={(what) => { if (what === "bag") tickOver(); else if (prefs.haptics && Platform.OS !== "web") void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}); }} />
        <LeafToast news={news} {...newsPlace} />
        {updatePrompt && <UpdatePrompt updates={updates} version={version} busy={model.busy} online={!model.readonly} onLater={dismissUpdate} />}
        {asking && !!data && <NoticesAsk hidden={prefs.hideNotificationAmounts} onTurn={() => enablePush(false)} onDone={noticesDone} onClose={() => setAsking(false)} />}
        {celebration.current && (
          <IncentiveCelebrationNote
            celebration={celebration.current}
            visible={celebration.visible}
            calm={celebration.calm && !ringOffer}
            inset={momentRoom}
            hiddenAmounts={prefs.hideBalance || prefs.hideNotificationAmounts}
            onShown={celebration.shown}
            onClose={celebration.close}
            onHidden={celebration.hidden}
            onOpen={() => navigate("incentives")}
          />
        )}
        {celebration.saved && (
          <SavedOrderNote
            moment={celebration.saved}
            visible={celebration.visible}
            calm={celebration.calm && !ringOffer}
            inset={momentRoom}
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
          <RingLayer {...(top || confirmation || updatePrompt || asking ? { edge: "top", inset: insets.top + 10 } : { edge: "bottom", inset: insets.bottom + (wide ? 20 : 92) })}
            top={insets.top + 10}
            aside={day.sending || (!!overlay && ["door", "call-result", "payment", "payment-method"].includes(overlay.kind))}
            onOpen={openRinging} onEnd={(id, his) => { if (his) fast.take(id); liveBus.emit("express", id); void model.refresh(); }} />
        )}
        {bioLocked && data && (
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 100, elevation: 100 }}>
            <BiometricGate
              owner={data.owner}
              name={data.captain.name}
              onOpen={() => setBioLocked(false)}
              onPassword={() => setLeaving({ settings: 0, password: true })}
            />
          </View>
        )}
        {leaving && (
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 110, elevation: 110 }}>
            <SignOut password={leaving.password} online={model.gate !== "offline" && !(data && model.readonly && !model.opening)} round={data?.orders.filter((o) => o.status === "in_delivery").length ?? 0}
              held={{ bags: data?.orders.filter((o) => o.order_items?.some((line) => model.prepared[line.id])).length ?? 0, notes: data?.orders.filter((o) => model.readNote(planDraftKey(o))).length ?? 0, settings: leaving.settings, cart: cart.reduce((n, line) => n + line.qty, 0) }}
              onLeave={signOut} onClose={() => setLeaving(null)} />
          </View>
        )}
        <Opening bar={data && place && !model.stopped && !model.gate && !bioLocked ? bar.bar : null} tabs={myTabs.length} lit={bar.flower.lit} hurry={introTouched || !!ringOffer} top={insets.top} bottom={insets.bottom} />
      </View>
      </FeetProvider></KitBridge>
    </UiContext.Provider>
  );
}
drawPhoneBars(drawBars);
export default function CaptainApp({
  children,
}: {
  children?: React.ReactNode;
}) {
  const [fontsReady, fontError] = useFonts(fontFiles);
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
  let list:ShippingListMemory={owner,query:"",searching:false,tab:"yours",filter:{},limits:{},offset:0};
  let y=0;
  return {
    shipping:()=>list,
    remember:(patch:Partial<Omit<ShippingListMemory,"owner">>)=>{list={...list,...patch};},
    scroll:(value:number)=>{y=value;},
    offset:()=>y,
  };
}
