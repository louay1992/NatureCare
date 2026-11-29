import React, { useCallback, useEffect, useRef, useState } from "react";
import { Image } from "expo-image";
import { AppState, BackHandler, Pressable, StyleSheet, View } from "react-native";
import { ChevronRight, ClipboardList, House, ShoppingBasket, UserRound, type LucideIcon } from "lucide-react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import Constants from "expo-constants";
import { Banner, Button, Txt } from "../design/kit";
import { color, font, radius, space, touch } from "../design/tokens";
import { vault } from "./vault";
import { useSales } from "./sales";
import { CartButton, needsFollowUp } from "./parts";
import { push as notifications } from "./push";
import type { Catalog, Item, Order, Product, Profile } from "./model";
import { HomeScreen } from "./screens/Home";
import { CatalogScreen } from "./screens/Catalog";
import { ProductScreen, QuickProduct } from "./screens/Product";
import { CartScreen, CheckoutScreen } from "./screens/Cart";
import { OrderDetail, OrdersScreen } from "./screens/Orders";
import { AccountScreen } from "./screens/Account";

import { defaultDisplay, sorts, type CatalogueDisplay } from "./storefront/catalogue";
import { IconButton, rtlRow } from "./storefront/controls";
import { UpdateNotice } from "./updates/Updates";

type Tab = "home" | "products" | "orders" | "account";
type Layer = { k: "product"; id: string } | { k: "cart" } | { k: "checkout" } | { k: "order"; id: string };
const tabs: [Tab, string, LucideIcon][] = [
  ["home", "الرئيسية", House], ["products", "المنتجات", ShoppingBasket],
  ["orders", "طلباتي", ClipboardList], ["account", "حسابي", UserRound],
];
type Prefs = { favorites: string[]; hideAmounts: boolean; catalogue?: CatalogueDisplay };

export function Shell({ owner, profile, catalog, orders, reload, logout }: { owner: string; profile: Profile; catalog: Catalog; orders: Order[]; reload: () => Promise<void>; logout: () => void }) {
  const sales = useSales(owner);
  const [tab, setTab] = useState<Tab>("home");
  const [layers, setLayers] = useState<Layer[]>([]);
  const [category, setCategory] = useState("");
  const [quick, setQuick] = useState<Product | null>(null);
  const [added, setAdded] = useState("");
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
  const browse = (id: string) => { setCategory(id); go("products"); };

  useEffect(() => {
    mounted.current = true;
    vault.get<Prefs>(prefKey).then((p) => p && mounted.current && setPrefs({
      favorites: Array.isArray(p.favorites) ? p.favorites : [],
      hideAmounts: !!p.hideAmounts,
      catalogue: p.catalogue && (p.catalogue.view === "grid" || p.catalogue.view === "list") &&
        sorts.some(({ key }) => key === p.catalogue?.sort) ? p.catalogue : defaultDisplay,
    })).catch(() => {});
    return () => { mounted.current = false; };
  }, [prefKey]);
  useEffect(() => {
    if (!added) return;
    const timeout = setTimeout(() => setAdded(""), 4500);
    return () => clearTimeout(timeout);
  }, [added]);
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
  const cartCount = sales.cart.reduce((total, item) => total + item.qty, 0);
  const saveItem = (line: Item) => {
    if (sales.pending || !sales.ready) throw Error("أكملي التحقق من الطلب السابق أولاً.");
    sales.upsert(line);
  };
  const version = `الإصدار ${Constants.expoConfig?.version ?? ""}`;
  const openProduct = (p: Product) => push({ k: "product", id: p.id });
  const toggleFav = (id: string) => savePrefs({ ...prefs, favorites: prefs.favorites.includes(id) ? prefs.favorites.filter((x) => x !== id) : [...prefs.favorites, id] });

  return (
    <View style={{ flex: 1, backgroundColor: color.ivory }}>
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          {top && <IconButton icon={ChevronRight} label="رجوع" onPress={pop} />}
          {!top && tab === "home" ? (
            <>
              <Image source={require("../../assets/marketer-icon.png")} contentFit="contain" style={styles.brandIcon} />
              <View style={styles.flex}>
                <Txt kind="heading" accessibilityRole="header" style={styles.brandName} numberOfLines={1}>NatureCare</Txt>
                <Txt kind="caption" tone="soft">المسوّقة</Txt>
              </View>
            </>
          ) : <Txt kind="title" numberOfLines={1} style={styles.flex} accessibilityRole="header">{top?.k === "product" ? "تفاصيل المنتج" : title}</Txt>}
        </View>
        {top?.k !== "cart" && top?.k !== "checkout" && <CartButton count={cartCount} onPress={() => push({ k: "cart" })} />}
      </View>
      {!top && tab === "home" && <UpdateNotice />}
      {stale && <View style={{ paddingHorizontal: space.md }}><Banner tone="warning" message="لا يوجد اتصال بالنظام. المعروض آخر نسخة محمّلة." action={{ title: "إعادة المحاولة", onPress: () => void run(refresh) }} /></View>}
      {!!notice && (!top || top.k === "order") && <View style={{ paddingHorizontal: space.md }}><Banner tone="info" message={notice} /></View>}
      {sales.pending && top?.k !== "checkout" && <View style={{ paddingHorizontal: space.md }}><Banner tone="warning" message="لديكِ طلب لم يصلنا تأكيد استلامه. تحققي منه قبل إنشاء طلب جديد." action={{ title: "تحقق الآن", onPress: () => push({ k: "checkout" }) }} /></View>}
      {!!sales.storageError && <View style={{ paddingHorizontal: space.md }}><Banner tone="danger" message={sales.storageError} /></View>}
      <View style={{ flex: 1 }}>
        {/* Tabs stay mounted so scroll position, filters and the search text survive moving around. */}
        <View style={{ flex: 1, display: tab === "home" && !top ? "flex" : "none" }}>
          <HomeScreen profile={profile} catalog={catalog} orders={orders} cartCount={cartCount} hideAmounts={prefs.hideAmounts}
            startOrder={() => (cartCount ? push({ k: "cart" }) : browse(""))} browse={browse} openProduct={openProduct} openOrder={(id) => { setTab("orders"); setLayers([{ k: "order", id }]); }} goOrders={() => go("orders")} />
        </View>
        <View style={{ flex: 1, display: tab === "products" && !top ? "flex" : "none" }}>
          <CatalogScreen catalog={catalog} cart={sales.cart} favorites={prefs.favorites} toggleFavorite={toggleFav} open={openProduct}
            quickAdd={setQuick} category={category} setCategory={setCategory} hideAmounts={prefs.hideAmounts} display={prefs.catalogue ?? defaultDisplay}
            setDisplay={(value) => savePrefs({ ...prefs, catalogue: value })} onRetry={() => void run(refresh)} />
        </View>
        <View style={{ flex: 1, display: tab === "orders" && !top ? "flex" : "none" }}>
          <OrdersScreen orders={orders} open={(id) => push({ k: "order", id })} refreshing={busy} onRefresh={() => void run(refresh)} updatedAt={updatedAt} error={error} hideAmounts={prefs.hideAmounts} />
        </View>
        <View style={{ flex: 1, display: tab === "account" && !top ? "flex" : "none" }}>
          {!top && tab === "account" && <UpdateNotice settings />}
          <AccountScreen profile={profile} orders={orders} hideAmounts={prefs.hideAmounts} setHideAmounts={(v) => savePrefs({ ...prefs, hideAmounts: v })} onRefresh={() => void run(refresh)} onLogout={logout} busy={busy} version={version} />
        </View>
        {top && (
          <Animated.View key={layers.length + (top.k === "product" || top.k === "order" ? top.id : top.k)} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={{ flex: 1 }}>
            {top.k === "product" && (product ? <ProductScreen product={product} current={sales.cart.find((i) => i.product_id === product.id)} hideAmounts={prefs.hideAmounts}
              category={catalog.categories.find((place) => place.id === product.category_id)?.name}
              favorite={prefs.favorites.includes(product.id)} toggleFavorite={() => toggleFav(product.id)}
              related={catalog.products.filter((item) => item.category_id === product.category_id && item.id !== product.id).slice(0, 3)}
              open={openProduct}
              save={(line) => { saveItem(line); push({ k: "cart" }); }} /> : <Banner tone="danger" message="لم يعد هذا المنتج متاحاً في الكتالوج." />)}
            {top.k === "cart" && <CartScreen sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} browse={() => go("products")} checkout={() => push({ k: "checkout" })} />}
            {top.k === "checkout" && <CheckoutScreen sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} busy={busy} error={error} run={run} confirm={confirm} />}
            {top.k === "order" && (order ? <OrderDetail order={order} hideAmounts={prefs.hideAmounts} busy={busy} onRefresh={() => void run(refresh)} /> : <View style={{ padding: space.md, gap: space.md }}><Banner tone="info" message="جارٍ تحميل الطلب… إن لم يظهر حدّثي القائمة." /><Button title="تحديث" loading={busy} onPress={() => void run(refresh)} /></View>)}
          </Animated.View>
        )}
      </View>
      {!!added && !top && tab === "products" && (
        <Animated.View entering={FadeIn.duration(150).reduceMotion(ReduceMotion.System)} style={styles.toast}>
          <Banner tone="success" message={`أُضيف إلى السلة: ${added}`} action={{ title: "عرض السلة", onPress: () => { setAdded(""); push({ k: "cart" }); } }} />
        </Animated.View>
      )}
      {top?.k !== "product" && top?.k !== "checkout" && (
        <View accessibilityRole="tablist" style={styles.tabs}>
          {tabs.map(([key, label, Icon]) => {
            const active = tab === key && !top;
            return (
              <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: active }} disabled={busy}
                onPress={() => go(key)} style={({ pressed }) => [styles.tab, pressed && styles.tabPressed]}>
                <View style={[styles.tabIcon, active && styles.selectedIcon]}>
                  <Icon size={21} color={active ? color.brand : color.inkSoft} strokeWidth={active ? 2.2 : 1.7} />
                  {key === "orders" && orders.some((order) => needsFollowUp(order.status)) && <View style={styles.dot} accessibilityLabel="طلبات تحتاج متابعة" />}
                </View>
                <Txt kind="caption" tone={active ? "brand" : "soft"} style={[styles.tabLabel, active && styles.bold]}>{label}</Txt>
              </Pressable>
            );
          })}
        </View>
      )}
      {quick && (
        <QuickProduct key={quick.id} product={catalog.products.find((item) => item.id === quick.id) ?? quick}
          current={sales.cart.find((item) => item.product_id === quick.id)}
          hideAmounts={prefs.hideAmounts} close={() => setQuick(null)}
          save={(line) => {
            if (!catalog.products.some((item) => item.id === quick.id)) throw Error("لم يعد هذا المنتج متاحاً في الكتالوج.");
            saveItem(line);
            setAdded(quick.name);
            setQuick(null);
          }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  header: { ...rtlRow, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm, minHeight: 64 },
  headerTitle: { ...rtlRow, flex: 1, minWidth: 0, gap: space.sm },
  brandIcon: { width: 45, height: 45, borderRadius: 14, backgroundColor: color.brand },
  brandName: { fontFamily: "sans-serif", fontWeight: "700", lineHeight: 22, letterSpacing: -0.5, writingDirection: "ltr" },
  tabs: { ...rtlRow, backgroundColor: color.surface, borderTopWidth: 1, borderColor: color.line, paddingHorizontal: space.xs, paddingTop: 5, paddingBottom: space.xs },
  tab: { flex: 1, minHeight: touch + 8, alignItems: "center", justifyContent: "center", gap: 1 },
  tabPressed: { opacity: 0.6 },
  tabIcon: { minWidth: 55, height: 30, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  selectedIcon: { backgroundColor: color.brandSoft },
  tabLabel: { textAlign: "center" },
  bold: { fontFamily: font.bold },
  dot: { position: "absolute", top: 3, right: 12, width: 8, height: 8, borderRadius: 4, backgroundColor: color.gold },
  toast: { paddingHorizontal: space.md, paddingVertical: space.xs },
});
