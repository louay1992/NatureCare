// One product of her store: its pictures, its short name with the brand and the size beside it, the price she pays now,
// the options with their pictures, what it is and how to use it, and one bar at the bottom. That bar is the product's own
// line in her cart: before it is in, how many and «أضف»; after, the same count, live, and «عرض السلة». An option is always
// her choice: until she makes it, the button takes her to the options and says so.
import React, { useCallback, useMemo, useRef, useState } from "react";
import { Platform, Pressable, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronRight, MapPin, MessageCircle, ShoppingBag } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui/src/Badge";
import { CountBadge } from "@naturecare/ui/src/CountBadge";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { OfferBadge, OfferNudgeLine, OfferSavingsMeter, OfferTerms, offerInk } from "@naturecare/ui/src/OfferPitch";
import { OfferPrice } from "@naturecare/ui/src/OfferPrice";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui/src/Skeleton";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { AreaApi } from "../area";
import { feeText } from "../AreaSheet";
import { cartCount, lineFor, lineKey, maxQty } from "../cart";
import { catalogOf, reaches, type Entry } from "../catalog";
import { arDigits, money, piecesText, storeTitle } from "../format";
import { Gallery } from "../Gallery";
import { gap, latinFace, leaf, round, type, type ViewNode } from "../identity";
import type { MarksApi } from "../marks";
import { cardPrice, offerProgress, optionPrice, pictureOf, productOffers, storeOfferOn, type Media, type OpenStore } from "../model";
import { NudgeMarks, OfferMark } from "../offerView";
import { useLandedCount, usePetal } from "../Petal";
import { Photo } from "../Photo";
import { QtyStepper } from "../QtyStepper";
import type { StoreView } from "../route";
import { Rail, ScrollPage } from "../scroll";
import { leavePicture } from "../sharedPicture";
import type { CartApi } from "../useCart";
import { useDetails } from "../useDetails";
import type { CartMoves } from "../useShelfActions";
import { Column, IconButton, Press, PrimaryButton, SaveHeart, T, rtlRow } from "../ui";

export type ProductScreenProps = {
  option?: string; refreshStore?: () => void;
  store: OpenStore; id: string; back: () => void; openCart: () => void; cart: CartApi; moves: CartMoves; marks: MarksApi; area: AreaApi; openArea?: () => void;
  openProduct: (id: string) => void; openList: (view: StoreView) => void;
  /** A question about it (and the option she is looking at). */ ask?: (id: string, option?: string) => void; restore: boolean;
};

export function ProductScreen(props: ProductScreenProps) {
  const { store, id, back, openCart, cart, marks } = props;
  const theme = useUITheme();
  const entry = catalogOf(store.products).byId.get(id);
  const bag = useRef<ViewNode>(null), frame = useRef<ViewNode>(null);
  const petal = usePetal();
  React.useEffect(() => petal.bag(bag), [petal.bag]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = cartCount(cart.cart), shown = useLandedCount(count);
  const saved = marks.isSaved.has(id);
  // Back by the button, the browser or the phone: the picture returns to its card.
  React.useEffect(() => {
    if (Platform.OS !== "web") return;
    const going = () => leavePicture(id, frame.current);
    window.addEventListener("popstate", going);
    return () => window.removeEventListener("popstate", going);
  }, [id]);
  const leave = useCallback(() => { leavePicture(id, frame.current); back(); }, [id, back]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.surface }}>
      <Column style={{ height: 56, justifyContent: "center" }}>
        <View style={[rtlRow, { gap: 8 }]}>
          <IconButton label={`رجوع إلى ${store.store.display_name}`} onPress={leave} testID="product-back"><ChevronRight size={24} color={theme.ink} /></IconButton>
          <T size={14} color={theme.inkSoft} numberOfLines={1} style={{ flex: 1 }}>{storeTitle(store.store.display_name)}</T>
          {!!entry && <IconButton label={saved ? "أزله من المحفوظات" : "احفظ المنتج"} onPress={() => marks.toggle(id)} testID="product-save">
            <SaveHeart saved={saved} size={21} idle={theme.ink} />
          </IconButton>}
          <IconButton label={count ? `السلة، ${piecesText(count)}` : "السلة فارغة"} onPress={openCart} testID="product-cart">
            <View ref={bag}>
              <ShoppingBag size={22} color={theme.ink} />
              <CountBadge count={shown} numerals="arabic" testID="product-cart-count" style={{ top: -8, left: -10, minWidth: 20, height: 20, borderRadius: 10 }} />
            </View>
          </IconButton>
        </View>
      </Column>
      {entry ? <Body key={id} {...props} entry={entry} frame={frame} /> : (
        <Column style={{ maxWidth: 520, paddingTop: 48 }}>
          <StatePanel testID="product-gone" title="لم يعد هذا المنتج في المعرض" body="ربما سُحب أو أخفته صاحبة المعرض. تصفّح بقية منتجاتها."
            action={<PrimaryButton label={`العودة إلى ${store.store.display_name}`} onPress={back} />} />
        </Column>
      )}
    </View>
  );
}

/** An option's own pictures first, then the product's; the same picture once. */
function mediaOf(own: Media[] | undefined, all: Media[]) {
  const seen = new Set<string>();
  return [...(own ?? []), ...all].filter((m) => { const key = m.url || (m.frames ?? []).join("|"); if (seen.has(key)) return false; seen.add(key); return true; });
}
/** What stands beside it on a shelf: the same kind first, then its category or brand; only what can be bought now. */
function similarTo(products: OpenStore["products"], entry: Entry) {
  const near = (e: Entry) => (entry.type && e.type === entry.type ? 2 : 0) + (e.product.category_id === entry.product.category_id ? 1 : 0) + (entry.brandKey && e.brandKey === entry.brandKey ? 1 : 0);
  return catalogOf(products).entries.map((e) => ({ e, n: near(e) })).filter(({ e, n }) => e !== entry && e.product.available && n >= 1)
    .sort((a, b) => b.n - a.n || a.e.index - b.e.index).slice(0, 10).map(({ e }) => e);
}

function Body({ store, refreshStore, entry, cart, moves, area, openArea, openCart, openProduct, openList, ask, restore, frame }: ProductScreenProps & { entry: Entry; frame: React.RefObject<ViewNode | null> }) {
  const theme = useUITheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 840;
  const { product, phase, retry, stale } = useDetails(store.store.code, entry.product, refreshStore);
  const { parts, brand, brandKey } = entry;
  const only = product.options.length === 1 && product.options[0].available ? product.options[0].id : null;
  const [optionId, setOptionId] = useState<string | null>(() => cart.cart.lines.find((l) => l.product_id === product.id && l.option_id)?.option_id ?? only);
  const [asked, setAsked] = useState(false);
  const [wanted, setWanted] = useState(1);
  const [opened, setOpened] = useState<string[]>(["about"]);
  const options = useRef<ViewNode>(null), act = useRef<ViewNode>(null);
  const option = product.options.find((o) => o.id === optionId);
  const chooses = product.options.length > 0 && !option;
  const priceNow = optionPrice(store, product, option), before = option?.price ?? product.price;
  const offer = storeOfferOn(store, product.id), offers = productOffers(store, product), card = cardPrice(store, product);
  const told = offers.filter((o) => !(o.perPiece && product.available));
  const offerKey = `${product.id}:${offers[0]?.key ?? "price"}`;
  const available = option ? option.available : product.available;
  const max = maxQty(product);
  const media = mediaOf(option?.media, product.media);
  const mine = cart.cart.lines.filter((l) => l.product_id === product.id);
  const key = lineKey({ product_id: product.id, option_id: option?.id ?? null });
  const line = chooses ? undefined : mine.find((l) => lineKey(l) === key);
  const others = mine.filter((l) => l !== line).reduce((n, l) => n + l.qty, 0);
  // What her offers say for the pieces she has, or would have with this add.
  const ordered = mine.filter((l) => !cart.soldOut.includes(lineKey(l))).reduce((n, l) => n + l.qty, 0);
  const progress = offerProgress(store, product, line ? ordered : ordered + wanted);
  const marks = NudgeMarks({ color: theme.goldInk, done: theme.success });
  const toOptions = () => {
    setAsked(true);
    const el = options.current as unknown as HTMLElement | null;
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  };
  const add = () => { if (chooses) { toOptions(); return; } moves.add(product.id, option?.id ?? null, wanted, act.current); setWanted(1); };
  const { products } = store;
  const similar = useMemo(() => similarTo(products, entry), [products, entry]);
  // What the catalogue's own name says and the short name leaves out is still here, word for word.
  const texts: [string, string, string | null | undefined][] = [
    ["about", "عن المنتج", product.description], ["usage", "طريقة الاستعمال", product.usage], ["ingredients", "المكوّنات", product.ingredients], ["warnings", "تنبيهات", product.warnings],
  ];
  const { now, chosen } = area;
  const far = chosen && reaches(parts.place, chosen.provinceName) === false;
  const info = (
    <View style={{ gap: 16 }}>
      <View style={{ gap: 4 }}>
        <View style={[rtlRow, { gap: 8, minHeight: 24, flexWrap: "wrap" }]}>
          {!!offers[0] && <OfferBadge label={offers[0].label} spoken={offers[0].spoken} tone={offers[0].tone} size="regular"
            icon={<OfferMark icon={offers[0].icon} size={13} color={offerInk(theme, offers[0].tone)} />} shineKey={offerKey} testID="product-offer-badge" />}
          {!!brand && <Pressable onPress={() => brandKey && openList({ brand: brandKey })} accessibilityRole="link" accessibilityLabel={`كل منتجات ${brand}`} testID="product-brand" style={{ minWidth: 44, minHeight: 44, marginVertical: -10, justifyContent: "center" }}>
            <T size={14} color={theme.brand} style={{ fontFamily: latinFace, fontWeight: "700", writingDirection: "ltr" }}>{brand}</T>
          </Pressable>}
          {!!parts.size && <T size={14} color={theme.inkSoft}>{arDigits(parts.size)}</T>}
        </View>
        <T size={type.title} bold accessibilityRole="header" testID="product-name" style={{ lineHeight: 32 }}>{arDigits(parts.short)}</T>
        {!!product.summary && <T size={15} color={theme.inkSoft} style={{ lineHeight: 24 }}>{arDigits(product.summary)}</T>}
      </View>
      {priceNow != null && <View style={[rtlRow, { gap: 8 }]}>
        {chooses && <T size={14} color={theme.inkSoft}>من</T>}
        <OfferPrice testID="product-price" size="large" amount={money(priceNow)} drawKey={offerKey} emphasize={offers.length > 0}
          regular={before != null && before > priceNow ? money(before) : card.was != null && !offer ? money(card.was) : null} />
      </View>}
      {/* What the offer comes to for the pieces she chose, right under the price it explains. A discount's own line would say
          the same amount again, so it is left to the meter; an offer with a condition keeps its words. */}
      {available && offers.length > 0 && <OfferSavingsMeter amount={progress.saving} numerals="arabic" label="توفيرك مع العرض" reserve testID="product-offer-saving" />}
      {told.length > 0 && <View style={{ gap: 8 }} testID="product-offers">
        {told.map((o, i) => (
          <OfferTerms key={o.key} tone={o.tone} lines={0} saving={o.saving} text={(i === 0 && o === offers[0]) || !o.terms ? o.terms || o.label : o.terms.startsWith(o.label) ? o.terms : `${o.label} · ${o.terms}`}
            icon={<OfferMark icon={o.icon} size={14} color={o.tone === "brand" ? theme.brand : theme.goldInk} />}
            testID={o.source === "own" || o.source === "company" ? `product-offer-${o.source}` : `product-deal-${o.source}`} />
        ))}
      </View>}
      {available && !!progress.nudge && <OfferNudgeLine text={progress.nudge.text} reached={progress.nudge.reached} icon={marks.icon} doneIcon={marks.doneIcon} testID="product-offer-nudge" />}
      {product.options.length > 0 && <View ref={options} style={{ gap: 10 }} testID="product-options">
        <View style={[rtlRow, { gap: 8 }]}>
          <T size={16} bold accessibilityRole="header">{product.option_name ?? "الخيار"}</T>
          <T size={14} bold={asked && chooses} color={asked && chooses ? theme.danger : theme.inkSoft} accessibilityLiveRegion="polite" testID="option-said">{option ? option.value : asked ? "اختر واحداً لتضيفه" : "اختر واحداً"}</T>
        </View>
        <View style={[rtlRow, { gap: 8, flexWrap: "wrap" }]} accessibilityRole="radiogroup" accessibilityLabel={product.option_name ?? "الخيار"}>
          {product.options.map((o) => {
            const on = o.id === optionId, picture = o.media.length > 0;
            return (
              <Pressable key={o.id} onPress={() => { setOptionId(o.id); setAsked(false); }} disabled={!o.available} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: !o.available }} aria-checked={on} testID={`option-${o.id}`}
                accessibilityLabel={o.available ? o.value : `${o.value}، نفد حالياً`}
                style={({ pressed }) => [rtlRow, { gap: 8, minHeight: 48, paddingHorizontal: picture || o.swatch ? 6 : 14, paddingLeft: 14, borderWidth: on ? 2 : 1, borderColor: on ? theme.brand : theme.line, backgroundColor: on ? theme.brandSoft : theme.surface,
                  opacity: o.available ? (pressed ? 0.7 : 1) : 0.5, ...leaf(round.button) }]}>
                {picture ? <Photo uri={pictureOf(product, o)} style={{ width: 40, height: 40, ...leaf(11) }} />
                  : o.swatch ? <View style={{ width: 28, height: 28, marginRight: 4, borderRadius: 14, backgroundColor: o.swatch, borderWidth: 1, borderColor: theme.line }} /> : null}
                <T size={14} bold={on} color={on ? theme.brand : theme.ink} style={o.available ? undefined : { textDecorationLine: "line-through" }}>{o.value}</T>
              </Pressable>
            );
          })}
        </View>
      </View>}
      {!!ask && <Press onPress={() => ask(product.id, option?.id)} label={`اسأل ${store.store.display_name} عن هذا المنتج${option ? `، ${option.value}` : ""}`} testID="product-ask" style={{ minHeight: 48, paddingHorizontal: 14, backgroundColor: theme.brandSoft, ...leaf(round.button) }}>
        <View style={[rtlRow, { gap: 8 }]}><MessageCircle size={20} color={theme.brand} /><T size={15} bold color={theme.brand} numberOfLines={1} style={{ flex: 1 }}>اسأل {store.store.display_name} عن هذا المنتج</T></View>
      </Press>}
      {!!(openArea || parts.place) && <Pressable onPress={openArea} disabled={!openArea} accessibilityRole={openArea ? "button" : undefined} testID="product-delivery"
        style={({ pressed }) => [rtlRow, { gap: 10, minHeight: 52, paddingVertical: 8, borderTopWidth: 1, borderColor: theme.line, opacity: pressed ? 0.6 : 1 }]}>
        <MapPin size={20} color={far ? theme.warning : theme.brand} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={14} bold>{chosen ? (now ? `${chosen.name}: ${feeText(now)}` : chosen.name) : openArea ? "حدّد منطقتك لتعرف رسوم التوصيل" : "التوصيل"}</T>
          {!!parts.place && <T size={13} color={far ? theme.warning : theme.inkSoft}>{far ? `كُتب أنه يوزَّع في ${parts.place}. اسأل قبل أن تطلب.` : `يوزَّع في ${parts.place}`}</T>}
        </View>
      </Pressable>}
      {stale && <View style={{ gap: 8 }}><T size={14} color={theme.inkSoft}>هذه آخر تفاصيل محفوظة. تعذّر تحديث التحذيرات.</T><Press onPress={retry} label="أعد قراءة التفاصيل"><T size={14} bold color={theme.brand}>أعد المحاولة</T></Press></View>}
      {phase === "loading" ? <SkeletonRegion label="جارٍ تحميل تفاصيل المنتج" style={{ gap: 10 }} testID="product-details-loading">{[1, 0.92, 0.7].map((w) => <SkeletonBlock key={w} width={`${w * 100}%`} />)}</SkeletonRegion>
        : phase === "failed" ? <View style={[rtlRow, { gap: 12, justifyContent: "space-between" }]} testID="product-details-failed">
          <T size={14} color={theme.inkSoft} style={{ flex: 1 }}>تعذّر التحقّق من أحدث التفاصيل والتحذيرات.</T><Press onPress={retry} label="أعد قراءة التفاصيل"><T size={14} bold color={theme.brand}>أعد المحاولة</T></Press>
        </View>
        : <View>
          {texts.filter(([, , text]) => !!text).map(([k, title, text]) => <Disclosure key={k} title={title} open={opened.includes(k)} testID={`details-${k}`} onToggle={() => setOpened((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}>
            <T size={15} style={{ lineHeight: 26, paddingBottom: 14 }}>{text}</T>
          </Disclosure>)}
          {product.name.trim() !== parts.short && <T size={13} color={theme.inkSoft} style={{ paddingTop: 12, lineHeight: 21 }} testID="product-full-name">الاسم الكامل: {arDigits(product.name)}</T>}
        </View>}
    </View>
  );
  const total = priceNow != null ? priceNow * wanted : null;
  return (
    <View style={{ flex: 1 }}>
      <ScrollPage place={`${store.store.code}|p|${product.id}`} restore={restore} testID="product" bar={false}>
        <Column style={{ paddingBottom: 24 }}>
          {wide ? <View style={[rtlRow, { alignItems: "flex-start", gap: 32 }]}>
            <View style={{ flex: 1 }}><Gallery key={optionId ?? "-"} id={product.id} media={media} name={parts.short} frame={frame} /></View><View style={{ flex: 1 }}>{info}</View>
          </View> : <View style={{ gap: 16 }}><Gallery key={optionId ?? "-"} id={product.id} media={media} name={parts.short} frame={frame} />{info}</View>}
        </Column>
        {similar.length >= 2 && <View style={{ gap: 10, paddingBottom: 24 }} testID="product-similar">
          <Column><T size={18} bold accessibilityRole="header">منتجات مشابهة</T></Column>
          <Rail gap={gap.card} label="منتجات مشابهة">
            {similar.map((e) => { const { price } = cardPrice(store, e.product); return (
              <Press key={e.product.id} onPress={() => openProduct(e.product.id)} label={[e.parts.short, price != null && money(price)].filter(Boolean).join("، ")} testID={`similar-${e.product.id}`} style={{ width: 132, justifyContent: "flex-start" }}>
                <Photo uri={pictureOf(e.product)} lazy style={{ width: 132, height: 132, borderWidth: 1, borderColor: theme.line, ...leaf(round.picture) }} />
                <T size={13} numberOfLines={2} style={{ height: 40, lineHeight: 20, marginTop: 6 }}>{arDigits(e.parts.short)}</T>
                {price != null && <T size={14} bold color={theme.brand}>{money(price)}</T>}
              </Press>); })}
          </Rail>
        </View>}
      </ScrollPage>
      <View style={{ paddingTop: 10, paddingBottom: 12 + insets.bottom, backgroundColor: theme.surface, borderTopWidth: 1, borderTopColor: theme.line }} testID="product-bar">
        <Column style={{ gap: 6 }}>
          {!available ? <MeaningBadge label={option ? `${option.value}: نفد حالياً` : "نفد حالياً"} meaning="attention" style={{ alignSelf: "center" }} />
            : <>
              {others > 0 && <T size={12} color={theme.inkSoft} testID="product-in-cart">في السلة خيارات أخرى منه: {piecesText(others)}</T>}
              <View style={[rtlRow, { gap: 10 }]}>
                <QtyStepper size={52} style={{ width: 144 }} qty={line?.qty ?? wanted} min={line ? 0 : 1} max={max} name={parts.short} testID="product-qty"
                  set={(n) => (line ? moves.set(key, n, product.id) : setWanted(n))} />
                <View ref={act} style={{ flex: 1 }}>
                  {line ? <PrimaryButton tone="soft" testID="product-view-cart" label="عرض السلة" onPress={openCart} />
                    : <PrimaryButton testID="product-add" disabled={priceNow == null || !lineFor(store, product, option?.id ?? null)} label={priceNow == null ? "غير متاح الآن" : chooses ? `اختر ${product.option_name ?? "الخيار"}` : "أضف"}
                      beside={priceNow == null || chooses ? undefined : money(total!)} onPress={add} />}
                </View>
              </View>
            </>}
        </Column>
      </View>
    </View>
  );
}
