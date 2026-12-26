// Her store, as a customer opens it from a link: who she is, what she recommends, her routines and collections, her
// offers, the categories, and the search. The cart bar sits within thumb reach at the bottom once something is in it.
import React, { useMemo, useRef, useState } from "react";
import { Animated, ScrollView, View, type LayoutChangeEvent } from "react-native";
import { ClipboardList, ShoppingBag } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui/src/Badge";
import { useToast } from "@naturecare/ui/src/Toast";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { CollectionCover, ShowcaseCover, ShowcaseGrid, ShowcaseRoutine, ShowcaseSectionHeader, ShowcaseTile } from "@naturecare/ui/src/Showcase";
import { PINS_TITLE, routineTotals } from "@naturecare/ui/src/showcase";
import { addRoutine, cartCount, orderableTotal } from "../cart";
import { arDigits, money, productsText } from "../format";
import { useTileOffer } from "../offerView";
import { cardPrice, optionPrice, pictureOf, productOffers, replyHoursText, searchProducts, sortProducts, storeSections, SORT_LABELS, type OpenStore, type StoreProduct } from "../model";
import { SORT_KEYS, type StoreView } from "../route";
import type { CartApi } from "../useCart";
import { Chip, Column, Picture, Press, SearchField, T, rtlRow, usePageWidth, useStorePhoto } from "../ui";

/** Where she was in each store and view this session (code, search, category, sort): Back returns there. */
const scrolls = new Map<string, number>();

export function StoreScreen({ store, view, setView, openProduct, openCart, cart, restoreScroll = false, openOrders }: {
  store: OpenStore; view: StoreView; setView: (view: StoreView) => void; openProduct: (id: string) => void; openCart: () => void; cart: CartApi;
  /** «طلباتي», for a customer signed in on this device. */
  openOrders?: () => void;
  /** Back to the store: return to where she was in it. */
  restoreScroll?: boolean;
}) {
  const theme = useUITheme();
  const toast = useToast();
  const width = usePageWidth();
  const photo = useStorePhoto(store.store.photo);
  const coverPhoto = useStorePhoto(store.store.cover_photo);
  const byId = useMemo(() => new Map(store.products.map((p) => [p.id, p])), [store]);
  const sections = useMemo(() => storeSections(store), [store]);
  const filtering = !!view.q || !!view.cat || (!!view.sort && view.sort !== "featured");
  const results = useMemo(() => {
    let list = store.products;
    if (view.cat) list = list.filter((p) => p.category_id === view.cat);
    if (view.q) list = searchProducts(list, view.q);
    return sortProducts(list, view.sort, store);
  }, [store, view.q, view.cat, view.sort]);
  const count = cartCount(cart.cart);
  // The cart bar rises into place only when the cart gets its first piece while her store is on screen (a routine added,
  // her saved cart read back). A store opened with something already in the cart shows the bar where it rests: that is
  // not news. The last count is kept in state, so the render that mounts the bar already knows it is arriving.
  const [lastCount, setLastCount] = useState(count);
  const [barRises, setBarRises] = useState(false);
  if (lastCount !== count) { setLastCount(count); setBarRises(lastCount === 0 && count > 0); }
  const [sortOpen, setSortOpen] = useState(false);
  const hours = replyHoursText(store.store.reply_hours);
  // Her store arrives once a session (the cover, tiles, routines and offer tags); Back, a filter or a search shows it in place.
  const arrivalKey = `store:${store.store.code}`;
  // Back returns to the same place in her store: the offset is kept per store and view, and set again once the content
  // is tall enough (its tiles draw in place on a later visit, plan 013, so usually at the first size change).
  const scrollKey = `${store.store.code}|${view.q ?? ""}|${view.cat ?? ""}|${view.sort ?? ""}`;
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [target] = useState(() => (restoreScroll ? scrolls.get(scrollKey) ?? 0 : 0));
  const restored = useRef(target === 0);

  const tileOffer = useTileOffer();
  const tile = (product: StoreProduct, index: number, w: number) => {
    const price = cardPrice(store, product);
    const offer = tileOffer(productOffers(store, product)[0]);
    return <ShowcaseTile key={product.id} testID={`tile-${product.id}`} name={product.name} image={pictureOf(product)} width={w} index={index} arrivalKey={arrivalKey}
      price={price.price != null ? money(price.price) : null} was={price.was != null ? money(price.was) : null}
      badge={!product.available ? { label: "نفد حالياً", meaning: "attention" } : undefined} offer={offer}
      dimmed={!product.available} onPress={() => openProduct(product.id)} accessibilityHint="يفتح صفحة المنتج" />;
  };
  const grid = (ids: string[]) => (
    <ShowcaseGrid width={width}>{(w) => ids.map((id) => byId.get(id)).filter(Boolean).map((p, i) => tile(p!, i, w))}</ShowcaseGrid>
  );

  return (
    <View style={{ flex: 1 }}>
      <ScrollView ref={scroller} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: 16, paddingBottom: count ? 112 : 40 }} testID="store"
        scrollEventThrottle={32} onScroll={(e) => scrolls.set(scrollKey, e.nativeEvent.contentOffset.y)}
        onContentSizeChange={(_, h) => { if (!restored.current && h >= target) { restored.current = true; scroller.current?.scrollTo({ y: target, animated: false }); } }}>
        <Column style={{ gap: 20 }}>
          {openOrders && <View style={[rtlRow, { justifyContent: "flex-end", marginBottom: -8 }]}>
            <Press onPress={openOrders} label="طلباتي" hint="يفتح طلباتك وحالة كل منها" testID="store-orders"
              style={{ minHeight: 44, borderRadius: 999, paddingHorizontal: 14, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line }}>
              <View style={[rtlRow, { gap: 6 }]}>
                <ClipboardList size={18} color={theme.brand} />
                <T size={14} bold color={theme.brand}>طلباتي</T>
              </View>
            </Press>
          </View>}
          <ShowcaseCover testID="store-cover" arrivalKey={arrivalKey} name={store.store.display_name} bio={store.store.bio ?? undefined} welcome={store.store.welcome ?? undefined}
            cover={store.store.cover} photo={coverPhoto} avatar={photo}>
            {!!hours && <T size={12} color={store.store.cover_photo || ["leaf", "rose", "night"].includes(store.store.cover) ? "#fffaf0" : theme.ink} style={{ opacity: 0.9 }}>{hours}</T>}
          </ShowcaseCover>

          <View style={{ gap: 10 }}>
            <SearchField value={view.q ?? ""} onChange={(q) => setView({ ...view, q: q || undefined })} placeholder="ابحث في المعرض" testID="store-search" />
            <View style={[rtlRow, { gap: 8 }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[rtlRow, { gap: 8, paddingVertical: 2 }]}
                style={{ flex: 1, transform: [{ scaleX: -1 }] }} accessibilityLabel="التصنيفات">
                {[{ id: "", name: "الكل" }, ...store.categories].map((c) => (
                  <View key={c.id || "all"} style={{ transform: [{ scaleX: -1 }] }}>
                    <Chip label={c.name} selected={(view.cat ?? "") === c.id} testID={`cat-${c.id || "all"}`}
                      onPress={() => setView({ ...view, cat: c.id && view.cat !== c.id ? c.id : undefined })} />
                  </View>
                ))}
              </ScrollView>
              <Chip label={view.sort && view.sort !== "featured" ? `ترتيب: ${SORT_LABELS[view.sort]}` : SORT_LABELS.featured} selected={sortOpen} onPress={() => setSortOpen((o) => !o)} testID="sort-toggle" />
            </View>
            {sortOpen && <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]} accessibilityRole={"radiogroup" as never} accessibilityLabel="الترتيب" testID="sort-options">
              {SORT_KEYS.map((key) => <Chip key={key} label={SORT_LABELS[key]} selected={(view.sort ?? "featured") === key} testID={`sort-${key}`}
                onPress={() => { setView({ ...view, sort: key === "featured" ? undefined : key }); setSortOpen(false); }} />)}
            </View>}
          </View>

          {filtering ? (
            <View style={{ gap: 12 }} testID="store-results">
              <ShowcaseSectionHeader title={view.q ? `نتائج «${view.q}»` : "المنتجات"} count={results.length} />
              {results.length ? grid(results.map((p) => p.id)) : (
                <View style={{ paddingVertical: 24, gap: 6 }} testID="store-no-results">
                  <T size={16} bold center>لا نتائج</T>
                  <T size={14} center color={theme.inkSoft}>جرّب كلمة أقصر، أو امسح البحث لعرض {productsText(store.products.length)}.</T>
                </View>
              )}
            </View>
          ) : (
            <>
              {store.pins.length > 0 && <View style={{ gap: 12 }} testID="store-pins">
                <ShowcaseSectionHeader title={PINS_TITLE} count={store.pins.length} />
                <View style={[rtlRow, { gap: 12, flexWrap: "wrap", alignItems: "stretch" }]}>
                  {store.pins.map((pin) => byId.get(pin.id) && <PinCard key={pin.id} store={store} product={byId.get(pin.id)!} note={pin.note}
                    width={width >= 720 ? (width - 12) / 2 : width} seller={store.store.display_name} onPress={() => openProduct(pin.id)} />)}
                </View>
              </View>}
              {sections.map((section) => {
                if (section.kind === "routines") {
                  const steps = section.routine.steps.map((s) => ({ step: s, product: byId.get(s.product_id) })).filter((x) => x.product);
                  const prices = steps.map(({ product }) => {
                    const option = product!.options.find((o) => o.available) ?? product!.options[0];
                    return { price: optionPrice(store, product!, option) ?? 0, was: option?.price ?? product!.price };
                  });
                  const totals = routineTotals(prices);
                  return <View key={section.key} testID={`section-${section.key}`}>
                    <ShowcaseRoutine testID={`routine-${section.routine.id}`} arrivalKey={arrivalKey} title={section.title} note={section.routine.note}
                      count={`${steps.length} خطوات`}
                      steps={steps.map(({ step, product }, i) => ({ key: product!.id, label: step.label, name: product!.name, image: pictureOf(product!),
                        price: money(prices[i].price), was: prices[i].was && prices[i].was! > prices[i].price ? money(prices[i].was!) : null,
                        dimmed: !product!.available, note: product!.available ? undefined : "نفد حالياً", onPress: () => openProduct(product!.id), hint: "يفتح صفحة المنتج" }))}
                      total={money(totals.total)} was={totals.saving > 0 ? money(totals.was) : null} saving={totals.saving > 0 ? `توفّر ${money(totals.saving)}` : null}
                      add={{ label: "أضف الروتين إلى السلة", testID: `routine-add-${section.routine.id}`, onPress: () => {
                        const result = addRoutine(cart.cart, store, section.routine);
                        if (result.cart !== cart.cart) cart.dispatch({ type: "replace", cart: result.cart });
                        toast.show(result.added.length
                          ? { title: `أُضيفت ${result.added.length} خطوات إلى السلة`, meaning: "done",
                            message: result.skipped.length ? result.skipped.map((s) => `${s.name}: ${s.why}`).join("، ") : undefined,
                            action: { label: "السلة", onPress: openCart } }
                          : { title: "لم يُضف شيء", meaning: "info", message: result.skipped.map((s) => `${s.name}: ${s.why}`).join("، ") });
                      } }} />
                  </View>;
                }
                return <View key={section.key} style={{ gap: 12 }} testID={`section-${section.key}`}>
                  {section.cover ? <CollectionCover title={section.title} note={productsText(section.ids.length)} image={pictureOf(byId.get(section.cover)!)} testID={`cover-${section.key}`} />
                    : <ShowcaseSectionHeader title={section.title} count={section.ids.length} />}
                  {grid(section.ids)}
                </View>;
              })}
            </>
          )}
          <T size={12} center color={theme.inkSoft} style={{ paddingTop: 8 }}>معرض {store.store.display_name} · NatureCare</T>
        </Column>
      </ScrollView>
      {count > 0 && <CartBar count={count} total={orderableTotal(cart.cart, cart.soldOut)} rise={barRises} onPress={openCart} />}
    </View>
  );
}

/** A product she pins, with her own words about it: a wide card, her note in her voice beside the picture. */
function PinCard({ store, product, note, width, seller, onPress }: {
  store: OpenStore; product: StoreProduct; note: string; width: number; seller: string; onPress: () => void;
}) {
  const theme = useUITheme();
  const price = cardPrice(store, product);
  return (
    <View style={{ width }}>
      <Press onPress={onPress} label={[product.name, price.price != null ? money(price.price) : "", `${seller}: ${note}`].filter(Boolean).join("، ")}
        hint="يفتح صفحة المنتج" testID={`pin-${product.id}`}
        style={{ backgroundColor: theme.surface, borderRadius: theme.radius.lg, borderWidth: 1, borderColor: theme.line, padding: 12 }}>
        <View style={[rtlRow, { gap: 12, alignItems: "center" }]}>
          <Picture uri={pictureOf(product)} label={product.name} style={{ width: 88, height: 88, borderRadius: theme.radius.md }} />
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
            <View style={{ alignSelf: "flex-end", backgroundColor: theme.goldSoft, borderRadius: theme.radius.sm, paddingHorizontal: 10, paddingVertical: 6, maxWidth: "100%" }}>
              <T size={13} bold color={theme.goldInk} numberOfLines={3}>«{note}»</T>
            </View>
            <T size={15} bold numberOfLines={2}>{product.name}</T>
            <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
              {price.price != null && <T size={15} bold color={theme.brand}>{money(price.price)}</T>}
              {price.was != null && <T size={12} color={theme.inkSoft} style={{ textDecorationLine: "line-through" }}>{money(price.was)}</T>}
            </View>
          </View>
        </View>
      </Press>
    </View>
  );
}

/** At the bottom, within thumb reach, once the cart has something in it. With `rise` (read once, when the bar mounts:
 *  the cart has just got its first piece here) it rises from below by its own height and fades in, over duration.enter
 *  (280ms) with ease.out, starting once its height is known; otherwise it is in place from the first frame. An empty cart
 *  takes it away at once (the store unmounts it). Reduced motion: the fade only. */
export function CartBar({ count, total, rise = false, onPress }: { count: number; total: number; rise?: boolean; onPress: () => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const [fade] = useState(() => new Animated.Value(rise ? 0 : 1));
  const [lift] = useState(() => new Animated.Value(0));
  const [waiting, setWaiting] = useState(rise);
  const arrive = (event: LayoutChangeEvent) => {
    if (!waiting) return;
    setWaiting(false);
    if (!reduced) lift.setValue(event.nativeEvent.layout.height);
    landRun(Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }),
      Animated.timing(lift, { toValue: 0, duration: duration.enter, easing: ease.out, useNativeDriver: native }),
    ]), () => { fade.setValue(1); lift.setValue(0); }, duration.enter);
  };
  return (
    <Animated.View pointerEvents="box-none" onLayout={arrive}
      style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: 16, opacity: fade, transform: [{ translateY: lift }] }}>
      <Column>
        <Press onPress={onPress} label={`السلة، ${count} قطع، نحو ${money(total)}`} hint="يفتح السلة" testID="cart-bar"
          style={{ minHeight: 60, borderRadius: 999, backgroundColor: theme.brand, paddingHorizontal: 18, boxShadow: "0 8px 24px rgba(8,52,29,0.28)" } as never}>
          <View style={[rtlRow, { justifyContent: "space-between", gap: 12 }]}>
            <View style={[rtlRow, { gap: 10 }]}>
              <ShoppingBag size={22} color={theme.onBrand} />
              <T size={16} bold color={theme.onBrand}>السلة</T>
              <MeaningBadge label={arDigits(String(count))} meaning="done" />
            </View>
            <T size={15} bold color={theme.goldSoft} testID="cart-bar-total">نحو {money(total)}</T>
          </View>
        </Press>
      </Column>
    </Animated.View>
  );
}

