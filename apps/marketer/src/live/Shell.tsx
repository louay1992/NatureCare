import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deliveredCustomers } from "./storefront/orderHistory";
import { LiveBrandMark } from "./BrandLogo";
import { AppState, BackHandler, StyleSheet, View } from "react-native";
import { ChevronRight, ShoppingBag, SlidersHorizontal } from "lucide-react-native";
import Animated, { FadeIn, FadeInUp, FadeOutDown, ReduceMotion } from "react-native-reanimated";
import Constants from "expo-constants";
import { Banner, Button, Txt } from "../design/kit";
import { font, radius, shadow, space } from "../design/tokens";
import { ThemeProvider, usePalette, themedStyles } from "../design/Theme";
import { useChrome } from "../design/Chrome";
import { vault } from "./vault";
import { useSales } from "./sales";
import { CartButton, needsFollowUp } from "./parts";
import { push as notifications } from "./push";
import { relatedOf, type Catalog, type Item, type Order, type Product, type Profile } from "./model";
import { HomeScreen } from "./screens/Home";
import { CatalogScreen } from "./screens/Catalog";
import { ProductScreen, QuickProduct } from "./screens/Product";
import { CartScreen, CheckoutScreen } from "./screens/Cart";
import { OrderDetail, OrdersScreen } from "./screens/Orders";
import { AccountScreen } from "./screens/Account";
import { AccountSettings } from "./screens/AccountSettings";
import { CustomersScreen } from "./screens/Customers";
import { homePreferences, savedProfits, saveProductProfit, type SavedProfits } from "./account";
import { HomeCardSettings } from "./storefront/PersonalHomeCards";
import { defaultHomeLayout, type HomeLayout } from "./storefront/personalHome";
import { WalletScreen } from "./screens/Wallet";
import { Appearance } from "./screens/Appearance";
import { isDark, readThemeName, schemes, type ThemeName } from "../design/palettes";

import { defaultDisplay, sorts, type CatalogueDisplay } from "./storefront/catalogue";
import { IconButton, rtlRow, Sheet } from "./storefront/controls";
import { BottomNav, tabLabels, type Tab } from "./storefront/BottomNav";
import type { HomeDestination } from "./storefront/homeCards";
import { UpdateNotice } from "./updates/Updates";
import { StorefrontSettings } from "./storefront/StorefrontSettings";
import { readStorefrontOptions, type StorefrontOptions } from "./storefront/preferences";

type Layer = { k: "product"; id: string } | { k: "cart" } | { k: "checkout" } | { k: "order"; id: string } |
  { k: "settings" } | { k: "customers"; details?: string } | { k: "wallet" };
type Prefs = { favorites: string[]; hideAmounts: boolean; catalogue?: CatalogueDisplay; storefront: StorefrontOptions };
type ShellProps = { owner: string; profile: Profile; catalog: Catalog; orders: Order[]; reload: () => Promise<void>; logout: () => Promise<void> };

export function Shell(props: ShellProps) {
  const key = "appearance." + props.owner;
  const [theme, setTheme] = useState<ThemeName>("nature");
  const [preview, setPreview] = useState<ThemeName>();
  useEffect(() => {
    let active = true;
    void vault.get(key).then((saved) => { if (active) setTheme(readThemeName(saved)); }).catch(() => {});
    return () => { active = false; };
  }, [key]);
  async function save(name: ThemeName) {
    await vault.set(key, name);
    setTheme(name);
    setPreview(undefined);
  }
  const active = preview ?? theme;
  const chrome = useChrome();
  useEffect(() => {
    chrome(schemes[active].palette.ivory, isDark(active));
    return () => chrome(schemes.nature.palette.ivory, false);
  }, [active, chrome]);
  return <ThemeProvider value={active}>
    <Workspace {...props} theme={theme} previewTheme={setPreview} saveTheme={save} />
  </ThemeProvider>;
}

function Workspace({ owner, profile, catalog, orders, reload, logout, theme, previewTheme, saveTheme }: ShellProps & {
  theme: ThemeName; previewTheme: (name?: ThemeName) => void; saveTheme: (name: ThemeName) => Promise<void>;
}) {
  const color = usePalette();
  const styles = useStyles();
  const sales = useSales(owner);
  const [tab, setTab] = useState<Tab>("home");
  const [layers, setLayers] = useState<Layer[]>([]);
  const [category, setCategory] = useState("");
  const [catalogueVisit, setCatalogueVisit] = useState(0);
  const [emptyCartHint, setEmptyCartHint] = useState(false);
  const [quick, setQuick] = useState<Product | null>(null);
  const [added, setAdded] = useState("");
  const [profits, setProfits] = useState<SavedProfits>({});
  const [personal, setPersonal] = useState(defaultHomeLayout);
  const [personalOpen, setPersonalOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [storefrontOpen, setStorefrontOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [prefs, setPrefs] = useState<Prefs>({ favorites: [], hideAmounts: false, storefront: readStorefrontOptions() });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatedAt, setUpdatedAt] = useState(() => Date.now());
  const [stale, setStale] = useState(false);
  const locked = useRef(false);
  const mounted = useRef(true);
  const preferenceWrites = useRef(Promise.resolve());
  const hintTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const prefKey = "prefs." + owner;
  const top = layers[layers.length - 1];
  const push = (l: Layer) => setLayers((ls) => [...ls, l]);
  const pop = useCallback(() => setLayers((ls) => ls.slice(0, -1)), []);
  const go = (t: Tab) => { setTab(t); setLayers([]); setError(""); setNotice(""); setEmptyCartHint(false); };
  const browse = (id: string) => { setCategory(id); go("products"); };
  const openCheckout = () => {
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
    void savedProfits().then((saved) => {
      if (current) setProfits(saved);
    }).catch(() => {});
    void homePreferences().then((saved) => {
      if (current) setPersonal(saved);
    }).catch(() => {});
    return () => { current = false; };
  }, [owner]);
  async function rememberProfit(product: string, amount: number | null) {
    await saveProductProfit(product, amount);
    if (!mounted.current) return;
    setProfits((previous) => {
      const next = { ...previous };
      if (amount == null) delete next[product];
      else next[product] = amount;
      return next;
    });
  }

  useEffect(() => {
    mounted.current = true;
    vault.get<Prefs>(prefKey).then((p) => p && mounted.current && setPrefs({
      favorites: Array.isArray(p.favorites) ? p.favorites : [],
      hideAmounts: !!p.hideAmounts,
      catalogue: p.catalogue && (p.catalogue.view === "grid" || p.catalogue.view === "list") &&
        sorts.some(({ key }) => key === p.catalogue?.sort) ? p.catalogue : defaultDisplay,
      storefront: readStorefrontOptions(p.storefront),
    })).catch(() => {});
    return () => { mounted.current = false; };
  }, [prefKey]);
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
      setNotice(id);
    });
  }

  const product = top?.k === "product" ? catalog.products.find((p) => p.id === top.id) : undefined;
  const order = top?.k === "order" ? orders.find((o) => o.id === top.id) : undefined;
  const title = top?.k === "product" ? product?.name ?? "المنتج" : top?.k === "cart" ? "السلة" : top?.k === "checkout" ? "إتمام الطلب" : top?.k === "order" ? (order ? `طلب ${order.order_no}` : "الطلب") : top?.k === "settings" ? "الملف والأمان" : top?.k === "wallet" ? "رصيدي المالي" : top?.k === "customers" ? (top.details ? "سجل الزبون" : "العملاء") : tabLabels[tab];
  const cartCount = sales.cart.reduce((total, item) => total + item.qty, 0);
  const hasDraft = cartCount > 0 || Object.values(sales.customer).some((value) => value.trim());
  const knownCustomers = useMemo(() => deliveredCustomers(orders), [orders]);
  const saveItem = (line: Item) => {
    if (sales.pending || !sales.ready) throw Error("أكملي التحقق من الطلب السابق أولاً.");
    sales.upsert(line);
    setEmptyCartHint(false);
  };
  const version = `الإصدار ${Constants.expoConfig?.version ?? ""}`;
  const openProduct = (p: Product) => push({ k: "product", id: p.id });
  function openPromotion(destination: HomeDestination) {
    if (destination.type === "product") {
      const item = catalog.products.find((candidate) => candidate.id === destination.value);
      if (item) openProduct(item);
    } else if (destination.type === "category" || (destination.type === "section" && destination.value === "products")) {
      setCatalogueVisit((visit) => visit + 1);
      browse(destination.type === "category" ? destination.value : "");
    } else if (destination.type === "section") {
      if (destination.value === "cart") push({ k: "cart" });
      else go(destination.value);
    }
  }
  const toggleFav = (id: string) => savePrefs({ ...prefs, favorites: prefs.favorites.includes(id) ? prefs.favorites.filter((x) => x !== id) : [...prefs.favorites, id] });

  function closeLogout() {
    setLogoutOpen(false);
    setDraftSaveFailed(false);
    setError("");
  }
  function confirmLogout(skipDraft = false) {
    void run(async () => {
      if (!skipDraft) {
        try { await sales.flushDraft(); }
        catch {
          setDraftSaveFailed(true);
          throw Error("تعذّر حفظ آخر تعديلات السلة على الجهاز.");
        }
      }
      await logout();
    });
  }

  return (
    <View style={{ flex: 1, backgroundColor: color.ivory }}>
      <View style={styles.header}>
        <View style={styles.headerTitle}>
          {top && <IconButton icon={ChevronRight} label="رجوع" onPress={pop} />}
          {!top && tab === "home" ? (
            <>
              <LiveBrandMark size={46} />
              <View style={styles.flex}>
                <Txt kind="heading" accessibilityRole="header" style={styles.brandName} numberOfLines={1}>NatureCare</Txt>
                <Txt kind="caption" tone="soft">المسوّقة</Txt>
              </View>
            </>
          ) : <Txt kind="title" numberOfLines={1} style={styles.flex} accessibilityRole="header">{top?.k === "product" ? "تفاصيل المنتج" : title}</Txt>}
        </View>
        {/* Customising the home cards sits in the header, not in a row of its own above the cards. */}
        {!top && tab === "home" && <IconButton icon={SlidersHorizontal} label="تخصيص بطاقات الرئيسية" onPress={() => setPersonalOpen(true)} />}
        {top?.k !== "cart" && top?.k !== "checkout" && <CartButton count={cartCount} onPress={() => push({ k: "cart" })} />}
      </View>
      {!top && tab === "home" && <UpdateNotice />}
      {stale && <View style={{ paddingHorizontal: space.md }}><Banner tone="warning" message="لا يوجد اتصال بالنظام. المعروض آخر نسخة محمّلة." action={{ title: "إعادة المحاولة", onPress: () => void run(refresh) }} /></View>}
      {!!notice && top?.k === "order" && top.id === notice && <View style={{ paddingHorizontal: space.md }}>
        <Banner tone="success" message={order ? `استلم النظام طلبك رقم ${order.order_no}.` : "استلم النظام طلبك. جارٍ تحميل تفاصيله."} />
      </View>}
      {sales.pending && top?.k !== "checkout" && <View style={{ paddingHorizontal: space.md }}><Banner tone="warning" message="لديكِ طلب لم يصلنا تأكيد استلامه. تحققي منه قبل إنشاء طلب جديد." action={{ title: "تحقق الآن", onPress: openCheckout }} /></View>}
      {!!sales.storageError && <View style={{ paddingHorizontal: space.md }}><Banner tone="danger" message={sales.storageError} /></View>}
      <View style={{ flex: 1 }}>
        {/* Tabs stay mounted so scroll position, filters and the search text survive moving around. */}
        <View style={{ flex: 1, display: tab === "home" && !top ? "flex" : "none" }}>
          <HomeScreen profile={profile} catalog={catalog} orders={orders} cartCount={cartCount} hideAmounts={prefs.hideAmounts}
            priceDisplay={prefs.storefront.priceDisplay} profits={profits} pausePromotions={prefs.storefront.pausePromotions}
            active={tab === "home" && !top && !personalOpen && !appearanceOpen && !storefrontOpen} revised={updatedAt} openPromotion={openPromotion}
            homeLayout={personal} openWallet={() => push({ k: "wallet" })}
            startOrder={() => (cartCount || sales.pending ? newOrder() : browse(""))} browse={browse} openProduct={openProduct}
            openOrder={(id) => { setTab("orders"); setLayers([{ k: "order", id }]); }} goOrders={() => go("orders")} />
        </View>
        <View style={{ flex: 1, display: tab === "products" && !top ? "flex" : "none" }}>
          <CatalogScreen key={catalogueVisit} catalog={catalog} cart={sales.cart} favorites={prefs.favorites} toggleFavorite={toggleFav} open={openProduct}
            quickAdd={setQuick} profits={profits} category={category} setCategory={setCategory} hideAmounts={prefs.hideAmounts}
            priceDisplay={prefs.storefront.priceDisplay} display={prefs.catalogue ?? defaultDisplay}
            setDisplay={(value) => savePrefs({ ...prefs, catalogue: value })} onRetry={() => void run(refresh)} />
        </View>
        <View style={{ flex: 1, display: tab === "orders" && !top ? "flex" : "none" }}>
          <OrdersScreen orders={orders} open={(id) => push({ k: "order", id })} refreshing={busy} onRefresh={() => void run(refresh)} updatedAt={updatedAt} error={error} hideAmounts={prefs.hideAmounts} openCustomers={() => push({ k: "customers" })} />
        </View>
        <View style={{ flex: 1, display: tab === "account" && !top ? "flex" : "none" }}>
          {!top && tab === "account" && <UpdateNotice settings />}
          <AccountScreen profile={profile} orders={orders} hideAmounts={prefs.hideAmounts} setHideAmounts={(v) => savePrefs({ ...prefs, hideAmounts: v })}
            onRefresh={() => void run(refresh)} onLogout={() => { setError(""); setLogoutOpen(true); }} busy={busy} version={version}
            openSettings={() => push({ k: "settings" })} openCustomers={() => push({ k: "customers" })}
            openWallet={() => push({ k: "wallet" })} customize={() => setPersonalOpen(true)} appearance={() => setAppearanceOpen(true)}
            openStorefrontSettings={() => setStorefrontOpen(true)} storefront={prefs.storefront} revised={updatedAt} />
        </View>
        {top && (
          <Animated.View key={layers.length + (top.k === "product" || top.k === "order" ? top.id : top.k)} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={{ flex: 1 }}>
            {top.k === "product" && (product ? <ProductScreen product={product} current={sales.cart.find((i) => i.product_id === product.id)} hideAmounts={prefs.hideAmounts}
              priceDisplay={prefs.storefront.priceDisplay}
              remembered={profits[product.id]} remember={(amount) => rememberProfit(product.id, amount)}
              category={catalog.categories.find((place) => place.id === product.category_id)?.name}
              favorite={prefs.favorites.includes(product.id)} toggleFavorite={() => toggleFav(product.id)}
              related={relatedOf(catalog, product)}
              sameCategory={catalog.products.filter((item) => item.category_id === product.category_id && item.id !== product.id).slice(0, 3)}
              open={openProduct}
              save={(line) => { saveItem(line); push({ k: "cart" }); }} /> : <Banner tone="danger" message="لم يعد هذا المنتج متاحاً في الكتالوج." />)}
            {top.k === "settings" && <AccountSettings profile={profile} onChanged={() => { void refresh().catch(() => {}); }} />}
            {top.k === "wallet" && <WalletScreen owner={owner} hidden={prefs.hideAmounts} onChange={() => setUpdatedAt(Date.now())} />}
            {top.k === "customers" && <CustomersScreen orders={orders} details={top.details} hideAmounts={prefs.hideAmounts}
              openCustomer={(details) => push({ k: "customers", details })} openOrder={(id) => push({ k: "order", id })} />}
            {top.k === "cart" && <CartScreen sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} profits={profits}
              browse={() => go("products")} checkout={openCheckout} />}
            {top.k === "checkout" && <CheckoutScreen sales={sales} catalog={catalog} hideAmounts={prefs.hideAmounts} busy={busy} error={error} run={run} confirm={confirm} customers={knownCustomers} />}
            {top.k === "order" && (order ? <OrderDetail order={order} hideAmounts={prefs.hideAmounts} busy={busy} onRefresh={() => void run(refresh)} /> : <View style={{ padding: space.md, gap: space.md }}><Banner tone="info" message="جارٍ تحميل الطلب… إن لم يظهر حدّثي القائمة." /><Button title="تحديث" loading={busy} onPress={() => void run(refresh)} /></View>)}
          </Animated.View>
        )}
        {emptyCartHint && !top && tab === "products" && (
          <Animated.View pointerEvents="none" accessibilityRole="alert" accessibilityLiveRegion="polite"
            entering={FadeInUp.duration(210).reduceMotion(ReduceMotion.System)}
            exiting={FadeOutDown.duration(150).reduceMotion(ReduceMotion.System)} style={styles.cartHint}>
            <ShoppingBag size={18} color={color.brand} />
            <Txt kind="small" tone="brand" style={styles.flex}>سلة المنتجات فارغة. اختاري المنتجات للطلب.</Txt>
          </Animated.View>
        )}
      </View>
      {!!added && !top && tab === "products" && (
        <Animated.View entering={FadeIn.duration(150).reduceMotion(ReduceMotion.System)} style={styles.toast}>
          <Banner tone="success" message={`أُضيف إلى السلة: ${added}`} action={{ title: "عرض السلة", onPress: () => { setAdded(""); push({ k: "cart" }); } }} />
        </Animated.View>
      )}
      {top?.k !== "product" && top?.k !== "checkout" && (
        <BottomNav selected={top ? null : tab} disabled={busy} orderDisabled={busy || !sales.ready}
          attention={orders.some((item) => needsFollowUp(item.status))} select={go} newOrder={newOrder} />
      )}
      {quick && (
        <QuickProduct key={quick.id} product={catalog.products.find((item) => item.id === quick.id) ?? quick}
          current={sales.cart.find((item) => item.product_id === quick.id)}
          hideAmounts={prefs.hideAmounts} priceDisplay={prefs.storefront.priceDisplay}
          remembered={profits[quick.id]} remember={(amount) => rememberProfit(quick.id, amount)}
          close={() => setQuick(null)}
          save={(line) => {
            if (!catalog.products.some((item) => item.id === quick.id)) throw Error("لم يعد هذا المنتج متاحاً في الكتالوج.");
            saveItem(line);
            setAdded(quick.name);
            setQuick(null);
          }} />
      )}
      {personalOpen && <HomeCardSettings current={personal} close={() => setPersonalOpen(false)}
        onSaved={(settings: HomeLayout) => { setPersonal(settings); setPersonalOpen(false); }} />}
      {appearanceOpen && <Appearance current={theme} preview={previewTheme}
        close={() => { previewTheme(undefined); setAppearanceOpen(false); }}
        save={async (name) => { await saveTheme(name); setAppearanceOpen(false); }} />}
      {storefrontOpen && <StorefrontSettings current={prefs.storefront} close={() => setStorefrontOpen(false)}
        save={async (storefront) => {
          const next = { ...prefs, storefront };
          await persistPreferences(next);
          setPrefs(next);
          setStorefrontOpen(false);
        }} />}
      {logoutOpen && <Sheet title="تأكيد تسجيل الخروج" busy={busy} onClose={closeLogout}>
        {sales.pending ? <Banner tone="warning" message="طلبك بانتظار التأكيد. يمكنك متابعة التحقق من نفس الطلب عند العودة إلى هذا الحساب." />
          : hasDraft ? <Banner tone="info" message="تُحفظ مسودة السلة على هذا الجهاز وتظهر عند العودة إلى الحساب نفسه." />
          : <Txt tone="soft">سجّلي الدخول مجدداً للعودة إلى طلباتك وحسابك.</Txt>}
        {!!error && <Banner tone="danger" message={error} />}
        <Button title="البقاء" onPress={closeLogout} disabled={busy} />
        <Button title="تسجيل الخروج" onPress={() => confirmLogout()} variant="danger" loading={busy} />
        {draftSaveFailed && <Button title="الخروج دون حفظ آخر التعديلات" variant="ghost" disabled={busy} onPress={() => confirmLogout(true)} />}
      </Sheet>}
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  header: { ...rtlRow, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm, minHeight: 64 },
  headerTitle: { ...rtlRow, flex: 1, minWidth: 0, gap: space.sm },
  brandName: { fontFamily: font.wordmark, fontSize: 19, lineHeight: 26, letterSpacing: 0.2, writingDirection: "ltr" },
  cartHint: { ...shadow.card, ...rtlRow, position: "absolute", bottom: space.sm, right: space.lg, left: space.lg,
    backgroundColor: color.brandSoft, borderColor: color.lineStrong, borderWidth: 1, borderRadius: radius.md,
    gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  toast: { paddingHorizontal: space.md, paddingVertical: space.xs },
}));
