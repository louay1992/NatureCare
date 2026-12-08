import { inCartIds } from "../storefront/options";
// «المنتجات»: the tab's entry (owner's catalogue brief, 5 December 2026). Under the brand bar and its search pill come one
// banner close to both edges, one row of category circles, a named section with «عرض الكل», and a two-column grid of shop
// cards. Everything comes from the catalogue as the server sends it (productsHome.ts). Choosing a category keeps the row
// where it is: its circle answers (CategoryCircles) while the grid's new products fade in and rise 6dp; a fast run of
// choices settles on the last one. The search finds products: in the whole catalogue at the entry (with the categories
// whose name matches as chips above the results), in a category's products inside it. Going to a product and back finds
// the same category, search and place in the list.
// Above the grid at the entry come the automatic rankings (docs/offers-variants-plan.ar.md, phase 1): «وصل حديثاً» and
// «الأكثر طلباً», each a right-to-left rail of shop cards with «عرض الكل» opening the full list in its own sort. A rail with
// nothing in it is not drawn. They arrive once as one short wave (railEntrance), the first time the entry is on screen.
// Phase 2 puts «عروض محدودة» first (the live offers, the soonest ending first; «عرض الكل» opens «العروض أولاً»).
import React, { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { WEB_COLUMN, columnWidth } from "../../design/webColumn";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming, type SharedValue } from "react-native-reanimated";
import { ArrowLeft, BadgePercent, Droplets, Flame, LayoutGrid, Leaf, Pill, Scale, Search, SearchX, Smile, Sparkles, Sprout, Sun, Wind, type LucideIcon } from "lucide-react-native";
import { CategoryCircles, PromoBanner, duration, inputFontSize, offerTagColors, useUITheme, type CircleItem } from "@naturecare/ui";
import { Button, Empty, Skeleton, Txt } from "../../design/kit";
import { font, radius, shadow, space, touch } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { BrandIcon, useIconStyle } from "../../design/icons";
import { LiveBrandMark } from "../BrandLogo";
import { productsCount, resultsCount } from "../invest/labels";
import type { Catalog, Item, Product } from "../model";
import { usePortalInset } from "../plus/portal/PortalHost";
import { ProductTile, type ViewNode } from "../storefront/cards";
import { SearchClear, rtlRow } from "../storefront/controls";
import type { Sort } from "../storefront/catalogue";
import type { PriceDisplay } from "../storefront/pricing";
import { RtlRail } from "../storefront/RtlRail";
import { HomeDeals } from "../storefront/HomeDeals";
import { categoryMark, categoryRow, homeBanner, homeLayout, homeProducts, homeRails, matchCategories, railCardWidth, railEntrance, searchScope, sectionTitle,
  type CategoryMark, type HomeBanner, type HomeRail } from "../storefront/productsHome";

// A wide browser window: the band stays full width, its row and search read in the centred column like the screen.
const webColumn = Platform.OS === "web" ? ({ width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" } as const) : null;

/** What «عرض الكل» (and the search's «في كل المنتجات») opens: the full list with its filters and sort. A rail's «عرض الكل»
 *  names its sort («الأحدث», «الأكثر طلباً»), kept for that visit of the list only. */
export type HomeScope = { category: string; collection?: string; query?: string; sort?: Sort };

const MORE = "__more";
/** How long the grid's new products take to settle after a category is chosen (160–220ms in the brief). */
export const gridSettleMs = 200;
/** The kit's arrival curve (motion.ts `ease.out`) in Reanimated's form, for the grid's settle. */
const settleCurve = Easing.bezier(0.16, 1, 0.3, 1);

const markIcons: Record<CategoryMark, LucideIcon> = { slim: Scale, teeth: Smile, supplements: Pill, makeup: Sparkles, sun: Sun, skin: Droplets, hair: Wind, leaf: Leaf };

/** The brand bar of the catalogue's entry with its product search inside it, right under the logo row (owner, 6 December
 *  2026: the search takes the reference's «Deliver to» place, closer to the bar). The bar's own colour also fills the
 *  status bar above it (Shell reports it). */
export function ProductsBand({ options, cart, query, setQuery, placeholder, gutter, inputRef }: {
  /** The catalogue's options (right, in right-to-left). */
  options: React.ReactNode;
  /** The cart with its count (left). */
  cart: React.ReactNode;
  query: string;
  setQuery: (value: string) => void;
  placeholder: string;
  gutter: number;
  inputRef: React.RefObject<React.ComponentRef<typeof TextInput> | null>;
}) {
  const color = usePalette();
  const styles = useStyles();
  const animated = useIconStyle() === "animated";
  const [focusCount, setFocusCount] = useState(0);
  // The pill shows its own focus (a gold edge) instead of the field's outline inside it.
  const [focused, setFocused] = useState(false);
  return (
    <View testID="products-band">
      <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} style={styles.band}>
        <View pointerEvents="none" style={styles.bandGlow} />
        <View style={[styles.bandRow, webColumn]}>
          <View style={styles.bandSide}>{options}</View>
          <View style={styles.bandTitle} accessible accessibilityRole="header" accessibilityLabel="منتجات NatureCare">
            <LiveBrandMark size={32} animated />
            <Txt kind="heading" tone="onHero" numberOfLines={1} maxFontSizeMultiplier={1.15} style={styles.wordmark}>NatureCare</Txt>
          </View>
          <View style={[styles.bandSide, styles.bandEnd]}>{cart}</View>
        </View>
        <View style={[styles.pillWrap, webColumn, { paddingHorizontal: gutter }]}>
          <Pressable accessible={false} onPress={() => inputRef.current?.focus()} style={[styles.pill, focused && styles.pillFocused]}>
            <TextInput ref={inputRef} testID="products-search" accessibilityLabel={placeholder} placeholder={placeholder} value={query} onChangeText={setQuery}
              returnKeyType="search" placeholderTextColor={color.inkFaint} maxLength={140} style={styles.pillInput}
              onFocus={() => { setFocused(true); if (animated) setFocusCount((count) => count + 1); }} onBlur={() => setFocused(false)} />
            <SearchClear query={query} clear={() => setQuery("")} />
            <View style={styles.pillIcon} accessible={false} importantForAccessibility="no-hide-descendants">
              <BrandIcon name="search" focus={focusCount} classic={{ draw: () => <Search size={17} color={color.onBrand} strokeWidth={2.2} /> }} size={17} color={color.onBrand} />
            </View>
          </Pressable>
        </View>
      </LinearGradient>
    </View>
  );
}

/** A category's circle: its picture (or its first product's), else a mark that fits its name. */
function CircleArt({ image, name, size }: { image?: string; name: string; size: number }) {
  const color = usePalette();
  const [failed, setFailed] = useState(false);
  if (image && !failed) {
    return <Image source={image} recyclingKey={image} cachePolicy="memory-disk" contentFit="cover" accessible={false}
      onError={() => setFailed(true)} style={{ width: size, height: size }} />;
  }
  const Icon = markIcons[categoryMark(name)];
  return <Icon size={Math.round(size * 0.42)} color={color.brand} strokeWidth={1.7} aria-hidden />;
}

/** The grid's rows share one settle: after a category is chosen they start 6dp low and transparent and rise together. The
 *  rails take the same settle when they come back with the entry (a category cleared): one entrance for the whole swap. */
function GridRow({ appear, children, style }: { appear: SharedValue<number>; children: React.ReactNode; style?: object }) {
  const settle = useAnimatedStyle(() => ({ opacity: appear.get(), transform: [{ translateY: (1 - appear.get()) * 6 }] }));
  return <Animated.View style={[style, settle]}>{children}</Animated.View>;
}

/** The rails' first wave: «waiting» until the entry is first on screen with a rail, «playing» once, «played» from the moment
 *  the rails step aside (a category or a search). Rails drawn after that settle with the grid instead. */
type Wave = "waiting" | "playing" | "played";
/** A rail's picture is a little taller than the grid's: its cards are narrower. */
const railAspect = 1.3;

/** One element's part in the rails' wave (railEntrance): it rises `rise` dp and fades in after `delay`. Reduced motion (the
 *  system's or the browser's, followed live) and anything drawn after the wave show it in place. Never blocks a press. */
function Arrive({ wave, reduced, delay, duration: ms, rise, style, children }: {
  wave: Wave; reduced: boolean; delay: number; duration: number; rise: number; style?: object; children: React.ReactNode;
}) {
  const progress = useSharedValue(wave === "played" || reduced ? 1 : 0);
  useEffect(() => {
    if (wave === "waiting" && !reduced) return;
    if (wave !== "playing" || reduced) { progress.set(1); return; }
    progress.set(withDelay(delay, withTiming(1, { duration: ms, easing: settleCurve, reduceMotion: ReduceMotion.System })));
  }, [wave, reduced, delay, ms, progress]);
  const enter = useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ translateY: (1 - progress.get()) * rise }] }));
  return <Animated.View style={[style, enter]}>{children}</Animated.View>;
}

/** A shop card's slot: the grid, or one of the rails. The same product can be in more than one at once. */
type Slot = "grid" | HomeRail["key"];
const slots: Slot[] = ["grid", "offers", "new", "popular"];

/** One of the entry's rails: its mark, title and the window it covers, «عرض الكل», then a right-to-left row of shop cards
 *  with the next one peeking at the left edge (railCardWidth). Its cards leave out the tag its title already says. */
function HomeRailRow({ rail, order, wave, reduced, cardWidth, gutter, showWindow, seeAll, card }: {
  rail: HomeRail; order: number; wave: Wave; reduced: boolean; cardWidth: number; gutter: number; showWindow: boolean;
  seeAll: (rail: HomeRail) => void; card: (product: Product, slot: Slot) => React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  const lead = railEntrance(order, 0, duration.enter, duration.stagger);
  const popular = rail.key === "popular";
  const offers = rail.key === "offers";
  const deal = offerTagColors(useUITheme(), "deal");
  const hint = offers ? "يفتح كل المنتجات، العروض أولاً" : popular ? "يفتح كل المنتجات، الأكثر طلباً أولاً" : "يفتح كل المنتجات، الأحدث أولاً";
  return (
    <View style={styles.rail} testID={`rail-${rail.key}`}>
      {/* The header is decoration in the wave: it fades with the rail's first card and does not move. */}
      <Arrive wave={wave} reduced={reduced} delay={lead.delay} duration={duration.feedback} rise={0} style={[styles.section, { paddingHorizontal: gutter }]}>
        <View style={styles.sectionTitle}>
          <View style={[styles.railMark, offers ? { backgroundColor: deal.fill } : popular ? styles.railMarkGold : styles.railMarkBrand]} accessible={false} importantForAccessibility="no-hide-descendants">
            {offers ? <BadgePercent size={15} color={deal.ink} strokeWidth={2.2} aria-hidden />
              : popular ? <Flame size={15} color={color.goldInk} strokeWidth={2.2} aria-hidden /> : <Sprout size={15} color={color.brand} strokeWidth={2.2} aria-hidden />}
          </View>
          <Txt kind="heading" accessibilityRole="header" numberOfLines={1} style={[styles.bold, styles.sectionName]} testID={`rail-title-${rail.key}`}
            accessibilityLabel={rail.window ? `${rail.title}، ${rail.window}` : undefined}>{rail.title}</Txt>
          {showWindow && !!rail.window && <Txt kind="caption" tone="soft" numberOfLines={1} style={styles.railWindow} accessible={false}>{rail.window}</Txt>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`عرض الكل: ${rail.title}`}
          accessibilityHint={hint}
          onPress={() => seeAll(rail)} testID={`see-all-${rail.key}`} hitSlop={{ top: 6, bottom: 6 }} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
          <Txt kind="small" tone="brand" style={styles.bold}>عرض الكل</Txt>
          <BrandIcon name="arrow" classic={{ draw: () => <ArrowLeft size={16} color={color.brand} aria-hidden /> }} size={16} color={color.brand} />
        </Pressable>
      </Arrive>
      <RtlRail fade={color.ivory} contentContainerStyle={[styles.railStrip, { paddingHorizontal: gutter }]}
        accessibilityLabel={`${rail.title}، ${productsCount(rail.items.length)}`}>
        {rail.items.map((product, index) => {
          const step = railEntrance(order, index, duration.enter, duration.stagger);
          return (
            <Arrive key={product.id} wave={wave} reduced={reduced} delay={step.delay} duration={step.duration} rise={step.rise} style={{ width: cardWidth }}>
              {card(product, rail.key)}
            </Arrive>
          );
        })}
      </RtlRail>
    </View>
  );
}

/** A state in the list's place: what happened, and what she can do next. */
function Notice({ icon: Icon, title, body, primary, secondary }: {
  icon: LucideIcon; title: string; body?: string; primary?: { title: string; onPress: () => void }; secondary?: { title: string; onPress: () => void };
}) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <View style={styles.noticeIcon}><Icon size={26} color={color.brand} strokeWidth={1.7} aria-hidden /></View>
      <Txt kind="heading" style={styles.center}>{title}</Txt>
      {!!body && <Txt tone="soft" style={styles.center}>{body}</Txt>}
      {primary && <Button title={primary.title} onPress={primary.onPress} style={styles.stretch} />}
      {secondary && <Button title={secondary.title} variant="ghost" onPress={secondary.onPress} style={styles.stretch} />}
    </View>
  );
}

/** The first frame while the catalogue loads: the same places and sizes as the real entry. */
function HomeSkeleton({ banner, circle, columns, aspect, gutter }: { banner: number; circle: number; columns: number; aspect: number; gutter: number }) {
  const styles = useStyles();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل المنتجات" accessibilityState={{ busy: true }}
      style={[styles.skeleton, { paddingHorizontal: gutter }]} testID="products-home-skeleton">
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.skeletonBody}>
        <View style={{ borderRadius: radius.lg, overflow: "hidden" }}><Skeleton height={banner} /></View>
        <View style={styles.skeletonCircles}>
          {Array.from({ length: 5 }, (_, index) => <View key={index} style={styles.skeletonCircle}>
            <View style={{ width: circle, height: circle, borderRadius: circle / 2, overflow: "hidden" }}><Skeleton height={circle} /></View>
            <View style={{ width: circle * 0.8 }}><Skeleton height={12} /></View>
          </View>)}
        </View>
        <View style={styles.skeletonTitle}><Skeleton height={20} /></View>
        <View style={styles.skeletonGrid}>
          {Array.from({ length: columns }, (_, index) => <View key={index} style={styles.skeletonCard}>
            <View style={{ aspectRatio: aspect, borderRadius: radius.sm + 2, overflow: "hidden" }}><Skeleton height={400} /></View>
            <Skeleton height={14} /><View style={{ width: "60%" }}><Skeleton height={14} /></View>
            <View style={{ width: "70%" }}><Skeleton height={18} /></View>
            <View style={{ borderRadius: radius.pill, overflow: "hidden" }}><Skeleton height={36} /></View>
          </View>)}
        </View>
      </View>
    </View>
  );
}

/** Memoized: Shell hands it stable callbacks, so it re-renders only when what it shows changes. */
export const ProductsHome = memo(function ProductsHome({ catalog, cart, favorites, profits, hideAmounts, priceDisplay, category, setCategory, query, setQuery, open, quickAdd,
  toggleFavorite, openDirectory, openAll, openBanner, frame, here, loading, failed, onRetry, addCombo }: {
  catalog: Catalog;
  cart: Item[];
  favorites: string[];
  profits: Record<string, number>;
  hideAmounts: boolean;
  priceDisplay: PriceDisplay;
  category: string;
  setCategory: (id: string) => void;
  query: string;
  setQuery: (value: string) => void;
  open: (product: Product) => void;
  quickAdd: (product: Product) => void;
  toggleFavorite: (id: string) => void;
  openDirectory: () => void;
  openAll: (scope: HomeScope) => void;
  openBanner: (banner: HomeBanner) => void;
  /** Each card reports its picture: the thumbnail's flight to the cart starts from it. */
  frame: (id: string, node: ViewNode | null) => void;
  /** On screen (not under another screen or a sheet). */
  here: boolean;
  loading: boolean;
  /** Why the last refresh failed, when the catalogue is still empty. */
  failed?: string;
  onRetry: () => void;
  /** One more set of a bundle in the cart (HomeDeals). */
  addCombo?: (comboId: string) => void;
}) {
  // Room for the floating NatureCare Plus mark at rest, so the last row's button is never under it (plus/portal).
  const inset = usePortalInset();
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotion();
  const { width: windowWidth, height, fontScale } = useWindowDimensions();
  // In a wide browser window the screen reads in the centred column (design/webColumn): size from that, not the window.
  const width = columnWidth(windowWidth, Platform.OS);
  const layout = homeLayout(width, height, fontScale);
  const aspect = layout.columns === 1 ? 1.9 : 1.45;
  const search = useDeferredValue(query).trim();
  const entrySearch = !category && !!search;
  const banner = useMemo(() => homeBanner(catalog), [catalog]);
  const row = useMemo(() => categoryRow(catalog, category), [catalog, category]);
  const section = useMemo(() => sectionTitle(catalog, category), [catalog, category]);
  const items = useMemo(() => homeProducts(catalog, category, search), [catalog, category, search]);
  const matches = useMemo(() => (entrySearch ? matchCategories(catalog, search) : []), [catalog, search, entrySearch]);
  // Each category's count and picture, for the search's results (the same rule as the circles).
  const places = useMemo(() => new Map(categoryRow(catalog, "", catalog.categories.length).items.map((item) => [item.id, item])), [catalog]);
  const columns = layout.columns;
  const rows = useMemo(() => {
    const result: Product[][] = [];
    for (let index = 0; index < items.length; index += columns) result.push(items.slice(index, index + columns));
    return result;
  }, [items, columns]);
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);
  const inCart = useMemo(() => inCartIds(cart, catalog), [cart, catalog]);
  const rails = useMemo(() => homeRails(catalog), [catalog]);
  // The rails belong to the entry itself: a category or a search steps them aside, as it does the banner.
  const railsShown = !category && !search && rails.length > 0;
  const motionOff = useReducedMotionSetting();
  const [wave, setWave] = useState<Wave>("waiting");
  // Adjusted while rendering (React's pattern for state that follows props): no extra frame drawn in the old state.
  if (wave === "waiting" && here && railsShown) setWave(motionOff ? "played" : "playing");
  if (wave === "playing" && !railsShown) setWave("played");

  // A product can be in a rail and in the grid at once: the card she pressed is the one its flight to the cart leaves from.
  // Every card reports its picture here; only the pressed slot's picture (the grid's until a rail card is pressed) is
  // passed on to the flight.
  const pictures = useRef(new Map<string, ViewNode>());
  const pressedIn = useRef(new Map<string, Slot>());
  const frames = useMemo(() => Object.fromEntries(slots.map((slot) => [slot, (id: string, node: ViewNode | null) => {
    if (node) pictures.current.set(`${slot}:${id}`, node); else pictures.current.delete(`${slot}:${id}`);
    if ((pressedIn.current.get(id) ?? "grid") === slot) frame(id, node);
  }])) as Record<Slot, (id: string, node: ViewNode | null) => void>, [frame]);
  const adds = useMemo(() => Object.fromEntries(slots.map((slot) => [slot, (product: Product) => {
    pressedIn.current.set(product.id, slot);
    const node = pictures.current.get(`${slot}:${product.id}`);
    if (node) frame(product.id, node);
    quickAdd(product);
  }])) as Record<Slot, (product: Product) => void>, [frame, quickAdd]);

  // The grid settles after each choice of category; the last of a fast run wins (each choice restarts the same value).
  const appear = useSharedValue(1);
  const firstChoice = useRef(true);
  useEffect(() => {
    if (firstChoice.current) { firstChoice.current = false; return; }
    if (reduced) { appear.set(1); return; }
    appear.set(0);
    appear.set(withTiming(1, { duration: gridSettleMs, easing: settleCurve, reduceMotion: ReduceMotion.System }));
  }, [category, reduced, appear]);

  // Her place in the list survives a visit to a product (the tab stays mounted; this also covers a host that forgets).
  const listRef = useRef<FlashListRef<Product[]>>(null);
  const offset = useRef(0);
  const hereNow = useRef(here);
  useEffect(() => { hereNow.current = here; }, [here]);
  useEffect(() => {
    if (!here || offset.current <= 0) return;
    const y = offset.current;
    const frameId = requestAnimationFrame(() => listRef.current?.scrollToOffset({ offset: y, animated: false }));
    return () => cancelAnimationFrame(frameId);
  }, [here]);

  if (loading && !catalog.products.length) {
    return <HomeSkeleton banner={layout.banner} circle={layout.circle} columns={Math.min(layout.columns, 2)} aspect={aspect} gutter={layout.gutter} />;
  }
  if (!catalog.products.length) {
    return <View style={styles.flex}>
      {failed ? <Notice icon={SearchX} title="تعذّر تحميل الكتالوج" body={failed} primary={{ title: "إعادة المحاولة", onPress: onRetry }} />
        : <Empty title="الكتالوج فارغ حالياً" body="تظهر المنتجات هنا فور نشرها من الإدارة." action={{ title: "تحديث الكتالوج", onPress: onRetry }} />}
    </View>;
  }

  const scope = searchScope(catalog, category);
  const allScope: HomeScope = entrySearch ? { category: "", query: search } : { category, collection: section.collection, query: search || undefined };
  const countLabel = search ? resultsCount(items.length) : productsCount(items.length);
  const sectionName = entrySearch ? "نتائج البحث" : section.title;
  const circles: CircleItem[] = [
    ...row.items.map((item) => ({
      key: item.id, label: item.name, testID: `category-${item.id}`,
      art: <CircleArt image={item.image} name={item.name} size={layout.circle} />,
      accessibilityLabel: `${item.name}، ${productsCount(item.count)}`,
      accessibilityHint: item.id === category ? "اضغطي مجدداً لعرض كل المنتجات" : undefined,
    })),
    ...(row.more ? [{ key: MORE, label: "المزيد", action: true, testID: "category-more", accessibilityHint: "يفتح دليل التصنيفات",
      art: <LayoutGrid size={Math.round(layout.circle * 0.4)} color={color.brand} strokeWidth={1.8} aria-hidden /> }] : []),
  ];
  const pad = { paddingHorizontal: layout.gutter };
  const railWidth = railCardWidth(width, layout.columns, layout.gutter);
  /** A shop card in the grid or in a rail (a rail's card is narrower, with a taller picture, and leaves out its rail's tag). */
  const shopCard = (product: Product, slot: Slot) => (
    <ProductTile variant="shop" aspect={slot === "grid" ? aspect : railAspect} product={product} compact={false} favorite={favoriteIds.has(product.id)}
      inCart={inCart.has(product.id)} hideAmounts={hideAmounts} display={priceDisplay} remembered={profits[product.id]} open={open}
      toggleFavorite={toggleFavorite} quickAdd={adds[slot]} here={here} frame={frames[slot]} omitTag={slot === "new" || slot === "popular" ? slot : undefined} />
  );

  // At the entry the search finds products in the whole catalogue; the categories whose name matches come first as chips
  // (one press opens the category, the field emptied). The banner and the circles step aside so the results stay in
  // view above the keyboard.
  const found = entrySearch && !!matches.length ? (
    <View style={[styles.chips, pad]} testID="category-matches" accessibilityLabel={`${matches.length} تصنيف يطابق «${search}»`}>
      {matches.slice(0, 3).map((place) => (
        <Pressable key={place.id} accessibilityRole="button" accessibilityLabel={`${place.name}، ${productsCount(places.get(place.id)?.count ?? 0)}`}
          accessibilityHint="يفتح التصنيف" hitSlop={{ top: 2, bottom: 2 }} onPress={() => { setQuery(""); setCategory(place.id); }}
          style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
          <View style={styles.chipArt}><CircleArt image={places.get(place.id)?.image} name={place.name} size={30} /></View>
          <Txt kind="small" numberOfLines={1} style={[styles.bold, styles.chipName]}>{place.name}</Txt>
          <ArrowLeft size={15} color={color.brand} aria-hidden />
        </Pressable>
      ))}
    </View>
  ) : null;

  const header = (
    <View>
      {found}
      {!!banner && !search && (
        <View style={pad}>
          <PromoBanner testID="products-banner" height={layout.banner} eyebrow={banner.eyebrow} title={banner.title} body={banner.body} action={banner.action}
            onPress={() => openBanner(banner)} art={<BannerArt uri={banner.image} label={banner.title} />} />
        </View>
      )}
      {!entrySearch && <CategoryCircles testID="category-circles" label="التصنيفات" items={circles} selected={category} size={layout.circle}
        onSelect={(key) => (key === MORE ? openDirectory() : setCategory(key === category ? "" : key))}
        style={[styles.circles, { paddingHorizontal: layout.gutter - 4 }]} />}
      {/* Today's 24-hour offer and the bundles (8 December 2026), above the rails; out of the way of a search. */}
      {!search && !category && <HomeDeals catalog={catalog} cart={cart} gutter={layout.gutter} open={open} addCombo={addCombo} refresh={onRetry} />}
      {railsShown && (
        <GridRow appear={appear}>
          {rails.map((rail, order) => (
            <HomeRailRow key={rail.key} rail={rail} order={order} wave={wave} reduced={motionOff} cardWidth={railWidth} gutter={layout.gutter}
              showWindow={layout.columns > 1} seeAll={(chosen) => openAll({ category: "", sort: chosen.sort })} card={shopCard} />
          ))}
        </GridRow>
      )}
      <View style={[styles.section, pad]}>
        <View style={styles.sectionTitle}>
          <Txt kind="heading" accessibilityRole="header" numberOfLines={1} style={[styles.bold, styles.sectionName]} testID="section-title"
            accessibilityLabel={layout.columns > 1 ? undefined : `${sectionName}، ${countLabel}`}>{sectionName}</Txt>
          {/* One column (a narrow window or large text): the title keeps the room; the count moves into its label. */}
          {layout.columns > 1 && <Txt kind="caption" tone="soft" numberOfLines={1} accessibilityLiveRegion="polite">{countLabel}</Txt>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`عرض الكل: ${sectionName}`} accessibilityHint="يفتح القائمة كاملة مع الفلاتر والترتيب"
          onPress={() => openAll(allScope)} testID="see-all" hitSlop={{ top: 6, bottom: 6 }} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
          <Txt kind="small" tone="brand" style={styles.bold}>عرض الكل</Txt>
          <BrandIcon name="arrow" classic={{ draw: () => <ArrowLeft size={16} color={color.brand} aria-hidden /> }} size={16} color={color.brand} />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.flex} accessibilityLabel={scope.placeholder}>
      <FlashList ref={listRef} key={layout.columns} data={rows} keyExtractor={(cells) => cells[0].id}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
        onScroll={(event) => { if (hereNow.current) offset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={64}
        contentContainerStyle={{ paddingTop: 12 + inset.top, paddingBottom: space.lg + inset.bottom }}
        ListHeaderComponent={header}
        ListEmptyComponent={entrySearch
          ? <Notice icon={SearchX} title={`لا منتج يطابق «${search}»`} body={matches.length ? "لكن التصنيفات أعلاه تطابقها." : "جرّبي كلمة أخرى، أو اسماً أقصر."}
            secondary={{ title: "مسح البحث", onPress: () => setQuery("") }} />
          : search
          ? <Notice icon={SearchX} title={`لا نتائج لـ«${search}» في ${section.title}`} body="جرّبي كلمة أخرى، أو ابحثي في كل المنتجات."
            primary={{ title: "ابحثي في كل المنتجات", onPress: () => openAll({ category: "", query: search }) }} secondary={{ title: "مسح البحث", onPress: () => setQuery("") }} />
          : <Notice icon={Leaf} title="لا منتجات في هذا التصنيف بعد" body="اختاري تصنيفاً آخر، أو اعرضي كل المنتجات."
            primary={{ title: "عرض كل المنتجات", onPress: () => setCategory("") }} />}
        renderItem={({ item: cells }) => (
          <GridRow appear={appear} style={[styles.gridRow, { paddingHorizontal: layout.gutter - 5 }]}>
            {cells.map((product) => <View key={product.id} style={styles.cell}>{shopCard(product, "grid")}</View>)}
            {Array.from({ length: layout.columns - cells.length }, (_, index) => <View key={index} style={styles.cell} />)}
          </GridRow>
        )} />
    </View>
  );
});

/** The banner's picture: a pack (or a collection's cover) on a small paper frame, tilted a little, its print never mirrored. */
function BannerArt({ uri, label }: { uri?: string; label: string }) {
  const styles = useStyles();
  const color = usePalette();
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return <View style={styles.bannerArt}><View style={[styles.bannerPaper, styles.bannerEmpty]}><Leaf size={40} color={color.brand} aria-hidden /></View></View>;
  return (
    <View style={styles.bannerArt}>
      <View style={styles.bannerPaper}>
        <Image source={uri} recyclingKey={uri} cachePolicy="memory-disk" contentFit="contain" accessibilityLabel={label}
          onError={() => setFailed(true)} style={StyleSheet.absoluteFill} />
      </View>
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  center: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  pressed: { opacity: 0.8 },
  band: { paddingTop: 8, paddingBottom: 14, overflow: "hidden" },
  bandGlow: { position: "absolute", width: 220, height: 220, borderRadius: 110, top: -120, left: -60, backgroundColor: "rgba(255,255,255,0.07)" },
  bandRow: { ...rtlRow, minHeight: 56, paddingHorizontal: space.sm },
  bandSide: { width: 64, alignItems: "flex-end", justifyContent: "center" },
  bandEnd: { alignItems: "flex-start" },
  bandTitle: { ...rtlRow, flex: 1, justifyContent: "center", gap: space.sm, minWidth: 0 },
  wordmark: { fontFamily: font.wordmark, fontSize: 20, lineHeight: 28, letterSpacing: 0.2, writingDirection: "ltr" },
  pillWrap: { marginTop: 4 },
  pill: { ...rtlRow, minHeight: 48, borderRadius: radius.pill, backgroundColor: color.surface, paddingRight: space.lg, paddingLeft: 6, gap: 2,
    borderWidth: 2, borderColor: "transparent" },
  // Gold, the band's accent (as the cart's count on it): a brand-green edge vanished into the band's own green.
  pillFocused: { borderColor: color.gold },
  // 16 on the web: Safari on iPhone zooms the page into a smaller field on focus and leaves it zoomed.
  pillInput: { flex: 1, minWidth: 0, minHeight: touch, fontSize: inputFontSize(15), fontFamily: font.regular, color: color.ink, textAlign: "right", writingDirection: "rtl", outlineWidth: 0, outlineStyle: "solid" },
  pillIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: color.brand, alignItems: "center", justifyContent: "center" },
  circles: { marginTop: 6 },
  rail: { marginBottom: space.sm },
  railStrip: { gap: 10, paddingBottom: 4, paddingTop: 2 },
  railMark: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  railMarkBrand: { backgroundColor: color.brandSoft },
  railMarkGold: { backgroundColor: color.goldSoft },
  railWindow: { flexShrink: 1 },
  // The row is 36 high; «عرض الكل» keeps a 48dp target through its hit slop.
  section: { ...rtlRow, justifyContent: "space-between", gap: space.sm, marginTop: 2, minHeight: 36 },
  sectionTitle: { ...rtlRow, flex: 1, minWidth: 0, gap: space.sm },
  sectionName: { flexShrink: 1 },
  seeAll: { ...rtlRow, minHeight: 36, gap: 4, paddingHorizontal: space.xs },
  gridRow: { ...rtlRow, alignItems: "stretch" },
  cell: { flex: 1, minWidth: 0, paddingHorizontal: 5, paddingBottom: 10 },
  chips: { ...rtlRow, flexWrap: "wrap", gap: space.sm, paddingBottom: space.sm },
  chip: { ...rtlRow, minHeight: 44, maxWidth: "100%", gap: space.xs, paddingRight: 6, paddingLeft: space.md, borderRadius: radius.pill,
    backgroundColor: color.brandSoft },
  chipArt: { width: 30, height: 30, borderRadius: 15, overflow: "hidden", backgroundColor: color.surface, alignItems: "center", justifyContent: "center" },
  chipName: { flexShrink: 1, color: color.brand },
  notice: { alignItems: "center", gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.lg },
  noticeIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  bannerArt: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.sm },
  bannerPaper: { width: "84%", height: "84%", borderRadius: radius.md, backgroundColor: "#FFFFFF", overflow: "hidden", transform: [{ rotate: "-4deg" }], ...shadow.raised },
  bannerEmpty: { alignItems: "center", justifyContent: "center" },
  skeleton: { paddingTop: 12 },
  skeletonBody: { gap: space.md },
  skeletonCircles: { ...rtlRow, justifyContent: "space-between" },
  skeletonCircle: { alignItems: "center", gap: 6 },
  skeletonTitle: { width: "40%", alignSelf: "flex-end" },
  skeletonGrid: { ...rtlRow, alignItems: "stretch", gap: 10 },
  skeletonCard: { flex: 1, gap: 6, padding: 6, borderRadius: radius.md + 2, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
}));
