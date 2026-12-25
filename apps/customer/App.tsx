// NatureCare's customer store (web first): a seller's link opens her store, its products and a cart kept on the device.
// Orders stay closed until the owner opens the store (config.ordersOpen); every build says what it is at the top.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, View } from "react-native";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NatureCareUIProvider, useUITheme, type UITheme } from "@naturecare/ui/src/theme";
import { ScreenSwap } from "@naturecare/ui/src/ScreenSwap";
import type { TransitionKind } from "@naturecare/ui/src/ScreenTransition";
import { RefreshStrip } from "@naturecare/ui/src/RefreshStrip";
import { ToastProvider, useToast } from "@naturecare/ui/src/Toast";
import { CartSheet } from "./src/CartSheet";
import { SignInSheet } from "./src/SignInSheet";
import type { SentAttempt } from "./src/checkout";
import { followPerson } from "./src/account";
import { push } from "./src/push";
import { canOrder } from "./src/config";
import { looking } from "./src/device";
import { arDigits } from "./src/format";
import { useRoute } from "./src/history";
import { type OrdersTab, type Route, type Step, type StoreView } from "./src/route";
import { HomeScreen } from "./src/screens/HomeScreen";
import { ProductScreen } from "./src/screens/ProductScreen";
import { Closed, NotFound, Offline, Paused, StoreSkeleton } from "./src/screens/StateScreens";
import { StoreScreen } from "./src/screens/StoreScreen";
import { CheckoutScreen } from "./src/screens/CheckoutScreen";
import { OrderScreen } from "./src/screens/OrderScreen";
import { OrdersScreen } from "./src/screens/OrdersScreen";
import { ReorderScreen } from "./src/screens/ReorderScreen";
import { addToCart, checkoutDraft, type ReorderOk } from "./src/reorder";
import { keepCartLines, keepDraft, takeCartLines, useDraft, usePlaced, useReorder } from "./src/useReorder";
import { useAccount } from "./src/useAccount";
import { StaleLine } from "./src/orderParts";
import { Column, PreviewBanner } from "./src/ui";
import { useCart } from "./src/useCart";
import { useMe, useOrder, useOrderList, useSignedIn } from "./src/useOrders";
import { useStore } from "./src/useStore";

// The Arabic face has no Latin letters: on the web a captain's Latin name or an order's link falls to the system's sans
// serif beside it, never to the browser's default serif. A phone takes the loaded family by its exact name.
const LATIN = ', system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';
const face = (name: string) => (Platform.OS === "web" ? `${name}${LATIN}` : name);
const theme: Partial<UITheme> = { font: { regular: face("Arabic"), bold: face("ArabicBold") } };

export default function App() {
  const [fonts] = useFonts({
    Arabic: require("./assets/fonts/Arabic-Regular.ttf"),
    ArabicBold: require("./assets/fonts/Arabic-Bold.ttf"),
    Wordmark: require("./assets/fonts/PlayfairDisplay-Bold.ttf"),
  });
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <NatureCareUIProvider theme={theme}>
          <ToastProvider>
            <Page>{fonts ? <Router /> : null}</Page>
          </ToastProvider>
        </NatureCareUIProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  const ui = useUITheme();
  return <View style={{ flex: 1, backgroundColor: ui.surfaceAlt }}><PreviewBanner /><View style={{ flex: 1 }}>{children}</View></View>;
}

/** A move's entrance: a step in from the left (right-to-left), a step back from the right, the same level a fade. */
const kindOf = (step: Step): TransitionKind => (step === "forward" ? "forward" : step === "back" ? "back" : "fade");

function Router() {
  const { route, step, go, back } = useRoute();
  const signedIn = useSignedIn();
  useEffect(followPerson, []);
  // A notification tapped while a window of the store was open that its worker could not move (public/sw.js).
  useEffect(() => push.listen(), []);
  // The front door, each store and «طلباتي» are pages of their own; the page leaving steps aside under the new one (ScreenSwap).
  const page = route.kind === "store" || route.kind === "product" || route.kind === "checkout" ? `store:${route.code}`
    : route.kind === "orders" || route.kind === "order" || route.kind === "reorder" ? "orders" : "home";
  const kind = kindOf(step);
  const openStore = (code: string) => go({ kind: "store", code, view: {} });
  return (
    <ScreenSwap screenKey={page} kind={kind} initial={false}>
      {route.kind === "store" || route.kind === "product" || route.kind === "checkout"
        ? <StoreRoute route={route} go={go} back={back} step={step} />
        : route.kind === "orders" || route.kind === "order" || route.kind === "reorder"
        ? <OrdersRoute route={route} go={go} back={back} step={step} />
        : <HomeScreen openStore={openStore} unknown={route.kind === "prepared" || route.kind === "unknown"}
            openOrders={signedIn ? () => go({ kind: "orders", view: {} }) : undefined} />}
    </ScreenSwap>
  );
}

/** «طلباتي» and one order: a list and its record, each with its own address. Signing in here keeps the address, so an
 *  order's link opened signed out shows that order once she is in. */
function OrdersRoute({ route, go, back, step }: {
  route: Extract<Route, { kind: "orders" | "order" | "reorder" }>; go: ReturnType<typeof useRoute>["go"]; back: ReturnType<typeof useRoute>["back"]; step: Step;
}) {
  const [session, setSession] = useState(0);
  const [signingIn, setSigningIn] = useState(false);
  const me = useMe(session);
  const store = me.store;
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
      <ScreenSwap screenKey={screen} kind={kindOf(step)} initial={false}>
        {route.kind === "order"
          ? <OrderPage id={route.id} session={session} signIn={signIn} shop={shop} shopName={store?.display_name ?? null}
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
          : <OrdersPage tab={tab} session={session} signIn={signIn} shop={shop} store={store} name={me.name ?? undefined} restoreScroll={step !== "forward"}
              setTab={(next) => go({ kind: "orders", view: { tab: next === "all" ? undefined : next } }, "replace")}
              openOrder={(id) => go({ kind: "order", id, tab: tab === "all" ? undefined : tab })}
              back={() => back(store ? { kind: "store", code: store.code, view: {} } : { kind: "home" })} />}
      </ScreenSwap>
      <SignInSheet open={signingIn} close={() => setSigningIn(false)} done={() => setSession((n) => n + 1)} />
    </View>
  );
}

function OrdersPage({ tab, session, ...rest }: { tab: OrdersTab; session: number; signIn: () => void; shop: () => void;
  store: ReturnType<typeof useMe>["store"]; name?: string; restoreScroll: boolean; setTab: (tab: OrdersTab) => void; openOrder: (id: string) => void; back: () => void }) {
  const { state, retry, loadMore } = useOrderList(tab, session);
  return <OrdersScreen tab={tab} state={state} retry={retry} loadMore={() => void loadMore()} {...rest} />;
}

function OrderPage({ id, session, ...rest }: { id: string; session: number; signIn: () => void; shop: () => void; shopName: string | null; back: () => void;
  openOrders: () => void; reorder: () => void }) {
  const { state, retry } = useOrder(id, session);
  return <OrderScreen state={state} retry={retry} {...rest} />;
}

function ReorderPage({ id, area, session, confirm, ...rest }: { id: string; area: string | null; session: number;
  confirm: (answer: ReorderOk, after?: string) => void } & Omit<React.ComponentProps<typeof ReorderScreen>, "state" | "retry" | "placed" | "confirm">) {
  const { state, retry } = useReorder(id, session, area);
  const placed = usePlaced(id);
  return <ReorderScreen state={state} retry={retry} placed={placed} confirm={(answer) => confirm(answer, placed?.id)} {...rest} />;
}

function StoreRoute({ route, go, back, step }: {
  route: Extract<Route, { kind: "store" | "product" | "checkout" }>; go: ReturnType<typeof useRoute>["go"]; back: ReturnType<typeof useRoute>["back"];
  step: Step;
}) {
  const { state, retry } = useStore(route.code, route.kind === "checkout");
  const shown = state.phase === "ready" && state.read.status === "open" ? state.read : null;
  // The store as the server gave it for this visit. A copy this device kept is only shown: her cart is not put to its
  // prices, her account is not met with it, and an order is not opened on it until the server has answered.
  const kept = state.phase === "ready" ? state.kept : null;
  const open = kept ? null : shown;
  const cart = useCart(route.code, open);
  const account = useAccount(route.code, open, cart);
  const [signingIn, setSigningIn] = React.useState(false);
  const toast = useToast();
  // «أعد الطلب»: the confirmation of one of her orders (its lines and quote, kept by the comparison).
  const reorder = route.kind === "checkout" ? route.reorder : undefined;
  const draft = useDraft(reorder, account.person);
  const home = useCallback(() => go({ kind: "home" }), [go]);
  const routeView = route.kind === "checkout" ? undefined : route.view;
  const storeView: StoreView = React.useMemo(() => routeView ?? {}, [routeView]);
  const setView = useCallback((view: StoreView) => go({ kind: "store", code: route.code, view }, "replace"), [go, route.code]);
  const openProduct = useCallback((id: string) => go({ kind: "product", code: route.code, id, view: { ...storeView, cart: undefined } }), [go, route.code, storeView]);
  const openCart = useCallback(() => go(route.kind === "checkout" ? { kind: "store", code: route.code, view: { cart: true } }
    : { ...route, view: { ...route.view, cart: true } } as Route), [go, route]);
  const closeCart = useCallback(() => back(route.kind === "checkout" ? route : { ...route, view: { ...route.view, cart: undefined } } as Route), [back, route]);
  // The cart's «متابعة الطلب»: to her checkout, the cart closing behind it.
  const checkout = useCallback(() => go({ kind: "checkout", code: route.code }, "replace"), [go, route.code]);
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
    toast.show({ title: `وصل طلبك رقم ${arDigits(String(order.order_no))}`, meaning: "done", message: left ? "تجده في «طلباتي». وبقي في سلتك ما لم تطلبه." : "تجده في «طلباتي»." });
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
      : route.kind === "checkout" ? "تأكيد الطلب" : undefined;
    document.title = [product, name, "NatureCare"].filter(Boolean).join(" · ");
  }, [shown, route]);

  const kind = kindOf(step);
  // The store's state is a screen of its own: the skeleton gives way to the store (or a state panel) by a cross-fade,
  // never a slide, since data arriving is not a move.
  // A checkout, and a product newer than the copy, wait for the server's answer.
  const waits = !!kept && (route.kind === "checkout" || (route.kind === "product" && !shown?.products.some((p) => p.id === route.id)));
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
    const read = state.read;
    // NatureCare's thresholds carry no end the device could read: a kept copy promises none until the server has answered.
    const forCart = kept ? { ...read, thresholds: undefined } : read;
    body = (
      <View style={{ flex: 1 }}>
        {kept && !kept.failed && <RefreshStrip label="جارٍ تحديث المعرض" testID="store-refreshing" />}
        {kept?.failed && <Column style={{ paddingTop: 8 }}><StaleLine at={kept.at} retry={retry} compact offline={kept.failed === "offline"} testID="store-stale" /></Column>}
        <ScreenSwap screenKey={screen} kind={kind} initial={false}>
          {route.kind === "product"
            ? <ProductScreen store={read} id={route.id} back={backToStore} openCart={openCart} cart={cart} />
            : route.kind === "checkout" && reorder && !draft.ready
            ? <View style={{ flex: 1 }} testID="checkout-reorder-loading" />
            : route.kind === "checkout"
            ? <CheckoutScreen key={account.person} store={read} cart={cart} account={account} back={reorder ? backToReorder : backToStore} openCart={openCart} openSignIn={() => setSigningIn(true)} refreshStore={retry} arrived={arrived} unplaced={unplaced}
                reorder={reorder ? { order: reorder, draft: draft.draft } : undefined}
                // «العودة إلى المعرض» after an order goes to the store, never back to the comparison it came from.
                leave={reorder ? () => go({ kind: "store", code: route.code, view: {} }, "replace") : undefined}
                toCart={(items) => { putInCart(items); go({ kind: "store", code: route.code, view: { cart: true } }, "replace"); }}
                goToStore={(code) => go({ kind: "store", code, view: {} })} openOrder={(id) => {
                  // One move (both updates land in one render): the finished checkout becomes «طلباتي» in the history and
                  // the order goes on top, so Back from the order lands on the list.
                  go({ kind: "orders", view: {} }, "replace"); go({ kind: "order", id });
                }} />
            : <StoreScreen store={read} view={storeView} setView={setView} openProduct={openProduct} openCart={openCart} cart={cart}
                restoreScroll={step === "back"} openOrders={account.state.phase === "ready" ? () => go({ kind: "orders", view: {} }) : undefined} />}
        </ScreenSwap>
        {/* On to the checkout the cart closes behind it (its own 200 ms exit), not with a cut. */}
        <CartSheet open={route.kind !== "checkout" && !!route.view.cart} close={closeCart} store={forCart} cart={cart}
          checkout={canOrder() ? checkout : undefined}
          openProduct={(id) => go({ kind: "product", code: route.code, id, view: {} }, "replace")} />
        <SignInSheet open={signingIn} close={() => setSigningIn(false)} storeName={read.store.display_name} done={account.signedIn} />
      </View>
    );
  }
  return <ScreenSwap screenKey={phase} kind="fade" initial={false}>{body}</ScreenSwap>;
}

