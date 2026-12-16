// NatureCare's customer store (web first): a seller's link opens her store, its products and a cart kept on the device.
// Orders stay closed until the owner opens the store (config.ordersOpen); every build says what it is at the top.
import React, { useCallback, useEffect } from "react";
import { View } from "react-native";
import { useFonts } from "expo-font";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NatureCareUIProvider, useUITheme, type UITheme } from "@naturecare/ui/src/theme";
import { ScreenTransition } from "@naturecare/ui/src/ScreenTransition";
import { ToastProvider } from "@naturecare/ui/src/Toast";
import { CartSheet } from "./src/CartSheet";
import { useRoute } from "./src/history";
import { depthOf, type Route, type StoreView } from "./src/route";
import { HomeScreen } from "./src/screens/HomeScreen";
import { ProductScreen } from "./src/screens/ProductScreen";
import { Closed, NotFound, Offline, Paused, StoreSkeleton } from "./src/screens/StateScreens";
import { StoreScreen } from "./src/screens/StoreScreen";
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

function Router() {
  const { route, go, back } = useRoute();
  // Deeper enters from the left (in right-to-left), back from the right: decided when the route changes.
  const [last, setLast] = React.useState(route);
  const [direction, setDirection] = React.useState<"forward" | "back">("forward");
  if (last !== route) {
    setDirection(depthOf(route) >= depthOf(last) ? "forward" : "back");
    setLast(route);
  }
  if (route.kind === "store" || route.kind === "product") {
    return <StoreRoute key={route.code} route={route} go={go} back={back} direction={direction} />;
  }
  if (route.kind === "prepared") {
    return <HomeScreen openStore={(code) => go({ kind: "store", code, view: {} })} unknown />;
  }
  return <HomeScreen openStore={(code) => go({ kind: "store", code, view: {} })} unknown={route.kind === "unknown"} />;
}

function StoreRoute({ route, go, back, direction }: {
  route: Extract<Route, { kind: "store" | "product" }>; go: ReturnType<typeof useRoute>["go"]; back: ReturnType<typeof useRoute>["back"];
  direction: "forward" | "back";
}) {
  const { state, retry } = useStore(route.code);
  const open = state.phase === "ready" && state.read.status === "open" ? state.read : null;
  const cart = useCart(route.code, open);
  const home = useCallback(() => go({ kind: "home" }), [go]);
  const storeView: StoreView = route.view;
  const setView = useCallback((view: StoreView) => go({ kind: "store", code: route.code, view }, "replace"), [go, route.code]);
  const openProduct = useCallback((id: string) => go({ kind: "product", code: route.code, id, view: { ...storeView, cart: undefined } }), [go, route.code, storeView]);
  const openCart = useCallback(() => go({ ...route, view: { ...route.view, cart: true } } as Route), [go, route]);
  const closeCart = useCallback(() => back({ ...route, view: { ...route.view, cart: undefined } } as Route), [back, route]);
  const backToStore = useCallback(() => back({ kind: "store", code: route.code, view: { ...route.view, cart: undefined } }), [back, route]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const name = open?.store.display_name;
    const product = route.kind === "product" ? open?.products.find((p) => p.id === route.id)?.name : undefined;
    document.title = [product, name, "NatureCare"].filter(Boolean).join(" · ");
  }, [open, route]);

  if (state.phase === "loading") return <StoreSkeleton slow={state.slow} />;
  if (state.phase === "failed") return <Offline kind={state.kind} retry={retry} />;
  const read = state.read;
  if (read.status === "not_found") return <NotFound home={home} />;
  if (read.status === "closed") return <Closed home={home} />;
  if (read.status === "paused") return <Paused name={read.store.display_name} />;
  return (
    <View style={{ flex: 1 }}>
      <ScreenTransition kind={direction} transitionKey={route.kind === "product" ? `p:${route.id}` : "store"}>
        {route.kind === "product"
          ? <ProductScreen store={read} id={route.id} back={backToStore} openCart={openCart} cart={cart} />
          : <StoreScreen store={read} view={storeView} setView={setView} openProduct={openProduct} openCart={openCart} cart={cart} />}
      </ScreenTransition>
      <CartSheet open={!!route.view.cart} close={closeCart} store={read} cart={cart}
        openProduct={(id) => go({ kind: "product", code: route.code, id, view: {} }, "replace")} />
    </View>
  );
}

