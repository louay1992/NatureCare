import { useWatchNotices } from "./src/WatchNotices";
import { ComparePanel, useCompareVisible } from "./src/glass/ComparePanel";
import { useStoreStock } from "./src/useStoreStock";
import { Text, Pressable } from "react-native";
// NatureCare's customer store (web first): a seller's link opens her store, its products and a cart kept on the device.
// Orders stay closed until the owner opens the store (config.ordersOpen); every build says what it is at the top.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NatureCareUIProvider, useUITheme } from "@naturecare/ui/src/theme";
import { ScreenSwap } from "@naturecare/ui/src/ScreenSwap";
import type { TransitionKind } from "@naturecare/ui/src/ScreenTransition";
import { RefreshStrip } from "@naturecare/ui/src/RefreshStrip";
import { ToastProvider, useToast } from "@naturecare/ui/src/Toast";
import { AreaSheet } from "./src/AreaSheet";
import { sameAddress } from "./src/cartDelivery";
import { cartFromServer } from "./src/checkout";
import { lostAttempt } from "./src/storage";
import { Addresses, type AddressMode } from "./src/v3/Addresses";
import { describe, useBook, type Address } from "./src/v3/book";
import { cartSummary } from "./src/cartOptions";
import { useArea } from "./src/area";
import { BottomBar } from "./src/StoreBar";
import { cartCount } from "./src/cart";
import { sayCount, sayNews, useCartCount, useNews } from "./src/cartCount";
import { CartSheet } from "./src/CartSheet";
import { catalogOf } from "./src/catalog";
import { customerTheme } from "./src/identity";
import { fromIcon, keepShell, manifestFor, useInstall } from "./src/install";
import { InstallSheet } from "./src/InstallSheet";
import { keepLast, launchStore, useLastStore } from "./src/launch";
import { looked, useMarks } from "./src/marks";
import { NoticeCentre } from "./src/NoticeCentre";
import { NoticeDoor, type Origin } from "./src/NoticeBell";
import { noticeRoute, noticeWords } from "./src/notices";
import { followNotices, readNotice, readOrderNotices, refreshNotices, useNotices } from "./src/noticeStore";
import { OptionSheet } from "./src/OptionSheet";
import { OverHost } from "./src/Over";
import { PetalProvider } from "./src/Petal";
import type { ScrollHandle } from "./src/scroll";
import { hasPicture } from "./src/sharedPicture";
import { useCartMoves, useShelfActions } from "./src/useShelfActions";
import { SignInSheet } from "./src/SignInSheet";
import type { SentAttempt } from "./src/checkout";
import { followPerson } from "./src/account";
import { push } from "./src/push";
import { canOrder } from "./src/config";
import { looking } from "./src/device";
import { arDigits } from "./src/format";
import { useRoute } from "./src/history";
import { codeOf, isRoot, tabOf, type OrdersTab, type Route, type Step, type StoreView, type Tab } from "./src/route";
import { AccountScreen } from "./src/screens/AccountScreen";
import { ChatScreen } from "./src/screens/ChatScreen";
import { HomeScreen, Launching } from "./src/screens/HomeScreen";
import { ProductScreen } from "./src/screens/ProductScreen";
import { SavedScreen } from "./src/screens/SavedScreen";
import { SectionsScreen } from "./src/screens/SectionsScreen";
import { Closed, NotFound, Offline, Paused, StoreSkeleton } from "./src/screens/StateScreens";
import { OrderStripProvider } from "./src/glass/OrderStrip";
import { StoreScreen } from "./src/screens/StoreScreen";
import { CheckoutScreen } from "./src/screens/CheckoutScreen";
import { OrderScreen } from "./src/screens/OrderScreen";
import { OrdersScreen } from "./src/screens/OrdersScreen";
import { ReorderScreen } from "./src/screens/ReorderScreen";
import { addToCart, checkoutDraft, type ReorderOk } from "./src/reorder";
import { keepCartLines, keepDraft, takeCartLines, useDraft, usePlaced, useReorder } from "./src/useReorder";
import { useAccount } from "./src/useAccount";
import { useChat } from "./src/useChat";
import { fonts } from "./src/fonts";
import { StaleLine } from "./src/orderParts";
import { Column, PreviewBanner } from "./src/ui";
import { useCart } from "./src/useCart";
import { useMe, useOrder, useOrderList, useSignedIn } from "./src/useOrders";
import { useStore } from "./src/useStore";

/** The components' page (/guide): in a preview or local build; a production bundle does not carry it. */
let Guide: React.ComponentType | null = null;
if (process.env.EXPO_PUBLIC_STORE_ENV !== "production") Guide = require("./src/screens/GuideScreen").GuideScreen;
const guide = Platform.OS === "web" && typeof location !== "undefined" && location.pathname === "/guide" ? Guide : null;
const Preview = Platform.OS === "web" && typeof location !== "undefined" && ["/s/preview/draft", "/showcase/", "/showcase/index.html"].includes(location.pathname) ? require("./src/ShowcasePreview.web").ShowcasePreview : null;

export default function App() {
  const [ready] = useFonts(fonts);
  // The page index.html drew while the app was on its way (its #nc-wait) steps aside once the words can be written.
  useEffect(() => { if (ready && Platform.OS === "web") document.getElementById("nc-wait")?.remove(); }, [ready]);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <NatureCareUIProvider theme={customerTheme}>
          <ToastProvider>
            {/* On the web the app starts under it, so the store is read beside the faces, not after them. */}
            <Page>{ready || Platform.OS === "web" ? <PetalProvider>{Preview ? <><Preview /><OverHost /></> : guide ? <>{React.createElement(guide)}<OverHost /></> : <Router />}</PetalProvider> : null}</Page>
          </ToastProvider>
        </NatureCareUIProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  const ui = useUITheme();
  return <View style={{ flex: 1, backgroundColor: ui.surface }}><PreviewBanner /><View style={{ flex: 1 }}>{children}</View></View>;
}

type InStore = Extract<Route, { kind: "store" | "product" | "sections" | "account" | "saved" | "chat" | "checkout" }>;
const inStore = (route: Route): route is InStore => ["store", "product", "sections", "account", "saved", "chat", "checkout"].includes(route.kind);
type InOrders = Extract<Route, { kind: "orders" | "order" | "reorder" }>;
const inOrders = (route: Route): route is InOrders => route.kind === "orders" || route.kind === "order" || route.kind === "reorder";

/** A move's entrance: a step in from the left (right-to-left), a step back from the right, the same level a fade. From
 *  one tab to another there is no way in or out, and a picture that travels keeps its line: both are a fade. */
const kindOf = (step: Step, from: Route | null, route: Route): TransitionKind => {
  const id = route.kind === "product" ? route.id : from?.kind === "product" ? from.id : null;
  if (from && isRoot(from) && isRoot(route)) return "fade";
  if (id && hasPicture(id)) return "fade";
  return step === "forward" ? "forward" : step === "back" ? "back" : "fade";
};
/** Coming back to a page, by Back or by its tab, finds it where it was left. */
const returns = (step: Step, from: Route | null, route: Route) => step !== "forward" || (!!from && isRoot(from) && isRoot(route));

function Router() {
  const { route: at, step, from: before, go, back } = useRoute();
  // The notification centre lies over the page she opened it from: that page stays as it is under it, and comes back to
  // its place when a notice she opened is left (`under`). A reload of it finds her orders beneath.
  const [pages, setPages] = useState<{ at: Route; page: Exclude<Route, { kind: "notices" }>; under: Exclude<Route, { kind: "notices" }> }>(() => {
    const page = at.kind === "notices" ? { kind: "orders" as const, view: {} } : at;
    return { at, page, under: page };
  });
  if (pages.at !== at) setPages(at.kind !== "notices" ? { at, page: at, under: pages.under } : step === "back" ? { at, page: pages.under, under: pages.under } : { at, page: pages.page, under: pages.page });
  const route = pages.page, reading = at.kind === "notices", from = before?.kind === "notices" ? pages.under : before;
  const [origin, setOrigin] = useState<Origin>();
  const openNotices = useCallback((point?: Origin) => { setOrigin(point); go({ kind: "notices" }); }, [go]);
  useEffect(followNotices, []);
  useNoticeNews(route, reading, go);
  const signedIn = useSignedIn();
  useEffect(followPerson, []);
  // A notification tapped while a window of the store was open that its worker could not move (public/sw.js).
  useEffect(() => push.listen(), []);
  // Opened at its own address (the icon on her phone's screen): straight to her store (launch.ts).
  // An iPhone's icon keeps the store it was added from in its address.
  const [icon] = useState(() => inStore(route) && fromIcon());
  const [launching, setLaunching] = useState(route.kind === "home" || icon);
  useEffect(keepShell, []);
  useEffect(() => { manifestFor(window.location?.pathname ?? "/"); }, [route]);
  useEffect(() => {
    if (!launching) return;
    let alive = true;
    void launchStore().then((store) => {
      if (!alive) return;
      const to = store?.code ?? (inStore(route) ? route.code : null);
      if (to) go({ kind: "store", code: to, view: {} }, "replace");
      setLaunching(false);
    });
    return () => { alive = false; };
  }, [launching, go, route]);
  // The front door, each store and «طلباتي» are pages of their own; the page leaving steps aside under the new one (ScreenSwap).
  const page = inStore(route) ? `store:${route.code}` : inOrders(route) ? "orders" : "home";
  const kind = kindOf(step, from, route);
  const last = useLastStore();
  const code = codeOf(route) ?? (inOrders(route) ? last?.code ?? null : null);
  const count = useCartCount(code), news = useNews(code);
  const tab = Platform.OS === "web" && (route.kind === "store" || route.kind === "product") && route.view.cart
    ? "cart" : code ? tabOf(route) : null;
  const top = useRef<ScrollHandle>(null);
  const openStore = (to: string) => go({ kind: "store", code: to, view: {} });
  const openTab = (to: Tab) => {
    if (!code) return;
    if (to === "cart" && tab === "cart") return;
    if (to === "cart") { go(route.kind === "store" ? { ...route, view: { ...route.view, cart: true } } : { kind: "store", code, view: { cart: true } }); return; }
    const next: Route = to === "home" ? { kind: "store", code, view: {} } : to === "orders" ? { kind: "orders", view: {} } : { kind: to, code };
    // The tab she is on: the top of its first page.
    if (to === tab && isRoot(route)) { top.current?.top(); return; }
    go(next);
  };
  if (launching) return <Launching />;
  return (
    <NoticeDoor.Provider value={openNotices}>
    <View style={{ flex: 1 }}>
      <ScreenSwap screenKey={page} kind={kind} initial={false}>
        {inStore(route)
          ? <StoreRoute route={route} go={go} back={back} step={step} from={from} top={top} />
          : inOrders(route)
          ? <OrdersRoute route={route} go={go} back={back} step={step} from={from} tabbed={!!code} />
          : <HomeScreen openStore={openStore} unknown={route.kind === "prepared" || route.kind === "unknown"} last={last}
              openOrders={signedIn ? () => go({ kind: "orders", view: {} }) : undefined} />}
      </ScreenSwap>
      <BottomBar tab={tab} open={openTab} count={count} news={news} />
      <NoticeCentre open={reading} origin={origin} returning={reading && step === "back"} close={() => back(pages.under)} go={go}
        shop={() => go(code ? { kind: "store", code, view: {} } : { kind: "home" }, "replace")}
        signIn={() => go(code ? { kind: "account", code } : { kind: "orders", view: {} }, "replace")} settings={code ? () => go({ kind: "account", code }, "replace") : undefined} />
      <OverHost />
    </View>
    </NoticeDoor.Provider>
  );
}

/** What reaches her while she looks at something else: one quiet word and the way to it. A message is told by the
 *  conversation itself (StoreRoute), the order on screen says its own news, and nothing comes over a confirmation. */
function useNoticeNews(route: Route, reading: boolean, go: ReturnType<typeof useRoute>["go"]) {
  const { list } = useNotices();
  const toast = useToast();
  const known = useRef<string | null>(null), said = useRef<number | null>(null), news = list?.[0];
  // The centre says it itself: the word over it goes.
  useEffect(() => { if (reading && said.current !== null) { toast.dismiss(said.current); said.current = null; } }, [reading, toast]);
  useEffect(() => {
    if (!list) { known.current = null; return; }
    const was = known.current, newest = news ? news.created_at : "";
    known.current = newest;
    if (was === null || !news || news.read_at || newest <= was || reading || news.event === "message" || route.kind === "checkout" || (route.kind === "order" && route.id === news.order_id)) return;
    const to = noticeRoute(news), words = noticeWords(news);
    said.current = toast.show({ title: words.heading, message: words.detail ?? undefined, meaning: "info",
      ...(to ? { action: { label: "افتح", onPress: () => { readNotice(news.id); go(to); } } } : {}) });
  }, [list, news, reading, route, toast, go]);
}

/** «طلباتي» and one order: a list and its record, each with its own address. Signing in here keeps the address, so an
 *  order's link opened signed out shows that order once she is in. */
function OrdersRoute({ route, go, back, step, from, tabbed }: {
  route: InOrders; go: ReturnType<typeof useRoute>["go"]; back: ReturnType<typeof useRoute>["back"]; step: Step; from: Route | null;
  /** The bottom bar is there: the list is a tab's first page, with no way back of its own. */ tabbed: boolean;
}) {
  const [session, setSession] = useState(0);
  const [signingIn, setSigningIn] = useState(false);
  const me = useMe(session);
  const store = me.store;
  const basket = useCartCount(store?.code ?? null);
  // A device that has opened no store yet: the bar's tabs are those of the store her account follows.
  useEffect(() => { if (store && !tabbed) keepLast({ code: store.code, name: store.display_name }); }, [store, tabbed]);
  const tab: OrdersTab = (route.kind === "orders" ? route.view.tab : route.tab) ?? "all";
  const shop = useCallback(() => go(store ? { kind: "store", code: store.code, view: {} } : { kind: "home" }), [go, store]);
  const signIn = useCallback(() => setSigningIn(true), []);
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.title = [route.kind === "order" ? "طلبك" : route.kind === "reorder" ? "أعد الطلب" : "طلباتي", "NatureCare"].join(" · ");
    }
  }, [route.kind]);
  const screen = route.kind === "order" ? `o:${route.id}` : route.kind === "reorder" ? `r:${route.id}` : "list";
  return (
    <View style={{ flex: 1 }}>
      <ScreenSwap screenKey={screen} kind={kindOf(step, from, route)} initial={false}>
        {route.kind === "order"
          ? <OrderPage openChat={store ? () => go({ kind: "chat", code: store.code }) : undefined} chatCode={store?.code} id={route.id} session={session} signIn={signIn} shop={shop} shopName={store?.display_name ?? null}
              back={() => back({ kind: "orders", view: { tab: route.tab } })} openOrders={() => go({ kind: "orders", view: {} }, "replace")}
              reorder={() => go({ kind: "reorder", id: route.id, tab: route.tab })} />
          : route.kind === "reorder"
          ? <ReorderPage id={route.id} area={route.area ?? null} session={session} signIn={signIn}
              chooseArea={(area) => go({ ...route, area }, "replace")}
              openOrder={(id) => go({ kind: "order", id })}
              back={() => back({ kind: "order", id: route.id, tab: route.tab })} openOrders={() => go({ kind: "orders", view: {} }, "replace")}
              shop={(code) => go(code ? { kind: "store", code, view: {} } : store ? { kind: "store", code: store.code, view: {} } : { kind: "home" })}
              // On to the confirmation with exactly these lines and this quote, kept for it first (a reload of it finds them).
              confirm={(answer, after) => { void keepDraft(checkoutDraft(route.id, answer, after)).then(() => go({ kind: "checkout", code: answer.store.code!, reorder: route.id })); }}
              toCart={(code, answer) => { void keepCartLines(code, answer.request.items).then(() => go({ kind: "store", code, view: { cart: true } })); }} />
          : <OrdersPage cartCount={basket} openCart={store ? () => go({ kind: "store", code: store.code, view: { cart: true } }) : undefined} tab={tab} session={session} signIn={signIn} shop={shop} store={store} name={me.name ?? undefined} restoreScroll={returns(step, from, route)}
              setTab={(next) => go({ kind: "orders", view: { tab: next === "all" ? undefined : next } }, "replace")}
              openOrder={(id) => go({ kind: "order", id, tab: tab === "all" ? undefined : tab })}
              back={tabbed ? undefined : () => back(store ? { kind: "store", code: store.code, view: {} } : { kind: "home" })} />}
      </ScreenSwap>
      <SignInSheet open={signingIn} close={() => setSigningIn(false)} done={() => { setSession((n) => n + 1); void refreshNotices(); }} />
    </View>
  );
}

function OrdersPage({ tab, session, ...rest }: { cartCount?: number; openCart?: () => void; tab: OrdersTab; session: number; signIn: () => void; shop: () => void;
  store: ReturnType<typeof useMe>["store"]; name?: string; restoreScroll: boolean; setTab: (tab: OrdersTab) => void; openOrder: (id: string) => void; back?: () => void }) {
  const { state, retry, loadMore } = useOrderList(tab, session);
  return <OrdersScreen tab={tab} state={state} retry={retry} loadMore={() => void loadMore()} {...rest} />;
}

function OrderPage({ id, session, ...rest }: { id: string; session: number; signIn: () => void; shop: () => void; shopName: string | null; back: () => void;
  openChat?: () => void; chatCode?: string; openOrders: () => void; reorder: () => void }) {
  const { state, retry } = useOrder(id, session);
  // What the notifications said of this order is read once she is looking at it, and what comes while she does.
  const { list } = useNotices(), here = state.phase === "ready";
  useEffect(() => { if (here) void looking().then(() => readOrderNotices(id)); }, [here, id, list]);
  return <OrderScreen state={state} retry={retry} {...rest} />;
}

function ReorderPage({ id, area, session, confirm, ...rest }: { id: string; area: string | null; session: number;
  confirm: (answer: ReorderOk, after?: string) => void } & Omit<React.ComponentProps<typeof ReorderScreen>, "state" | "retry" | "placed" | "confirm">) {
  const { state, retry } = useReorder(id, session, area);
  const placed = usePlaced(id);
  return <ReorderScreen state={state} retry={retry} placed={placed} confirm={(answer) => confirm(answer, placed?.id)} {...rest} />;
}

/** The store being on this page: a list and its filters ride with a product opened from it. */
const viewOf = (route: InStore): StoreView | undefined => (route.kind === "store" || route.kind === "product" ? route.view : undefined);

function StoreRoute({ route, go, back, step, from, top }: {
  route: InStore; go: ReturnType<typeof useRoute>["go"]; back: ReturnType<typeof useRoute>["back"]; step: Step; from: Route | null; top: React.Ref<ScrollHandle>;
}) {
  const { state, retry } = useStore(route.code, route.kind === "checkout");
  const raw = state.phase === "ready" && state.read.status === "open" ? state.read : null;
  const selectedZone = useArea(route.code).chosen;
  const comparing = useCompareVisible(route.code);
  const stock = useStoreStock(route.code, state.phase === "ready" && !state.kept ? raw : null, selectedZone);
  const shown = stock.store ?? raw;
  const refreshStock = () => { retry();stock.retry(); };
  // The store as the server gave it for this visit. A copy this device kept is only shown: her cart is not put to its
  // prices, her account is not met with it, and an order is not opened on it until the server has answered.
  const kept = state.phase === "ready" ? state.kept : null;
  const open = kept ? null : shown;
  const cart = useCart(route.code, open);
  const account = useAccount(route.code, open, cart);
  const [signingIn, setSigningIn] = React.useState(false);
  const toast = useToast();
  useWatchNotices(open, selectedZone, go);
  // «أعد الطلب»: the confirmation of one of her orders (its lines and quote, kept by the comparison).
  const reorder = route.kind === "checkout" ? route.reorder : undefined;
  const draft = useDraft(reorder, account.person);
  const { code } = route;
  const routeView = viewOf(route);
  const storeView: StoreView = React.useMemo(() => routeView ?? {}, [routeView]);
  const home = useCallback(() => go({ kind: "home" }), [go]);
  const setView = useCallback((view: StoreView) => go({ kind: "store", code, view }, "replace"), [go, code]);
  const openList = useCallback((view: StoreView) => go({ kind: "store", code, view }), [go, code]);
  const leaveList = useCallback(() => back({ kind: "store", code, view: {} }), [back, code]);
  // The field emptied: a list that was opened by typing goes back to the home under it; any other becomes the home.
  const typedOpen = from?.kind === "store" && isRoot(from) && step === "forward";
  const clearSearch = useCallback(() => (typedOpen ? back({ kind: "store", code, view: {} }) : go({ kind: "store", code, view: {} }, "replace")), [typedOpen, back, go, code]);
  const openProduct = useCallback((id: string, option?: string) => go({ kind: "product", code, id, option, view: { ...storeView, cart: undefined } }), [go, code, storeView]);
  const openCart = useCallback(() => go(route.kind === "store" || route.kind === "product" ? { ...route, view: { ...route.view, cart: true } } as Route : { kind: "store", code, view: { cart: true } }), [go, route, code]);
  const closeCart = useCallback(() => back(route.kind === "store" || route.kind === "product" ? { ...route, view: { ...route.view, cart: undefined } } as Route : route), [back, route]);
  const cartOpen = !!routeView?.cart;

  // What this device remembers for her here, and what every card can do.
  const marks = useMarks(code);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [choosingOpen, setChoosingOpen] = useState(false);
  const [placing, setPlacing] = useState(false);
  const { moves, undo } = useCartMoves(shown, cart, cartOpen);
  const choose = useCallback((id: string) => { setChoosing(id); setChoosingOpen(true); }, []);
  // Her conversation with this store's seller: one channel while the store is on this page (useChat.ts).
  const talking = route.kind === "chat";
  const chat = useChat({ code, on: shown?.store.chat === true && !kept?.failed, account, open: talking });
  const canChat = shown?.store.chat === true && chat.phase !== "off";
  const openChat = useCallback(() => go({ kind: "chat", code }), [go, code]);
  const askAbout = useCallback((product: string, option?: string) => go({ kind: "chat", code, product, ...(option ? { option } : {}) }), [go, code]);
  const talk = canChat ? { open: openChat, unread: chat.unread } : undefined;
  const install = useInstall();
  const [installing, setInstalling] = useState(false);
  const openInstall = useCallback(() => setInstalling(true), []);
  const actions = useShelfActions({ moves, open: openProduct, choose, ask: canChat ? askAbout : undefined, save: marks.toggle });
  useEffect(() => { void refreshNotices(); }, [chat.unread]);
  useEffect(() => { sayNews(code, chat.unread); return () => sayNews(code, 0); }, [code, chat.unread]);
  // A reply that comes while she is elsewhere in the store: one quiet word and the way to it. The home's own button says
  // it there, and nothing comes over a confirmation.
  const told = useRef(0), quiet = talking || route.kind === "checkout" || (route.kind === "store" && isRoot(route));
  useEffect(() => {
    const more = chat.unread > told.current;
    told.current = chat.unread;
    if (more && !quiet && shown) toast.show({ title: `رسالة جديدة من ${shown.store.display_name}`, meaning: "info", action: { label: "افتح", onPress: openChat } });
  }, [chat.unread, quiet, shown, toast, openChat]);
  // The delivery areas came with the light store read (20261227101000): a store read without it has no list to choose from.
  const listed = !!shown?.products.some((p) => p.media_count !== undefined);
  const [bookMode, showBook] = useState<AddressMode>();
  const [approved, approve] = useState<string>();
  const [fromCart, startCheckout] = useState(false);
  const signed = Platform.OS === "web" && account.state.phase === "ready" ? account.state : null;
  const linked = signed?.session.relation === "linked";
  const area = useArea(code, placing || bookMode || (linked && route.kind==="checkout") ? "areas" : (listed || linked) && (cartOpen || comparing) ? "cart"
    : listed && route.kind === "product" ? "product" : false, linked ? signed.user : null);
  const book = useBook(signed?.user ?? null, code, linked, area);
  const address = book.selected;
  const canPick = !!signed && linked;
  const summary = (x: Address) => {
    if (!shown) return { total: 0, free: false, blocked: 0 };
    const zone=book.zones?.provinces.find(p=>p.id===x.province)?.areas.find(a=>a.id===x.area);
    const again = reorder && draft.draft;
    const source = shown.stockArea && shown.stockArea !== x.area && raw ? raw : shown;
    const result = cartSummary(again ? cartFromServer(code, again.items, source) : cart.cart, again || source !== shown ? [] : cart.soldOut, source, x.provinceName, zone?.fee,zone?.fulfillment==="shipping");
    return { total: result.total, free: result.free, blocked: result.blocked.size };
  };
  const lastFee = book.chosenZone?.served && address ? (summary(address).free ? 0 : book.chosenZone.fee) +
    (book.door ? book.zones!.door_fee : 0) : area.now?.fee;
  const openArea = signed ? () => showBook(!comparing && cartOpen && canPick && canOrder() && cart.cart.lines.length ? "order" : "select")
    : listed && area.places !== null ? () => setPlacing(true) : undefined;
  useEffect(() => { showBook(undefined); }, [route, signed?.user]);
  useEffect(() => { if (route.kind !== "checkout") { approve(undefined); startCheckout(false); } }, [route.kind, signed?.user]);
  useEffect(() => { if (cart.loaded) sayCount(code, cartCount(cart.cart)); }, [code, cart.loaded, cart.cart]);
  useEffect(() => { if (shown) keepLast({ code, name: shown.store.display_name }); }, [code, shown]);
  const seen = route.kind === "product" && shown && catalogOf(shown.products).byId.has(route.id) ? route.id : null;
  useEffect(() => { if (seen) looked(code, seen); }, [code, seen]);

  // The cart's «متابعة الطلب»: to her checkout, the cart closing behind it.
  const checkout = useCallback(() => {
    startCheckout(true);
    go({ kind: "checkout", code: route.code }, "replace");
  }, [go, route.code]);
  // If the last answer was lost, let recovery run before asking for a new destination.
  const resumeCheckout = () => {
    if (!signed || !canPick || kept) { checkout(); return; }
    const at = window.location.href;
    void lostAttempt(code, signed.user).then(pending => {
      if (at !== window.location.href || here.current !== signed.user) return;
      if (pending || (book.ready&&!book.entries.length)) checkout(); else showBook("order");
    });
  };
  const backToStore = useCallback(() => back({ kind: "store", code: route.code, view: { ...storeView, cart: undefined } }), [back, route.code, storeView]);
  const backToReorder = useCallback(() => { if (reorder) back({ kind: "reorder", id: reorder }); }, [back, reorder]);

  // «تعديل السلة» from «أعد الطلب»: today's lines join her cart once the store and the cart are here, and the cart opens.
  const latest = useRef(cart.cart);
  useEffect(() => { latest.current = cart.cart; });
  const took = useRef<string | null>(null);
  const putInCart = useCallback((items: Parameters<typeof addToCart>[2]) => {
    if (!open) return;
    const out = addToCart(latest.current, open, items);
    if (out.cart !== latest.current) cart.dispatch({ type: "replace", cart: out.cart });
    toast.show(out.added ? { title: "أضفنا منتجات طلبك إلى السلة", meaning: "done",
      message: out.skipped ? "بعضها لم يعد في المعرض، فلم نضفه." : "عدّل الكميات كما تريد، ثم تابع الطلب." }
      : { title: "لم يُضف شيء", meaning: "info", message: "منتجات هذا الطلب لم تعد في المعرض." });
  }, [open, cart, toast]);
  // An order that landed after she left its checkout: told here while this store is on screen, its lines leaving her cart
  // and what she added since staying. On any other page it waits on the device, and her next checkout shows it first.
  const here = useRef<string | null>(null);
  useEffect(() => {
    here.current = account.state.phase === "ready" ? account.state.user : null;
    return () => { here.current = null; };
  }, [account.state]);
  const arrived = useCallback(async (sent: SentAttempt, user: string, order: { order_no: number | string }) => {
    if (here.current !== user) return false;
    const left = (await account.ordered(user, sent)).lines.length;
    await looking();
    // Gone from the store while her cart was put right: not told, so it waits like any other.
    if (here.current !== user) return false;
    toast.show({ title: `استلمنا طلبك رقم ${arDigits(String(order.order_no))}`, meaning: "done", message: left ? "تجده في «طلباتي». وبقي في سلتك ما لم تطلبه." : "تجده في «طلباتي»." });
    return true;
  }, [account, toast]);
  const unplaced = useCallback(async (sent: SentAttempt, title: string, message: string) => {
    await looking();
    toast.show({ title, message, meaning: "problem",
      action: { label: "افتح الطلب", onPress: () => go({ kind: "checkout", code: route.code, ...(sent.reorder ? { reorder: sent.reorder } : {}) }) } });
  }, [toast, go, route.code]);
  useEffect(() => {
    if (!open || !cart.loaded || took.current === route.code) return;
    took.current = route.code;
    void takeCartLines(route.code).then((items) => { if (items) putInCart(items); });
  }, [open, cart.loaded, route.code, putInCart]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const name = shown?.store.display_name;
    const product = route.kind === "product" ? shown?.products.find((p) => p.id === route.id)?.name
      : { checkout: "تأكيد الطلب", sections: "الأقسام", account: "حسابي", saved: "المحفوظات", chat: "محادثة", store: undefined }[route.kind];
    document.title = [product, name, "NatureCare"].filter(Boolean).join(" · ");
  }, [shown, route]);

  const kind = kindOf(step, from, route), restore = returns(step, from, route);
  // The store's state is a screen of its own: the skeleton gives way to the store (or a state panel) by a cross-fade,
  // never a slide, since data arriving is not a move.
  // Wait for confirmation before reconciling the cart or opening account and checkout. An offline cart remains editable.
  const waits = !!kept && ((cartOpen && !kept.failed) || route.kind === "account" || route.kind === "checkout" || (route.kind === "product" && !shown?.products.some((p) => p.id === route.id)));
  const phase = waits ? (kept.failed ? "failed" : "loading") : state.phase === "ready" ? (state.read.status === "open" ? "open" : state.read.status) : state.phase;
  const screen = route.kind === "product" ? `p:${route.id}` : route.kind;
  let body: React.ReactNode;
  if (state.phase === "opening") return null;
  if (waits) body = kept.failed ? <Offline kind={kept.failed} retry={retry} /> : <StoreSkeleton slow={kept.slow} />;
  else if (state.phase === "loading") body = <StoreSkeleton slow={state.slow} />;
  else if (state.phase === "failed") body = <Offline kind={state.kind} retry={retry} />;
  else if (state.read.status === "not_found") body = <NotFound home={home} />;
  else if (state.read.status === "closed") body = <Closed home={home} />;
  else if (state.read.status === "paused") body = <Paused name={state.read.store.display_name} />;
  else {
    const read = shown ?? state.read;
    // NatureCare's thresholds carry no end the device could read: a kept copy promises none until the server has answered.
    const forCart = kept ? { ...read, thresholds: undefined } : read;
    body = (
      <View style={{ flex: 1 }}>
        {!kept && stock.pending && <RefreshStrip label="نتحقّق من الكميات لمنطقتك" testID="stock-refreshing" />}
        {!kept && stock.failed && <Column><Pressable accessibilityRole="button" onPress={refreshStock}>
          <Text style={{ textAlign: "center", padding: 10, color: "#80521c" }}>تعذّر تحديث الكميات لمنطقتك · إعادة المحاولة</Text>
        </Pressable></Column>}
        {kept && !kept.failed && <RefreshStrip label="جارٍ تحديث المعرض" testID="store-refreshing" />}
        {kept?.failed && <Column style={{ paddingTop: 8 }}><StaleLine at={kept.at} retry={retry} compact offline={kept.failed === "offline"} testID="store-stale" /></Column>}
        <View style={{ flex: 1, display: Platform.OS === "web" && cartOpen ? "none" : "flex" }}>
        <ScreenSwap screenKey={screen} kind={kind} initial={false}>
          {route.kind === "product"
            ? <ProductScreen refreshStore={kept ? undefined : retry} option={route.option} store={read} id={route.id} back={backToStore} openCart={openCart} cart={cart} moves={moves} marks={marks} area={area} openArea={openArea}
                openProduct={openProduct} openList={openList} ask={canChat ? askAbout : undefined} restore={restore} />
            : route.kind === "sections"
            ? <SectionsScreen cart={cart} area={area} openCart={openCart} openArea={openArea} store={read} open={openList} restore={restore} page={top} />
            : route.kind === "saved"
            ? <SavedScreen openCart={openCart} area={area} openArea={openArea} store={read} marks={marks} cart={cart} actions={actions} back={() => back({ kind: "account", code })} shop={() => go({ kind: "store", code, view: {} })} restore={restore} />
            : route.kind === "account"
            ? <AccountScreen shop={to => go({ kind: "store", code: to, view: {} })} openCart={openCart} cartCount={cartCount(cart.cart)} openRecent={() => openList({ sec: "recent" })}
                openAddresses={signed ? () => showBook("manage") : undefined} addressText={address ? describe(address) : undefined} store={read} account={account.state} marks={marks} area={area} openArea={openArea} chat={talk} install={install.way === "none" || install.way === "done" ? undefined : { open: openInstall }} openOrders={() => go({ kind: "orders", view: {} })} openSaved={() => go({ kind: "saved", code })}
                signIn={() => setSigningIn(true)} signOut={account.signOut} otherStore={home} restore={restore} page={top} />
            : route.kind === "chat"
            ? <ChatScreen openCart={openCart} cartCount={cartCount(cart.cart)} store={read} chat={chat} ask={route.product ? { product: route.product, option: route.option } : undefined} asked={() => go({ kind: "chat", code }, "replace")}
                back={() => back({ kind: "store", code, view: {} })} openProduct={(id, option?: string) => go({ kind: "product", code, id, option, view: {} })}
                signIn={() => { chat.comingIn(); setSigningIn(true); }} openStore={(to) => go({ kind: "store", code: to, view: {} })} />
            : route.kind === "checkout" && reorder && !draft.ready
            ? <View style={{ flex: 1 }} testID="checkout-reorder-loading" />
            : route.kind === "checkout"
            ? <CheckoutScreen firstAddress={canPick && !reorder && book.ready && !book.entries.length && !bookMode ?
              <Addresses first mode="change" book={book} close={openCart} previous={lastFee} estimate={summary}
                confirm={(x,door)=>{book.pick(x.id,door);approve(x.id);}}/> : undefined} delivery={canPick && (fromCart || address || !book.ready || !book.entries.length || reorder) ? {
                selected: approved === address?.id && approved ? address : null, door: book.door, choose: () => showBook("change"),
                resume: saved => {
                  if (!address || !sameAddress(address,saved) || (saved.door && !book.chosenZone?.door)) return false;
                  book.pick(address.id,saved.door);
                  approve(address.id);
                  return true;
                },
              } : undefined} key={account.person} store={read} cart={cart} account={account} back={reorder ? backToReorder : backToStore} openCart={openCart} openSignIn={() => setSigningIn(true)} refreshStore={retry} arrived={arrived} unplaced={unplaced}
                reorder={reorder ? { order: reorder, draft: draft.draft } : undefined}
                // «العودة إلى المعرض» after an order goes to the store, never back to the comparison it came from.
                leave={reorder ? () => go({ kind: "store", code: route.code, view: {} }, "replace") : undefined}
                toCart={(items) => { putInCart(items); go({ kind: "store", code: route.code, view: { cart: true } }, "replace"); }}
                goToStore={(code) => go({ kind: "store", code, view: {} })} openOrder={(id) => {
                  // One move (both updates land in one render): the finished checkout becomes «طلباتي» in the history and
                  // the order goes on top, so Back from the order lands on the list.
                  go({ kind: "orders", view: {} }, "replace"); go({ kind: "order", id });
                }} />
            : <OrderStripProvider code={code} account={kept ? null : signed} openOrder={id => go({ kind: "order", id, tab: "active" })} chat={talk?.open}>
              <StoreScreen openSections={() => go({ kind: "sections", code })} openSaved={() => go({ kind: "saved", code })} otherStore={home} store={read} view={storeView} setView={setView} openList={openList} leaveList={leaveList} clearSearch={clearSearch} openCart={openCart} cart={cart} chat={talk}
                marks={marks} area={area} openArea={openArea} actions={actions} install={install} openInstall={openInstall} restore={restore} page={top} typing={from?.kind === "sections" && step === "forward" && storeView.q?.length === 1} />
              </OrderStripProvider>}
        </ScreenSwap>
        </View>
        <OptionSheet store={read} entry={choosing ? catalogOf(read.products).byId.get(choosing) ?? null : null} open={choosingOpen} close={() => setChoosingOpen(false)}
          add={(id, option, node) => { if (moves.add(id, option, 1, node)) setChoosingOpen(false); }} />
        {/* On to the checkout the cart closes behind it (its own 200 ms exit), not with a cut. */}
        <CartSheet open={cartOpen} close={closeCart} store={forCart} cart={cart} moves={moves} undo={undo} area={area} openArea={openArea}
          signed={!!signed} recentIds={marks.recent} addressLabel={address?.label} addressText={address?.detail}
          door={book.chosenZone?.door && address ? { enabled: book.door, fee: book.zones!.door_fee, toggle: () => book.pick(address.id, !book.door) } : undefined}
          openSaved={() => go({ kind: "saved", code })} browse={() => go({ kind: "store", code, view: {} }, "replace")}
          checkout={canOrder() ? resumeCheckout : undefined} cards={{ actions, isSaved: marks.isSaved, options: marks.options }} openRecent={() => openList({ sec: "recent" })}
          openProduct={(id, option?: string) => go({ kind: "product", code, id, option, view: {} }, "replace")} />
        <InstallSheet open={installing} close={() => setInstalling(false)} install={install} address={typeof window !== "undefined" && window.location ? `${window.location.origin}/s/${code}` : ""} />
        <ComparePanel key={code} store={read} cart={cart} area={area} openArea={openArea} openCart={openCart}
          openProduct={openProduct} openCategory={id=>openList({cat:id})} marks={marks} door={book.chosenZone?.door && address && book.door ? book.zones!.door_fee : 0}
          offline={!!kept} pending={stock.pending} retryStock={stock.failed?refreshStock:undefined} />
        {signed && bookMode && <Addresses mode={bookMode} book={book} close={() => showBook(undefined)}
          estimate={summary} previous={lastFee} confirm={(x, door) => {
            book.pick(x.id, door);
            showBook(undefined);
            if (bookMode === "order" || bookMode === "change") {
              if (summary(x).blocked && !reorder) { if (!cartOpen) openCart(); return; }
              approve(x.id);
              if (bookMode === "order") checkout();
            }
          }}/>}
        <AreaSheet open={placing} close={() => setPlacing(false)} area={area} />
        <SignInSheet open={signingIn} close={() => setSigningIn(false)} storeName={read.store.display_name} done={account.signedIn} />
      </View>
    );
  }
  return <ScreenSwap screenKey={phase} kind="fade" initial={false}>{body}</ScreenSwap>;
}

