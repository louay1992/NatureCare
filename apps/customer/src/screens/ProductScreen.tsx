// One product of her store: its pictures and video, the price the customer pays now (and before her offer), the options
// with their own price and picture, the count, what it is and how to use it, and «أضف إلى السلة» within thumb reach.
import React, { useState } from "react";
import { Animated, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { ChevronRight, Play, ShoppingBag } from "lucide-react-native";
import { CountBadge } from "@naturecare/ui/src/CountBadge";
import { CountStepper } from "@naturecare/ui/src/CountStepper";
import { MeaningBadge } from "@naturecare/ui/src/Badge";
import { OfferPrice } from "@naturecare/ui/src/OfferPrice";
import { OptionPicker } from "@naturecare/ui/src/OptionPicker";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import { useToast } from "@naturecare/ui/src/Toast";
import { duration, ease, native } from "@naturecare/ui/src/motion";
import { landRun } from "@naturecare/ui/src/readableFade";
import { cartCount, defaultOption, lineFor, lineKey, maxQty } from "../cart";
import { money } from "../format";
import { OfferBadge, OfferNudgeLine, OfferSavingsMeter, OfferTerms, offerInk } from "@naturecare/ui/src/OfferPitch";
import { cardPrice, offerProgress, optionPrice, productOffers, smallOf, storeOfferOn, type Media, type OpenStore, type StoreProduct } from "../model";
import { NudgeMarks, OfferMark } from "../offerView";
import type { CartApi } from "../useCart";
import { Column, IconButton, Picture, PrimaryButton, T, rtlRow } from "../ui";

export function ProductScreen({ store, id, back, openCart, cart }: {
  store: OpenStore; id: string; back: () => void; openCart: () => void; cart: CartApi;
}) {
  const theme = useUITheme();
  const product = store.products.find((p) => p.id === id);
  const count = cartCount(cart.cart);
  return (
    <View style={{ flex: 1 }}>
      <View style={[rtlRow, { justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 8, gap: 8, backgroundColor: theme.surface,
        borderBottomWidth: 1, borderBottomColor: theme.line }]}>
        <IconButton label={`رجوع إلى ${store.store.display_name}`} onPress={back} testID="product-back"><ChevronRight size={24} color={theme.ink} /></IconButton>
        <T size={15} bold numberOfLines={1} style={{ flex: 1 }}>{store.store.display_name}</T>
        <IconButton label={count ? `السلة، ${count} قطع` : "السلة فارغة"} onPress={openCart} testID="product-cart">
          <View>
            <ShoppingBag size={22} color={theme.ink} />
            {/* The count pops from 60% when it changes (an add), never on arrival; it leaves at once at zero. Its button
                says the count to screen readers. */}
            <CountBadge count={count} numerals="arabic" testID="product-cart-count" style={{ top: -8, left: -10, minWidth: 20, height: 20, borderRadius: 10 }} />
          </View>
        </IconButton>
      </View>
      {product ? <ProductBody store={store} product={product} cart={cart} openCart={openCart} /> : (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingVertical: 32 }}>
          <Column style={{ maxWidth: 520 }}>
            <StatePanel testID="product-gone" title="لم يعد هذا المنتج في المعرض" body="ربما سُحب أو أخفته صاحبة المعرض. تصفّح بقية منتجاتها."
              action={<PrimaryButton label={`العودة إلى ${store.store.display_name}`} onPress={back} />} />
          </Column>
        </ScrollView>
      )}
    </View>
  );
}

function ProductBody({ store, product, cart, openCart }: { store: OpenStore; product: StoreProduct; cart: CartApi; openCart: () => void }) {
  const theme = useUITheme();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const wide = width >= 840;
  const [optionId, setOptionId] = useState<string | null>(() => defaultOption(product)?.id ?? null);
  const [qty, setQty] = useState<number | null>(1);
  // Whether she has changed the quantity since her last add: until then the offer line speaks of her cart as it is.
  const [touched, setTouched] = useState(false);
  const option = product.options.find((o) => o.id === optionId);
  const priceNow = optionPrice(store, product, option);
  const before = option?.price ?? product.price;
  const offer = storeOfferOn(store, product.id);
  const card = cardPrice(store, product);
  const offers = productOffers(store, product);
  // The offer explains itself the first time this product and its first offer are seen in the session: the strike draws
  // and the tag's light sweeps once; opened again, the line is drawn and the tag only pops in.
  const offerKey = `${product.id}:${offers[0]?.key ?? "price"}`;
  const available = option ? option.available : product.available;
  const max = maxQty(product);
  // An option's own pictures first, then the product's; the same picture once.
  const seen = new Set<string>();
  const media = [...(option?.media ?? []), ...product.media].filter((m) => { const key = m.url || (m.frames ?? []).join("|"); if (seen.has(key)) return false; seen.add(key); return true; });
  const inCart = cart.cart.lines.filter((l) => l.product_id === product.id).reduce((n, l) => n + l.qty, 0);
  // The pieces the order counts, as the cart counts them (not sold-out lines), and the pieces this add really adds (the
  // chosen option's line stops at the product's limit).
  const ordered = cart.cart.lines.filter((l) => l.product_id === product.id && !cart.soldOut.includes(lineKey(l))).reduce((n, l) => n + l.qty, 0);
  const chosen = lineFor(store, product, optionId, 1);
  const sameLine = chosen ? cart.cart.lines.find((l) => lineKey(l) === lineKey(chosen))?.qty ?? 0 : 0;
  const adding = Math.max(0, Math.min(qty ?? 1, max - sameLine));
  // What her offers say, and save, for the pieces she would have after this add; once she has added and not touched the
  // quantity again, for her cart as it is (so the line never promises a piece the cart does not hold).
  const pieces = touched || ordered === 0 ? ordered + adding : ordered;
  const progress = offerProgress(store, product, pieces);
  const marks = NudgeMarks({ color: theme.goldInk, done: theme.success });
  const add = () => {
    const line = lineFor(store, product, optionId, qty ?? 1);
    if (!line) return;
    cart.dispatch({ type: "add", line, max });
    setTouched(false);
    // The toast says what the offer line will say for her cart after this add: one message, never two that disagree.
    const said = offerProgress(store, product, ordered + adding).nudge;
    toast.show({ title: "أُضيف إلى السلة", message: said?.text ?? [product.name, option?.value].filter(Boolean).join(" · "), meaning: "done",
      action: { label: "السلة", onPress: openCart } });
  };
  const soldOutNote = product.options.filter((o) => !o.available).map((o) => o.value);
  const details: [string, string | null | undefined][] = [
    ["عن المنتج", product.description], ["طريقة الاستعمال", product.usage], ["المكوّنات", product.ingredients], ["تنبيهات", product.warnings],
  ];
  const info = (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 6 }}>
        {!!offers[0] && <OfferBadge label={offers[0].label} spoken={offers[0].spoken} tone={offers[0].tone} size="regular" style={{ alignSelf: "flex-end" }}
          icon={<OfferMark icon={offers[0].icon} size={13} color={offerInk(theme, offers[0].tone)} />} shineKey={offerKey} testID="product-offer-badge" />}
        <T size={22} bold accessibilityRole="header" testID="product-name">{product.name}</T>
        {!!product.summary && <T size={15} color={theme.inkSoft}>{product.summary}</T>}
      </View>
      {priceNow != null && <OfferPrice testID="product-price" size="large" amount={money(priceNow)} drawKey={offerKey} emphasize={offers.length > 0}
        regular={before != null && before > priceNow ? money(before) : card.was != null && !offer ? money(card.was) : null} />}
      {offers.length > 0 && <View style={{ gap: 8 }} testID="product-offers">
        {/* One strip per offer. The first is named by the badge above the title; the others open with their own name,
            unless their terms already say it («توصيل مجاني لطلبك…»). */}
        {offers.map((o, i) => (
          <OfferTerms key={o.key} tone={o.tone} lines={0} saving={o.saving}
            text={i === 0 || !o.terms ? o.terms || o.label : o.terms.startsWith(o.label) ? o.terms : `${o.label} · ${o.terms}`}
            icon={<OfferMark icon={o.icon} size={14} color={o.tone === "brand" ? theme.brand : theme.goldInk} />}
            testID={o.source === "own" || o.source === "company" ? `product-offer-${o.source}` : `product-deal-${o.source}`} />
        ))}
      </View>}
      {product.options.length > 0 && <OptionPicker testID="product-options" name={product.option_name ?? "الخيار"} value={optionId ?? undefined}
        onChange={(id) => setOptionId(id)} note={soldOutNote.length ? `نفد حالياً: ${soldOutNote.join("، ")}` : undefined}
        options={product.options.map((o) => ({ id: o.id, label: o.value, swatch: o.swatch, disabled: !o.available, testID: `option-${o.id}` }))} />}
      {available ? (
        <View style={[rtlRow, { gap: 12, flexWrap: "wrap" }]}>
          <T size={14} bold>الكمية</T>
          <CountStepper testID="product-qty" value={qty} min={1} max={max} onChange={(v) => { setQty(v); setTouched(true); }} label="عدد القطع" unit="قطعة" />
          {inCart > 0 && <T size={13} color={theme.inkSoft} testID="product-in-cart">في السلة: {inCart}</T>}
        </View>
      ) : <MeaningBadge label="نفد حالياً" meaning="attention" style={{ alignSelf: "flex-end" }} />}
      {available && !!progress.nudge && <OfferNudgeLine text={progress.nudge.text} reached={progress.nudge.reached}
        icon={marks.icon} doneIcon={marks.doneIcon} testID="product-offer-nudge" />}
      {available && <OfferSavingsMeter amount={progress.saving} numerals="arabic" label="توفيرك مع العرض" reserve={offers.length > 0} testID="product-offer-saving" />}
      <View style={{ gap: 12, paddingTop: 4 }}>
        {details.filter(([, text]) => !!text).map(([title, text]) => <View key={title} style={{ gap: 4 }}>
          <T size={15} bold accessibilityRole="header">{title}</T>
          <T size={15} color={theme.ink}>{text}</T>
        </View>)}
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={{ paddingTop: 16, paddingBottom: 120 }} testID="product">
        <Column>
          {wide ? <View style={[rtlRow, { alignItems: "flex-start", gap: 32 }]}>
            <View style={{ flex: 1 }}><MediaPager key={optionId ?? "-"} media={media} name={product.name} /></View>
            <View style={{ flex: 1 }}>{info}</View>
          </View> : <View style={{ gap: 18 }}><MediaPager key={optionId ?? "-"} media={media} name={product.name} />{info}</View>}
        </Column>
      </ScrollView>
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: 16, paddingTop: 12, backgroundColor: theme.surface,
        borderTopWidth: 1, borderTopColor: theme.line }}>
        <Column>
          <PrimaryButton testID="product-add" disabled={!available || priceNow == null || !qty}
            label={!available ? "نفد حالياً" : priceNow == null ? "غير متاح الآن" : `أضف إلى السلة · ${money(priceNow * (qty ?? 1))}`}
            icon={available ? <ShoppingBag size={20} color={theme.onBrand} /> : undefined} onPress={add} />
        </Column>
      </View>
    </View>
  );
}

/** The product's pictures and video: one large frame, the others as thumbnails under it; a new one cross-fades in. */
function MediaPager({ media, name }: { media: Media[]; name: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const items = media.filter((m) => m.kind === "image" || m.kind === "panorama" || m.kind === "video" || m.kind === "spin360");
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [fade] = useState(() => new Animated.Value(1));
  const current = items[Math.min(at, Math.max(items.length - 1, 0))];
  // A video with no still of its own shows the product's first picture under its play button.
  const poster = items.find((m) => m.kind === "image" || m.kind === "panorama")?.url;
  const still = (m?: Media) => (!m ? undefined : m.kind === "video" ? m.thumb ?? poster : m.kind === "spin360" ? m.frames?.[0] : m.url);
  const choose = (i: number) => {
    if (i === at) return;
    setPlaying(false);
    // Opacity only, so it stays under reduced motion, a little shorter.
    fade.setValue(0.25);
    setAt(i);
    landRun(Animated.timing(fade, { toValue: 1, duration: reduced ? duration.press : duration.feedback, easing: ease.out, useNativeDriver: native }), () => fade.setValue(1), duration.feedback);
  };
  return (
    <View style={{ gap: 10 }} testID="product-media">
      <Animated.View style={{ opacity: fade, borderRadius: theme.radius.lg, overflow: "hidden", aspectRatio: 1, backgroundColor: theme.surfaceAlt }}>
        {current?.kind === "video" && playing && Platform.OS === "web" ? (
          React.createElement("video", { src: current.url, controls: true, autoPlay: true, playsInline: true, poster: current.thumb ?? undefined,
            style: { width: "100%", height: "100%", objectFit: "cover", background: "#000" }, "aria-label": `فيديو ${name}` })
        ) : (
          <>
            <Picture uri={still(current)} label={current?.alt ?? name} style={{ width: "100%", height: "100%" }} />
            {current?.kind === "video" && <Pressable onPress={() => setPlaying(true)} accessibilityRole="button" accessibilityLabel={`تشغيل فيديو ${name}`}
              style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: "rgba(8,30,18,0.72)", alignItems: "center", justifyContent: "center" }}>
                <Play size={28} color="#fffaf0" fill="#fffaf0" />
              </View>
            </Pressable>}
          </>
        )}
      </Animated.View>
      {items.length > 1 && <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]} accessibilityRole={"tablist" as never} accessibilityLabel="صور المنتج">
        {items.map((m, i) => <Pressable key={`${m.url}-${i}`} onPress={() => choose(i)} accessibilityRole={"tab" as never}
          accessibilityLabel={m.kind === "video" ? "فيديو" : `صورة ${i + 1}`} accessibilityState={{ selected: i === at }} testID={`media-${i}`}
          style={{ width: 60, height: 60, borderRadius: theme.radius.sm, overflow: "hidden", borderWidth: 2, borderColor: i === at ? theme.brand : "transparent" }}>
          <Picture uri={m.kind === "image" || m.kind === "panorama" ? smallOf(m) : still(m)} style={{ width: "100%", height: "100%" }} />
          {m.kind === "video" && <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>
            <Play size={18} color="#fffaf0" fill="#fffaf0" />
          </View>}
        </Pressable>)}
      </View>}
    </View>
  );
}
