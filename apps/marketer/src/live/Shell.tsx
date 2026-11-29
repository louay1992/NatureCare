import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import Constants from "expo-constants";
import { Banner, Button, Txt } from "../design/kit";
import { color, space, touch } from "../design/tokens";
import { vault } from "./vault";
import { useSales } from "./sales";
import { CartButton } from "./parts";
import { push as notifications } from "./push";
import type { Catalog, Order, Product, Profile } from "./model";
import { relatedOf } from "./model";
import { HomeScreen } from "./screens/Home";
import { CatalogScreen } from "./screens/Catalog";
import { ProductScreen } from "./screens/Product";
import { CartScreen, CheckoutScreen } from "./screens/Cart";
import { OrderDetail, OrdersScreen } from "./screens/Orders";
import { AccountScreen } from "./screens/Account";

type Tab = "home" | "products" | "orders" | "account";
type Layer = { k: "product"; id: string } | { k: "cart" } | { k: "checkout" } | { k: "order"; id: string };
const tabs: [Tab, string][] = [["home", "الرئيسية"], ["products", "المنتجات"], ["orders", "طلباتي"], ["account", "حسابي"]];
type Prefs = { favorites: string[]; hideAmounts: boolean };

export function Shell({ owner, profile, catalog, orders, reload, logout }: { owner: string; profile: Profile; catalog: Catalog; orders: Order[]; reload: () => Promise<void>; logout: () => void }) {
  const insets = useSafeAreaInsets();
  const sales = useSales(owner);
  const [tab, setTab] = useState<Tab>("home");
  const [layers, setLayers] = useState<Layer[]>([]);
  const [prefs, setPrefs] = useState<Prefs>({ favorites: [], hideAmounts: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const [stale, setStale] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  const prefKey = "prefs." + owner;
  const top = layers[layers.length - 1];
  const push = (l: Layer) => setLayers((ls) => [...ls, l]);
  const pop = useCallback(() => setLayers((ls) => ls.slice(0, -1)), []);
  const go = (t: Tab) => { setTab(t); setLayers([]); setError(""); setNotice(""); };

  useEffect(() => {
    mounted.current = true;
    vault.get<Prefs>(prefKey).then((p) => p && mounted.current && setPrefs({ favorites: p.favorites ?? [], hideAmounts: !!p.hideAmounts })).catch(() => {});
    return () => { mounted.current = false; };
  }, [prefKey]);
  const savePrefs = (next: Prefs) => { setPrefs(next); void vault.set(prefKey, next).catch(() => {}); };
  const refresh = useCallback(async () => {
    try { await reload(); setStale(false); setUpdatedAt(Date.now()); } catch { setStale(true); throw new Error("تعذّر التحديث. تحققي من الاتصال."); }
  }, [reload]);
  async function run(task: () => Promise<void>) {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError("");
    try { await task(); return true; }
    catch (e) { if (mounted.current) setError((e as Error).message || "تعذر إكمال العملية"); return false; }
    finally { locked.current = false; if (mounted.current) setBusy(false); }
  }
  useEffect(() => {
    if (tab !== "orders" && tab !== "home") return;
    const t = setInterval(() => { if (AppState.currentState === "active") void refresh().catch(() => {}); }, 30000);
    return () => clearInterval(t);
  }, [tab, refresh]);

  // A tapped notification opens its order; the order screen shows it only if it is in her own list.
  useEffect(
    () =>
      notifications.listen(
        (id) => {
          setTab("orders");
          setLayers([{ k: "order", id }]);
          void refresh().catch(() => {});
        },
        () => void refresh().catch(() => {}),
      ),
    [refresh],
  );

  useEffect(() => {
    const h = BackHandler.addEventListener("hardwareBackPress", () => {
      if (layers.length) { pop(); return true; }
      if (tab !== "home") { setTab("home"); return true; }
      return false;
    });
    return () => h.remove();
  }, [layers.length, tab, pop]);

  async function confirm() {
    await run(async () => {
      const id = await sales.send();
      await refresh().catch(() => {});
      setLayers([{ k: "order", id }]);
      setTab("orders");
      setNotice("استلم النظام طلبك وسجّله برقم واحد.");
    });
  }

  const product = top?.k === "product" ? catalog.products.find((p) => p.id === top.id) : undefined;
  const order = top?.k === "order" ? orders.find((o) => o.id === top.id) : undefined;
  const title = top?.k === "product" ? product?.name ?? "المنتج" : top?.k === "cart" ? "السلة" : top?.k === "checkout" ? "إتمام الطلب" : top?.k === "order" ? (order ? `طلب ${order.order_no}` : "الطلب") : tabs.find((t) => t[0] === tab)![1];
  const version = `الإصدار ${Constants.expoConfig?.version ?? ""}`;
  const openProduct = (p: Product) => push({ k: "product", id: p.id });
  const toggleFav = (id: string) => savePrefs({ ...prefs, favorites: prefs.favorites.includes(id) ? prefs.favorites.filter((x) => x !== id) : [...prefs.favorites, id] });

  return (
    <View style={{ flex: 1, backgroundColor: color.ivory }}>
      <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm }}>
        <View style={{ flex: 1, flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
          {layers.length > 0 && (
            <Pressable accessibilityRole="button" accessibilityLabel="رجوع" onPress={pop} style={{ width: touch, height: touch, alignItems: "center", justifyContent: "center" }}>
              <Txt kind="title" tone="brand" style={{ textAlign: "center" }}>›</Txt>
            </Pressable>
          )}
          <Txt kind="title" numberOfLines={1} style={{ flexShrink: 1 }} accessibilityRole="header">{title}</Txt>
        </View>
        {top?.k !== "cart" && top?.k !== "checkout" && <CartButton count={sales.cart.length} onPress={() => push({ k: "cart" })} />}
      </View>
      {stale && <View style={{ paddingHorizontal: space.md }}><Banner tone="warning" message="لا يوجد اتصال بالنظام. المعروض آخر نسخة محمّلة." action={{ title: "إعادة المحاولة", onPress: () => void run(refresh) }} /></View>}
      {!!notice && (!top || top.k === "order") && <View style={{ paddingHorizontal: space.md }}><Banner tone="info" message={notice} /></View>}
      {sales.pending && top?.k !== "checkout" && <View style={{ paddingHorizontal: space.md }}><Banner tone="warning" message="لديكِ طلب لم يصلنا تأكيد استلامه. تحققي منه قبل إنشاء طلب جديد." action={{ title: "تحقق الآن", onPress: () => push({ k: "checkout" }) }} /></View>}
      {!!sales.storageError && <View style={{ paddingHorizontal: space.md }}><Banner tone="danger" message={sales.storageError} /></View>}
      <View style={{ flex: 1 }}>
        {/* Tabs stay mounted so scroll position, filters and the search text survive moving around. */}
        <View style={{ flex: 1, display: tab === "home" && !top ? "flex" : "none" }}>
          <HomeScreen profile={profile} orders={orders} cartCount={sales.cart.length} hideAmounts={prefs.hideAmounts}
            startOrder={() => (sales.cart.length ? push({ k: "cart" }) : go("products"))} openOrder={(id) => { setTab("orders"); setLayers([{ k: "order", id }]); }} goOrders={() => go("orders")} />
        </View>
        <View style={{ flex: 1, display: tab === "products" && !top ? "flex" : "none" }}>
          <CatalogScreen catalog={catalog} cart={sales.cart} favorites={prefs.favorites} toggleFavorite={toggleFav} open={openProduct} offline={stale} onRetry={() => void run(refresh)} />
        </View>
        <View style={{ flex: 1, display: tab === "orders" && !top ? "flex" : "none" }}>
          <OrdersScreen orders={orders} open={(id) => push({ k: "order", id })} refreshing={busy} onRefresh={() => void run(refresh)} updatedAt={updatedAt} error={error} hideAmounts={prefs.hideAmounts} />
        </View>
        <View style={{ flex: 1, display: tab === "account" && !top ? "flex" : "none" }}>
          <AccountScreen profile={profile} orders={orders} hideAmounts={prefs.hideAmounts} setHideAmounts={(v) => savePrefs({ ...prefs, hideAmounts: v })} onRefresh={() => void run(refresh)} onLogout={logout} busy={busy} version={version} />
        </View>
        {top && (
          <Animated.View key={layers.length + (top.k === "product" || top.k === "order" ? top.id : top.k)} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={{ flex: 1 }}>
            {top.k === "product" && (product ? <ProductScreen product={product} current={sales.cart.find((i) => i.product_id === product.id)} hideAmounts={prefs.hideAmounts} related={relatedOf(catalog, product)} open={openProduct}
              save={(line) => { if (sales.pending || !sales.ready) throw Error("أكملي التحقق من الطلب السابق أولاً."); sales.upsert(line); setLayers([{ k: "cart" }]); }} /> : <Banner tone="danger" message="لم يعد هذا المنتج متاحاً في الكتالوج." />)}
            {top.k === "cart" && <CartScreen sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} browse={() => go("products")} checkout={() => push({ k: "checkout" })} />}
            {top.k === "checkout" && <CheckoutScreen sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} busy={busy} error={error} run={run} confirm={confirm} />}
            {top.k === "order" && (order ? <OrderDetail order={order} hideAmounts={prefs.hideAmounts} busy={busy} onRefresh={() => void run(refresh)} /> : <View style={{ padding: space.md, gap: space.md }}><Banner tone="info" message="جارٍ تحميل الطلب… إن لم يظهر حدّثي القائمة." /><Button title="تحديث" loading={busy} onPress={() => void run(refresh)} /></View>)}
          </Animated.View>
        )}
      </View>
      <View accessibilityRole="tablist" style={{ flexDirection: "row-reverse", backgroundColor: color.surface, borderTopWidth: 1, borderColor: color.line, paddingBottom: insets.bottom, paddingTop: 4, paddingHorizontal: 4 }}>
        {tabs.map(([k, t]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: tab === k && !top }} disabled={busy} onPress={() => go(k)}
            style={{ flex: 1, minHeight: touch + 4, justifyContent: "center", alignItems: "center", borderRadius: 14, backgroundColor: tab === k && !top ? color.brandSoft : "transparent" }}>
            <Txt kind="small" tone={tab === k && !top ? "brand" : "soft"} style={{ textAlign: "center", fontFamily: tab === k && !top ? "ArabicBold" : "Arabic" }}>{t}</Txt>
            {k === "orders" && orders.some((o) => ["new", "no_answer", "closed", "other"].includes(o.status)) && (
              <View accessibilityLabel="طلبات تحتاج متابعة" style={{ position: "absolute", top: 6, right: "30%", width: 9, height: 9, borderRadius: 5, backgroundColor: color.gold }} />
            )}
          </Pressable>
        ))}
      </View>
    </View>
  );
}
