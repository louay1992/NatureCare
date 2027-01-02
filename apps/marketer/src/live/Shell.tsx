import {mountTransitions, type TransitionHost} from "./web/sharedTransitions";
import { JasmineIcon } from "../design/JasmineIcon";
import { useJasmine , ThemeProvider, usePalette, themedStyles } from "../design/Theme";
import { flight as teamFlight } from "./storefront/teamFlight";
import { DockSlot, useJasmineAnchors } from "./plus/portal/anchors";
import { cataloguePreference, directSale } from "./collection/selling";
import { prepareProduct } from "./screens/ProductRoute";
import { catalogueDesktop } from "./collection/campaigns";
import { DesktopMenu } from "./collection/DesktopMenu";
import { CollectionContext, useCollectionState } from "./collection/CollectionContext";
import { useCollectionPalette } from "./collection/collectionPalette";
import { PricingEntry } from "./collection/SellingModes";
import type { Tool as CollectionTool } from "./collection/CollectionTools";
import { parkedGallery, parkedProps } from "./storefront/galleryVisibility";
import { createSyncScheduler } from "../../../../packages/naturecare-ui/src/syncScheduler";
import { SEND_CONFIRMATION, SYNC_INTERVAL, initialLanes, labelsDue, lanesAfterSync, lanesOnReconnect, notificationSync, offerBoundaryDelay, ordersLaneChanged, syncLaneMove, type Lane } from "./workspaceSync";
import { watchConnection } from "./connection";
import { supervisorApp } from "./variant";
import { acceptWebFollow, FollowOrder } from "./supervisor/FollowOrder";
import { TeamDashboard } from "./supervisor/teamDashboard";
import { server, ServerError } from "./api";
import type { Launch } from "./natureAi/SalesAssistant";
import { Studio } from "./studio/StudioEntry";
import { REFERENCE_MS, reuseReferences } from "./referenceReads";
import { useTemplates } from "./studio/useTemplates";
import { ExchangeHub } from "./exchanges/ExchangeRoute";
import { diagnosticContext } from "../diagnostics";
import { OrderMissing } from "./screens/OrderMissing";
import type { CheckoutOptions } from "./storefront/checkoutOptions";
import { AccountScreen, ActivityScreen, FollowupCard, CartScreen, CheckoutScreen, CatalogScreen, CategoriesScreen, OrderDetail, OrdersScreen, ProductScreen, QuickProduct } from "../workspace/surfaces";
import { prioritize, resetPriority, watchSpace } from "./imageCache/runtime";
import React, { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from "react";
import { AdviceProvider } from "./storefront/PriceAdvice";
import { deliveredCustomers } from "./storefront/orderHistory";
import { LiveBrandMark } from "./BrandLogo";
import { AccessibilityInfo, AppState, BackHandler, Linking, PixelRatio, Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { ArrowLeftRight, ClipboardList, RefreshCw, ArrowLeft, X, ChevronRight, UsersRound, Gift, Heart, LayoutGrid, Menu, ReceiptText, Settings, ShoppingBag, SlidersHorizontal, Store, Tag, type LucideIcon } from "lucide-react-native";
import Animated, { FadeIn, FadeInLeft, FadeInRight, FadeInUp, FadeOut, FadeOutDown, FadeOutLeft, FadeOutRight, Keyframe, ReduceMotion } from "react-native-reanimated";
import { installBackHandlerBridge, useWebBack, webBack } from "./web/history";
import { webUnpin } from "./web/unpinLayer";
import { cleanDeepLink, gateRestored, launchRoute, navDirection, routeHref, type Layer, type ProductsView, type RestoreGates } from "./web/routes";
import { commitNow } from "./web/flush";
import Constants from "expo-constants";
import { CartFlightLayer, pulseCart } from "./storefront/CartFly";
import { GiftAskLayer, giftAsks } from "./storefront/GiftAsk";
import { useStableCallback } from "./stable";
import { TabPane } from "./TabPane";
import { cartFlight, useCartBeat } from "./storefront/cartFlight";
import { useOrderHoldsRefresh } from "./storefront/stockAvailability";
import { productViewKey } from "./storefront/viewMemory";
import type { CartOrigin, ProductViewMemory } from "./screens/Product";
import { FeedbackProvider } from "../design/Feedback";
import { SoundProvider } from "../sound/SoundProvider";
import { OrderStatusSounds } from "../sound/OrderStatusSounds";
import { useOverview } from "./overview";
import { useShippingOrders } from "./storefront/ShippingParts";
import { TaskAction } from "./storefront/TaskAction";
import { accountAttention } from "./storefront/homeAttention";
import { NotificationCenter } from "./storefront/NotificationCenter";
import type { NoticeTarget, NoticeViewMemory, TeamRoute } from "./storefront/noticePresentation";
import { NotificationBell, type NoticeOrigin } from "./storefront/NotificationBell";
import { Banner, Button, Txt } from "../design/kit";
import { font, radius, shadow, space, touch } from "../design/tokens";
import { WEB_COLUMN, columnSpan, columnWidth } from "../design/webColumn";
import { shellHeader } from "../design/webLayout";
import { useChrome, useChromeTop } from "../design/Chrome";
import { vault } from "./vault";
import { confirmOnDevice } from "./authProtection";
import type { Protection } from "./screens/Protection";
import { useSales } from "./sales";
import { CartButton, CartStateMark, needsFollowUp, thumbOf } from "./parts";
import { IconRuntime, bagHints, bagTarget, favoriteHints, flightTarget, restoreFavorite, staggerDelay, useIconStyle, useVisit } from "../design/icons";
import { initialLogout, logoutReducer } from "../design/icons/account-states";
import { LogoutIcon } from "../design/icons/LogoutIcon";
import { createAppearanceStore } from "../design/appearanceStore";
import { push as notifications } from "./push";
import { ticketNotice } from "./plus/unified/ticket";
import { useTicketJourney } from "./plus/unified/useTicketJourney";
import TicketRoom from "./plus/unified/TicketRoom";
import { relatedOf, type Catalog, type Item, type Order, type Product, type Profile } from "./model";
import { HomeScreen } from "./screens/Home";
import { OfferTime, useOfferClock } from "./storefront/useHomeRails";
import { HomeLimitedOffers } from "./storefront/HomeLimitedOffers";
import { CustomerPricing, type CustomerStart } from "./pricing/CustomerPricing";
import type { Origin as PricingOrigin } from "./pricing/Window";
import type { ReviewProposal } from "./storefront/guidedPricing";
import { ProductsBand, ProductsHome, type HomeScope } from "./screens/ProductsHome";
import { homeLayout, searchScope, type HomeBanner } from "./storefront/productsHome";
import { TeamAccessSettings } from "./storefront/TeamAccessSettings";
import { readTeamAccess, teamModes, type TeamAccess, type TeamShortcut } from "./storefront/teamAccess";
import { useTeamFlip, useTeamReturn, useTeamTap } from "./storefront/useTeamFlip";
import { AccountSettings } from "./screens/AccountSettingsEntry";
import { CustomersScreen, type CustomerListState } from "./screens/Customers";
import { ShowcaseEntry } from "./showcase/ShowcaseEntry";
import { ChatsEntry } from "./customerChats/ChatsEntry";
import { ChatsNote } from "./customerChats/ChatsNote";
import { useCustomerChats } from "./customerChats/useCustomerChats";
import type { ShowcasePlace } from "./showcase/ShowcaseScreen";
import { confirmCustomer, homePreferences, loadActivity, loadRepeatOrder, pendingPricing, readNotice, savedProfits, type SavedProfits } from "./account";
import { HomeCardSettings, type SavedCardsRead } from "./storefront/PersonalHomeCards";
import { useOrderTracking } from "./storefront/useOrderTracking";
import { tracking } from "./tracking";
import { defaultHomeLayout, type HomeLayout } from "./storefront/personalHome";
import { PersonalShop } from "./screens/PersonalShop";
import { OffersEntry, OffersScreen } from "./screens/PersonalOffers";
import { isProductOffer, type Offer } from "./balance";
import { personalOrders } from "./personalOrders";
import { personalCartAccess, personalShopOpen } from "./personalAccess";
import { TelecomEntry } from "./telecom/TelecomEntry";
import { sellerWorkspace } from "./supervisor/storefront";
import { WalletScreen } from "./screens/WalletRoute";
import { InvestRoot } from "./invest/InvestRoot";
import type { AdsEntry } from "./ads/AdsRoot";
import { AdsRootEntry } from "./ads/AdsRootEntry";
import { useAdsAvailability } from "./ads/Presentation";
import { adsMetaHandoff } from "./ads/metaHandoff";
import type { InvestRoute } from "./invest/routes";
import { primeInvest, useInvestOpen } from "./invest/session";
import { ProgrammeScreen, type ClubFocus } from "./screens/Programme";
import { MonthlyActivityRoute } from "./plus/monthly/MonthlyActivityRoute";
import { ActionPressScope } from "../design/ActionPressable";
import { repeatDraft, type Activity, type Followup, type Notice } from "./storefront/activity";
import { noticePlace } from "./plus/place";
import { PlusMark, plusMarkMetrics } from "./plus/PlusMark";
import type { PlusTarget } from "./plus/place";
import { portalSettings } from "./plus/portal/memory";
import { PortalHost, PortalInset, usePortalMemory, type PortalHostHandle } from "./plus/portal/PortalHost";
import type { PortalWord } from "./plus/portal/PlusPortal";
import { markEstimate } from "./plus/portal/flight";
import { PortalFlight, type FlightHandle, type FlightPlan } from "./plus/portal/PortalFlight";
import { SectionMotion } from "@naturecare/ui/src/ScreenTransition";
import { Landing, DEFAULT_SPOT, PORTAL_FRAME, boundsOf, plusWordHeight, plusWordWidth, portalFrame, portalInset, provideLayerBack, readCombos, RefreshStrip, restingPoint, ScreenTransition, SkeletonRegion, useToast, type PortalSurface, type Rect, type TransitionKind } from "@naturecare/ui";
import { EASE_OUT, useReducedMotionSetting } from "../design/motion";
import { EXPAND_FROM, expandStart, layerEntrance, layerExit, moveCommitsFirst, OVER_TAB_FROM, paneEntrance, paneUncovered } from "./layerMotion";
import { PricingApproval, PricingNotice } from "./screens/PricingApproval";
import type { PricingRequest } from "./storefront/fulfilment";
import { Appearance } from "./screens/Appearance";
import { isDark, schemes } from "../design/palettes";

import { type AppearanceOptions } from "../design/appearance";

import { defaultDisplay, sorts, type CatalogueDisplay, type Sort } from "./storefront/catalogue";
import { IconButton, rtlRow, Sheet } from "./storefront/controls";
import { BottomNav, tabLabels, type Tab } from "./storefront/BottomNav";
import type { HomeDestination } from "./storefront/homeCards";
import { UpdateNotice } from "./updates/Updates";
import { InstallEntry } from "./web/InstallInvite";
import { useOutbox } from "./outbox";
import { useBannerPress } from "./storefront/useBannerPress";
import { OfflineBanner } from "./storefront/OfflineBanner";
import { OutboxPanel, type OutboxActions } from "./storefront/OutboxPanel";
import { asksFirst, outboxCounts, type OutboxEntry } from "./storefront/outboxModel";
import { OrderChangesCard } from "./screens/OrderChanges";
import { StorefrontSettings } from "./storefront/StorefrontSettingsEntry";
import { densityWasChosen, readStorefrontOptions, type HomeMotion, type StorefrontOptions } from "./storefront/preferences";
import { cardOf, productIndex } from "./storefront/options";
import { expiredDiscount, priceRefreshMessage } from "./storefront/offers";
import { addCombo } from "./storefront/dealOffers";
import { idleParts, type WorkspaceParts, type WorkspaceReloadOptions } from "./workspaceLoad";
import { productLink, productLinkProvince } from "./productLink";
import { hiddenProducts } from "./storefront/availability";
import { WatchesSheet } from "./storefront/AvailabilityParts";
import { AvailabilityNotice } from "./storefront/AvailabilityNotice";
import { PriceCheckNotice } from "./storefront/PriceCheckNotice";
import { PRICES_WAIT_AFTER_RETURN } from "./storefront/priceCheck";
import { useLabelRetry, useLabelRefresh, loadAvailabilityCatalogue, requestAvailabilityRecheck, setAvailabilityPlace, useAvailabilityCatalogue } from "./storefront/availabilityService";
import { CartTemplate, OrderCardTemplate, ProductTemplate, RegionProblem } from "./storefront/LoadingTemplates";

// The layers over the tabs (web/routes.ts, which also writes them into the web address).
// Web: React Native's BackHandler joins the browser's Back (web/history.ts), so the notification centre, the investment
// section, the pickup composer, registration and the ads section close with Back, the Android gesture and the iOS swipe.
// Web: React Native's BackHandler listeners and the kit's own layers (the place picker, the celebration, a tooltip) join
// the browser's Back, before anything renders.
if (Platform.OS === "web") { installBackHandlerBridge(BackHandler); provideLayerBack(useWebBack); }
/** How the screen changed, for the entrances and exits (development plan §8): deeper (forward), back, a tab, a swap.
 *  `system`: the browser already animated it (the iOS edge swipe), so the app does not animate it again. `origin`: where
 *  she tapped, for «توسّع» (in the content's area, 0–1). */
type Move = "forward" | "back" | "replace" | "tab" | "none";
type NavMotion = { dir: Move; system: boolean; origin?: { fx: number; fy: number } };
type Prefs = { densityChosen?: boolean; teamAccess?: TeamAccess; favorites: string[]; hideAmounts: boolean; catalogue?: CatalogueDisplay; storefront: StorefrontOptions };
export type TeamControls = {
  teamVisit?:number;
  tabMode?: "compact" | "original" | "curve";
  navSwipe?: boolean;
  returnHome?: () => void;
  openChallenges?: () => void;
  orderDensity?: "compact" | "detailed";
  walletLinks?: { pickups:()=>void; shop?:()=>void; invest?:()=>void };
  destination?: TeamRoute;
  shortcut?: TeamShortcut;
  flip?: boolean;
  close: () => void; newOrder: () => void; openRewards: () => void; onInvalid: () => void; logout: () => void;
  hidden: boolean; setHidden: (value: boolean) => void;
  /** The products as her shop reads them: her team's showcases draw with it (the catalogue is the same for the team). */
  catalog?: Catalog;
};
type ShellProps = {
  /** Injected only by the active supervisor app. Never fork the seller's layer stack. */
  teamSpace?: { pending: number; render: (controls: TeamControls) => React.ReactNode };
  owner: string; profile: Profile; catalog: Catalog; orders: Order[]; reload: (options?: WorkspaceReloadOptions) => Promise<void>; logout: () => Promise<void>; cachedAt?: number; unconfirmedAt?: number; resumedAt?: number; parts?: WorkspaceParts; protection: Protection; initialAppearance?: AppearanceOptions; onAppearance?: (value: AppearanceOptions) => void;
  /** Where the app opens instead of «الرئيسية» (read once): «حسابي › الأمان» after Google came back from linking. */
  landing?: "settings" };

/** `only`: a notification's sync, which moves her orders, the notices and `lanes` only (syncLaneMove). */
type LightSync = { light: true; catalogue?: boolean; lanes?: readonly Lane[]; background?: boolean; order?: string; only?: boolean };
const CustomerWindow = React.lazy(() => import("./pricing/CustomerWindow"));
const DayCard = React.lazy(() => import("./natureAi/DayCard"));
const SalesAssistant = React.lazy(() => import("./natureAi/SalesAssistant"));
/** The app is in the background (or, on iOS, not active): the sync cycles hold their timers. */
const appHidden = () => AppState.currentState === "background" || AppState.currentState === "inactive";

export function Shell(props: ShellProps) {
  // Her appearance for this account (Shell is keyed by the account): a preview while the sheet is open, else what is saved.
  const [store] = useState(() => createAppearanceStore(vault, props.owner, props.initialAppearance));
  useEffect(() => { void store.load().catch(() => {}); }, [store]);
  const { saved: appearance, shown: active } = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  async function save(value: AppearanceOptions) {
    await store.save(value);
    props.onAppearance?.(value);
  }
  const chrome = useChrome();
  useEffect(() => {
    chrome(schemes[active.theme].palette.ivory, isDark(active.theme), active);
    return () => chrome(schemes.nature.palette.ivory, false);
  }, [active, chrome]);
  return <ThemeProvider value={active}><IconRuntime owner={props.owner}>
    <Workspace {...props} appearance={appearance} previewAppearance={store.preview} saveAppearance={save} />
  </IconRuntime></ThemeProvider>;
}

const CollectionGuide = React.lazy(() => import("./collection/CollectionGuide").then(m=>({default:m.CollectionGuide})));
const CollectionTools = React.lazy(() => import("./collection/CollectionTools").then(m => ({ default: m.CollectionTools })));

function Workspace({ owner, profile, teamSpace, catalog, orders, reload, logout, cachedAt, unconfirmedAt, resumedAt, parts = idleParts, protection, landing, appearance, previewAppearance, saveAppearance }: ShellProps & {
  appearance: AppearanceOptions; previewAppearance: (value?: AppearanceOptions) => void; saveAppearance: (value: AppearanceOptions) => Promise<void>;
}) {
  const color = usePalette();
  const styles = useStyles();
  const { width: viewportWidth, height: viewportHeight, fontScale } = useWindowDimensions();
  // The smallest phones (320 px) and a zoomed page (Safari's aA, Android's text size narrow the web's viewport).
  // The phones keep their header at every width (design/webLayout.ts).
  const header = shellHeader(viewportWidth, Platform.OS);
  const narrowHeader = header.narrow;
  const tinyHeader = header.tiny;
  const jasmine = useJasmine();
  const supervisorSale = supervisorApp || !!teamSpace;
  const sales = useSales(owner, supervisorSale, catalog);
  // Her customers' messages (customerChats): one channel while the app is open, for the badge, the list and a conversation.
  const chats = useCustomerChats(owner, true);
  const [teamRequested, setTeamRequested] = useState<boolean | TeamRoute | TeamShortcut>(false);
  const [teamVisit,setTeamVisit] = useState(0);
  const inTeam = !!teamSpace && !!teamRequested;
  const openingTeam = useRef(false);
  // Only her own Back out of the team space (controls.close) plays the shop's return from the right (plan 032). A close
  // on the way to something else (a new order, the wallet, rewards) leaves the motion to what opens.
  const teamBack = useRef(false);
  useEffect(()=>teamFlight.listen(),[]);
  const closeTeam = useCallback((options?: { back?: boolean }) => {
    teamFlight.back(options?.back===true);
    teamBack.current = options?.back === true;
    setTeamRequested(false);
    void reload({ keepSnapshot: true, background: true, light: true }).catch(() => {});
  }, [reload]);
  const closeTeamBack = useCallback(() => closeTeam({ back: true }), [closeTeam]);
  if (!teamSpace && teamRequested) setTeamRequested(false);
  async function enterTeam(destination?: TeamRoute | TeamShortcut) {
    if (!teamSpace || openingTeam.current || inTeam || busy || plusFlightNow.current) return false;
    openingTeam.current = true;
    try {
      if (protection.locks.wallet && !await confirmOnDevice("فتح إدارة الفريق وأرباحه")) return false;
      if (!mounted.current || AppState.currentState === "background") return false;
      setTeamRequested(destination ?? true);
      return true;
    } catch {
      setError("تعذّر التحقق من حماية الجهاز. أعيدي المحاولة.");
      return false;
    } finally { openingTeam.current = false; }
  }
  // Product availability (server 20261213100000): the labels are read with every catalogue load and cached with it; the
  // products the console hides («يُخفى») leave the lists (the cart and an open product still know them).
  const availability = useAvailabilityCatalogue();
  // «تنبيهات التوفّر», opened from the notification centre.
  const [watchesOpen, setWatchesOpen] = useState(false);
  const shownCatalog = useMemo(() => {
    const hidden = hiddenProducts(availability ?? null);
    return hidden.size ? { ...catalog, products: catalog.products.filter((p) => !hidden.has(p.id)) } : catalog;
  }, [catalog, availability]);
  const provincesNow = useRef(catalog.provinces);
  provincesNow.current = catalog.provinces;
  /** A product notice or push: open the product and re-check it at the governorate it was about. */
  const openProductAt = useCallback((id: string, province?: string | null) => {
    const named = province ? provincesNow.current.find((p) => p.id === province) : undefined;
    if (province && named) setAvailabilityPlace({ province_id: province, province_name: named.name });
    requestAvailabilityRecheck();
    return id;
  }, []);
  // Web: the screen named in the address (a reload, an iOS tab the browser discarded, a shared window). The money screens
  // are not restored while the wallet lock is on, so a reload never skips the device check (web/routes.ts).
  // After Google came back from linking (`landing`), «حسابي › الأمان» wins over the address.
  const [restored] = useState(() => (landing === "settings" ? { tab: "account" as Tab, productsView: "home" as ProductsView, layers: [{ k: "settings", view: "security" }] as Layer[] }
    : Platform.OS === "web" && typeof location !== "undefined" ? launchRoute(location.search, { walletLocked: protection.locks.wallet }) : null));
  const transitions = useRef<TransitionHost | null>(null);
  const animateSection = useCallback((view: unknown, kind: TransitionKind, ms: number) => {
    transitions.current?.inner(view, kind, ms);
  }, []);
  useLayoutEffect(() => {
    if (!web || typeof document === "undefined" || !Element.prototype.animate) return;
    const host=mountTransitions();
    transitions.current=host;
    return () => { transitions.current=null;host?.destroy(); };
  }, [owner]);
  const [tab, setTab] = useState<Tab>(restored?.tab ?? "home");
  const [layers, setLayersState] = useState<Layer[]>(restored?.layers ?? []);
  useEffect(()=>diagnosticContext("screen_"+(layers.at(-1)?.k||tab),"navigation"),[layers,tab]);
  const [category, setCategory] = useState("");
  // «المنتجات»: its entry, the category directory, or a browsable list of all products or active offers.
  const [productsView, setProductsViewState] = useState<ProductsView>(restored?.productsView ?? "home");
  // ---- Screen motion: every change of screen says which way it went ----
  const [motion, setMotion] = useState<NavMotion>({ dir: "none", system: false });
  const motionNow = useRef(motion);
  const productGuard = useRef<null | ((go: () => void) => boolean)>(null);
  const quickGuard = useRef<null | ((go: () => void) => boolean)>(null);
  const layersNow = useRef(layers);
  // Only setLayers writes this intent. An urgent render may precede a deferred detail.
  const productsViewNow = useRef(productsView);
  productsViewNow.current = productsView;
  const lastTap = useRef<{ x: number; y: number; at: number } | null>(null);
  const contentView = useRef<React.ComponentRef<typeof View>>(null);
  const contentBox = useRef<{ x: number; y: number; width: number; height: number } | null>(null);
  // The phone's way of committing a move before the stack (React Native has no flushSync): the new stack is held for one
  // layout effect, so the leaving screen first re-renders with the new move's exit, then leaves; both commits land before
  // anything is drawn.
  const holdStack = useRef(false);
  const [heldLayers, setHeldLayers] = useState<Layer[] | null>(null);
  // A move with no stack change after it (the products' own views) holds nothing: cleared after every commit.
  useLayoutEffect(() => { holdStack.current = false; });
  useLayoutEffect(() => {
    if (!heldLayers) return;
    // The second commit of a held move, on purpose: the leaving screen has just rendered with the new exit.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLayersState(heldLayers);
    setHeldLayers(null);
  }, [heldLayers]);
  /** Records how the screen is about to change. When a screen is on top and the move differs from the last one
   *  (moveCommitsFirst), the move is committed before the stack, so the leaving screen exits the way she is going
   *  (Reanimated reads `exiting` from its last props): at once in the browser, through the held stack on the phone. */
  const moveAs = useCallback((dir: Move) => {
    const system = dir === "back" && !!webBack()?.lastBack()?.visual;
    const tap = lastTap.current, box = contentBox.current;
    const origin = dir === "forward" && tap && box && Date.now() - tap.at < 1200 && box.width > 0 && box.height > 0
      ? { fx: clamp01((tap.x - box.x) / box.width), fy: clamp01((tap.y - box.y) / box.height) } : undefined;
    const previous = motionNow.current;
    const next: NavMotion = { dir, system, origin };
    motionNow.current = next;
    if (previous.dir === next.dir && previous.system === next.system && previous.origin?.fx === origin?.fx && previous.origin?.fy === origin?.fy) return;
    const first = moveCommitsFirst(previous, next, layersNow.current.length);
    if (first && Platform.OS === "web" && !transitions.current) commitNow(() => setMotion(next));
    else setMotion(next);
    if (first && Platform.OS !== "web") holdStack.current = true;
  }, []);
  /** The layer stack's setter: the move's direction comes from the stack itself (deeper, shallower, swapped) unless the
   *  caller names it (a tab chosen). */
  const setLayers = useCallback((update: Layer[] | ((current: Layer[]) => Layer[]), as?: Move) => {
    const before = layersNow.current;
    const after = typeof update === "function" ? update(before) : update;
    if (after === before || (!after.length && !before.length)) return;
    const commit = () => {
      const opening = after.length > before.length;
      const dir = as ?? navDirection(before, after);
      const apply = () => {
        if (dir !== "none") moveAs(dir);
        layersNow.current = after;
        if (holdStack.current) setHeldLayers(after);
        else setLayersState(after);
      };
      // Start the tactile response on the existing card. Only rendering of the
      // heavy detail is interruptible. Intent, edits and commands stay synchronous.
      if (transitions.current && opening) {
        transitions.current.anticipate();
        const kind = after.at(-1)?.k;
        if (kind === "order" || kind === "product") return React.startTransition(apply);
      }
      apply();
    };
    if (before[before.length-1]?.k === "product" && productGuard.current?.(commit)) return;
    commit();
  }, [moveAs]);
  const setProductsView = useCallback((next: ProductsView) => {
    if (productsViewNow.current === next) return;
    moveAs(next === "home" ? "back" : "forward");
    productsViewNow.current = next;
    setProductsViewState(next);
  }, [moveAs]);
  const [homeQuery, setHomeQuery] = useState("");
  const [monthlyCategory, setMonthlyCategory] = useState("");
  const [catalogStart, setCatalogStart] = useState<{ collection?: string; query?: string; favorites?: boolean; sort?: Sort }>({});
  const [optionsOpen, setOptionsOpen] = useState(false);
  const optionsClose = useRef<(() => void) | null>(null);
  const optionChoice = useRef<(() => void) | null>(null);
  const searchInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  // The entry's cards report their pictures; an add made from one flies from it once the sheet has closed.
  const [cardFrames] = useState(() => new Map<string, React.ComponentRef<typeof View>>());
  const frameCard = useCallback((id: string, node: React.ComponentRef<typeof View> | null) => { if (node) cardFrames.set(id, node); else if (cardFrames.get(id)) cardFrames.delete(id); }, [cardFrames]);
  const quickClose = useRef<(() => void) | null>(null);
  const quickFrom = useRef<"home" | "catalog">("catalog");
  // Keep the pressed picture for this sheet: saving re-renders cards in every mounted tab, including hidden ones.
  const quickCardFrame = useRef<React.ComponentRef<typeof View> | null>(null);
  const homeAdd = useRef<{ id: string; qty: number; name: string } | null>(null);
  const [catalogueVisit, setCatalogueVisit] = useState(0);
  const [emptyCartHint, setEmptyCartHint] = useState(false);
  const [guide,setGuide]=useState<"guide"|"tour">();
  const [collectionTool, setCollectionTool] = useState<CollectionTool>();
  const [toolsVisited,setToolsVisited] = useState(false);
  const expanded = useRef<{cardId:string;optionId:string;qty:number}|null>(null);
  const [initialPaid,setInitialPaid] = useState<number>();
  const [homeFilter, setHomeFilter] = useState(false);
  const collectionColor = useCollectionPalette();
  const [quick, setQuick] = useState<Product | null>(null);
  const rootView = useRef<React.ComponentRef<typeof View>>(null);
  const cartTarget = useRef<React.ComponentRef<typeof View>>(null);
  // The cart's flight and its pulse are not Shell state (cartFlight): starting one or landing it re-renders only the
  // flight layer, the brand bar's cart and the Plus mark, never the whole app.
  function animateCart(origin?: CartOrigin) {
    if (!origin || !cartTarget.current || !rootView.current) return;
    bagHints.emit({ type: "flight", at: Date.now() });
    // «متحرّك وتفاعلي»: the bag's own drawing is the target, so the thumbnail lands inside the bag, not between it and
    // «السلة». Classic keeps the button as its target, exactly as before (flightTarget).
    const drawing = bagTarget.get();
    (drawing ?? cartTarget.current).measureInWindow((x, y, width, height) => {
      rootView.current?.measureInWindow((left, top) => {
        if (!mounted.current) return;
        cartFlight.start({ origin: { ...origin, x: origin.x - left, y: origin.y - top },
          ...flightTarget({ x, y, width, height }, { left, top }, origin.size, drawing ? "drawing" : "button") });
      });
    });
  }
  const [added, setAdded] = useState("");
  const profitRevision = useRef(0);
  const [profits, setProfits] = useState<SavedProfits>({});
  const [pricingRequests, setPricingRequests] = useState<PricingRequest[]>([]);
  const [pricing, setPricing] = useState<PricingRequest>();
  const [noticeOrigin, setNoticeOrigin] = useState<NoticeOrigin>();
  // Kept in a ref: the inbox writes where she is reading as she scrolls, and nothing else redraws for it.
  const noticeMemory = useRef<NoticeViewMemory>({ filter: "all" });
  const [activity, setActivity] = useState<Activity>();
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState("");
  // Kept in a ref like the inbox's: the customers list writes its search and offset as she scrolls, and only the next
  // visit to the list reads them (to come back to the same customers at the same place).
  const customerList = useRef<CustomerListState>({ query: "", offset: 0 });
  // The same for each product page she opened: it writes its offset as she scrolls (and its «عرض المزيد» state), and only
  // the next visit to that product reads it. As state, every scroll event set a new record and re-rendered the whole
  // shell about ten times a second while she read a product page (viewMemory.ts).
  const productViews = useRef<Record<string, ProductViewMemory>>({});
  const [repeat, setRepeat] = useState<Order>();
  const [repeatNotes, setRepeatNotes] = useState<string[]>([]);
  // Her panels as the server keeps them. Until they are read (`personalRead`), the home shows the default ones, but
  // «تخصيص بطاقات الرئيسية» does not offer them as hers: saving from there replaces what she has saved.
  const [personal, setPersonal] = useState(defaultHomeLayout);
  const [personalRead, setPersonalRead] = useState<SavedCardsRead>("loading");
  const personalRevision = useRef(0);
  const personalReadAt = useRef(0);
  // A changed account revision is checked on the existing profile sync. An older server still rechecks on return.
  const personalKey = JSON.stringify([owner, profile.role, profile.refs?.home ?? resumedAt]);
  const checkedPersonal = useRef<string | undefined>(undefined);
  const [personalOpen, setPersonalOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [storefrontOpen, setStorefrontOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  // Her sign-out as the sheet runs it, for the animated door: it completes only after a confirmed sign-out succeeded.
  const [leaving, dispatchLeaving] = useReducer(logoutReducer, initialLogout);
  const animatedIcons = useIconStyle() === "animated";
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>({ favorites: [], hideAmounts: false, storefront: readStorefrontOptions() });
  // The account's saved preferences have been read from this phone (or found absent): the rewards store waits for it, so
  // a saved «قائمة» never flashes the default cards first.
  const density = prefs.densityChosen ? prefs.storefront.orderDensity : jasmine ? "detailed" : "compact";
  const [prefsRead, setPrefsRead] = useState<string>();
  useLayoutEffect(() => {
    prioritize(catalog.products, prefs.favorites, sales.cart);
  }, [catalog.products, prefs.favorites, sales.cart]);
  useLayoutEffect(() => resetPriority, []);
  useEffect(watchSpace, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmationId, setConfirmationId] = useState<string>();
  const [confirmationWallet, setConfirmationWallet] = useState(false);
  const [queuedId, setQueuedId] = useState<string>();
  const [checking, setChecking] = useState(false);
  const toast = useToast();
  // NatureCare Plus's floating portal (plus/portal): its memory on this phone, the area it floats in (the content between
  // the top bar and the navigation bar, in the root's coordinates), and the flight into Plus and back.
  const portal = usePortalMemory(owner);
  const portalHost = useRef<PortalHostHandle>(null);
  // The content's area under the top bar (the root's coordinates), and the heights of the usual top bar and of the products
  // entry's brand bar that replaces it.
  const [contentArea, setContentArea] = useState<{ width: number; height: number; y: number } | null>(null);
  const offerRailBottom = useRef<number | null>(null);
  const homeOffset = useRef(0);
  const [offerFooter, setOfferFooter] = useState<number | null>(null);
  const updateOfferFooter = useStableCallback(() => {
    if (web && jasmine) return;
    const bottom = offerRailBottom.current == null ? null : offerRailBottom.current - homeOffset.current;
    setOfferFooter(bottom == null || bottom <= 0 || bottom - OFFER_ACTION_BAND >= (contentArea?.height ?? 0)
      ? null : Math.ceil(bottom / space.sm) * space.sm);
  });
  const reportOfferBottom = useCallback((bottom: number | null) => { offerRailBottom.current = bottom; updateOfferFooter(); }, [updateOfferFooter]);
  useEffect(() => { updateOfferFooter(); }, [contentArea?.height, updateOfferFooter,jasmine]);
  const [topBars, setTopBars] = useState({ header: 0, band: 0 });
  // The product page's name has scrolled under the header: the header shows it in place of «تفاصيل المنتج».
  const [productNamed, setProductNamed] = useState(false);
  const [plusFlight, setPlusFlightState] = useState<FlightPlan>();
  const plusFlightRef = useRef<FlightHandle>(null);
  const plusFlightNow = useRef<{ plan: FlightPlan; covered: boolean; focus?: ClubFocus } | null>(null);
  const setPlusFlight = useCallback((plan?: FlightPlan, focus?: ClubFocus) => {
    plusFlightNow.current = plan ? { plan, covered: false, focus } : null;
    setPlusFlightState(plan);
  }, []);
  const motionReduced = useReducedMotionSetting();
  // Web: the header's title crossfades with the screen it names, instead of swapping to the next screen's name while the
  // leaving screen is still drawn.
  // Each part of the screen re-reads with its own lane (workspaceSync.ts), instead of one `updatedAt` that re-read every
  // panel with each 30 s reload. No lane has a timer of its own (owner, 19 December 2026): every sync (an event or the
  // 15-minute safety cycle) moves every lane, the orders' side reads also follow a change in her orders, and a notification
  // about the wallet or Plus moves its lane. `syncedNow`: the last successful sync, as shown.
  const [lanes, setLanes] = useState(() => initialLanes(Date.now()));
  const [syncedNow, setSyncedNow] = useState(() => Date.now());
  const touchLanes = useCallback(() => setLanes((current) => lanesAfterSync(current, { kind: "full" }, Date.now())), []);
  const [seenOrders, setSeenOrders] = useState(orders);
  // Her orders changed (a light sync keeps the same array when nothing did): the orders' side reads follow. Their first
  // arrival is not a change: those reads already ran when the shell opened, and they do not depend on the list.
  if (seenOrders !== orders) { if (seenOrders.length) setLanes((current) => ordersLaneChanged(current, Date.now())); setSeenOrders(orders); }
  const overview = useOverview(lanes.walletAt, lanes.clubAt);
  const shippingOrders = useShippingOrders(lanes.ordersAt);
  // Held orders follow the orders' refresh here, so an open order's details show its hold while the list is hidden.
  useOrderHoldsRefresh(lanes.ordersAt);
  const extraAttention = accountAttention(overview.wallet, overview.programme);
  const [stale, setStale] = useState(false);
  // NetInfo (or the browser) said the connection is down: the outbox does not try until it comes back.
  const [netDown, setNetDown] = useState(false);
  // The return's light sync landed (App.tsx runs it after 60 s away, or when the last sync is a cycle old): a return is an
  // event for every panel too (owner, 19 December 2026), so every lane and the time of the last sync move with it, and the
  // availability labels read once their lifetime passed. Followed while rendering, as `seenOrders` above.
  const [seenResume, setSeenResume] = useState(resumedAt);
  if (resumedAt !== undefined && resumedAt !== seenResume) { setSeenResume(resumedAt);
    setStale(false);
    setSyncedNow(resumedAt);
    setLanes((current) => lanesAfterSync(current, { kind: "light" }, resumedAt));
  }
  const liveOrders = useOrderTracking(owner, orders, lanes.ordersAt, !!cachedAt || stale);
  // «طلب لنفسي» appears only while the administration enables it (or a held purchase still needs follow-up).
  const [personalShop, setPersonalShop] = useState(false);
  // A marketer pays from her balance inside the normal checkout; the separate shop stays for the leadership roles.
  const [personalMarketer, setPersonalMarketer] = useState(false);
  // «عروض التسوق من الرصيد»: shown to every account that can buy from its balance, while the administration has it on.
  const [personalOffers, setPersonalOffers] = useState<Offer[]>([]);
  // The pickup composer takes the whole screen; the bottom navigation steps aside while it is open.
  const [walletComposing, setWalletComposing] = useState(false);
  const walletBack = useRef<(() => void) | null>(null);
  const registerWalletBack = useCallback((close: (() => void) | null) => { walletBack.current = close; }, []);
  // The investment section answers Back first (a step inside a flow, a screen of its own stack); false means it is at
  // its root and the layer itself closes.
  const investBack = useRef<(() => boolean) | null>(null);
  const registerInvestBack = useCallback((handler: (() => boolean) | null) => { investBack.current = handler; }, []);
  const telecomBack = useRef<(() => boolean) | null>(null);
  const registerTelecomBack = useCallback((handler: (() => boolean) | null) => { telecomBack.current = handler; }, []);
  const telecomChanged = touchLanes;
  const adsBack = useRef<(() => boolean) | null>(null);
  const registerAdsBack = useCallback((handler: (() => boolean) | null) => { adsBack.current = handler; }, []);
  const showcaseBack = useRef<(() => boolean) | null>(null);
  // A price opens a product's page in her store's place; coming back, the store is where she left it.
  const showcasePlace = useRef<ShowcasePlace | undefined>(undefined);
  const keepShowcasePlace = useCallback((place: ShowcasePlace) => { showcasePlace.current = place; }, []);
  useEffect(() => { if (!layers.some((layer) => layer.k === "showcase")) showcasePlace.current = undefined; }, [layers]);
  const registerShowcaseBack = useCallback((handler: (() => boolean) | null) => { showcaseBack.current = handler; }, []);
  const chatsBack = useRef<(() => boolean) | null>(null);
  const [talking, setTalking] = useState(false);
  const registerChatsBack = useCallback((handler: (() => boolean) | null) => { chatsBack.current = handler; }, []);
  const exitInvest = useCallback(() => setLayers((current) => (current[current.length - 1]?.k === "invest" ? current.slice(0, -1) : current)), [setLayers]);
  // What this phone remembers of the section for this account (was it open, are its amounts hidden) is read at sign-in,
  // so the «استثماري» tab knows at its first frame whether to draw the introduction or the hub.
  const teamInvestOpen = useInvestOpen(owner);
  useEffect(() => { void primeInvest(owner); }, [owner]);
  // Web: a restored personal shop or «العروض» waits for this account's context, then stays only if the app itself offers
  // that entry (web/routes.ts gateRestored); anything opened above a dropped screen goes with it.
  const restoreGate = useRef(restored && gateRestored(restored.layers, { personalShop: false, personalMarketer: false, offers: false }) !== restored.layers ? restored.layers : null);
  const settleRestore = useCallback((gates: RestoreGates) => {
    const from = restoreGate.current;
    restoreGate.current = null;
    if (!from) return;
    const kept = gateRestored(from, gates);
    if (kept === from) return;
    const dropped = new Set<Layer>(from.slice(kept.length));
    setLayers((current) => { const cut = current.findIndex((layer) => dropped.has(layer)); return cut < 0 ? current : current.slice(0, cut); });
  }, [setLayers]);
  useEffect(() => {
    let current = true;
    void personalOrders.access(supervisorSale).then((context) => {
      if (!current) return;
      const offers = context?.enabled === true ? context.offers ?? [] : [];
      setPersonalShop(personalShopOpen(context)); setPersonalMarketer(personalCartAccess(context, supervisorSale)); setPersonalOffers(offers);
      settleRestore({ personalShop: personalShopOpen(context), personalMarketer: personalCartAccess(context, supervisorSale), offers: offers.length > 0 });
    }).catch((problem: { connection?: boolean }) => {
      if (current && !problem?.connection) { setPersonalShop(false); setPersonalOffers([]); settleRestore({ personalShop: false, personalMarketer: false, offers: false }); }
    });
    return () => { current = false; };
  }, [owner, lanes.walletAt, settleRestore, supervisorSale]);
  useEffect(() => { void tracking.restore().catch(() => {}); }, [owner]);
  useEffect(() => {
    tracking.configure(prefs.storefront.liveTracking, prefs.storefront.trackingProfit && !prefs.hideAmounts && !protection.locks.wallet && !protection.locks.app, prefs.storefront.trackingNotes && !protection.locks.app, appearance, motionReduced);
  }, [prefs.storefront.liveTracking, prefs.storefront.trackingProfit, prefs.storefront.trackingNotes, prefs.hideAmounts, protection.locks.wallet, protection.locks.app, appearance, motionReduced]);
  const locked = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const preferenceWrites = useRef(Promise.resolve());
  const hintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const prefKey = "prefs." + owner;
  const lastLayer = layers[layers.length - 1];
  const notificationVisible = lastLayer?.k === "activity";
  const top = notificationVisible ? layers[layers.length - 2] : lastLayer;
  // The screen on top at the last commit: opened over a tab, nothing plays an exit (the tab simply hides), so the new
  // screen's entrance does not wait for one (no blank content area between the two, QA 8 December 2026).
  const topBefore = useRef(top);
  useEffect(() => { topBefore.current = top; }, [top]);
  // «المنتجات»: its entry is on screen (the brand bar replaces the header).
  const homeShown = !top && tab === "products" && productsView === "home";
  const desktop = homeShown && web && viewportWidth >= 990 ? catalogueDesktop(viewportWidth) : undefined;
  useEffect(() => {
    if (homeShown) prepareProduct();
  }, [homeShown]);
  // The flower's area. Under the entry's taller brand bar it keeps the frame it has under the usual top bar, so her place
  // stays where it is on screen from tab to tab, and it rests clear of the bar's extra height (portalFrame).
  // A wide browser window: the screens read in the centred column (design/webColumn), so the flower's area and a
  // screen's entrance take the column's width, and the area's coordinates sit `columnLeft` from the window's edge.
  const columnArea = useMemo(() => (contentArea ? { ...contentArea, width: columnWidth(contentArea.width, Platform.OS) } : null), [contentArea]);
  const columnLeft = contentArea ? columnSpan(contentArea.width, Platform.OS).left : 0;
  const portalFramed = useMemo(() => (columnArea ? portalFrame(columnArea, homeShown && topBars.header > 0 ? topBars.band - topBars.header : 0) : null),
    [columnArea, homeShown, topBars.header, topBars.band]);
  const dockPage = jasmine ? inTeam ? "team" : tab !== "products" && (!top || top.k === "programme") ? tab : undefined : undefined;
  const portalPrefsAccess = useMemo(() => portalSettings(portal.memory, portal.update, dockPage),
    [portal.memory, portal.update, dockPage]);
  const anchors = useJasmineAnchors(dockPage,contentView);
  const trackHomeScroll = useCallback((offset: number) => {
    homeOffset.current = offset;
    anchors.scroll(offset);
    updateOfferFooter();
  }, [anchors,updateOfferFooter]);
  const portalArea = useMemo(() => {
    const box = portalFramed?.area;
    return box && dockPage ? {...box,y:0,height:box.y+box.height} : box ?? null;
  },[portalFramed,dockPage]);
  const portalReserved = useMemo(() => {
    if (!portalFramed || tab !== "home" || top || offerFooter == null || (web && jasmine)) return portalFramed?.reserved;
    return [...portalFramed.reserved, { x: 0, y: offerFooter - OFFER_ACTION_BAND,
      width: portalFramed.area.width, height: OFFER_ACTION_BAND }];
  }, [portalFramed, tab, top, offerFooter,jasmine]);
  // The list remains interactive while React prepares an interruptible detail.
  // Remember only committed depth, so an urgent render cannot unlock it early.
  const committedDepth = useRef(layers.length);
  useLayoutEffect(() => { committedDepth.current = layers.length; }, [layers]);
  const push = useCallback((l: Layer) => setLayers((ls) => {
    const top = ls[ls.length - 1];
    if (transitions.current && ls.length > committedDepth.current &&
        (l.k === "order" || l.k === "product") && top?.k === l.k) return ls;
    return JSON.stringify(top) === JSON.stringify(l) ? ls : [...ls, l];
  }), [setLayers]);
  // A link to one product (productLink.ts) opens its page over the home tab: the link she launched the app with, and any
  // opened while it runs. Before the catalogue has arrived the page shows its template (ProductTemplate), then the product.
  useEffect(() => {
    let current = true;
    const follow = (url: string | null | undefined) => { const id = productLink(url); if (current && id) { openProductAt(id, productLinkProvince(url)); setLayers([{ k: "product", id }]); } };
    void Linking.getInitialURL().then(follow).catch(() => {});
    const subscription = Linking.addEventListener("url", (event) => follow(event.url));
    return () => { current = false; subscription.remove(); };
  }, [setLayers, openProductAt]);
  // Statement and pickups are peers inside one wallet. Replacing the peer view
  // retains its loaded balance, filters and scroll context without growing Back.
  const walletView = useCallback((view: "statement" | "pickups") => setLayers((current) => {
    const last = current[current.length - 1];
    return last?.k !== "wallet" || last.view === view ? current : [...current.slice(0, -1), { ...last, view }];
  }), [setLayers]);
  // Plus opened from the portal closes back into it: the surface fades in over Plus, Plus is removed under it, and it
  // shrinks to the mark's kept place while the logo flies home from the header (from wherever it is, when Back comes
  // during the way in). Reduced motion: a plain fade. True when the flight took over the closing.
  const closeIntoPortal = useCallback(() => {
    const last = layers[layers.length - 1];
    if (last?.k !== "programme" || last.via !== "portal" || layers.length !== 1 || motionReduced || !portalArea) return false;
    const rest = portalHost.current?.restRect();
    if (!rest) return false;
    const mark = plusMarkPlace?.width === viewportWidth ? plusMarkPlace : plusMarkEstimate(viewportWidth);
    const flying = plusFlightNow.current?.plan.dir === "open" ? plusFlightRef.current?.current() : undefined;
    const logoTo = { ...rest, x: rest.x + columnLeft, y: rest.y + portalArea.y };
    const veil = { x: columnLeft, y: 0, width: portalArea.width, height: portalArea.y + portalArea.height };
    setPlusFlight({ id: Date.now(), dir: "close", logoFrom: flying ?? mark.logo, logoTo, wordFrom: mark.word, wordTo: wordAbove(logoTo), veilFrom: veil, veilTo: logoTo });
    return true;
  }, [layers, motionReduced, portalArea, columnLeft, viewportWidth, setPlusFlight]);
  const pop = useCallback(() => {
    if (walletBack.current && layers[layers.length - 1]?.k === "wallet") { walletBack.current(); return; }
    if (layers[layers.length - 1]?.k === "invest" && investBack.current?.()) return;
    if (layers[layers.length - 1]?.k === "ads" && adsBack.current?.()) return;
    if (layers[layers.length - 1]?.k === "telecom" && telecomBack.current?.()) return;
    if (layers[layers.length - 1]?.k === "showcase" && showcaseBack.current?.()) return;
    if (layers[layers.length - 1]?.k === "chats" && chatsBack.current?.()) return;
    // Closing into the portal: Plus stays until the surface covers it (plusCovered removes it).
    const closing = closeIntoPortal();
    if (layers[layers.length - 1]?.k === "wallet") touchLanes();
    if (confirmationId || queuedId) { setConfirmationId(undefined); setQueuedId(undefined); setLayers([]); setTab("orders"); }
    else if (!closing) setLayers((ls) => ls.slice(0, -1));
  }, [confirmationId, queuedId, layers, closeIntoPortal, setLayers, touchLanes]);
  const go = (t: Tab) => {
    if (productGuard.current?.(() => go(t))) return;
    // «المنتجات» chosen again while on it: back to its entry.
    if (t === "products" && tab === "products" && !layers.length) setProductsView("home");
    else if (t !== tab || layers.length) moveAs("tab");
    if (layers.some((layer) => layer.k === "wallet")) touchLanes();
    setConfirmationId(undefined); setQueuedId(undefined); setTab(t); setLayers([], "tab"); setError(""); setEmptyCartHint(false);
    // A tab chosen during a flight ends it: the portal is back at once and nothing opens behind her.
    if (plusFlightNow.current) setPlusFlight(undefined);
  };
  // A category from anywhere (home cards, a promotion, the cart): the catalogue's entry with that category chosen.
  const browse = (id: string) => { setCategory(id); setHomeQuery(""); setProductsView("home"); go("products"); };
  /** «تصفّحي المنتجات» and «إضافة منتج آخر» from the cart: back to where she was browsing (the products tab keeps its
   *  view, its category and its search while she is away), or the products tab's entry when she never browsed. */
  const resumeBrowse = () => go("products");
  /** «عرض الكل», the banner's collection, the search in every product, the options: the full list, opened where asked. */
  const openAll = (scope: HomeScope & { favorites?: boolean }) => {
    setCategory(scope.category);
    setCatalogStart({ collection: scope.collection, query: scope.query, favorites: scope.favorites, sort: scope.sort });
    setCatalogueVisit((visit) => visit + 1);
    setProductsView(scope.offersOnly ? "offers" : "catalog");
  };
  const openCheckout = () => {
    setConfirmationId(undefined);
    setQueuedId(undefined);
    setError("");
    setLayers((ls) => ls[ls.length - 1]?.k === "checkout" ? ls : [...ls, { k: "checkout" }]);
  };
  function newOrder() {
    if (!sales.ready || locked.current) return;
    if (sales.pending) {
      openCheckout();
      return;
    }
    if (sales.cart.length) {
      if (top?.k !== "cart") push({ k: "cart" });
      return;
    }
    browse("");
    setCatalogueVisit((visit) => visit + 1);
    setAdded("");
    setEmptyCartHint(true);
    clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setEmptyCartHint(false), 5500);
  }
  useEffect(() => () => clearTimeout(hintTimer.current), []);
  useEffect(() => {
    let current = true;
    const version = ++profitRevision.current;
    void savedProfits().then((saved) => {
      if (current && version === profitRevision.current) { setProfits(saved); }
    }).catch(() => {});
    return () => { current = false; };
  }, [owner]);
  // A newer read replaces the one before it, whichever answers first.
  const readPersonal = useCallback(() => {
    checkedPersonal.current = personalKey;
    const revision = ++personalRevision.current;
    const latest = () => mounted.current && revision === personalRevision.current;
    setPersonalRead("loading");
    void homePreferences().then((saved) => {
      if (latest()) { personalReadAt.current = Date.now(); setPersonal(saved); setPersonalRead("ready"); }
    }, () => { if (latest()) setPersonalRead("failed"); });
  }, [personalKey]);
  useEffect(() => {
    // Defer a remote edit while she reviews a draft. Closing the sheet checks the missed revision.
    if (personalOpen || checkedPersonal.current === personalKey) return;
    let active = true;
    void Promise.resolve().then(() => { if (active) readPersonal(); });
    return () => { active = false; };
  }, [personalKey, personalOpen, readPersonal]);
  const openPersonal = () => {
    const age = Date.now() - personalReadAt.current;
    if (personalRead === "ready" && (!reuseReferences || age < 0 || age >= REFERENCE_MS || checkedPersonal.current !== personalKey)) readPersonal();
    setPersonalOpen(true);
  };
  useEffect(() => {
    let current = true;
    void pendingPricing().then((rows) => {
      if (current) setPricingRequests(rows.filter((row) => row.status === "pending"));
    }).catch(() => {});
    return () => { current = false; };
  }, [owner, lanes.ordersAt]);

  // The account-scoped workspace owns the flight. Writes always request a newer snapshot.
  const activityFlight = useRef<Promise<void> | null>(null);
  const refreshActivity = useCallback((share = false) => {
    if (share && activityFlight.current) return activityFlight.current;
    setActivityLoading(true);
    const flight: Promise<void> = loadActivity().then((next) => {
      if (mounted.current && activityFlight.current === flight) { setActivity(next); setActivityError(""); }
    }, (problem: unknown) => {
      if (mounted.current && activityFlight.current === flight) setActivityError((problem as Error).message);
      throw problem;
    }).finally(() => {
      if (activityFlight.current !== flight) return;
      activityFlight.current = null;
      if (mounted.current) setActivityLoading(false);
    });
    activityFlight.current = flight;
    return flight;
  }, []);
  useEffect(() => { void Promise.resolve().then(() => refreshActivity(true)).catch(() => {}); }, [refreshActivity, lanes.noticesAt]);

  const openWallet = useCallback(async (view: "statement" | "pickups" = "statement", receipt?: string) => {
    if (protection.locks.wallet && !await confirmOnDevice("فتح محفظة NatureCare")) return false;
    if (!mounted.current) return false;
    push({ k: "wallet", view, receipt });
    return true;
  }, [protection.locks.wallet, push]);
  // The investment wallet sits behind the same lock as the financial one: opening any of its screens asks the device first.
  const openInvest = useCallback(async (route: InvestRoute) => {
    if (protection.locks.wallet && !await confirmOnDevice("فتح محفظة استثماراتي")) return false;
    if (!mounted.current) return false;
    push({ k: "invest", route });
    return true;
  }, [protection.locks.wallet, push]);
  const openInvestRoute = useCallback((route: InvestRoute) => { void openInvest(route).catch(() => {}); }, [openInvest]);
  const openInvestFromHome = useCallback(() => { void openInvest({ k: "hub" }).catch(() => {}); }, [openInvest]);
  const openProgrammeFromHome = useCallback((target: PlusTarget) => push({ k: "programme", focus: { ...target, at: Date.now() } }), [push]);
  const telecomEnabled = overview.wallet?.telecom_available === true && sellerWorkspace(supervisorSale, profile);
  const openingTelecom = useRef(false);
  const openTelecom = useCallback(async () => {
    if (!telecomEnabled || openingTelecom.current || layersNow.current.length) return;
    openingTelecom.current = true;
    try {
      if (protection.locks.wallet && !await confirmOnDevice("فتح خدمات الاتصالات")) return;
      if (!mounted.current || AppState.currentState === "background") return;
      setLayers((current) => current.length ? current : [{ k: "telecom" }]);
    } finally {
      openingTelecom.current = false;
    }
  }, [protection.locks.wallet, setLayers, telecomEnabled]);
  const telecom = telecomEnabled ? () => { void openTelecom().catch(() => {}); } : undefined;
  const openingAds = useRef(false);
  const openAds = useCallback(async () => {
    const source = layersNow.current[layersNow.current.length - 1];
    if (openingAds.current || source?.k !== "programme") return;
    openingAds.current = true;
    try {
      if (protection.locks.wallet && !await confirmOnDevice("فتح التمويل الإعلاني")) return;
      if (!mounted.current || (protection.locks.wallet && AppState.currentState === "background")) return;
      setLayers((current) => current[current.length - 1] === source ? [...current, { k: "ads" }] : current);
    } finally {
      openingAds.current = false;
    }
  }, [protection.locks.wallet, setLayers]);
  const openAdsRoute = useCallback(() => { void openAds().catch(() => undefined); }, [openAds]);
  const openInvestReceipt = useCallback((id: string) => push({ k: "invest", route: { k: "transferReceipt", id }, from: "wallet" }), [push]);
  useEffect(() => {
    if (!protection.locks.wallet) return;
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "background") return;
      setTeamRequested(false);
      adsMetaHandoff.suspend(owner);
      setLayers((current) => {
        const index = current.findIndex((layer) => layer.k === "wallet" || layer.k === "invest" || layer.k === "telecom" || layer.k === "ads");
        return index < 0 ? current : current.slice(0, index);
      });
    });
    return () => listener.remove();
  }, [owner, protection.locks.wallet, setLayers]);

  // An ad notice opens «إعلاناتي» over the inbox: the campaign and offer it announced, her pages, or her list. Behind the
  // wallet lock like every way into it; cancelled, the notice stays as it was.
  async function openAdsNotice(entry: AdsEntry) {
    if (openingAds.current) return false;
    openingAds.current = true;
    try {
      if (protection.locks.wallet && !await confirmOnDevice("فتح التمويل الإعلاني")) return false;
      if (!mounted.current || (protection.locks.wallet && AppState.currentState === "background")) return false;
      push({ k: "ads", entry });
      return true;
    } finally { openingAds.current = false; }
  }
  async function openNotice(notice: Notice, target?: NoticeTarget) {
    if (target?.kind === "team" && !await enterTeam(target)) return false;
    if (target?.kind === "chat" && target.member && (!teamSpace ||
        (protection.locks.wallet && !await confirmOnDevice("فتح محادثة الفريق")))) return false;
    if (target?.kind === "ads_campaign" || target?.kind === "ads" || target?.kind === "ads_pages") {
      const entry: AdsEntry = target.kind === "ads_campaign" ? { campaign: target.campaign, quote: target.quote, version: target.version, at: Date.now() }
        : { tab: target.kind === "ads_pages" ? "pages" : "campaigns", at: Date.now() };
      if (!await openAdsNotice(entry)) return false;
    }
    if (notice.pickup_id && !await openWallet("pickups", notice.pickup_id)) return false;
    const coupon = ticketNotice(notice);
    if (coupon) {
      setLayers(ls => ls.at(-1)?.k === "activity" ? ls.slice(0, -1) : ls);
      openTicket(coupon);
    } else if (target?.kind === "showcase") push({ k: "showcase" });
    else if (target?.kind === "customerChat") push({ k: "chats", room: target.room });
    else if (notice.order_id) push({ k: "order", id: notice.order_id });
    else if (notice.kind === "product" && notice.product_id) push({ k: "product", id: openProductAt(notice.product_id, notice.province_id) });
    else if (notice.kind === "points") {
      // NatureCare Plus opens where the notice points (a new level, a reward request, a voucher…), else where she last was.
      const target = noticePlace(notice);
      push(target ? { k: "programme", focus: { ...target, at: Date.now() } } : { k: "programme" });
    }
    if (!notice.read_at) await readNotice(notice.id);
    void refreshActivity().catch(() => {});
    return true;
  }
  async function resolveFollowup(task: Followup) {
    await confirmCustomer(task.order_id, task.id);
    setActivity((current) => current && ({ ...current, followups: current.followups.filter(({ id }) => id !== task.id) }));
    // A change she made: a light sync (her orders and every lane), never the catalogue.
    void syncLight({ order: task.order_id }).catch(() => {});
  }

  function finishedPricing(id: string) {
    const order = pricingRequests.find((row) => row.id === id)?.order_id;
    setPricingRequests((rows) => rows.filter((row) => row.id !== id));
    const version = ++profitRevision.current;
    void savedProfits().then((saved) => { if (mounted.current && version === profitRevision.current) setProfits(saved); }).catch(() => {});
    // An order's pricing decision changes that order (and her saved profits, read above), not the catalogue.
    void syncLight({ order }).catch(() => {});
    void import("./pricing/seller").then(({ rereadSeller }) => rereadSeller(owner)).catch(() => {});
  }

  useEffect(() => {
    let current = true;
    // On upgrade, preserve the original supervisor app's hidden amounts until the first shared preferences save.
    vault.get<Prefs>(prefKey).then(async (saved) => {
      if (saved || profile.role !== "supervisor") return saved;
      const previous = await vault.get<{ hidden?: boolean }>("supervisor." + owner);
      return previous?.hidden ? { favorites: [], hideAmounts: true, storefront: readStorefrontOptions(), catalogue: defaultDisplay } : null;
    }).then((p) => p && current && setPrefs({
      favorites: Array.isArray(p.favorites) ? p.favorites : [],
      hideAmounts: !!p.hideAmounts,
      catalogue: p.catalogue && (p.catalogue.view === "grid" || p.catalogue.view === "list") &&
        sorts.some(({ key }) => key === p.catalogue?.sort) ? p.catalogue : defaultDisplay,
      storefront: readStorefrontOptions(p.storefront),
      densityChosen: densityWasChosen(p.densityChosen, p.storefront?.orderDensity),
      teamAccess: readTeamAccess(p.teamAccess),
    })).catch(() => {}).finally(() => { if (current) setPrefsRead(prefKey); });
    return () => { current = false; };
  }, [prefKey, owner, profile.role]);
  useEffect(() => {
    if (!added) return;
    const timeout = setTimeout(() => setAdded(""), 4500);
    return () => clearTimeout(timeout);
  }, [added]);
  function persistPreferences(next: Prefs) {
    const write = preferenceWrites.current.then(() => vault.set(prefKey, next));
    preferenceWrites.current = write.catch(() => {});
    return write;
  }
  const savePrefs = (next: Prefs) => { setPrefs(next); void persistPreferences(next).catch(() => {}); };
  const saveHomeMotion = useStableCallback((motion: HomeMotion) => savePrefs({ ...prefs, storefront: { ...prefs.storefront, homeMotion: motion } }));
  const motionValue = prefs.storefront.homeMotion;
  const homeMotion = useMemo(() => ({ value: motionValue, save: saveHomeMotion }), [motionValue, saveHomeMotion]);
  const openPlusFromHome = useStableCallback(() => {
    // The word under the flower opens Plus as the flower does, with its flight.
    const from = portalHost.current?.restRect();
    if (from) openFromPortal(from, null, null); else push({ k: "programme" });
  });
  const openTeamFromHome = useStableCallback(() => void enterTeam());
  /** A full refresh (pull to refresh, «إعادة المحاولة», after a change she made) reads the whole workspace and moves
   *  every lane; a light sync (an event, the safety cycle, a notification, the offline check) reads what workspaceSync.ts
   *  plans and also moves every lane (no side panel has a timer of its own). */
  const syncWorkspace = useCallback(async (request: { light: boolean; background: boolean; catalogue?: boolean; lanes?: readonly Lane[]; order?: string; only?: boolean }) => {
    // The screen she is on stays through a failed refresh (a server error included): the stale banner and the message
    // say it failed. Only an answer that ends the account's access (App.reload's definitive errors) leaves the app.
    try {
      await reload({ keepSnapshot: true, background: request.background, light: request.light, catalogue: request.catalogue, order: request.order });
      if (mounted.current) {
        const now = Date.now();
        setStale(false);
        setSyncedNow(now);
        setLanes((current) => lanesAfterSync(current, syncLaneMove(request), now));
      }
    } catch (problem) {
      if (mounted.current && (problem as Error)?.name !== "AbortError") setStale(true);
      throw new Error("تعذّر التحديث. تحققي من الاتصال.");
    }
  }, [reload]);
  /** `refresh()` / `refresh(true)`: the full refresh, as every existing caller had it. `refresh({ light: true, … })`: a light
   *  sync (in the background unless `background: false`), with the catalogue when `catalogue` and the extra `lanes`. */
  const refresh = useCallback((request: boolean | LightSync = false) => (typeof request === "object"
    ? syncWorkspace({ light: true, background: request.background ?? true, catalogue: request.catalogue, lanes: request.lanes, order: request.order, only: request.only })
    : syncWorkspace({ light: false, background: request })), [syncWorkspace]);
  const syncLight = useCallback((request: Omit<LightSync, "light"> = {}) => refresh({ light: true, ...request }), [refresh]);
  // Offline: the copy saved on the phone is shown, the connection coming back (connection.ts) checks it at once, and
  // orders kept on the phone are sent as soon as the server answers again.
  const offline = !!cachedAt || stale;
  const { shownOffline, shownUnconfirmedAt, touchHandlers } = useBannerPress(offline, unconfirmedAt);
  const showPricing = prefsRead === prefKey && !prefs.hideAmounts && !homeQuery.trim() && shownCatalog.products.length > 0;
  // Her customers' prices (pricing/seller.ts): one answer of the server feeds the row, the window and the product's page,
  // and moves the saved profits the rest of the app shows.
  const [pricingAt, setPricingAt] = useState<{ start: CustomerStart; hint?: ReviewProposal; origin?: PricingOrigin }>();
  const openPricing = useCallback((start: CustomerStart, origin?: PricingOrigin) => setPricingAt({ start, origin }), []);
  const pricedNow = useCallback((saved: Record<string, number>) => { profitRevision.current++; setProfits(saved); }, []);
  const customerTools = useMemo(() => showPricing ? <CustomerPricing owner={owner} catalog={shownCatalog} supervisor={!!teamSpace} offline={offline} onOpen={openPricing} onProfits={pricedNow} /> : undefined,
    [showPricing, owner, shownCatalog, teamSpace, offline, openPricing, pricedNow]);
  const savedPrice = prefs.hideAmounts ? undefined : { owner, guard: productGuard, onProfits: pricedNow };
  // Only what changed in the catalogue since its last sync, never the whole of it.
  const refreshPrices = useStableCallback(() => { void syncLight({ catalogue: true }).catch(() => {}); });
  const [teamDashboard, setTeamDashboard] = useState(false);
  const { ticket, openTicket, closeTicket } = useTicketJourney({
    owner, activity, ready: prefsRead === prefKey && !logoutOpen,
    idle: !offline && !netDown && (inTeam ? teamDashboard : !lastLayer) && !busy && !plusFlight && !quick && !guide && !collectionTool &&
      !pricingAt && !appearanceOpen && !personalOpen && !storefrontOpen && !optionsOpen && !homeFilter && !repeat && !pricing,
    draw: ({ id, uid }, history) => {
      setTeamRequested(false);
      const destination: Layer = { k: "programme", focus: {
        tab: "rewards", at: Date.now(), event: { activity: "draw", campaign: id, ticket: uid, history },
      } };
      setLayers(ls => ls.at(-1)?.k === "programme" ? [...ls.slice(0, -1), destination] : [...ls, destination]);
    },
    inbox: () => { setTeamRequested(false); push({ k: "activity" }); void refreshActivity(true).catch(() => {}); },
  });
  const syncedAt = cachedAt ?? syncedNow;
  // The prices still wait for the server's confirmation (App.tsx): said over the screens that show them, and the offline
  // banner gives the time of their last confirmation, not of a sync that did not confirm them.
  const pricesShown = !!catalog.products.length && !inTeam && (top ? top.k === "product" || top.k === "cart" || top.k === "offers" : tab === "home" || tab === "products");
  useLabelRetry(!offline && !!catalog.products.length);
  // The shared availability labels: read with every new catalogue, and again once their lifetime (120 s) passed while a
  // screen that shows them is visible (they no longer ride on a catalogue reload every 30 s).
  useEffect(() => { if (!offline && catalog.products.length) void loadAvailabilityCatalogue(); }, [catalog, offline]);
  const labelStatus = useLabelRefresh();
  const labelsVisible = !offline && !!catalog.products.length && !inTeam &&
    ((!lastLayer && (tab === "products" || tab === "home")) || lastLayer?.k === "product" || lastLayer?.k === "cart");
  // No timer of their own (owner, 19 December 2026): once their lifetime (120 s) passed, they are read again when a sync
  // lands (an event or the safety cycle: `syncedNow`) or a screen that shows them opens, never on a clock.
  const labelsOpenedAt = useRef(0);
  const labelsWereVisible = useRef(false);
  useEffect(() => {
    if (labelsVisible && !labelsWereVisible.current) labelsOpenedAt.current = Date.now();
    labelsWereVisible.current = labelsVisible;
    if (labelsDue(labelStatus, Date.now(), labelsVisible, Math.max(syncedNow, labelsOpenedAt.current)) && AppState.currentState === "active")
      void loadAvailabilityCatalogue();
  }, [labelStatus, labelsVisible, syncedNow]);
  // The staged load (workspaceLoad.ts): each region shows its template while its part is on its way, and a part that
  // could not load offers a retry in its own region; that retry reloads without turning the screen offline.
  const catalogWaiting = parts.catalog.loading;
  const ordersWaiting = parts.orders.loading;
  const retryParts = useCallback(() => {
    void reload().then(() => { if (mounted.current) { setSyncedNow(Date.now()); touchLanes(); } }).catch(() => {});
  }, [reload, touchLanes]);
  // Opened with the copy kept on the phone: a light line over the content while the server confirms it.
  const revalidating = parts.refreshing.length > 0 && !offline;
  // An offer boundary syncs the catalogue (its prices changed: the change-only delta, catalogueSync/) and lightly the
  // rest; it replaces a background sync in flight. It waits a random 0–30 s first (offerBoundaryDelay): every app open at
  // that moment reaches the same boundary in the same second. A new offer starting or a limited offer selling out reaches
  // an open app with the next sync (an event, the safety cycle or the sync's next_change_at timer in App.tsx).
  const offerRefresh = useCallback(() => new Promise<void>((resolve, reject) => {
    setTimeout(() => {
      if (!mounted.current) { resolve(); return; }
      syncLight({ catalogue: true, background: false }).then(resolve, reject);
    }, offerBoundaryDelay());
  }), [syncLight]);
  const offerTime = useOfferClock(catalog, offerRefresh, !offline && !parts.refreshing.includes("catalog"));
  const syncRef = useRef(syncLight);
  useEffect(() => { syncRef.current = syncLight; }, [syncLight]);
  const onSent = useCallback((entry: OutboxEntry) => {
    toast.show({ title: "أُرسل طلب محفوظ", message: `طلب ${entry.packet.p_customer.name} وصل إلى النظام.`, meaning: "done" });
    // A sent order changes her orders and maybe her balance: a light sync with the wallet lane, not the catalogue.
    void syncRef.current({ lanes: ["wallet"] }).catch(() => {});
  }, [toast]);
  const outbox = useOutbox(owner, onSent, supervisorSale, netDown);
  const queueCounts = outboxCounts(outbox.entries);
  const queueAsks = outbox.entries.some((entry) => (entry.state === "queued" || entry.state === "sending") && asksFirst(entry));
  const check = useCallback(async () => {
    setChecking(true);
    try { await syncRef.current(); return true; } catch { /* still offline: the banner stays */ return false; } finally { if (mounted.current) setChecking(false); }
  }, []);
  const wasOffline = useRef(offline);
  // The last moment the screen was offline (a lane moved while offline counts as offline: its read may have failed).
  const offlineUntil = useRef(0);
  useEffect(() => { if (offline) offlineUntil.current = Date.now(); }, [offline, lanes]);
  useEffect(() => {
    if (wasOffline.current && !offline) {
      // Back online: the panels whose reads were asked while offline (wallet, Plus, home cards, templates, ads, the
      // orders' side reads) read again, as the full refresh of the offline check did; a light probe moved the notices only.
      setLanes((current) => lanesOnReconnect(current, offlineUntil.current, Date.now()));
      toast.show({ title: "عاد الاتصال", message: queueAsks ? "نتابع الطلبات المحفوظة. ما اخترتِ له Express يُرسل بعد تأكيدك." : queueCounts.waiting ? "جارٍ إرسال الطلبات المحفوظة." : unconfirmedAt !== undefined ? PRICES_WAIT_AFTER_RETURN : "البيانات محدّثة الآن.", meaning: "done", durationMs: 2600 });
      void outbox.flush();
    }
    wasOffline.current = offline;
  }, [offline, toast, outbox, queueCounts.waiting, queueAsks, unconfirmedAt]);
  const outboxActions: OutboxActions = {
    retry: (id) => void outbox.retry(id),
    accept: (id, regular) => void outbox.accept(id, regular),
    discard: (id) => outbox.remove(id),
    resume: (entry) => {
      try {
        sales.resume(entry);
        void outbox.remove(entry.id);
        setQueuedId(undefined);
        setTab("orders");
        setLayers([{ k: "cart" }]);
      } catch (problem) { toast.show({ title: "تعذّر نقل الطلب إلى السلة", message: (problem as Error).message, meaning: "problem" }); }
    },
    openOrder: (id) => { setQueuedId(undefined); setTab("orders"); setLayers([{ k: "order", id }]); },
  };
  async function keepOffline(options: CheckoutOptions | null) {
    await run(async () => {
      const entry = await sales.queue(outbox.enqueue, options);
      setConfirmationId(undefined);
      setQueuedId(entry.id);
    });
  }

  async function run(task: () => Promise<void>) {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError("");
    try { await task(); return true; }
    catch (e) { if (mounted.current) setError((e as Error).message || "تعذر إكمال العملية"); return false; }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  // The safety cycle (owner, 19 December 2026, plan §5 option A): one light sync every 15 minutes ±20%, on every tab and
  // only while the app is in the foreground, backing off to 30 minutes on failure, one at a time. It was the whole
  // workspace with its 8.5 MB catalogue every 30 s, then a light sync every 60 s. Everything else is an event: opening the
  // app, a return after 60 s away (App.tsx), pull to refresh and «إعادة المحاولة», a notification, and the connection:
  // lost turns the screen offline at once, regained syncs within 0–5 s (connection.ts: NetInfo's system events on the
  // phone, the browser's online/offline on the web; no connectivity probe on a timer). Offline, the cycle is the check
  // (the banner's «جارٍ التحقق»), and the fallback for a server that stopped answering while the network stayed up.
  const offlineNow = useRef(offline);
  useEffect(() => { offlineNow.current = offline; }, [offline]);
  useEffect(() => {
    const cycle = createSyncScheduler({ ...SYNC_INTERVAL, hidden: appHidden(), run: () => (offlineNow.current ? check() : syncRef.current()) });
    cycle.start();
    // Back in the app while offline: check once (App.tsx syncs an online screen after 60 s away).
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") { cycle.show(); if (offlineNow.current) cycle.online(); } else cycle.hide(); });
    // A network Android has not validated (a captive portal, a network blocking the system's check, the switch from wifi
    // to mobile data) is no loss: one check through the cycle (a single flight), and the banner only if it fails.
    const stopWatching = watchConnection({
      lost: () => { if (mounted.current) { setStale(true); setNetDown(true); } },
      regained: () => { if (mounted.current) setNetDown(false); cycle.online(); },
      doubt: () => cycle.now(),
    });
    return () => { cycle.stop(); sub.remove(); stopWatching(); };
  }, [check]);

  // A notification syncs only its lanes (workspaceSync.ts notificationSync and syncLaneMove): an order (or an arrival of
  // unknown kind) her session, profile and orders, lightly, moving the orders and notices lanes only (`only`); anything
  // else the notices and its own lane, without a workspace sync. Never the catalogue, never every side panel. A named order is
  // read even when it is older than the first page, so its sync replaces one in flight instead of joining it (a joined
  // sync would not look for that order).
  const followNotification = useCallback((target: Parameters<typeof notificationSync>[0]) => {
    const { workspace, lanes: touched, order } = notificationSync(target);
    const others = touched.filter((lane) => lane !== "notices");
    if (workspace) void syncRef.current({ lanes: others, order, background: !order, only: true }).catch(() => { void refreshActivity().catch(() => {}); });
    else {
      if (others.length) setLanes((current) => lanesAfterSync(current, { kind: "lanes", lanes: others }, Date.now()));
      void refreshActivity().catch(() => {});
    }
  }, [refreshActivity]);
  // A silent `access_revoked` push (her membership suspended, her team changed, a forced password change): sync at once,
  // in the foreground, through the session check and the profile, so the server's refusal brings the existing rejection
  // screen now instead of at the next event. The push itself grants or removes nothing.
  const accessRevoked = useCallback(() => { void syncRef.current({ background: false }).catch(() => {}); }, []);
  // A tapped notification opens its order; the order screen shows it only if it is in her own list.
  useEffect(
    () =>
      notifications.listenDestinations(
        (target) => {
          if (Platform.OS === "web" && supervisorSale) acceptWebFollow(target.kind === "team-follow" ? target : null);
          if (target.kind === "team-follow") return;
          setTeamRequested(false);
          if (target.kind === "order") {
            setTab("orders");
            // A plain web launch can already be on this order. Keep its screen and still sync once below.
            setLayers((current) => current.length === 1 && current[0].k === "order" && current[0].id === target.id
              ? current : [{ k: "order", id: target.id }]);
          } else if (target.kind === "pickup") {
            void openWallet("pickups", target.id).catch(() => {});
          } else if (target.kind === "plus-ticket") {
            setLayers(ls => ls.at(-1)?.k === "activity" ? ls.slice(0, -1) : ls);
            openTicket(target);
          } else if (target.kind === "company-goal") {
            setLayers([{ k: "programme", focus: { tab: "goals", source: "company", goalId: target.id, at: Date.now() } }]);
          } else if (target.kind === "club") {
            // A new club tier: the club opens on «مستواي» in «مكافآتي» and celebrates it, unless this phone already did.
            setLayers([{ k: "programme", focus: { tab: "rewards", section: "level", celebrate: target.celebrate, at: Date.now() } }]);
          } else if (target.kind === "product") {
            // A product came back, or the administration answered her inquiry: the product, re-checked at that governorate.
            setLayers([{ k: "product", id: openProductAt(target.id, target.province) }]);
          } else if (target.kind === "invest") {
            // An investment push: the investment hub, behind the wallet lock like every way into it.
            void openInvest({ k: "hub" }).catch(() => {});
          } else push({ k: "activity" });
          followNotification(target);
        },
        (target) => followNotification(target),
        () => accessRevoked(),
      ),
    [followNotification, accessRevoked, openWallet, openInvest, push, setLayers, openProductAt, supervisorSale, openTicket],
  );

  // Back: the phone's button (BackHandler) and, on the web, the browser's Back, the Android gesture and the iOS swipe.
  function handleBack() {
    // Back on the way into Plus, before it is there: the flight returns to the portal from where it is.
    const flying = plusFlightNow.current;
    if (flying?.plan.dir === "open" && !flying.covered) { plusFlightRef.current?.reverse(); return true; }
    // Already closing (Plus is fading under the surface): one Back is enough.
    if (flying?.plan.dir === "close" && !flying.covered) return true;
    if (layers.length) { pop(); return true; }
    // «المنتجات»: the full list or the directory back to the entry, then the search cleared, then the category.
    if (tab === "products" && productsView !== "home") { setProductsView("home"); return true; }
    if (tab === "products" && homeQuery) { setHomeQuery(""); searchInput.current?.blur(); return true; }
    if (tab === "products" && category) { setCategory(""); return true; }
    if (tab !== "home") { moveAs("back"); setTab("home"); return true; }
    return false;
  }
  useEffect(() => {
    if (Platform.OS === "web" || inTeam) return;
    const h = BackHandler.addEventListener("hardwareBackPress", handleBack);
    return () => h.remove();
  }, [inTeam, layers.length, tab, pop, productsView, homeQuery, category]); // eslint-disable-line react-hooks/exhaustive-deps
  // Web: while anything can close, Back stays in the app (web/history.ts); from the home screen with nothing open it
  // leaves. Every sheet, the gallery, the place picker and the celebration register their own Back when they open, so
  // they answer before the shell, through the same path as Android's Back (unsaved changes asked about, busy kept
  // open); the shell's handler only ever moves the screens.
  useWebBack(Platform.OS === "web" && !inTeam && (!!plusFlight || layers.length > 0 || tab !== "home"), handleBack);
  // Web: the address names the screen on screen, so a reload or a discarded iOS tab comes back to it; signing out clears
  // it. (Declared after the push-link listener above, which reads a link's parameters before they are written over.)
  // A sent (or saved) order's confirmation is written as «طلباتي»: a reload, or Safari restoring a tab it discarded, opens
  // the orders with the new one at the top, never the emptied cart under the confirmation.
  // Safari can paint the restored heading before passive effects run. Give a restored
  // stack its canonical address before that first paint, even if its list is still loading.
  // Push parameters must survive until the notification listener above has consumed them.
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !restored || typeof location === "undefined" || cleanDeepLink(location.href) !== null) return;
    webBack()?.setUrl(routeHref(location.href, restored));
  }, [restored]);
  const confirming = !!confirmationId || !!queuedId;
  useEffect(() => {
    if (Platform.OS !== "web" || typeof location === "undefined") return;
    webBack()?.setUrl(routeHref(location.href, confirming ? { tab: "orders", productsView: "home", layers: [] } : { tab, productsView, layers }));
  }, [tab, productsView, layers, confirming]);
  useEffect(() => () => {
    if (Platform.OS === "web" && typeof location !== "undefined") webBack()?.setUrl(routeHref(location.href, { tab: "home", productsView: "home", layers: [] }));
  }, []);
  // Where she last tapped, for «توسّع» (a screen grows from the card she opened). The browser reports every pointer;
  // the phone reports touches on the root view (below).
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const down = (event: PointerEvent) => { lastTap.current = { x: event.clientX, y: event.clientY, at: Date.now() }; };
    window.addEventListener("pointerdown", down, { capture: true, passive: true });
    return () => window.removeEventListener("pointerdown", down, { capture: true });
  }, []);

  // Leaving the app mid-flight ends it at once (where it was going, or back where it came from).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => { if (state !== "active") plusFlightRef.current?.finish(); });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    // The memory holds the place, the preferences and what was already shown: one wording for all, and a second try.
    if (portal.failed) toast.show({ title: "تعذّر حفظ إعدادات شعار Plus على الهاتف", message: "تبقى كما هي الآن، وقد تعود إلى حالتها السابقة عند فتح التطبيق مجدداً.", meaning: "problem", action: { label: "إعادة المحاولة", onPress: portal.retry } });
  }, [portal.failed, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm(selection?: import("./storefront/expressLive").ServiceSelection, automatic = false) {
    const wallet = sales.fromBalance || !!(sales.pending && "p_team" in sales.pending);
    if (wallet && !automatic && protection.locks.payout && !await confirmOnDevice("تأكيد الدفع من رصيدك المالي")) { setError("أُلغي التحقق؛ لم يُرسل الطلب."); return false; }
    // Already running another operation: nothing was tried, so nothing failed (undefined, not false).
    if (locked.current) return undefined;
    return run(async () => {
      const id = await sales.send(selection, automatic).catch((problem) => {
        // Refused for good: what the server sells moved, and the catalogue on this phone is older. One light sync, so
        // her cart shows the product, the price or the limit the refusal speaks of.
        if (problem instanceof ServerError && problem.definitive) void refresh({ light: true }).catch(() => {});
        throw problem;
      });
      if (!mounted.current) return;
      setConfirmationWallet(wallet);
      setLayers((current) => current[current.length - 1]?.k === "checkout" ? current : [{ k: "checkout" }]);
      setTab("orders");
      setConfirmationId(id);
      // send() has confirmed a nonempty ID and cleared the saved packet.
      // The existing receipt can show its pending details without blocking navigation. Her orders and balance changed,
      // the catalogue did not: a light sync with the wallet lane.
      void refresh({ light: true, lanes: ["wallet"] }).catch(() => {});
    });
  }

  // A manual confirmation can finish while reload is in flight. A late timer must never submit a fresh cart,
  // or even confirm a different pending order. Financial recovery only looks up the original attempt.
  const confirmPending = useEffectEvent((packet: NonNullable<typeof sales.pending>) =>
    mounted.current && sales.pending === packet && !sales.sending ? confirm(undefined, true) : false);
  useEffect(() => {
    const packet = sales.pending;
    if (!packet) return;
    let live = true;
    const retry = createSyncScheduler({ ...SEND_CONFIRMATION, hidden: appHidden(),
      run: async () => {
        await reload({ keepSnapshot: true, background: true, light: true });
        return live && await confirmPending(packet) === true;
      } });
    retry.start();
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") { retry.show(); retry.now(); } else retry.hide(); });
    return () => { live = false; retry.stop(); sub.remove(); };
  }, [sales.pending, reload]);

  // ---- NatureCare Plus from the portal ----
  /** The portal opens Plus from the mark's rectangle (the area's coordinates): the surface grows from there over the
   * content, the logo flies to the Plus header, and Plus mounts under the surface once it covers the content. */
  function openFromPortal(origin: Rect, target: PlusTarget | null, notice: string | null, word?: PortalWord) {
    if (notice) void readNotice(notice).then(() => refreshActivity()).catch(() => {});
    const message = notice && activity?.notices.find(item => item.id === notice);
    const coupon = message && ticketNotice(message);
    if (coupon) { openTicket(coupon); return; }
    const focus = target ? { ...target, at: Date.now() } : undefined;
    if (motionReduced || !portalArea || layersNow.current.length || plusFlightNow.current) {
      if (!layersNow.current.length) push({ k: "programme", focus, via: "portal" });
      return;
    }
    const shift = (r: Rect) => ({ ...r, x: r.x + columnLeft, y: r.y + portalArea.y });
    const logoFrom = shift(origin);
    const rest = portalHost.current?.restRect();
    const logoHome = rest ? shift(rest) : logoFrom;
    const mark = plusMarkPlace?.width === viewportWidth ? plusMarkPlace : plusMarkEstimate(viewportWidth);
    const veil = { x: columnLeft, y: 0, width: portalArea.width, height: portalArea.y + portalArea.height };
    setPlusFlight({
      id: Date.now(), dir: "open", logoFrom, logoTo: mark.logo, wordFrom: word ? shift(word) : wordAbove(logoFrom), wordTo: mark.word, veilFrom: logoFrom, veilTo: veil,
      wordTilt: word?.tilt ?? 0, logoHome, wordHome: wordAbove(logoHome),
    }, focus);
  }
  const plusCovered = useCallback((id: number) => {
    const flying = plusFlightNow.current;
    if (flying?.plan.id !== id) return;
    flying.covered = true;
    // The way out: the surface now covers Plus, which goes under it.
    if (flying.plan.dir === "close") { setLayers((ls) => (ls[ls.length - 1]?.k === "programme" ? ls.slice(0, -1) : ls)); return; }
    // Something else opened during the flight (a tap that went through): Plus does not open behind it.
    if (layersNow.current.length) { setPlusFlight(undefined); return; }
    push({ k: "programme", focus: flying.focus, via: "portal" });
  }, [push, setPlusFlight, setLayers]);
  // Landed: the mark (or the Plus header) shows under the flight's last frame, and the flight goes two frames later, so
  // the hand-off never has a frame without the mark.
  const [plusLanding, setPlusLanding] = useState(0);
  const plusLanded = useCallback((id: number) => {
    if (plusFlightNow.current?.plan.id !== id) return;
    setPlusLanding(id);
    requestAnimationFrame(() => requestAnimationFrame(() => { if (plusFlightNow.current?.plan.id === id) setPlusFlight(undefined); }));
  }, [setPlusFlight]);
  const plusFlying = !!plusFlight && plusLanding !== plusFlight.id;
  /** Closing into the portal: the surface covers Plus before it goes, so Plus has no fade of its own (a fading copy would
   * show over the page as the surface shrinks). */
  const plusClosing = plusFlight?.dir === "close";
  /** The Plus header reports where its logo and word sit: the flight on its way lands there, and the next one starts
   * from the right place. */
  const placePlusMark = useCallback((logo: Rect, word: Rect) => {
    rootView.current?.measureInWindow((left, top) => {
      const shift = (r: Rect) => ({ ...r, x: r.x - left, y: r.y - top });
      plusMarkPlace = { width: viewportWidth, logo: shift(logo), word: shift(word) };
      if (plusFlightNow.current?.plan.dir === "open") { plusFlightRef.current?.retarget(plusMarkPlace.logo, plusMarkPlace.word); plusFlightRef.current?.placed(); }
    });
  }, [viewportWidth]);
  const portalSurface: PortalSurface = top ? (top.k === "programme" ? "plus" : "layer") : tab;
  // Hidden under anything that is over the tabs: the notifications centre, a sheet or panel, the quick product, a toast
  // at the bottom, the cart's flight.
  const [accessOpen, setAccessOpen] = useState(false);
  const teamAccess = readTeamAccess(prefs.teamAccess);
  const accessReady = !!teamSpace && prefsRead === prefKey;
  const flip = accessReady && teamAccess.mode === "flip";
  const face = useTeamFlip(flip, inTeam);
  const teamReturn = useTeamReturn(flip, inTeam, teamBack);
  const portalOverlay = !!guide || !!collectionTool || homeFilter || !!pricingAt || (accessOpen && accessReady) || notificationVisible || personalOpen || appearanceOpen || storefrontOpen || logoutOpen || optionsOpen || !!quick || !!repeat || !!pricing ||
    emptyCartHint || (!!added && tab === "products");
  const tapHome = useTeamTap(flip && !inTeam && !top && !busy && !portalOverlay && !plusFlying, tab,
    () => go("home"), () => { void enterTeam(); });
  const portalSpot = portal.memory.spot ?? DEFAULT_SPOT;
  // Lists sit in the content's area, which starts lower than the flower's under the products entry's brand bar.
  const listInset = useMemo(() => {
    if (dockPage || !portalFramed || !columnArea || !portal.ready) return NO_INSET;
    const at = restingPoint(portalSpot, boundsOf(portalFramed.area), portalFramed.reserved);
    const inset = portalInset({ x: at.x, y: at.y - (columnArea.y - portalFramed.area.y) }, columnArea);
    return accessReady && !flip ? { ...inset, bottom: Math.max(96, inset.bottom) } : inset;
  }, [portalFramed, columnArea, portal.ready, portalSpot, accessReady, flip, dockPage]);
  // Web tabs keep their own dock or products overlay behind a detail. Changing
  // their inset would wake every parked list. Lists inside a layer (e.g. the
  // monthly report) still need room for the floating mark.
  const tabInset = (web && jasmine) || (tab === "products" && (web || !top)) ? NO_INSET : listInset;

  // An option's id (a notice, an order line) opens its family's card (options.ts).
  const studioScope = JSON.stringify([owner, supervisorSale, profile.role, profile.membership, profile.team, catalog.team_id,
    profile.refs?.team]);
  const templates = useTemplates(studioScope, !offline && (top?.k === "programme" || top?.k === "product" || (homeShown && ((Array.isArray(catalog.combos) && catalog.combos.length > 0) || !!catalog.daily_deals))), supervisorSale, profile.refs?.boundary, profile.refs?.studio ?? resumedAt);
  const [studio, setStudio] = useState<{ from: string; id?: string; profit?: string } | null>(null);
  const studioOrigin = JSON.stringify([owner, top?.k, top?.k === "product" ? top.id : tab]);
  if (studio && studio.from !== studioOrigin) setStudio(null);
  const sharedWeb = web && typeof document !== "undefined" && !!Element.prototype.animate &&
    !inTeam && !notificationVisible && top?.k!=="ads" && !(top?.k==="programme" && top.via==="portal") && !plusClosing && !plusFlight;
  useLayoutEffect(() => {
    transitions.current?.commit({
      tab, view:productsView, layers, jade:jasmine, reduced:motionReduced, back:pop,
      dir:motion.dir, system:motion.system, mode:prefs.storefront.transition,
      privateAmounts:prefsRead !== prefKey || prefs.hideAmounts, own:sharedWeb, blocked:busy || !!quick || !!guide,
    });
  }, [tab,productsView,layers,jasmine,motionReduced,pop,motion,prefs.storefront.transition,sharedWeb,busy,quick,guide,prefsRead,prefKey,prefs.hideAmounts]);
  const product = top?.k === "product" ? cardOf(catalog, top.id) : undefined;
  // A screen leaving over the tab (Back to it, a tab chosen with a screen on top): the tab waits for that exit
  // (paneUncovered), so the two never show at once. topBefore still holds the screen that was on top in this render.
  const uncovered = !top && !!topBefore.current && !(topBefore.current.k === "ads" || topBefore.current.k === "activity" || plusClosing) ? paneUncovered(prefs.storefront.transition, motion) : null;
  const paneEnter = sharedWeb ? null : uncovered ? uncovered.kind : paneEntrance(prefs.storefront.transition, motion);
  const paneDelay = uncovered?.delay ?? 0;
  // In the browser a screen opened over a tab arrives through a CSS animation instead of Reanimated's `entering`
  // (LayerArrival). Read only when the screen mounts.
  const arrival = !sharedWeb && web && top && !(top.k === "programme" && top.via === "portal") ? webArrival(prefs.storefront.transition, motion, !!columnArea, !topBefore.current) : null;
  // On the phone a screen's entrance is the kit's Landing, never Reanimated's: a whole screen must not stay hidden.
  const layerIn = web || !top ? null : top.k === "programme" && top.via === "portal" ? (motionReduced ? PORTAL_LANDING : null)
    : layerLanding(prefs.storefront.transition, motion, columnArea, !topBefore.current);
  // «المنتجات»: a list or the category directory (homeShown, above, is its entry).
  const productsSub = !top && tab === "products" && productsView !== "home";
  const offersOnly = productsView === "offers";
  const catalogueShown = productsSub && (productsView === "catalog" || offersOnly);
  // The status bar area takes the brand bar's colour while the entry is on screen.
  const chromeTop = useChromeTop();
  useEffect(() => { chromeTop(homeShown && !inTeam ? color.heroFrom : undefined); }, [chromeTop, homeShown, color.heroFrom, inTeam]);
  useEffect(() => () => chromeTop(undefined), [chromeTop]);
  const order = top?.k === "order" ? orders.find((o) => o.id === top.id) : undefined;
  const pricingForOrder = order ? pricingRequests.filter((request) => request.order_id === order.id) : [];
  const approvalNotice = (rows: PricingRequest[]) => rows.map((request) =>
    <PricingNotice key={request.id} request={request} open={() => setPricing(request)} />);
  const followupCards = (orderId?: string) => (activity?.followups ?? []).filter((task) => !orderId || task.order_id === orderId).map((task) => {
    const entry = orders.find((item) => item.id === task.order_id);
    return entry ? <FollowupCard key={task.id} task={task} order={entry} confirm={resolveFollowup} /> : null;
  });
  const productsTitle = productsView === "directory" ? "دليل التصنيفات" : offersOnly ? "العروض السارية" : catalogStart.favorites ? "المفضلة" : catalogStart.sort === "new" ? "وصل حديثاً" : "كل المنتجات";
  // The order list, customer histories, queued orders, detail and exchanges use the same
  // privacy boundary. PersonalShop has its own step-up verification before it loads the wallet.
  const hideOrderAmounts = prefsRead !== prefKey || prefs.hideAmounts;
  const orderBrowser = () => <OrdersScreen owner={owner} catalog={catalog} repeatOrder={setRepeat}
    active={(!top && tab === "orders" && !inTeam) || (top?.k === "monthlyDestination" && top.view === "orders")}
    setHideAmounts={prefsRead !== prefKey ? undefined : (hideAmounts) => savePrefs({...prefs,hideAmounts})}
    setDensity={(orderDensity)=>savePrefs({...prefs,densityChosen:true,storefront:{...prefs.storefront,orderDensity}})} exchanges={<ExchangeHub key={owner} owner={owner} hidden={hideOrderAmounts} offline={offline} catalog={catalog} balance={protection.locks.wallet ? undefined : overview.wallet?.balance} />} offline={offline} syncedAt={syncedAt} shipping={shippingOrders}
    outbox={<OutboxPanel entries={outbox.entries} hideAmounts={hideOrderAmounts} actions={outboxActions} offline={offline} />}
    density={density} orders={orders} open={(id) => push({ k: "order", id })} refreshing={busy} onRefresh={() => void run(refresh)} updatedAt={lanes.ordersAt} error={error}
    loading={ordersWaiting} problem={parts.orders.error} retryLoad={retryParts} hideAmounts={hideOrderAmounts} openCustomers={() => push({ k: "customers" })}
    openWalletOrders={personalShop && personalMarketer ? () => push({ k: "personalShop", view: "history" }) : undefined} />;
  const monthlyDestinationTitle = top?.k === "monthlyDestination"
    ? { orders: "الطلبات", catalog: "اختاري منتجات الطلب", offers: "العروض السارية" }[top.view] : null;
  const title = monthlyDestinationTitle ?? (top?.k === "offers" ? "العروض" : top?.k === "personalShop" ? "طلباتي الشخصية" : top?.k === "programme" ? "NatureCare Plus" : top?.k === "monthly" ? "النشاط الشهري" : top?.k === "telecom" ? "خدمات الاتصالات" : top?.k === "ads" ? "إعلاناتي" : top?.k === "activity" ? "الإشعارات" : top?.k === "product" ? product?.name ?? "المنتج" : top?.k === "cart" ? "السلة" : top?.k === "checkout" ? "إتمام الطلب" : top?.k === "order" ? (order ? `طلب ${order.order_no}` : "الطلب") : top?.k === "settings" ? (top.view === "security" ? "الأمان" : top.view === "storage" ? "الإعدادات" : "الملف الشخصي") : top?.k === "wallet" ? (top.view === "pickups" ? "طلبات القبض" : "رصيدي المالي") : top?.k === "customers" ? (top.details ? "سجل الزبون" : "العملاء") : top?.k === "showcase" ? "معرض الزبائن" : top?.k === "chats" ? "محادثات الزبائن" : productsSub ? productsTitle : tabLabels[tab]);
  // Web: the window's title follows the screen (the task switcher, the history list, a shared window).
  // The investment section draws its own header, so the shell's title chain has no name for it.
  const pageTitle = notificationVisible ? "الإشعارات" : top?.k === "invest" ? "استثماري" : !top && tab === "home" ? "" : title;
  const firstTitle = useRef<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    firstTitle.current ??= document.title;
    document.title = pageTitle ? pageTitle + " · " + (firstTitle.current || "NatureCare") : firstTitle.current || "NatureCare";
  }, [pageTitle]);
  useEffect(() => () => { if (Platform.OS === "web" && typeof document !== "undefined" && firstTitle.current) document.title = firstTitle.current; }, []);
  const cartCount = sales.cart.reduce((total, item) => total + item.qty, 0);
  // Real visits for the animated icons' entrances: a launch, a return from the background, or coming back after a while.
  const homeVisit = useVisit("home", !top && tab === "home");
  const cartVisit = useVisit("cart", top?.k === "cart");
  const unreadCount = activity?.unread ?? 0;
  const adsOpen = useAdsAvailability(owner, notificationVisible, lanes.walletAt) === true;
  // The header's three icons enter as one wave: what carries news first (unread, a filled bag), the gear last.
  const headerOrder = [unreadCount > 0 && "bell", cartCount > 0 && "bag", "gear", unreadCount === 0 && "bell", cartCount === 0 && "bag"].filter(Boolean);
  const headerDelay = (name: string) => staggerDelay(headerOrder.indexOf(name));
  const homeKey = homeVisit ? `home:${homeVisit}` : undefined;
  const hasDraft = cartCount > 0 || Object.values(sales.customer).some((value) => value.trim());
  async function applyRepeat(previous: Order) {
    if (!sales.ready || sales.pending) {
      setError("أكملي التحقق من الطلب السابق قبل إنشاء مسودة جديدة.");
      return;
    }
    await run(async () => {
      const data = repeatDraft(await loadRepeatOrder(previous.id), catalog, profits);
      if (!data.items.length) throw Error("لم يعد أي منتج من الطلب السابق متاحاً.");
      sales.changeCart(data.items, true);
      sales.editCustomer(data.customer);
      sales.setPlace(data.province, data.area);
      setRepeatNotes(data.issues);
      setRepeat(undefined);
      setLayers([{ k: "cart" }]);
    });
  }
  const knownCustomers = useMemo(() => deliveredCustomers(orders), [orders]);
  /** `later`: the flight starts once the sheet has closed (the catalogue's entry flies from the card itself). */
  const saveItem = (line: Item, origin?: CartOrigin, later = false) => {
    const priced = productIndex(catalog).get(line.product_id);
    if (priced && expiredDiscount(priced)) throw Error(priceRefreshMessage);
    if (sales.pending || !sales.ready) {
      // The animated bag objects (no success); the screen shows the reason.
      bagHints.emit({ type: "reject", at: Date.now() });
      throw Error("أكملي التحقق من الطلب السابق أولاً.");
    }
    // The animated bag waits for the landing before it receives the product.
    if (later) bagHints.emit({ type: "flight", at: Date.now() });
    const before = sales.cart.find((item) => item.product_id === line.product_id);
    sales.upsert(line);
    if (!later) animateCart(origin);
    setEmptyCartHint(false);
    // A gift offer's product just reached its gift: the window asks once it has landed (GiftAsk.tsx).
    giftAsks.check(before, line, later ? "later" : origin ? "flight" : "tap");
  };
  /** After an add from the entry: the card's picture flies on an arc into the cart, which pulses once on landing. A card
   *  that is no longer on screen (or a picture not laid out) gives the pulse alone; reduced motion skips the flight. */
  function landFromCard(added: { id: string; qty: number; name: string }, node = quickCardFrame.current) {
    AccessibilityInfo.announceForAccessibility(`أُضيف إلى السلة: ${added.name}، الكمية ${added.qty}`);
    const pulse = pulseCart;
    const product = cardOf(catalog, added.id);
    if (!node || !product || motionReduced || !contentArea || !rootView.current) { pulse(); return; }
    node.measureInWindow((x, y, width, height) => {
      rootView.current?.measureInWindow((left, top) => {
        if (!mounted.current) return;
        const from = y - top;
        const seen = Math.min(from + height, contentArea.y + contentArea.height) - Math.max(from, contentArea.y);
        if (width <= 0 || height <= 0 || seen < height / 2 || x + width < left || x > left + contentArea.width) { pulse(); return; }
        const size = Math.min(64, width, height);
        animateCart({ x: x + (width - size) / 2, y: y + (height - size) / 2, size, uri: thumbOf(product) });
      });
    });
  }
  const quickFromHome = useCallback((item: Product) => { quickCardFrame.current = cardFrames.get(item.id) ?? null; quickFrom.current = "home"; setQuick(item); }, [cardFrames]);
  const quickFromCatalog = useCallback((item: Product) => { quickCardFrame.current = null; quickFrom.current = "catalog"; setQuick(item); }, []);
  const version = `الإصدار ${Constants.expoConfig?.version ?? ""}`;
  // Stable identities (useStableCallback): the cards' memo holds, so a change elsewhere does not re-render every card.
  const openProduct = useStableCallback((p: Product) => push({ k: "product", id: p.id }));
  const showAmounts = useStableCallback(() => { savePrefs({ ...prefs, hideAmounts: false }); openPricing("waiting"); });
  // Her store never sets a price: it sends her to the product's page, or to the list of what needs one.
  const priceFromStore = useStableCallback((product?: Product, origin?: PricingOrigin) => { if (product) openProduct(product); else if (prefs.hideAmounts) toast.show({ title: "المبالغ مخفية", message: "يحتاج التسعير إلى إظهارها.", meaning: "attention",
    action: { label: "إظهار المبالغ", onPress: showAmounts } }); else openPricing("waiting", origin); });
  // Both sellers open product offers in the same catalogue. Other leaders have a separate shop.
  function pickOffer(offer: Offer) {
    if (!personalMarketer) { push({ k: "personalShop" }); return; }
    const product = isProductOffer(offer) ? cardOf(catalog, offer.product_id ?? "") : undefined;
    if (product) openProduct(product); else browse("");
  }
  const offersEntry = personalOffers.length ? <OffersEntry offers={personalOffers} onPress={() => push({ k: "offers" })} /> : undefined;
  function openPromotion(destination: HomeDestination) {
    if (destination.type === "product") {
      const item = cardOf(catalog, destination.value);
      if (item) openProduct(item);
    } else if (destination.type === "category" || (destination.type === "section" && destination.value === "products")) {
      setCatalogueVisit((visit) => visit + 1);
      browse(destination.type === "category" ? destination.value : "");
    } else if (destination.type === "section") {
      if (destination.value === "cart") push({ k: "cart" });
      else go(destination.value);
    }
  }
  const toggleFav = useStableCallback((id: string) => {
    const wasOn = prefs.favorites.includes(id);
    const next = { ...prefs, favorites: wasOn ? prefs.favorites.filter((x) => x !== id) : [...prefs.favorites, id] };
    setPrefs(next);
    // The heart follows the list at once (a reversible choice); the animated one shows success only when the save
    // resolves. A save that fails puts that product back as it was (every other change kept), and says so; the
    // animated heart rolls back with a refusal.
    persistPreferences(next).then(() => {
      if (mounted.current) favoriteHints.emit({ type: "saved", id, on: !wasOn, at: Date.now() });
    }, () => {
      if (!mounted.current) return;
      favoriteHints.emit({ type: "failed", id, at: Date.now() });
      setPrefs((current) => ({ ...current, favorites: restoreFavorite(current.favorites, id, wasOn) }));
      toast.show({ title: "تعذّر حفظ المفضلة", message: "بقي المنتج كما كان. حاولي مجدداً.", meaning: "problem", durationMs: 3200 });
    });
  });

  /** The banner opens exactly what it shows: the collection's products, or the product itself. */
  function openBanner(banner: HomeBanner) {
    if (banner.kind === "collection") { openAll({ category: "", collection: banner.id }); return; }
    const item = cardOf(catalog, banner.id);
    if (item) openProduct(item);
  }
  // The catalogue's entry is memoized: everything it is handed keeps its identity between renders.
  const openBannerStable = useStableCallback(openBanner);
  const openAllStable = useStableCallback(openAll);
  const openHomeOffers = useStableCallback(() => {
    go("products");
    openAll({ category: "", offersOnly: true });
  });
  // «أضيفي الباقة» on the home (8 December 2026): one more set of the bundle's pieces in the cart; the cart pulses once.
  const addComboStable = useStableCallback((id: string) => {
    const combo = readCombos(catalog.combos).find((entry) => entry.id === id);
    if (!combo) return;
    if (sales.pending || !sales.ready) {
      bagHints.emit({ type: "reject", at: Date.now() });
      toast.show({ title: "لم تُضف الباقة", message: "أكملي التحقق من الطلب السابق أولاً.", meaning: "problem" });
      return;
    }
    const next = addCombo(sales.cart, combo, (pid) => !!cardOf(catalog, pid), profits);
    if (!next) { toast.show({ title: "لم تُضف الباقة", message: "أحد منتجاتها لم يعد في الكتالوج. حدّثي الكتالوج ثم حاولي مجدداً.", meaning: "problem" }); return; }
    sales.changeCart(next);
    setEmptyCartHint(false);
    pulseCart();
    AccessibilityInfo.announceForAccessibility(`أُضيفت الباقة إلى السلة: ${combo.title}`);
  });
  const retry = useStableCallback(() => void run(refresh));
  const launchTool = (next: CollectionTool) => {
    setToolsVisited(true);
    setCollectionTool(next);
  };
  const openPlus = () => push({k:"programme"});
  const catalogRefresh = async () => {
    if (!locked.current) await run(() => syncLight({catalogue:true,background:false}));
  };
  const fastReady = sales.owner === owner && sales.ready && !busy && !sales.pending && !sales.sending &&
    !sales.storageError && !prefs.hideAmounts && !sales.ad && !sales.fromBalance && prefsRead === prefKey;
  // Never apply an undo to a newer cart, another seller or an expired quote.
  const undoFast = useStableCallback((before:Item[], after:Item[], line:Item, seller:string, supervisor:boolean) => {
    if (!mounted.current || owner!==seller || supervisorSale!==supervisor) return;
    const current = shownCatalog.products.find(p=>p.id===line.product_id);
    if (!fastReady || sales.cart!==after || !current || !directSale(current,profits[current.id],line,availability)
      || (current.max_order_qty!=null && line.qty>current.max_order_qty))
      return toast.show({title:"تغيّرت السلّة أو بيانات المنتج. راجعي الكمية.",meaning:"attention"});
    sales.changeCart(before);
    pulseCart();
  });
  const collection = useCollectionState({
    catalog:shownCatalog, cart:sales.cart, profits, available:availability,
    enabled:fastReady,
    edit:homeShown?quickFromHome:quickFromCatalog,
    save:line => {
      const current=sales.cart.find(p=>p.product_id===line.product_id);
      const card=cardOf(shownCatalog,line.product_id);
      const more = line.qty>(current?.qty??0);
      saveItem(line);
      if (homeShown && more && card) landFromCard({id:card.id,name:card.name,qty:line.qty},cardFrames.get(card.id)??null);
      else if (more) pulseCart();
    },
    remove:id=>{
      const before=sales.cart, line=before.find(p=>p.product_id===id);
      if (!line || !fastReady) return;
      const after=before.filter(p=>p.product_id!==id);
      sales.changeCart(after);
      toast.show({title:"حُذف المنتج من السلة",meaning:"done",durationMs:4800,
        action:{label:"تراجع",onPress:()=>undoFast(before,after,line,owner,supervisorSale)}});
    },
    problem:message => toast.show({meaning:"problem", title:"راجعي السلة",message}),
    compare:(product,results)=>launchTool({kind:"compare",product,results}),
    message:()=>launchTool({kind:"message"}),
    favorites:()=>openAll({category:"",favorites:true}),
    offers:()=>openAll({category:"",offersOnly:true}),
    refresh:catalogRefresh,
  });
  const catalogueOptions: { key: string; icon: LucideIcon; title: string; body: string; run: () => void }[] = [
    { key: "directory", icon: LayoutGrid, title: "دليل التصنيفات", body: `${catalog.categories.length} تصنيف، بالشبكة أو البطاقات أو القائمة`, run: () => setProductsView("directory") },
    { key: "all", icon: Store, title: "كل المنتجات", body: "مع البحث والفلاتر والترتيب", run: () => openAll({ category: "" }) },
    { key: "favorites", icon: Heart, title: "المفضلة", body: prefs.favorites.length ? `${prefs.favorites.length} منتج في مفضلتك` : "لم تضيفي منتجات إلى المفضلة بعد", run: () => openAll({ category: "", favorites: true }) },
    ...(personalOffers.length ? [{ key: "offers", icon: Tag, title: "العروض", body: `${personalOffers.length} عرض للتسوق من الرصيد`, run: () => push({ k: "offers" }) }] : []),
    {key:"compare",icon:ArrowLeftRight,title:"مقارنة منتجين",body:"قارني الكميات والهدايا وسعر الزبونة",run:()=>collection.compare()},
    {key:"message",icon:ClipboardList,title:"طلب من رسالة",body:"راجعي المنتجات والخيارات قبل الإضافة",run:collection.message},
    {key:"deals",icon:Tag,title:"عروض المنتجات",body:"العروض السارية في المعرض",run:collection.offers},
    ...(desktop?[
      {key:"home",icon:Store,title:"الرئيسية",body:"مهام اليوم",run:()=>go("home")},
      {key:"orders",icon:ClipboardList,title:"طلباتي",body:"متابعة الطلبات",run:()=>go("orders")},
      {key:"create",icon:ShoppingBag,title:"طلب جديد",body:"بدء طلب من السلة",run:newOrder},
      {key:"account",icon:Settings,title:"حسابي",body:"الإعدادات والحساب",run:()=>go("account")},
    ]:[]),
    {key:"plus",icon:Gift,title:"NatureCare Plus",body:"أهدافك ومكافآتك",run:openPlus},
    ...(teamSpace ? [{key:"team",icon:UsersRound,title:"فريقي",body:"إدارة الفريق وأسعار المسوّقات",run:()=>void enterTeam()}] : []),
    {key:"guide",icon:Gift,title:"دليل العروض",body:"جرّبي الهدايا والخصومات دون تعديل السلة",run:()=>setGuide("guide")},
    {key:"tour",icon:LayoutGrid,title:"جولة في الجديد",body:"المعرض والبيع السريع وأدوات الطلب",run:()=>setGuide("tour")},
    ...(availability?[{key:"alerts",icon:Tag,title:"تنبيهات التوفّر",body:"تابعي المنتجات التي طلبتِ تنبيهاً لها",run:()=>setWatchesOpen(true)}]:[]),
    {key:"refresh",icon:RefreshCw,title:"تحديث المنتجات",body:"مزامنة التغييرات الأخيرة",run:()=>void catalogRefresh()},
    { key: "display", icon: SlidersHorizontal, title: "تفضيلات العرض", body: "طريقة عرض السعر وشكل السلة", run: () => setStorefrontOpen(true) },
  ];

  function closeLogout() {
    dispatchLeaving({ type: "close" });
    setLogoutOpen(false);
    setDraftSaveFailed(false);
    setError("");
  }
  function confirmLogout(skipDraft = false) {
    dispatchLeaving({ type: "confirm" });
    void run(async () => {
      if (!skipDraft) {
        try { await sales.flushDraft(); }
        catch {
          setDraftSaveFailed(true);
          throw Error("تعذّر حفظ آخر تعديلات السلة على الجهاز.");
        }
      }
      await logout();
    }).then((ok) => { if (mounted.current) dispatchLeaving({ type: "result", ok }); });
  }


  const [assistant, setAssistant] = useState<{ scope: string; context: Launch }>();
  const closeAssistant = useCallback(() => setAssistant(undefined), []);
  const webTrial = server.production && Platform.OS === "web" && typeof location !== "undefined" &&
    location.origin === "https://web.nature-care.net";
  const personalContext = !inTeam && !notificationVisible && sellerWorkspace(supervisorSale, profile);
  const roleKey = supervisorSale ? "supervisor" : "marketer";
  const trialKey = JSON.stringify([owner, roleKey, catalog.team_id]);
  const [trial, setTrial] = useState<{ key: string; allowed: boolean }>();
  const checkTrial = webTrial && personalContext && !offline && trial?.key !== trialKey &&
    (top?.k === "product" || top?.k === "order" || top?.k === "programme");
  // No request at cold start or while browsing lists. Check once per workspace,
  // then recheck on opening the assistant and on every server operation.
  useEffect(() => {
    if (!checkTrial) return;
    const controller = new AbortController();
    const settle = (allowed: boolean) => {
      if (!controller.signal.aborted) setTrial({ key: trialKey, allowed });
    };
    void import("./natureAi").then(({ resolveWorkspace }) =>
      resolveWorkspace(owner, roleKey, catalog.team_id, controller.signal),
    ).then(() => settle(true), () => settle(false));
    return () => controller.abort();
  }, [checkTrial, trialKey, owner, roleKey, catalog.team_id]);
  const personalLab = personalContext && (!server.production ||
    (webTrial && trial?.key === trialKey && trial.allowed));
  const scopeKey = JSON.stringify([owner, catalog.team_id, profile.team, supervisorSale, top?.k, top && "id" in top ? top.id : ""]);
  if (assistant && (assistant.scope !== scopeKey || !personalLab)) setAssistant(undefined);
  const dayStamp = [lanes.ordersAt, lanes.clubAt, lanes.noticesAt, resumedAt].join(".");
  // A previously opted-in home reminder checks the same private workspace
  // itself, before rendering. Do not require opening a product first.
  const initiative = (focus?: string, productFocus = false) =>
    (personalLab || (!focus && webTrial && personalContext)) && !assistant && !busy && !portalOverlay &&
    !studio && !offline && prefsRead === prefKey && !prefs.hideAmounts && !protection.locks.wallet ? (
      <React.Suspense fallback={null}>
        <DayCard key={scopeKey + (focus ?? "")} owner={owner} supervisor={supervisorSale} catalog={shownCatalog}
          stamp={dayStamp} focus={focus} productFocus={productFocus}
          review={day => {
            if (webTrial) setTrial({ key: trialKey, allowed: true });
            setAssistant({ scope: scopeKey, context: { day } });
          }} />
      </React.Suspense>
    ) : null;
  const ask = (context: Launch) => personalLab ? (
    <Button title={server.production ? (supervisorSale ? "اسألي وَردة · NatureCare AI" : "اسألي زَهرة · NatureCare AI") : "اسألي مساعدتك · NatureCare AI"} variant="secondary" testID="nature-ai-open" onPress={() => setAssistant({ scope: scopeKey, context })} />
  ) : null;
  const portalLayer = (<View ref={anchors.ref("root")} onLayout={anchors.measure} collapsable={false} pointerEvents="box-none"
    {...(process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android" ? {
      onTouchStart: () => console.info("[portal-layer]", "start", tab, inTeam, !!top),
    } : {})}
    style={[!inTeam && !top && tab==="products" && {display:"none"}, styles.portalLayer, portalArea && { top: portalArea.y, height: portalArea.height }, columnLeft > 0 && { left: columnLeft, right: columnLeft }]}>
        <PortalHost ref={portalHost} anchors={anchors} dock={accessReady && (dockPage || (!flip && !inTeam && !busy)) && teamSpace ? {
            preference: dockPage ? {mode:"orbit",side:"right"} : teamAccess, pending: teamSpace.pending,
            open: target => { if(inTeam) {setTeamVisit(v=>v+1);setTeamRequested(target ?? true);} else void enterTeam(target); },
          } : undefined} area={portalArea} reserved={portalReserved} surface={inTeam && jasmine?"orders":portalSurface} overlay={portalOverlay || (!inTeam && !top && tab==="products")} masked={plusFlying}
          memory={portal.memory} ready={portal.ready} update={portal.update} notices={activity?.notices} programme={overview.programme} open={inTeam ? (_origin,target)=>{ closeTeam(); if(target) openProgrammeFromHome(target); else push({k:"programme"}); } : openFromPortal} />
      </View>);
  const jasmineHeader = (page: "account"|"home"|"orders"|"team") => {
    const simple=page==="account", home=page==="home", condensed=viewportWidth<360, zoomed=viewportWidth<300;
    const leaveTeam=()=>{if(inTeam)closeTeam();};
    const flower = <DockSlot anchors={anchors} name={page+"plus"}/>;
    const team = teamSpace ? <DockSlot anchors={anchors} name={page+"team"}/> : null;
    const cart = <View ref={cartTarget} collapsable={false}><CartButton jewel={simple?37:31} compact
      icon={prefs.storefront.cartIcon} count={cartCount} lines={sales.cart.length}
      visit={home?homeKey:undefined} delay={headerDelay("bag")} onPress={()=>{leaveTeam();push({k:"cart"});}}/></View>;
    return <View testID="shell-header" style={[styles.header,web && styles.column,{paddingHorizontal:zoomed?2:condensed?6:13,paddingVertical:home?11:7,gap:condensed?0:2,
      minHeight:home?76:64,backgroundColor:color.ivory,borderBottomColor:color.line,borderBottomWidth:simple?0:StyleSheet.hairlineWidth}]}
      onLayout={e=>{const header=Math.round(e.nativeEvent.layout.height);if(header>0)setTopBars(b=>b.header===header?b:{...b,header});anchors.measure();}}>
      {simple ? <>
        <Txt style={styles.flex} kind="title" accessibilityRole="header" numberOfLines={1}>حسابي</Txt>
        {team}{flower}{cart}
      </> : <>
        {home?<LiveBrandMark size={zoomed?28:condensed?37:45}/>:team}
        <View style={[styles.flex,{minWidth:0,paddingHorizontal:zoomed?0:condensed?2:6}]}>
          <Txt kind="heading" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.12}
            style={[styles.brandName,{fontSize:zoomed?(home?12:11):condensed?16:home?20:18,lineHeight:condensed?23:28}]}>NatureCare</Txt>
          <Txt kind="caption" tone="soft" numberOfLines={1} maxFontSizeMultiplier={1.15}>{supervisorSale?"مشرفة الفريق":"المسوّقة"}</Txt>
        </View>
        {home&&<IconButton bare icon={Settings} label="الإعدادات" onPress={()=>go("account")} visual={<JasmineIcon name="gear" size={29}/>}/>}
        <NotificationBell jewel notices={activity?.notices} unread={activity?.unread??0} visit={home?homeKey:undefined}
          delay={headerDelay("bell")} expanded={notificationVisible}
          open={origin=>{leaveTeam();setNoticeOrigin(origin);push({k:"activity"});void refreshActivity(true).catch(()=>{});}}/>
        {cart}{!home&&flower}
      </>}
    </View>;
  };
  return (
    <SectionMotion.Provider value={web && typeof document !== "undefined" && !!Element.prototype.animate && (sharedWeb || inTeam) ? animateSection : null}>
    <CollectionContext.Provider value={collection}><AdviceProvider catalog={catalog}><OfferTime.Provider value={offerTime}><FeedbackProvider enabled={prefs.storefront.haptics}><SoundProvider level={prefs.storefront.sound} style={prefs.storefront.soundStyle}><ActionPressScope value={top?.k === "monthly"}><OrderStatusSounds orders={orders} />
      {supervisorSale && teamSpace && <FollowOrder owner={owner} walletLock={protection.locks.wallet} hidden={prefsRead !== prefKey || prefs.hideAmounts}
        onOpened={notice => { void readNotice(notice).then(() => refreshActivity()).catch(() => {}); }}
        onBell={() => {
          setTeamRequested(false);
          push({ k: "activity" });
          void refreshActivity().catch(() => {});
        }} />}
      <TeamDashboard.Provider value={setTeamDashboard}>
      {inTeam && <Animated.View style={[styles.flex, flip && face]}>
      <ScreenTransition kind="forward" initial={!flip} style={{ backgroundColor: color.ivory }}>
        {jasmine && jasmineHeader("team")}
        <TeamContent render={teamSpace.render} controls={{ flip, teamVisit, shortcut: typeof teamRequested === "string" ? teamRequested : undefined,
          destination: typeof teamRequested === "object" ? teamRequested : undefined, close: closeTeamBack, onInvalid: closeTeam, newOrder: () => { closeTeam(); newOrder(); },
          orderDensity: density, catalog, tabMode:prefs.storefront.tabMode, navSwipe:prefs.storefront.navSwipe,
          returnHome: () => { closeTeam(); go("home"); },
          openChallenges: () => { closeTeam(); openProgrammeFromHome({tab:"goals",source:"team"}); },
          walletLinks: {
            pickups: () => { closeTeam(); void run(async () => { await openWallet("pickups"); }); },
            shop: personalShop && !personalMarketer ? () => { closeTeam(); push({ k: "personalShop" }); } : undefined,
            invest: teamInvestOpen ? () => { closeTeam(); openInvestFromHome(); } : undefined,
          },
          openRewards: () => { closeTeam(); openProgrammeFromHome({ tab: "rewards", section: "store" }); },
          logout: () => { setTeamRequested(false); setError(""); dispatchLeaving({ type: "press" }); setLogoutOpen(true); },
          hidden: prefsRead !== prefKey || prefs.hideAmounts,
          setHidden: (v) => savePrefs({ ...prefs, hideAmounts: v }) }} />
      {jasmine && portalLayer}
      </ScreenTransition></Animated.View>}
      </TeamDashboard.Provider>
      {/* The animated return can write opacity 1 even while the team is active. Keep hiding on a
          separate native view so a retained storefront never covers the team or receives its taps. */}
      <View collapsable={false} style={inTeam ? parkedGallery : styles.flex} {...(inTeam && parkedProps)}>
      <Animated.View ref={rootView} {...touchHandlers} accessibilityElementsHidden={inTeam} importantForAccessibility={inTeam ? "no-hide-descendants" : "auto"} collapsable={false} style={[{ flex: 1, backgroundColor: !top && tab==="products" ? collectionColor.ivory : color.ivory }, Platform.OS === "web" && styles.webClip, flip && face, !flip && teamReturn]}
      {...(process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1" && Platform.OS === "android" && tab === "home" && !top && !inTeam ? {
        onTouchStartCapture: ({ nativeEvent: { target, pageX, pageY } }: GestureResponderEvent) => {
          touchHandlers?.onTouchStartCapture();
          const tag = typeof target === "number" ? "#" + target.toString(16) : "unknown";
          console.info("[home-window]", "capture", tag, "page", pageX, pageY, "density", PixelRatio.get());
        },
      } : {})}
      onTouchStart={Platform.OS === "web" ? undefined : (e) => { lastTap.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, at: Date.now() }; }}>
      {/* The catalogue's entry draws its brand bar instead (options, logo and cart, with the product search inside it). */}
      {homeShown && <View onLayout={(e) => { const band = Math.round(e.nativeEvent.layout.height); if (band > 0) setTopBars((b) => (b.band === band ? b : { ...b, band })); }}>
        <ProductsBand gutter={homeLayout(columnWidth(viewportWidth, Platform.OS), viewportHeight, fontScale).gutter} query={homeQuery} setQuery={setHomeQuery}
        placeholder={category ? searchScope(catalog, category).placeholder : "ابحثي عن منتج أو علامة تجارية"} inputRef={searchInput}
        favorites={collection.favorites} plus={openPlus} team={teamSpace ? () => void enterTeam() : undefined}
        filters={()=>setHomeFilter(true)}
        options={<IconButton icon={Menu} dark bare visual={jasmine ? <JasmineIcon name="menu" size={viewportWidth<360?22:26}/> : undefined} label="خيارات الكتالوج" onPress={() => setOptionsOpen(true)} />}
        cart={<View ref={cartTarget} collapsable={false}><BrandCart jewel={jasmine?33:undefined} icon={prefs.storefront.cartIcon} count={cartCount} lines={sales.cart.length}
          onPress={() => push({ k: "cart" })} /></View>} /></View>}
      {/* The investment section draws its own header (its screens have their own titles and Back). */}
      {/* The product sheet leaves the brand bar visible behind it. The bag
          stays live so the photo lands on its actual drawing and the count
          changes in place. In a short landscape window it joins the title. */}
      {top?.k==="product" && viewportHeight>520 && <View style={{backgroundColor:collectionColor.heroFrom}}>
        <View style={[rtlRow,web && styles.column,{height:viewportHeight<=660?44:51,paddingHorizontal:5,justifyContent:"space-between"}]}>
          <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={[rtlRow,{width:viewportWidth<360?79:94,justifyContent:"space-around",opacity:.45}]}>
            <Menu size={21} color={collectionColor.onHero} />
            <Txt style={{fontFamily:font.wordmark,fontSize:viewportWidth<360?13:16,color:collectionColor.heroAccent}}>Plus</Txt>
          </View>
          <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[rtlRow,{opacity:.45,gap:5}]}>
            <LiveBrandMark fallback={require("../../assets/collection/sprout.webp")} size={viewportWidth<360?19:23} />
            <Txt numberOfLines={1} maxFontSizeMultiplier={1.1} style={{color:collectionColor.onHero,fontFamily:font.wordmark,fontSize:viewportWidth<360?18:22}}>NatureCare</Txt>
          </View>
          <View style={[rtlRow,{width:viewportWidth<360?79:94,justifyContent:"flex-end"}]}>
            {teamSpace && <UsersRound size={20} color={collectionColor.onHero} opacity={.45} aria-hidden />}
            <View ref={cartTarget} collapsable={false}><BrandCart jewel={jasmine?33:undefined} icon={prefs.storefront.cartIcon} count={cartCount} lines={sales.cart.length}
              onPress={() => push({k:"cart"})} /></View>
          </View>
        </View>
      </View>}
      {jasmine && !top && tab!=="products" && !inTeam ? jasmineHeader(tab) : !homeShown && <View testID="shell-header" style={[styles.header,top?.k==="product" && {minHeight:64,paddingVertical:2,paddingTop:10,paddingHorizontal:8,borderTopLeftRadius:25,borderTopRightRadius:25,backgroundColor:collectionColor.surface,borderBottomWidth:1,borderBottomColor:collectionColor.line}, ((!top && tab === "home") || top?.k === "programme") && styles.homeHeader, narrowHeader && { paddingHorizontal: space.md }, web && styles.column, (top?.k === "telecom" || top?.k === "invest" || top?.k === "showcase" || top?.k === "chats") && { display: "none" }]}
        onLayout={(e) => { const header = Math.round(e.nativeEvent.layout.height); if (!top && header > 0) setTopBars((b) => (b.header === header ? b : { ...b, header })); }}>
        <View style={styles.headerTitle}>
          {top?.k === "product" && <IconButton icon={SlidersHorizontal} selected slim label="تفضيلات العرض" onPress={()=>setStorefrontOpen(true)} />}
          {top?.k !== "product" && top?.k !== "programme" && (top || productsSub) && <IconButton icon={ChevronRight} label="رجوع" onPress={top ? pop : () => setProductsView("home")} />}
          {!top && tab === "home" ? (
            <HeaderFade style={styles.headerTitle}>
              <LiveBrandMark size={narrowHeader ? 40 : 46} />
              {/* The wordmark never shows cut: below 300 px (a zoomed page) the mark and the caption carry the name. */}
              <View style={[styles.flex, { minWidth: 0 }]} accessible={tinyHeader && !teamSpace} accessibilityRole={tinyHeader ? "header" : undefined} accessibilityLabel={tinyHeader && !teamSpace ? "NatureCare، المسوّقة" : undefined}>
                {!tinyHeader && <Txt kind="heading" accessibilityRole="header" maxFontSizeMultiplier={1.2} style={[styles.brandName, viewportWidth < 380 && { fontSize: 17 }]} numberOfLines={1}>NatureCare</Txt>}
                <Txt kind="caption" tone="soft" {...(web ? { numberOfLines: 1, maxFontSizeMultiplier: 1.2 } : {})} style={styles.noLetterWrap}>{teamSpace || profile.role === "supervisor" ? "مشرفة الفريق" : "المسوّقة"}</Txt>
              </View>
            </HeaderFade>
          ) : top?.k === "programme" ? (
            // NatureCare Plus: its lotus and stacked wordmark are the screen's one title.
            <View style={styles.flex}><PlusMark compact={viewportWidth < 380} veiled={plusFlying} onPlaced={placePlusMark} /></View>
          ) : top?.k === "product" ? (
            // The name, once it has scrolled away from the page (one line; the page keeps it whole), faded in over
            // «تفاصيل المنتج» in 160ms ease-out, and back. Reduced motion keeps the fade: it explains the change.
            <Landing key={productNamed ? "name" : "screen"} style={styles.flex}
              ms={160} gentle>
              <Txt kind={productNamed ? "heading" : "title"} numberOfLines={1} style={[styles.screenTitle,{fontSize:17,textAlign:"center",fontFamily:font.bold}]} accessibilityRole="header" testID="product-header-title">
                {productNamed && product ? product.name : "تفاصيل المنتج"}
              </Txt>
            </Landing>
          ) : <HeaderFade key={title} style={styles.flex}><Txt kind="title" numberOfLines={top?.k === "ads" ? undefined : header.titleLines} style={[styles.flex, styles.screenTitle]} accessibilityRole="header" testID="shell-title">
            {title}
          </Txt></HeaderFade>}
        </View>
        {/* The settings entry includes the separate home-card customisation screen. */}
        {/* Below 360 px «حسابي» in the tab bar is the settings entry: the wordmark keeps the room. */}
        {!top && tab === "home" && !narrowHeader && <IconButton icon={Settings} label="الإعدادات" onPress={() => go("account")}
          brand={{ name: "settings", size: 22, color: color.brand, visit: homeKey, delay: headerDelay("gear"), saves: true, recall: true }} />}
        {!top && tab === "home" && <NotificationBell notices={activity?.notices} unread={activity?.unread ?? 0} visit={homeKey} delay={headerDelay("bell")} expanded={notificationVisible}
          open={(origin) => { setNoticeOrigin(origin); push({ k: "activity" }); void refreshActivity(true).catch(() => {}); }} />}
        {top?.k === "cart" && teamSpace && <TeamEntry pending={teamSpace.pending} onOpen={() => void enterTeam()} />}
        {top?.k === "cart" && <View testID="cart-state" accessible accessibilityRole="text" accessibilityLiveRegion="polite"
          accessibilityLabel={`السلة، ${cartCount} قطعة`} style={[styles.cartState, { backgroundColor: color.brandSoft }]}>
          <CartStateMark icon={prefs.storefront.cartIcon} count={cartCount} lines={sales.cart.length} visit={cartVisit ? `cart:${cartVisit}` : undefined} /><Txt kind="small" tone="brand" numeric>{cartCount}</Txt>
        </View>}
        {top?.k==="product" && <>
          <View style={{position:"absolute",top:6,alignSelf:"center",left:"50%",marginLeft:-20,height:4,width:40,borderRadius:2,backgroundColor:collectionColor.line}}/>
          <IconButton icon={X} slim selected label="رجوع" onPress={pop} />
        </>}
        {(top?.k !== "product" || viewportHeight<=520) && top?.k !== "cart" && top?.k !== "checkout" && top?.k !== "telecom" && top?.k !== "ads" && <View ref={cartTarget} collapsable={false}><CartButton jewel={jasmine && !top && tab==="products" ? 33 : undefined} compact={top?.k === "product" || top?.k === "programme" || (!top && tab === "home") || header.compactCart} icon={prefs.storefront.cartIcon} count={cartCount} lines={sales.cart.length}
          visit={!top && tab === "home" ? homeKey : undefined} delay={headerDelay("bag")} onPress={() => push({ k: "cart" })} /></View>}
        {top?.k === "programme" && viewportWidth >= 340 && <NotificationBell notices={activity?.notices} unread={activity?.unread ?? 0}
          expanded={notificationVisible} open={(origin) => { setNoticeOrigin(origin); push({ k: "activity" }); void refreshActivity(true).catch(() => {}); }} />}
        {top?.k === "programme" && <IconButton icon={ChevronRight} label="رجوع" onPress={pop} />}
      </View>}
      <WebColumn>
      {!top && (tab === "home" || (Platform.OS === "android" && tab === "orders")) && <UpdateNotice />}
      {!top && tab === "home" && !shownOffline && chats.unread > 0 && <View style={{ paddingHorizontal: space.md }} testID="home-chats">
        <ChatsNote unread={chats.unread} open={() => push({ k: "chats" })} /></View>}
      {((!top && tab === "products") || top?.k === "product" || top?.k === "cart") && <AvailabilityNotice offline={shownOffline} />}
      {!shownOffline && pricesShown && shownUnconfirmedAt !== undefined && <PriceCheckNotice since={shownUnconfirmedAt} />}
      {shownOffline && <OfflineBanner syncedAt={cachedAt ?? unconfirmedAt ?? syncedNow} waiting={queueCounts.waiting} asks={queueAsks} checking={checking} retry={() => void check()}
        openQueue={tab === "orders" && !top ? undefined : () => go("orders")} />}
      {!shownOffline && queueCounts.attention > 0 && !(tab === "orders" && !top) && <View style={{ paddingHorizontal: space.md }}>
        <Banner tone="warning" message={queueCounts.attention === 1 ? `طلب محفوظ على ${Platform.OS === "web" ? "هذا الجهاز" : "الهاتف"} يحتاج مراجعتك قبل إرساله.` : `${queueCounts.attention} طلبات محفوظة تحتاج مراجعتك قبل إرسالها.`}
          action={{ title: "عرض", onPress: () => go("orders") }} /></View>}
      {sales.pending && !sales.sending && top?.k !== "checkout" && <View style={{ paddingHorizontal: space.md }}><Banner tone="warning" message="لديكِ طلب لم يصلنا تأكيد استلامه. تحققي منه قبل إنشاء طلب جديد." action={{ title: "تحقق الآن", onPress: openCheckout }} /></View>}
      {!!sales.storageError && <View style={{ paddingHorizontal: space.md }}><Banner tone="danger" message={sales.storageError} /></View>}
      </WebColumn>
      <View ref={contentView} style={{ flex: 1 }} onLayout={(e) => { contentView.current?.measureInWindow((x, y, width, height) => { const span = columnSpan(width, Platform.OS); contentBox.current = { x: x + span.left, y, width: span.right - span.left, height }; }); const { width, height, y } = e.nativeEvent.layout; setContentArea((a) => a && a.width === width && a.height === height && a.y === y ? a : { width, height, y }); }}>
      {/* A wide browser window: the screens read in the centred column, like the header above and the bar below. */}
      <View style={[{ flex: 1 }, web && styles.column, web && homeShown && {maxWidth:desktop?.span ?? "100%"}]} onTouchStart={() => portalHost.current?.touched()}>
        {revalidating && <RefreshStrip />}
        {/* Tabs stay mounted so scroll position, filters and the search text survive moving around. */}
        <PortalInset.Provider value={tabInset}>
        <TabPane shown={tab === "home" && !top} enter={paneEnter} delay={paneDelay}>
          <HomeScreen trackScroll={trackHomeScroll}
            jasminePlus={jasmine ? <DockSlot anchors={anchors} name="homeplus"/> : undefined}
            jasmineTeam={jasmine && teamSpace ? <DockSlot anchors={anchors} name="hometeam"/> : undefined}
            jasmineHide={prefsRead !== prefKey || protection.locks.wallet ? undefined : ()=>savePrefs({...prefs,hideAmounts:!prefs.hideAmounts})}
            jasmineCustomize={openPersonal} jasmineMotion={homeMotion} openPlus={openPlusFromHome} openTeam={teamSpace ? openTeamFromHome : undefined} onJasmineScroll={anchors.measure} limitedOffers={<HomeLimitedOffers catalog={shownCatalog} cart={sales.cart} favorites={prefs.favorites} profits={profits}
            hideAmounts={prefsRead !== prefKey || prefs.hideAmounts || protection.locks.wallet} priceDisplay={prefs.storefront.priceDisplay} open={openProduct}
            quickAdd={quickFromHome} toggleFavorite={toggleFav} openAll={openHomeOffers} frame={frameCard} reportBottom={reportOfferBottom}
            here={!inTeam && tab === "home" && !top && !quick && !notificationVisible && !personalOpen && !appearanceOpen && !storefrontOpen} />}
            offersEntry={<>{!top && tab === "home" && initiative()}{offersEntry}</>} wallet={overview.wallet} programme={overview.programme} openProgramme={openProgrammeFromHome} openInvest={openInvestFromHome} owner={owner} profile={profile} catalog={shownCatalog} orders={orders} cartCount={cartCount} hideAmounts={prefsRead !== prefKey || prefs.hideAmounts || protection.locks.wallet}
            trackingRows={liveOrders.rows} trackingStale={liveOrders.stale}
            priceDisplay={prefs.storefront.priceDisplay} profits={profits} pausePromotions={prefs.storefront.pausePromotions}
            active={!inTeam && tab === "home" && !top && !notificationVisible && !personalOpen && !appearanceOpen && !storefrontOpen} revised={lanes.walletAt} openPromotion={openPromotion}
            homeLayout={personal} openTelecom={telecom} homeTaskKinds={prefs.storefront.homeTaskKinds} pickupShortcut={prefs.storefront.homePickupShortcut} openPickups={() => void run(async () => { await openWallet("pickups"); })} openWallet={() => void openWallet().catch(() => {})}
            actionCards={[...(prefs.storefront.homeTaskKinds.includes("pricing") ? approvalNotice(pricingRequests) : []), ...(prefs.storefront.homeTaskKinds.includes("followup") ? followupCards() : []),
              ...extraAttention.filter((item) => prefs.storefront.homeTaskKinds.includes(item.kind)).map((item) => <TaskAction key={item.id} title={item.title} body={item.body}
                icon={item.kind === "pickup" ? ReceiptText : Gift} onPress={() => {
                  if (item.kind === "pickup") void openWallet("pickups", item.receipt).catch(() => {});
                  else push({ k: "programme", focus: { tab: "rewards", section: "store", at: Date.now() } });
                }} />)]} actionCount={pricingRequests.length + extraAttention.length + (activity?.followups.filter((task) => orders.some((order) => order.id === task.order_id)).length ?? 0)} openActions={() => push({ k: "activity" })} managedFollowups={!!activity}
            startOrder={() => (cartCount || sales.pending ? newOrder() : browse(""))} browse={browse} openProduct={openProduct}
            openOrder={(id) => { setTab("orders"); setLayers([{ k: "order", id }]); }} goOrders={() => go("orders")}
            catalogLoading={catalogWaiting} catalogProblem={parts.catalog.error} retryCatalog={retryParts} />
        </TabPane>
        <TabPane gallery shown={homeShown} enter={paneEnter} delay={paneDelay}>
          <View style={[{flex:1}, desktop && {flexDirection:"row-reverse",direction:"ltr",paddingTop:16,gap:desktop.gap}]}>
          {desktop && <DesktopMenu supervisor={supervisorSale} hidden={prefs.hideAmounts || protection.locks.wallet}
            counts={{directory:shownCatalog.categories.length,all:shownCatalog.products.length,favorites:prefs.favorites.length}}
            actions={{
              directory:()=>setProductsView("directory"), all:()=>openAll({category:""}), favorites:collection.favorites,
              deals:collection.offers,
              groups:shownCatalog.collections?.length?()=>openAll({category:"",collection:shownCatalog.collections?.[0]?.id}):undefined,
              alerts:availability?()=>setWatchesOpen(true):undefined,
              guide:()=>setGuide("guide"),tour:()=>setGuide("tour"),
              drafts:hasDraft?()=>push({k:"cart"}):undefined,
              compare:()=>collection.compare(),message:collection.message,
              assistant:()=>openPricing("desk"),templates:()=>openPricing("library"),prices:()=>openPricing("waiting"),
              display:()=>setStorefrontOpen(true),
            }} />}
          <ProductsHome catalog={shownCatalog} cart={sales.cart} favorites={prefs.favorites} profits={profits} hideAmounts={prefs.hideAmounts}
            priceDisplay={prefs.storefront.priceDisplay} category={category} setCategory={setCategory} query={homeQuery} setQuery={setHomeQuery}
            open={openProduct} quickAdd={quickFromHome} toggleFavorite={toggleFav} openAll={openAllStable}
            openBanner={openBannerStable} frame={frameCard} here={homeShown && !quick && !optionsOpen} loading={catalogWaiting || (busy && !catalog.products.length)}
            selling filterOpen={homeFilter && homeShown} closeFilter={()=>setHomeFilter(false)}
            actions={prefs.hideAmounts ? <PricingEntry waiting={0} hidden showSettings={()=>go("account")} /> : customerTools}
            failed={parts.catalog.error ?? (!catalog.products.length && error ? error : undefined)} onRetry={parts.catalog.error ? retryParts : retry} addCombo={addComboStable} design={templates.length ? (id) => setStudio({ from: studioOrigin, id }) : undefined} />
          </View>
        </TabPane>
        <TabPane shown={tab === "products" && !top && productsView === "directory"} enter={paneEnter} delay={paneDelay}>
          <CategoriesScreen visibleTab={tab === "products" && !top && productsView === "directory"} offersEntry={offersEntry} catalog={shownCatalog} loading={catalogWaiting} problem={parts.catalog.error} retry={retryParts}
            layout={prefs.storefront.categoryLayout} setLayout={(categoryLayout) => savePrefs({ ...prefs, storefront: { ...prefs.storefront, categoryLayout } })}
            browse={(id) => { if (!id) { openAll({ category: "" }); return; } setCategory(id); setHomeQuery(""); setProductsView("home"); }} />
        </TabPane>
        <TabPane gallery shown={catalogueShown} enter={paneEnter} delay={paneDelay}>
          <CatalogScreen key={catalogueVisit} here={catalogueShown && !quick} offersOnly={offersOnly} catalog={shownCatalog} cart={sales.cart} favorites={prefs.favorites} toggleFavorite={toggleFav} open={openProduct}
            quickAdd={quickFromCatalog} profits={profits} category={category} setCategory={setCategory} openCategories={() => setProductsView("directory")} hideAmounts={prefs.hideAmounts}
            priceDisplay={prefs.storefront.priceDisplay} display={collection.fast ? {...(prefs.catalogue ?? defaultDisplay),view:"list"} : prefs.catalogue ?? defaultDisplay}
            initialCollection={catalogStart.collection} initialQuery={catalogStart.query} initialFavorites={catalogStart.favorites} initialSort={catalogStart.sort}
            setDisplay={(value) => {
              if (collection.fast && value.view === "grid") collection.setFast(false);
              savePrefs({ ...prefs, catalogue: cataloguePreference(collection.fast, prefs.catalogue ?? defaultDisplay, value) });
            }} onRetry={parts.catalog.error ? retryParts : () => void run(refresh)}
            loading={catalogWaiting} problem={parts.catalog.error} />
        </TabPane>
        <TabPane shown={tab === "orders" && !top} enter={paneEnter} delay={paneDelay}>
          {orderBrowser()}
        </TabPane>
        <TabPane shown={tab === "account" && !top} enter={paneEnter} delay={paneDelay}>
          {!top && tab === "account" && <UpdateNotice settings />}
          {!top && tab === "account" && <InstallEntry settings />}
          <AccountScreen openTelecom={telecom} owner={owner} teamAccess={accessReady ? {
              name: teamModes[teamAccess.mode], configure: () => setAccessOpen(true), open: () => void enterTeam(),
            } : undefined} active={tab === "account" && !top} openLevel={() => push({ k: "programme", focus: { tab: "rewards", section: "level", at: Date.now() } })} overview={overview} saveCard={async (accountCard) => { const next = { ...prefs, storefront: { ...prefs.storefront, accountCard } }; await persistPreferences(next); setPrefs(next); }} profile={profile} orders={orders}
            hideAmounts={prefsRead !== prefKey || prefs.hideAmounts} amountsLocked={protection.locks.wallet}
            setHideAmounts={prefsRead === prefKey ? (v) => savePrefs({ ...prefs, hideAmounts: v }) : undefined}
            onRefresh={() => (locked.current ? null : run(refresh).then((ok) => {
              // Her screen stays (the stale banner says what is shown); the toast says the refresh itself failed.
              if (!ok) toast.show({ title: "تعذّر التحديث", message: "ما ترينه آخر نسخة وصلت. أعيدي المحاولة بعد قليل.", meaning: "problem" });
              return ok;
            }))} onLogout={() => { setError(""); dispatchLeaving({ type: "press" }); setLogoutOpen(true); }} busy={busy} version={version}
            secured={protection.locks.app || protection.locks.wallet || protection.locks.payout} appliedTheme={appearance.theme} leaving={leaving}
            openSettings={(view) => push(view ? { k: "settings", view } : { k: "settings" })} openCustomers={() => push({ k: "customers" })} openShowcase={() => push({ k: "showcase" })}
            openChats={chats.phase === "ready" || chats.phase === "failed" ? () => push({ k: "chats" }) : undefined} chatsUnread={chats.unread}
            openPersonalShop={personalShop && !personalMarketer ? () => push({ k: "personalShop" }) : undefined} openWallet={() => void openWallet().catch(() => {})} openPickups={() => void run(async () => { await openWallet("pickups"); })} openProgramme={() => push({ k: "programme" })} openRewards={() => push({ k: "programme", focus: { tab: "rewards", section: "store", at: Date.now() } })} customize={openPersonal} appearance={() => setAppearanceOpen(true)}
            openStorefrontSettings={() => setStorefrontOpen(true)} storefront={prefs.storefront} revised={lanes.walletAt} />
        </TabPane>
        </PortalInset.Provider>
        <PortalInset.Provider value={listInset}>
        {top && top.k !== "activity" && (
          // Keyed by the top screen's own place in the stack: the notification centre opening over it (or closing) is not a
          // new screen, so it is never mounted again underneath (its state, scroll and any celebration stay as they are).
          // Reanimated's web exit retains the children. Remove Ads immediately so a fast reopening cannot leave an old
          // balance or campaign controls alongside the next workspace.
          <Animated.View key={(notificationVisible ? layers.length - 1 : layers.length) + (top.k === "product" || top.k === "order" ? top.id : top.k)}
            entering={sharedWeb || !web || arrival ? undefined : top.k === "programme" && top.via === "portal" ? (motionReduced ? PORTAL_FADE : undefined) : layerEntering(prefs.storefront.transition, motion, motionReduced, columnArea, !topBefore.current)}
            exiting={sharedWeb || plusClosing || top.k === "ads" ? undefined : layerExiting(prefs.storefront.transition, motion, motionReduced)} style={{ flex: 1 }} ref={webUnpin} testID="shell-layer">
            <LayerArrival arrival={arrival} landing={layerIn}>
            {top.k === "product" && (product ? <ProductScreen expanded={expanded} askAssistant={id => <>{initiative(id, true)}{ask({ product: id })}</>} onStudio={templates.some(t => (!t.spec.product || t.spec.product === product.id || product.options?.some(o => o.id === t.spec.product)) && (!t.spec.category || t.spec.category === product.category_id)) ? (id, profit) => setStudio({ from: studioOrigin, id, profit }) : undefined} catalog={catalog} product={product} current={sales.cart.find((i) => i.product_id === product.id)} cart={sales.cart} hideAmounts={prefs.hideAmounts}
              memory={productViews.current[productViewKey(owner, product.id)]} rememberView={(value) => { productViews.current[productViewKey(owner, product.id)] = value; }}
              priceDisplay={prefs.storefront.priceDisplay} refreshPrice={retry}
              profitMap={profits} savedPrice={savedPrice} remembered={profits[product.id]}
              category={catalog.categories.find((place) => place.id === product.category_id)?.name}
              favorite={prefs.favorites.includes(product.id)} toggleFavorite={() => toggleFav(product.id)} nameShown={setProductNamed}
              related={relatedOf(catalog, product)}
              sameCategory={catalog.products.filter((item) => item.category_id === product.category_id && item.id !== product.id).slice(0, 3)}
              open={openProduct}
              openCart={() => push({ k: "cart" })}
              save={saveItem} /> : catalogWaiting ? <ProductTemplate />
              : parts.catalog.error ? <RegionProblem title="تعذّر تحميل المنتج" message={parts.catalog.error} retry={retryParts} testID="product-problem" />
              : <Banner tone="danger" message="لم يعد هذا المنتج متاحاً في الكتالوج." />)}
            {top.k === "offers" && <OffersScreen offers={personalOffers} hidden={prefs.hideAmounts} onPick={pickOffer} />}
            {top.k === "personalShop" && <PersonalShop initialView={top.view} owner={owner} hidden={prefs.hideAmounts} walletLock={protection.locks.wallet} requireVerification={protection.locks.payout} onChanged={touchLanes} />}
            {top.k === "settings" && <AccountSettings key={top.view ?? "profile"} view={top.view} protection={protection} amounts={{ hidden: prefs.hideAmounts, set: (v) => savePrefs({ ...prefs, hideAmounts: v }) }} profile={profile} onChanged={() => { void syncLight().catch(() => {}); }} />}
            {top.k === "programme" && <ProgrammeScreen key={owner} owner={owner} revised={lanes.clubAt} assistant={personalLab?()=>setAssistant({scope:scopeKey,context:{}}):undefined} supervisor={profile.role === "supervisor"} walletLock={protection.locks.wallet} requireVerification={protection.locks.payout} name={profile.name} hidden={prefsRead !== prefKey || prefs.hideAmounts || protection.locks.wallet} onChange={() => { void syncLight().catch(() => {}); }} onNewOrder={newOrder}
              onWallet={() => { void openWallet("statement"); }} onMonthly={() => push({ k: "monthly" })}
              onOpenOrder={(id) => push({ k: "order", id })} focus={top.focus} covered={notificationVisible} cached={overview.programme} onInvest={openInvestRoute} onAds={openAdsRoute} onStudio={templates.length ? () => setStudio({ from: studioOrigin }) : undefined}
              arrival={top.via === "portal" && !motionReduced ? "portal" : undefined} portal={portalPrefsAccess}
              rewardsLayout={prefsRead === prefKey ? prefs.storefront.rewardsLayout : null}
              onRewardsLayout={(rewardsLayout) => savePrefs({ ...prefs, storefront: { ...prefs.storefront, rewardsLayout } })} />}
            {top.k === "monthly" && <MonthlyActivityRoute soundPrefs={prefs.storefront} key={owner} owner={owner} updatedAt={lanes.walletAt} covered={notificationVisible}
              hidden={prefsRead !== prefKey || prefs.hideAmounts || protection.locks.wallet} onBack={pop} onAward={() => { void syncLight().catch(() => {}); }}
              onTask={(task) => {
                if (task.product_id) push({ k: "product", id: task.product_id });
                else if (task.metric === "orders") push({ k: "monthlyDestination", view: "orders" });
                else if (task.metric === "offers") {
                  setMonthlyCategory("");
                  push({ k: "monthlyDestination", view: "offers" });
                } else if (sales.pending || sales.cart.length) newOrder();
                else {
                  setMonthlyCategory("");
                  push({ k: "monthlyDestination", view: "catalog" });
                }
              }} />}
            {top.k === "monthlyDestination" && (top.view === "orders" ? orderBrowser() : <CatalogScreen
              here={!quick && !notificationVisible} offersOnly={top.view === "offers"} catalog={catalog} cart={sales.cart}
              favorites={prefs.favorites} toggleFavorite={toggleFav} open={openProduct} quickAdd={quickFromCatalog} profits={profits}
              category={monthlyCategory} setCategory={setMonthlyCategory} hideAmounts={prefs.hideAmounts}
              priceDisplay={prefs.storefront.priceDisplay} display={prefs.catalogue ?? defaultDisplay}
              setDisplay={(value) => savePrefs({ ...prefs, catalogue: value })} onRetry={parts.catalog.error ? retryParts : () => void run(refresh)}
              loading={catalogWaiting} problem={parts.catalog.error} />)}
            {top.k === "invest" && <InvestRoot owner={owner} initial={top.route} hidden={prefs.hideAmounts} requireVerification={protection.locks.payout}
              onExit={exitInvest} registerBack={registerInvestBack} homeTitle={top.from === "wallet" ? "العودة إلى الرصيد المالي" : undefined}
              layout={prefsRead === prefKey ? prefs.storefront.investLayout : null}
              onLayout={(investLayout) => savePrefs({ ...prefs, storefront: { ...prefs.storefront, investLayout } })} />}

            {top.k === "telecom" && <TelecomEntry onExit={pop} owner={owner} enabled={telecomEnabled} loading={overview.loading || prefsRead !== prefKey}
              registerBack={registerTelecomBack} hidden={prefs.hideAmounts} requireVerification={protection.locks.payout}
              onChanged={telecomChanged} onStatement={() => { void openWallet().catch(() => {}); }} retry={telecomChanged} />}
            {top.k === "ads" && <AdsRootEntry owner={owner} catalog={catalog} hidden={prefs.hideAmounts} requireVerification={protection.locks.payout} entry={top.entry}
              preserveMetaOnBackground={protection.locks.app || protection.locks.wallet}
              registerBack={registerAdsBack} onChanged={() => { void syncLight().catch(() => {}); }} />}
            {top.k === "wallet" && <WalletScreen composing={setWalletComposing} registerBack={registerWalletBack} pickups={top.view === "pickups"} openPickups={() => walletView("pickups")}
              openStatement={() => walletView("statement")} requirePayout={protection.locks.payout}
              receiptId={top.receipt} owner={owner} hidden={prefs.hideAmounts} catalog={catalog} preference={prefs.storefront.pickup} onChange={touchLanes}
              openInvestReceipt={openInvestReceipt} />}
            {top.k === "showcase" && <ShowcaseEntry catalog={catalog} profits={profits} hideAmounts={prefs.hideAmounts} offline={offline}
              place={showcasePlace.current} onPlace={keepShowcasePlace} onPrice={priceFromStore} onBack={pop} registerBack={registerShowcaseBack} />}
            {top.k === "chats" && <ChatsEntry chats={chats} room={top.room} onBack={pop} registerBack={registerChatsBack} talking={setTalking} openShowcase={() => push({ k: "showcase" })} />}
            {top.k === "customers" && <CustomersScreen listState={customerList.current} onListStateChange={(state) => { customerList.current = state; }} orders={orders} details={top.details} hideAmounts={hideOrderAmounts}
              repeat={(previous) => { setError(""); setRepeat(previous); }} openCustomer={(details) => push({ k: "customers", details })} openOrder={(id) => push({ k: "order", id })} />}
            {top.k === "cart" && <>
              {!!repeatNotes.length && <View style={styles.toast}><Banner tone="warning" message={repeatNotes.join(" ")}
                action={{ title: "حسناً", onPress: () => setRepeatNotes([]) }} /></View>}
              {catalogWaiting ? <CartTemplate /> : <CartScreen sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} profits={profits}
                browse={resumeBrowse} checkout={openCheckout} refreshPrice={retry} onLine={(before, after) => giftAsks.check(before, after, "tap")} />}
            </>}
            {top.k === "checkout" && catalogWaiting && <CartTemplate />}
            {top.k === "checkout" && !catalogWaiting && <CheckoutScreen cartShape={prefs.storefront.cartIcon} queued={outbox.entries.find((entry) => entry.id === queuedId)} keepOffline={keepOffline}
              outboxActions={outboxActions} newOrder={() => { setQueuedId(undefined); browse(""); }} openCart={() => setLayers([{ k: "cart" }])} sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} busy={busy} error={error} run={run} confirm={confirm} customers={knownCustomers} orders={orders}
              confirmationId={confirmationId} confirmationWallet={confirmationWallet} walletLocked={protection.locks.wallet} autofill={prefs.storefront.autofillFromBalance}
              openWalletOrders={() => { setConfirmationId(undefined); setLayers([{ k: "personalShop", view: "history" }]); }} backToOrders={() => go("orders")} refresh={() => void run(refresh)}
              openOrder={(id) => {
                if (id === confirmationId) { setConfirmationId(undefined); setLayers([{ k: "order", id }]); }
                else push({ k: "order", id });
              }} />}
            {top.k === "order" && (order ? <OrderDetail catalog={catalog} order={order} revision={lanes.ordersAt} shipping={shippingOrders.get(order.id)} offline={offline}
              manage={order.status === "delivered" ? <ExchangeHub key={owner + order.id} owner={owner} order={order} catalog={catalog}
                offline={offline} hidden={hideOrderAmounts} balance={protection.locks.wallet ? undefined : overview.wallet?.balance} /> :
                <OrderChangesCard key={order.id + order.status} order={order} catalog={catalog} offline={offline} hideAmounts={hideOrderAmounts} onChanged={() => syncLight({ order: order.id, background: false })} />}
              actionCards={<>{initiative(order.id)}{ask({ order: order.id })}{approvalNotice(pricingForOrder)}{followupCards(order.id)}</>} hideAmounts={hideOrderAmounts} busy={busy} onRefresh={() => void run(refresh)} /> : ordersWaiting ? <SkeletonRegion label="جارٍ تحميل الطلب" style={{ padding: space.lg }}><OrderCardTemplate density="detailed" /></SkeletonRegion>
              : parts.orders.error ? <RegionProblem title="تعذّر تحميل الطلب" message={parts.orders.error} retry={retryParts} /> : <OrderMissing key={top.id} refresh={() => syncLight({ order: top.id, background: false })} back={() => go("orders")} />)}
            </LayerArrival>
          </Animated.View>
        )}
        </PortalInset.Provider>
        {emptyCartHint && !top && tab === "products" && (
          <Animated.View pointerEvents="none" style={styles.cartHintPlace} exiting={FadeOutDown.duration(150).reduceMotion(reduceMotionOf(motionReduced))}><Landing from="above" ms={210} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.cartHint}>
            <ShoppingBag size={18} color={color.brand} />
            <Txt kind="small" tone="brand" style={styles.flex}>سلة المنتجات فارغة. اختاري المنتجات للطلب.</Txt>
          </Landing></Animated.View>
        )}
      </View>
      </View>
      {/* The flower's own layer over the content, in the root's coordinates: its frame can reach under the products entry's
          taller brand bar, and every touch on it still lands on Android (a touch outside its parent's bounds does not). */}
      {(!inTeam || !jasmine) && portalLayer}
      {!!added && !top && tab === "products" && (
        <Landing ms={150} style={[styles.toast, web && styles.column]}>
          <Banner tone="success" message={`أُضيف إلى السلة: ${added}`} action={{ title: "عرض السلة", onPress: () => { setAdded(""); push({ k: "cart" }); } }} />
        </Landing>
      )}
      {!desktop && top?.k!=="programme" && !(top?.k === "chats" && talking) && top?.k !== "product" && top?.k !== "checkout" && top?.k !== "invest" && top?.k !== "telecom" && top?.k !== "ads" && !(top?.k === "wallet" && walletComposing) && (
        <BottomNav homeTap={flip ? tapHome : undefined} mode={prefs.storefront.tabMode} swipeEnabled={prefs.storefront.navSwipe} selected={top ? null : tab} disabled={busy} orderDisabled={busy || !sales.ready}
          attention={orders.some((item) => needsFollowUp(item.status))} select={go} newOrder={newOrder} />
      )}
      {notificationVisible && !inTeam && <NotificationCenter onChatClosed={!supervisorApp && profile.membership ? () => { void refreshActivity().catch(() => {}); } : undefined} origin={noticeOrigin} unread={activity?.unread ?? 0} close={pop} openAlerts={() => go("account")}>
        <ActivityScreen memory={noticeMemory.current} onMemoryChange={(value) => { noticeMemory.current = value; }} activity={activity} loading={activityLoading}
          loadError={activityError} reload={() => refreshActivity()} open={openNotice} hideAmounts={prefs.hideAmounts || protection.locks.wallet} ads={adsOpen}
          openWatches={availability ? () => setWatchesOpen(true) : undefined}
          markAll={async (until) => { await readNotice(null, until); await refreshActivity(); }} />
      </NotificationCenter>}
      {watchesOpen && <WatchesSheet catalog={shownCatalog} close={() => setWatchesOpen(false)}
        openProduct={(p) => { setWatchesOpen(false); if (top) pop(); openProduct(p); }} />}
      <CartFlightLayer />
      <GiftAskLayer catalog={catalog} cart={sales.cart} upsert={sales.upsert} />
      {plusFlight && <PortalFlight key={plusFlight.id} ref={plusFlightRef} plan={plusFlight} onCovered={plusCovered} onLanded={plusLanded} />}
      {pricingAt && !prefs.hideAmounts && <React.Suspense fallback={null}>
        <CustomerWindow key={owner} owner={owner} onProfits={pricedNow} catalog={shownCatalog} category={category} start={pricingAt.start} hint={pricingAt.hint} origin={pricingAt.origin}
          refresh={refreshPrices} onOpenProduct={openProduct} onClosed={() => setPricingAt(undefined)} />
      </React.Suspense>}
      {guide && <React.Suspense fallback={null}><CollectionGuide kind={guide} close={()=>setGuide(undefined)} fast={collection.fast}
        setFast={collection.setFast} offers={collection.offers} settings={()=>setStorefrontOpen(true)}
        filter={()=>{browse("");setHomeFilter(true);}}
        product={shownCatalog.products.length?()=>openProduct(shownCatalog.products[0]):undefined}
        quick={shownCatalog.products.length?()=>quickFromHome(shownCatalog.products[0]):undefined}
      /></React.Suspense>}
      {toolsVisited && <React.Suspense fallback={null}><CollectionTools key={owner} tool={collectionTool} owner={owner}
        close={()=>setCollectionTool(undefined)} catalog={shownCatalog} sales={sales} profits={profits} hideAmounts={prefs.hideAmounts || protection.locks.wallet}
        pick={(p,paid)=>{if(paid){setInitialPaid(paid);quickFromCatalog(p);}else openProduct(p);}} /></React.Suspense>}
      {quick && (
        <QuickProduct key={quick.id} settings={()=>setStorefrontOpen(true)} catalog={shownCatalog} initialPaid={initialPaid} initialOptionId={initialPaid ? quick.id : undefined}
          openDetail={(card,optionId,qty)=>{expanded.current={cardId:card.id,optionId,qty};setInitialPaid(undefined); setQuick(null); quickCardFrame.current=null; homeAdd.current=null; openProduct(card);}} product={cardOf(catalog, quick.id) ?? quick}
          current={sales.cart.find((item) => item.product_id === quick.id)} cart={sales.cart}
          hideAmounts={prefs.hideAmounts} priceDisplay={prefs.storefront.priceDisplay} refreshPrice={retry}
          profitMap={profits} savedPrice={savedPrice && {...savedPrice,guard:quickGuard}} remembered={profits[quick.id]}
          closeRef={quickClose}
          close={() => {
            setInitialPaid(undefined); setQuick(null);
            const landed = homeAdd.current;
            homeAdd.current = null;
            if (landed) landFromCard(landed);
            quickCardFrame.current = null;
            giftAsks.release();
          }}
          openCart={() => {
            const exit = () => {
              homeAdd.current = null;
              quickCardFrame.current = null;
              setInitialPaid(undefined); setQuick(null);
              push({ k: "cart" });
            };
            if (!quickGuard.current?.(exit)) exit();
          }}
          save={(line, origin) => {
            if (!cardOf(catalog, quick.id)) {
              bagHints.emit({ type: "reject", at: Date.now() });
              throw Error("لم يعد هذا المنتج متاحاً في الكتالوج.");
            }
            if (quickFrom.current === "home") {
              // The entry: the sheet closes after the save, then the card flies (landFromCard); the card itself now
              // reads «تعديل في السلة», so no banner.
              saveItem(line, undefined, true);
              homeAdd.current = { id: quick.id, qty: line.qty, name: quick.name };
              const exit = () => quickClose.current?.();
              if (!quickGuard.current?.(exit)) exit();
              return;
            }
            saveItem(line, origin);
            setAdded(quick.name);
          }} />
      )}
      {optionsOpen && <Sheet collectionHeader={{}} title="خيارات الكتالوج" closeRef={optionsClose}
        onClose={() => { setOptionsOpen(false); const next = optionChoice.current; optionChoice.current = null; next?.(); }}>
        {catalogueOptions.map((option) => (
          <Pressable key={option.key} accessibilityRole="button" accessibilityLabel={`${option.title}، ${option.body}`} testID={`catalogue-option-${option.key}`}
            onPress={() => { optionChoice.current = option.run; optionsClose.current?.(); }} style={({ pressed }) => [styles.option, pressed && { opacity: 0.8 }]}>
            <View style={[styles.optionIcon, { backgroundColor: color.brandSoft }]}><option.icon size={20} color={color.brand} aria-hidden /></View>
            <View style={styles.flex}>
              <Txt kind="body" style={{ fontFamily: font.bold }}>{option.title}</Txt>
              <Txt kind="caption" tone="soft">{option.body}</Txt>
            </View>
            <ArrowLeft size={18} color={color.brand} aria-hidden />
          </Pressable>
        ))}
      </Sheet>}
      {personalOpen && <HomeCardSettings current={personal} read={personalRead} reload={readPersonal} close={() => setPersonalOpen(false)}
        onSaved={(settings: HomeLayout) => {
          ++personalRevision.current;
          personalReadAt.current = Date.now();
          setPersonal(settings);
          setPersonalRead("ready");
        }} />}
      {appearanceOpen && <Appearance current={appearance} preview={previewAppearance} cartShape={prefs.storefront.cartIcon}
        close={() => { previewAppearance(undefined); setAppearanceOpen(false); }}
        save={saveAppearance} />}
      {accessOpen && accessReady && <TeamAccessSettings current={teamAccess} close={() => setAccessOpen(false)}
        save={async next => {
          await persistPreferences({ ...prefs, teamAccess: next });
          setPrefs(current => ({ ...current, teamAccess: next }));
        }} />}
      {storefrontOpen && <StorefrontSettings current={{...prefs.storefront,orderDensity:density}} areas={catalog.areas} close={() => setStorefrontOpen(false)}
        save={async (storefront) => {
          const next = { ...prefs, densityChosen: !!prefs.densityChosen || storefront.orderDensity !== density, storefront };
          await persistPreferences(next);
          setPrefs(next);
        }} />}
      {repeat && <Sheet title="إعادة الطلب للزبون" busy={busy} onClose={() => setRepeat(undefined)}>
        <Txt>{repeat.customer_name} · طلب {repeat.order_no}</Txt>
        {hasDraft && <Banner tone="warning" message="سيحلّ الطلب السابق محل مسودتك الحالية." />}
        <Txt kind="small" tone="soft">راجعي الأسعار والكميات والربح والأجرة قبل الإرسال.</Txt>
        {!!error && <Banner tone="danger" message={error} />}
        <Button title="إنشاء مسودة من الطلب" loading={busy} onPress={() => void applyRepeat(repeat)} />
      </Sheet>}
      {pricing && <PricingApproval key={pricing.id} request={pricing} currentTotal={orders.find((row) => row.id === pricing.order_id)?.total}
        hidden={hideOrderAmounts} close={() => setPricing(undefined)} onDecided={finishedPricing}
        openOrder={() => { setPricing(undefined); setTab("orders"); setLayers([{ k: "order", id: pricing.order_id }]); }} />}
      {logoutOpen && <Sheet title="تأكيد تسجيل الخروج" busy={busy} onClose={closeLogout}>
        {sales.pending ? <Banner tone="warning" message="طلبك بانتظار التأكيد. يمكنك متابعة التحقق من نفس الطلب عند العودة إلى هذا الحساب." />
          : hasDraft ? <Banner tone="info" message="تُحفظ مسودة السلة على هذا الجهاز وتظهر عند العودة إلى الحساب نفسه." />
          : <Txt tone="soft">سجّلي الدخول مجدداً للعودة إلى طلباتك وحسابك.</Txt>}
        {!!error && <Banner tone="danger" message={error} />}
        <Button title="البقاء" onPress={closeLogout} disabled={busy} />
        <Button title="تسجيل الخروج" onPress={() => confirmLogout()} variant="danger" loading={busy}
          loadingIcon={animatedIcons ? <LogoutIcon phase={leaving.phase} seq={leaving.seq} size={22} color={color.danger} halo={color.dangerSoft} testID="brand-logout-leaving" /> : undefined} />
        {draftSaveFailed && <Button title="الخروج دون حفظ آخر التعديلات" variant="ghost" disabled={busy} onPress={() => confirmLogout(true)} />}
      </Sheet>}
      {personalLab && assistant?.scope === scopeKey && <React.Suspense fallback={null}>
        <SalesAssistant key={scopeKey} dayStamp={dayStamp}
          openGoal={goalId=>{closeAssistant();push({k:"programme",focus:{tab:"goals",source:"personal",goalId,at:Date.now()}});}}
          context={assistant.context} owner={owner} name={profile.name} catalog={shownCatalog}
          orders={orders.map(({ id, order_no, status }) => ({ id, order_no, status }))} sales={sales} supervisor={supervisorSale}
          hidden={prefsRead !== prefKey || prefs.hideAmounts || protection.locks.wallet} offline={offline} reduced={motionReduced}
          pendingCount={outbox.entries.length} canPersonal={personalShop}
          canDesign={id=>templates.some(t=>(!t.spec.product||t.spec.product===id)&&(!t.spec.category||t.spec.category===shownCatalog.products.find(p=>p.id===id||p.options?.some(o=>o.id===id))?.category_id))}
          design={id=>{closeAssistant();setStudio({from:studioOrigin,id});}}
          openPricing={proposal=>{
            closeAssistant();
            browse("");
            // The assistant only names a plan: the screen opens on it, and nothing is priced before her own tap.
            setPricingAt({ start: "desk", hint: proposal });
          }}
          viewProduct={id=>{closeAssistant();push({k:"product",id});}}
          viewOrder={id=>{closeAssistant();setTab("orders");setLayers([{k:"order",id}]);void syncLight({order:id}).catch(()=>{});}}
          visit={to=>{
            closeAssistant();
            switch(to){
              case "wallet":void openWallet("statement").catch(()=>{});break;
              case "pickups":void openWallet("pickups").catch(()=>{});break;
              case "personal":if(personalShop)push({k:"personalShop",view:"history"});break;
              case "plus":push({k:"programme",focus:{tab:"rewards",section:"store",at:Date.now()}});break;
              case "actions":push({k:"activity"});break;
              case "watches":setWatchesOpen(true);break;
              case "contacts":push({k:"customers"});break;
              case "ads":openAdsRoute();break;
              case "orders":go("orders");break;
            }
          }}
          onClose={closeAssistant} openCart={() => { closeAssistant(); setLayers([{ k: "cart" }]); }}
          openProducts={() => { closeAssistant(); go("products"); }} />
      </React.Suspense>}
      {studio && <Studio key={owner} owner={owner} name={profile.name} start={studio} templates={templates} catalog={shownCatalog}
        profits={profits} startOrder={(ad) => {
          sales.startAdvertisedOrder(ad);
          setStudio(null);
          openCheckout();
        }} close={() => setStudio(null)} />}
    </Animated.View></View>
      {ticket && <TicketRoom key={ticket.uid} ticket={ticket} close={closeTicket} haptics={prefs.storefront.haptics}
        hideAmounts={prefsRead !== prefKey || prefs.hideAmounts || protection.locks.wallet} />}
    </ActionPressScope></SoundProvider></FeedbackProvider></OfferTime.Provider></AdviceProvider></CollectionContext.Provider>
    </SectionMotion.Provider>
  );
}

/** The role caption is the entry, leaving the gear, bell, bag and all five destinations in place. */
/** Handlers are passed through as props, not invoked by the seller during render. */
function TeamContent({ render, controls }: { render: (controls: TeamControls) => React.ReactNode; controls: TeamControls }) {
  return <>{render(controls)}</>;
}

function TeamEntry({ pending, onOpen }: { pending: number; onOpen: () => void }) {
  const c = usePalette();
  const badge = pending > 99 ? "99+" : String(pending);
  return (
    <Pressable testID="cart-team-entry" accessibilityRole="button"
      accessibilityLabel={pending ? `فريقي، ${pending} طلب انضمام` : "فريقي"} accessibilityHint="فتح إدارة الفريق والعودة إلى نفس الشاشة"
      onPress={onOpen}
      style={({ pressed }) => ({ ...rtlRow, alignSelf: "flex-end", minHeight: 48, minWidth: 48, maxWidth: "100%",
        paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: c.brandSoft, opacity: pressed ? 0.7 : 1, gap: space.xs })}>
      <UsersRound color={c.brand} size={19} aria-hidden />
      <Txt kind="caption" tone="brand" numberOfLines={1} style={{ fontFamily: font.bold, flexShrink: 1 }}>فريقي</Txt>
      {!!pending && <Txt kind="caption" numeric style={{ fontFamily: font.bold, color: c.goldInk }}>{badge}</Txt>}
    </Pressable>
  );
}

/** Plus from the portal with reduced motion: a plain crossfade, no flight. */
const PORTAL_FADE = FadeIn.duration(160).easing(EASE_OUT).reduceMotion(ReduceMotion.Never);
const PORTAL_LANDING = { ms: 160, gentle: true };
const NO_INSET = { top: 0, bottom: 0 } as const;
// The rail's add buttons and their hit slop, including the card/row padding and the scroll rounding.
const OFFER_ACTION_BAND = touch + space.xl;
const web = Platform.OS === "web";
/** The browser's reading column (design/webColumn) around the header's banners; on the phones its children as they are. */
function WebColumn({ children }: { children: React.ReactNode }) {
  return web ? <View style={columnStyle}>{children}</View> : <>{children}</>;
}
const columnStyle = { width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" } as const;
/** Where the Plus header's logo and word last were (the root's coordinates), for this window width. */
let plusMarkPlace: { width: number; logo: Rect; word: Rect } | null = null;
/** Before the Plus header has been laid out once: where it will draw its flower and «PLUS» (flight.ts). */
/** The brand bar's cart: it pulses once per landing (cartBeat) without the app's root re-rendering. */
function BrandCart(props: Omit<React.ComponentProps<typeof CartButton>, "beat" | "hero" | "compact">) {
  const beat = useCartBeat();
  return <CartButton {...props} hero compact beat={beat} />;
}

function plusMarkEstimate(width: number) {
  // On a wide web window the Plus header sits in the centred reading column: estimate inside it, then move it across.
  const inner = columnWidth(width, Platform.OS);
  const { cap, gap, nameWidth, logoSize, top, lineHeight } = plusMarkMetrics(inner < 380);
  const mark = markEstimate(inner, { width: plusWordWidth(cap), height: plusWordHeight(cap) });
  const left = columnSpan(width, Platform.OS).left;
  // Back now sits with the cart. Aim at the right edge, with the capitals centred above the company name.
  const inset = shellHeader(inner, Platform.OS).narrow ? space.md : space.lg;
  const x = left + inner - inset - logoSize;
  return { width,
    logo: { x, y: mark.logo.y + (mark.logo.height - logoSize) / 2, width: logoSize, height: logoSize },
    word: { ...mark.word, x: x - gap - (nameWidth + mark.word.width) / 2, y: mark.word.y + (top - lineHeight) / 2 },
  };
}
/** The portal's word «Plus» above a logo rectangle. */
const wordAbove = (logo: Rect): Rect => logo.width<PORTAL_FRAME.logo-.01 ?
  {x:logo.x+logo.width/2-16,y:logo.y+logo.height/2-20.35-32/7,width:32,height:64/7} : ({
  x: logo.x + logo.width / 2 - PORTAL_FRAME.wordWidth / 2, y: logo.y - PORTAL_FRAME.gap - PORTAL_FRAME.word, width: PORTAL_FRAME.wordWidth, height: PORTAL_FRAME.word,
});

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** One live source for reduced motion on both platforms: useReducedMotionSetting follows the system setting while the app
 *  is open (Reanimated's own reading on the web is taken once, at load), so a builder is told outright. */
const reduceMotionOf = (reduced: boolean) => (reduced ? ReduceMotion.Always : ReduceMotion.Never);
// Screens leave on the same ease-out as they arrive (owner's decision, 15 December 2026: exits slow down at the end).
const EXIT_EASE = EASE_OUT;
/** A keyframe's curve. React Native reads it from the last step; react-native-web's Reanimated turns a step's curve into
 *  CSS only for a few named ease-in curves, never a bezier, so EASE_OUT ran linear there (QA, 8 December 2026). In the
 *  browser the curve is given to the whole keyframe instead: Reanimated uses a keyframe's `easingV` as the element's
 *  animation-timing-function, the field its builders' `.easing()` sets. */
function curved(easing: typeof EASE_OUT, steps: (last: { easing?: typeof EASE_OUT }) => ConstructorParameters<typeof Keyframe>[0]) {
  const frames = new Keyframe(steps(web ? {} : { easing }));
  if (web) (frames as unknown as { easingV?: unknown }).easingV = easing;
  return frames;
}
type TransitionMode = StorefrontOptions["transition"];

/** «توسّع»: the screen grows from where she tapped (the card she opened) to fill the content area; without a tap (a link,
 *  Back) it fades. Kept per position (a 5×5 grid) and area size, so the same few keyframes are reused. */
const expandFrames = new Map<string, InstanceType<typeof Keyframe>>();
function expandFrom(origin: { fx: number; fy: number }, area: { width: number; height: number }, start = 0) {
  const scale = EXPAND_FROM;
  const fx = Math.round(origin.fx * 4) / 4, fy = Math.round(origin.fy * 4) / 4;
  const width = Math.round(area.width / 40) * 40, height = Math.round(area.height / 40) * 40;
  const key = [fx, fy, width, height, start].join(",");
  let frames = expandFrames.get(key);
  if (!frames) {
    frames = curved(EASE_OUT, (last) => ({
      0: { opacity: start, transform: [{ translateX: (fx - 0.5) * width * (1 - scale) }, { translateY: (fy - 0.5) * height * (1 - scale) }, { scale }] },
      100: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }], ...last },
    }));
    expandFrames.set(key, frames);
  }
  return frames;
}
const SHRINK_BACK = curved(EXIT_EASE, (last) => ({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: 0.94 }], ...last },
}));
// «تلاشي» on the web: a fade that leans 12 px toward the move (half of «انزلاق»'s travel), so a screen still says where
// it comes from and where it goes in right-to-left: forward enters from the left and pushes the old one to the right,
// Back the other way. The entrance waits for most of the exit, so two screens never show at half opacity together.
const leanIn = (from: number, start = 0) => curved(EASE_OUT, (last) => ({
  0: { opacity: start, transform: [{ translateX: from }] },
  100: { opacity: 1, transform: [{ translateX: 0 }], ...last },
}));
// Over a tab (layerMotion's OVER_TAB_FROM): the same moves as FadeInLeft and FadeInUp (25 px) and the lean, from 30 %.
const OVER_TAB = {
  lean: leanIn(-12, OVER_TAB_FROM),
  left: curved(EASE_OUT, (last) => ({ 0: { opacity: OVER_TAB_FROM, transform: [{ translateX: -25 }] }, 100: { opacity: 1, transform: [{ translateX: 0 }], ...last } })),
  up: curved(EASE_OUT, (last) => ({ 0: { opacity: OVER_TAB_FROM, transform: [{ translateY: 25 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], ...last } })),
};
const leanOut = (to: number) => curved(EXIT_EASE, (last) => ({
  0: { opacity: 1, transform: [{ translateX: 0 }] },
  100: { opacity: 0, transform: [{ translateX: to }], ...last },
}));
const LEAN_IN_FORWARD = leanIn(-12);
const LEAN_IN_BACK = leanIn(12);
const LEAN_OUT_FORWARD = leanOut(12);
const LEAN_OUT_BACK = leanOut(-12);

type LayerLanding = Pick<React.ComponentProps<typeof Landing>, "from" | "ms" | "delay" | "start" | "gentle">;
/** layerMotion's table on the phone: the same moves and times as layerEntering below, as a Landing, so a screen is whole
 *  when its entrance ends, is cut short, or never reports. No further than a press reaches: 20 points instead of 25, and
 *  «توسّع» from a size nearer to whole (expandStart). */
function layerLanding(mode: TransitionMode, motion: NavMotion, area: { width: number; height: number } | null, overTab: boolean): LayerLanding | null {
  const entrance = layerEntrance(mode, motion, "native", !!area, overTab);
  if (!entrance) return null;
  const shared = { ms: entrance.duration, start: entrance.from ?? 0, delay: "delay" in entrance ? entrance.delay : 0 };
  switch (entrance.kind) {
    case "fadeInLeft": return { ...shared, from: "left" };
    case "fadeInRight": return { ...shared, from: "right" };
    case "fadeInUp": return { ...shared, from: "below" };
    case "leanForward": return { ...shared, from: { x: -12 } };
    case "leanBack": return { ...shared, from: { x: 12 } };
    case "expand": return area ? { ...shared, from: expandStart(entrance.origin, area) } : { ...shared, ms: 170 };
    default: return shared;
  }
}
/** A screen's entrance in the browser (layerMotion.ts holds the table, shared with the phone's layerLanding): in right-to-left, forward
 *  enters from the left and Back from the right; «صعود» rises, «توسّع» grows from the tapped card; a tab or a swap fades.
 *  Nothing when the browser already animated the move (the iOS edge swipe). */
function layerEntering(mode: TransitionMode, motion: NavMotion, reduced: boolean, area: { width: number; height: number } | null, overTab = false) {
  const entrance = layerEntrance(mode, motion, Platform.OS === "web" ? "web" : "native", !!area, overTab);
  if (!entrance) return undefined;
  const rm = reduceMotionOf(reduced);
  if (entrance.from != null) {
    switch (entrance.kind) {
      case "fadeInLeft": return OVER_TAB.left.duration(entrance.duration).reduceMotion(rm);
      case "fadeInUp": return OVER_TAB.up.duration(entrance.duration).reduceMotion(rm);
      case "expand": if (area) return expandFrom(entrance.origin, area, entrance.from).duration(entrance.duration).reduceMotion(rm); break;
      case "leanForward": return OVER_TAB.lean.duration(entrance.duration).delay(entrance.delay).reduceMotion(rm);
    }
  }
  switch (entrance.kind) {
    case "fadeInLeft": return FadeInLeft.duration(entrance.duration).easing(EASE_OUT).reduceMotion(rm);
    case "fadeInRight": return FadeInRight.duration(entrance.duration).easing(EASE_OUT).reduceMotion(rm);
    case "fadeInUp": return FadeInUp.duration(entrance.duration).easing(EASE_OUT).reduceMotion(rm);
    case "expand": return area ? expandFrom(entrance.origin, area).duration(entrance.duration).reduceMotion(rm) : FadeIn.duration(170).easing(EASE_OUT).reduceMotion(rm);
    case "leanForward": return LEAN_IN_FORWARD.duration(entrance.duration).delay(entrance.delay).reduceMotion(rm);
    case "leanBack": return LEAN_IN_BACK.duration(entrance.duration).delay(entrance.delay).reduceMotion(rm);
    default: return FadeIn.duration(entrance.duration).easing(EASE_OUT).reduceMotion(rm);
  }
}
/** The browser's arrival of a screen opened over a tab (layerMotion's OVER_TAB_FROM): ScreenTransition's CSS animation is
 *  on the first painted frame, while Reanimated's web `entering` hides the view until its animation starts a frame later,
 *  which left one empty content frame between the tab and the screen (QA, 8 December 2026). «توسّع» keeps Reanimated
 *  (its keyframe depends on the tapped card). */
function webArrival(mode: TransitionMode, motion: NavMotion, area: boolean, overTab: boolean): { kind: TransitionKind; duration: number } | null {
  const entrance = layerEntrance(mode, motion, "web", area, overTab);
  if (!entrance || entrance.from == null) return null;
  if (entrance.kind === "leanForward") return { kind: "leanIn", duration: entrance.duration };
  if (entrance.kind === "fadeInLeft") return { kind: "slideIn", duration: entrance.duration };
  if (entrance.kind === "fadeInUp") return { kind: "riseIn", duration: entrance.duration };
  return null;
}
/** Frozen when the screen mounts, so a later render neither replays nor removes it, and always the same wrapper in the
 *  browser, so the screen under it is never mounted again; on the phone, the kit's Landing (it reads its entrance once,
 *  when it mounts, too). */
function LayerArrival({ arrival, landing, children }: { arrival: { kind: TransitionKind; duration: number } | null; landing: LayerLanding | null; children: React.ReactNode }) {
  const [frozen] = useState(arrival);
  if (!web) return <Landing {...landing} play={!!landing} style={{ flex: 1 }}>{children}</Landing>;
  return <ScreenTransition kind={frozen?.kind ?? "fade"} initial={!!frozen} duration={frozen?.duration}>{children}</ScreenTransition>;
}

/** The header's title fading in with each screen, in the browser only: a CSS animation (ScreenTransition's fade, from
 *  30 %) painted on the first frame, where Reanimated's `entering` hid the title for a frame and started from nothing,
 *  so for a frame or two the header had no title at all (QA, 8 December 2026). The phones show it at once. */
function HeaderFade({ style, children }: { style: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return web ? <ScreenTransition kind="fade" duration={180} fill={false} style={style}>{children}</ScreenTransition> : <View style={style}>{children}</View>;
}

/** A screen's exit, shorter than the entrances. In the browser it follows the move (the shell commits the move before the
 *  screen leaves), on the phone as in the browser: forward pushes it out to the right, Back to the left, «صعود» sinks back,
 *  «توسّع» shrinks away. */
function layerExiting(mode: TransitionMode, motion: NavMotion, reduced: boolean) {
  const exit = layerExit(mode, motion, Platform.OS === "web" ? "web" : "native");
  if (!exit) return undefined;
  const rm = reduceMotionOf(reduced);
  switch (exit.kind) {
    case "fadeOutRight": return FadeOutRight.duration(exit.duration).easing(EXIT_EASE).reduceMotion(rm);
    case "fadeOutLeft": return FadeOutLeft.duration(exit.duration).easing(EXIT_EASE).reduceMotion(rm);
    case "fadeOutDown": return FadeOutDown.duration(exit.duration).easing(EXIT_EASE).reduceMotion(rm);
    case "shrink": return SHRINK_BACK.duration(exit.duration).reduceMotion(rm);
    case "leanForward": return LEAN_OUT_FORWARD.duration(exit.duration).reduceMotion(rm);
    case "leanBack": return LEAN_OUT_BACK.duration(exit.duration).reduceMotion(rm);
    default: return FadeOut.duration(exit.duration).easing(EXIT_EASE).reduceMotion(rm);
  }
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  header: { ...rtlRow, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm, minHeight: 64 },
  // The bell hint extends below the header. Its own zIndex cannot outrank the header's sibling scroll content.
  homeHeader: { zIndex: 1, overflow: "visible" },
  headerTitle: { ...rtlRow, flex: 1, minWidth: 0, gap: space.sm },
  brandName: { fontFamily: font.wordmark, fontSize: 19, lineHeight: 26, letterSpacing: 0.2, writingDirection: "ltr" },
  // A title takes two lines before it is ever cut (an order number, a long Arabic name, the largest text).
  screenTitle: { minWidth: 0 },
  noLetterWrap: Platform.OS === "web" ? ({ whiteSpace: "nowrap" } as object) : {},
  cartState: { ...rtlRow, minHeight: 48, borderRadius: radius.pill, gap: space.xs, paddingHorizontal: space.sm },
  cartHintPlace: { position: "absolute", bottom: space.sm, right: space.lg, left: space.lg },
  cartHint: { ...shadow.card, ...rtlRow,
    backgroundColor: color.brandSoft, borderColor: color.lineStrong, borderWidth: 1, borderRadius: radius.md,
    gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  unread: { position: "absolute", top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: color.danger },
  toast: { paddingHorizontal: space.md, paddingVertical: space.xs },
  portalLayer: { position: "absolute", left: 0, right: 0, top: 0, height: 0 },
  // Nothing of the app reaches past the screen's edge in a browser: the Plus mark's resting word, placed before the mark
  // has a spot (a reload straight into a screen), would otherwise widen the page and let it pan sideways.
  webClip: { overflow: "hidden" },
  // A wide browser window (web.nature-care.net on a laptop or a tablet): the header and the screens read in one centred
  // column, the width «إعلاناتي» and the product page use, instead of a title at one edge and its actions at the other.
  column: { width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" },
  option: { ...rtlRow, minHeight: 64, gap: space.md, paddingVertical: space.sm },
  optionIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
}));
