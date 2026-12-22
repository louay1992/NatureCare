// NatureCare's customer store (web first): a seller's link opens her store, its products and a cart kept on the device.
// Orders stay closed until the owner opens the store (config.ordersOpen); every build says what it is at the top.
import React, { useCallback, useEffect } from "react";
import { View } from "react-native";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NatureCareUIProvider, useUITheme, type UITheme } from "@naturecare/ui/src/theme";
import { ScreenSwap } from "@naturecare/ui/src/ScreenSwap";
import type { TransitionKind } from "@naturecare/ui/src/ScreenTransition";
import { ToastProvider } from "@naturecare/ui/src/Toast";
import { CartSheet } from "./src/CartSheet";
import { SignInSheet } from "./src/SignInSheet";
import { canOrder } from "./src/config";
import { useRoute } from "./src/history";
import { type Route, type Step, type StoreView } from "./src/route";
import { HomeScreen } from "./src/screens/HomeScreen";
import { ProductScreen } from "./src/screens/ProductScreen";
import { Closed, NotFound, Offline, Paused, StoreSkeleton } from "./src/screens/StateScreens";
import { StoreScreen } from "./src/screens/StoreScreen";
import { CheckoutScreen } from "./src/screens/CheckoutScreen";
import { useAccount } from "./src/useAccount";
import { PreviewBanner } from "./src/ui";
import { useCart } from "./src/useCart";
import { useStore } from "./src/useStore";

const theme: Partial<UITheme> = { font: { regular: "Arabic", bold: "ArabicBold" } };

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
  // The front door and each store are pages of their own; the page leaving steps aside under the new one (ScreenSwap).
  const page = route.kind === "store" || route.kind === "product" || route.kind === "checkout" ? `store:${route.code}` : "home";
  const kind = kindOf(step);
  const openStore = (code: string) => go({ kind: "store", code, view: {} });
  return (
    <ScreenSwap screenKey={page} kind={kind} initial={false}>
      {route.kind === "store" || route.kind === "product" || route.kind === "checkout"
        ? <StoreRoute route={route} go={go} back={back} step={step} />
        : <HomeScreen openStore={openStore} unknown={route.kind === "prepared" || route.kind === "unknown"} />}
    </ScreenSwap>
  );
}

function StoreRoute({ route, go, back, step }: {
  route: Extract<Route, { kind: "store" | "product" | "checkout" }>; go: ReturnType<typeof useRoute>["go"]; back: ReturnType<typeof useRoute>["back"];
  step: Step;
}) {
  const { state, retry } = useStore(route.code);
  const open = state.phase === "ready" && state.read.status === "open" ? state.read : null;
  const cart = useCart(route.code, open);
  const account = useAccount(route.code, open, cart);
  const [signingIn, setSigningIn] = React.useState(false);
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

  useEffect(() => {
    if (typeof document === "undefined") return;
    const name = open?.store.display_name;
    const product = route.kind === "product" ? open?.products.find((p) => p.id === route.id)?.name
      : route.kind === "checkout" ? "تأكيد الطلب" : undefined;
    document.title = [product, name, "NatureCare"].filter(Boolean).join(" · ");
  }, [open, route]);

  const kind = kindOf(step);
  // The store's state is a screen of its own: the skeleton gives way to the store (or a state panel) by a cross-fade,
  // never a slide, since data arriving is not a move.
  const phase = state.phase === "ready" ? (state.read.status === "open" ? "open" : state.read.status) : state.phase;
  const screen = route.kind === "product" ? `p:${route.id}` : route.kind;
  let body: React.ReactNode;
  if (state.phase === "loading") body = <StoreSkeleton slow={state.slow} />;
  else if (state.phase === "failed") body = <Offline kind={state.kind} retry={retry} />;
  else if (state.read.status === "not_found") body = <NotFound home={home} />;
  else if (state.read.status === "closed") body = <Closed home={home} />;
  else if (state.read.status === "paused") body = <Paused name={state.read.store.display_name} />;
  else {
    const read = state.read;
    body = (
      <View style={{ flex: 1 }}>
        <ScreenSwap screenKey={screen} kind={kind} initial={false}>
          {route.kind === "product"
            ? <ProductScreen store={read} id={route.id} back={backToStore} openCart={openCart} cart={cart} />
            : route.kind === "checkout"
            ? <CheckoutScreen store={read} cart={cart} account={account} back={backToStore} openCart={openCart} openSignIn={() => setSigningIn(true)} refreshStore={retry}
                goToStore={(code) => go({ kind: "store", code, view: {} })} />
            : <StoreScreen store={read} view={storeView} setView={setView} openProduct={openProduct} openCart={openCart} cart={cart}
                restoreScroll={step === "back"} />}
        </ScreenSwap>
        {/* On to the checkout the cart closes behind it (its own 200 ms exit), not with a cut. */}
        <CartSheet open={route.kind !== "checkout" && !!route.view.cart} close={closeCart} store={read} cart={cart}
          checkout={canOrder() ? checkout : undefined}
          openProduct={(id) => go({ kind: "product", code: route.code, id, view: {} }, "replace")} />
        <SignInSheet open={signingIn} close={() => setSigningIn(false)} storeName={read.store.display_name} done={account.signedIn} />
      </View>
    );
  }
  return <ScreenSwap screenKey={phase} kind="fade" initial={false}>{body}</ScreenSwap>;
}

