import { ImageWindow } from "@naturecare/ui/src/ImageWindow";
import { CollectionPull, platformRefresh } from "../collection/CollectionPull";
import { NeedControls, useCatalogueSearch } from "../collection/CatalogueSearch";
import { ProvinceFilterChip, ProvinceFilterSheet, ProvinceScope } from "../storefront/AvailabilityParts";
import { inStock } from "../collection/priceScale";
import { useAvailabilityCatalogue } from "../storefront/availabilityService";
import { needResults } from "../storefront/needs";
import { useCollection } from "../collection/CollectionContext";
import { useCollectionPalette } from "../collection/collectionPalette";
import { SellingModes, Shortcuts, Comparison } from "../collection/SellingModes";
import { CampaignBanner } from "../collection/CampaignBanner";
import { collectionLayout, catalogueDesktop } from "../collection/campaigns";
import { Filters } from "./Catalog";
import { catalogueResults, defaultFilters, filterCount, sortsFor, type CatalogueFilters, type Sort } from "../storefront/catalogue";
import { useHomeRails, useOfferTime } from "../storefront/useHomeRails";
import { cardPass } from "../imageCache/idlePass";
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
import { JasmineIcon } from "../../design/JasmineIcon";
import React, { memo, useCallback, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { WEB_COLUMN, columnWidth } from "../../design/webColumn";
import { productRowKey, renderProductRow } from "../cataloguePages";
import { useProductRows } from "../storefront/useProductRows";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";

import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";
import { ArrowLeft, Heart, Leaf, Search, SearchX, SlidersHorizontal, UsersRound, type LucideIcon } from "lucide-react-native";
import { SkeletonRegion, PromoBanner, inputFontSize } from "@naturecare/ui";
import { CategoryStrip } from "../storefront/CategoryStrip";
import { CategoryArt } from "../storefront/CategoryArt";
import { Button, Empty, Skeleton, Txt } from "../../design/kit";
import { font, radius, shadow, space } from "../../design/tokens";
import { themedStyles, usePalette, useJasmine } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { BrandIcon, useIconStyle } from "../../design/icons";
import { LiveBrandMark } from "../BrandLogo";
import { productsCount, resultsCount } from "../invest/labels";
import type { Catalog, Item, Product } from "../model";
import { usePortalInset } from "../plus/portal/PortalHost";
import { ProductTile, type PricingTile, type ViewNode } from "../storefront/cards";
import { SearchClear, rtlRow } from "../storefront/controls";
import type { PriceDisplay } from "../storefront/pricing";
import { HomeDeals } from "../storefront/HomeDeals";
import { HomeRailRow, type Wave } from "../storefront/HomeRailRow";
import { categoryRow, homeBanner, railCollection, homeLayout, homeProducts, matchCategories, railCardWidth, searchScope, sectionTitle,
  type HomeBanner, type HomeRail } from "../storefront/productsHome";

// A wide browser window: the band stays full width, its row and search read in the centred column like the screen.
const webColumn = Platform.OS === "web" ? ({ width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" } as const) : null;

/** What «عرض الكل» (and the search's «في كل المنتجات») opens: the full list with its filters and sort. A rail's «عرض الكل»
 *  names its sort («الأحدث», «الأكثر طلباً»), kept for that visit of the list only. */
export type HomeScope = { category: string; collection?: string; query?: string; sort?: Sort; offersOnly?: boolean };

/** How long the grid's new products take to settle after a category is chosen (160–220ms in the brief). */
export const gridSettleMs = 200;
/** The kit's arrival curve (motion.ts `ease.out`) in Reanimated's form, for the grid's settle. */
const settleCurve = Easing.bezier(0.16, 1, 0.3, 1);

/** The brand bar of the catalogue's entry with its product search inside it, right under the logo row (owner, 6 December
 *  2026: the search takes the reference's «Deliver to» place, closer to the bar). The bar's own colour also fills the
 *  status bar above it (Shell reports it). */
// The band's brand mark reveals itself on the first visit of the session only; later visits and every Back to the tab
// show it in place (the band mounts on each visit: Shell's homeShown).
let bandRevealed = false;

export function ProductsBand({ options, cart, query, setQuery, placeholder, gutter, inputRef, heading, hideSearch, team, plus, filters, favorites }: {
  favorites?:()=>void;
  team?: () => void;
  plus?: () => void;
  filters?: () => void;
  heading?: React.ReactNode;
  hideSearch?: boolean;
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
  const color = useCollectionPalette();
  const {width,height}=useWindowDimensions();
  const short=height<=660 && width<500;
  const wide=width>=640 && !!filters;
  const edge=filters?Math.max(13,Math.min(29,Math.round(width*.038))):gutter;
  const styles = useStyles();
  const animated = useIconStyle() === "animated";
  const [reveal] = useState(() => !bandRevealed);
  useEffect(() => { bandRevealed = true; }, []);
  const [focusCount, setFocusCount] = useState(0);
  // The pill shows its own focus (a gold edge) instead of the field's outline inside it.
  const [focused, setFocused] = useState(false);
  const jasmine = useJasmine();
  const mark = (heading ?? <View style={styles.bandTitle} accessible accessibilityRole="header" accessibilityLabel="منتجات NatureCare">
            <LiveBrandMark fallback={require("../../../assets/collection/sprout.webp")} size={width<360?19:23} animated={reveal} />
            <Txt kind="heading" tone="onHero" numberOfLines={1} maxFontSizeMultiplier={1.15} style={[styles.wordmark,{fontSize:width<360?18:22,color:color.onHero}]}>NatureCare</Txt>
          </View>);
  const plusLink = (!!plus && <Pressable testID="products-plus" accessibilityRole="button" accessibilityLabel="NatureCare Plus" onPress={plus} style={({pressed})=>[styles.plus,pressed && styles.pressed]}>
              {jasmine ? <View pointerEvents="none" style={{alignItems:"center",justifyContent:"center",height:43}}>
                <JasmineIcon name="arc" size={width<360?26:29} style={{height:11}} />
                <JasmineIcon name="petal" size={width<360?27:31} />
              </View> : <Txt numberOfLines={1} maxFontSizeMultiplier={1.1} style={{fontFamily:font.wordmark,fontSize:width<360?13:16,color:color.heroAccent}}>Plus</Txt>}
            </Pressable>);
  const teamLink = (!!team && <Pressable testID="products-team" accessibilityRole="button" accessibilityLabel="فريقي" onPress={team} style={({pressed})=>[styles.plus,pressed&&styles.pressed]}>
              {jasmine ? <JasmineIcon name="team" size={width<360?30:35} /> : <UsersRound size={22} color={color.onHero} aria-hidden />}
            </Pressable>);
  const search = (!hideSearch && <View style={[webColumn, { paddingHorizontal: edge },wide&&{flex:1,maxWidth:620,paddingHorizontal:0}]}>
          <Pressable accessible={false} onPress={() => inputRef.current?.focus()} style={[styles.pill, {height:short?41:45}, focused && styles.pillFocused]}>
            <View style={styles.pillIcon} accessible={false} importantForAccessibility="no-hide-descendants">
              <BrandIcon name="search" focus={focusCount} classic={{ draw: () => <Search size={20} color={color.brand} /> }} size={20} color={color.brand} />
            </View>
            <TextInput ref={inputRef} testID="products-search" accessibilityLabel={placeholder} placeholder={placeholder} value={query} onChangeText={setQuery}
              returnKeyType="search" placeholderTextColor={color.inkFaint} maxLength={140} style={[styles.pillInput,Platform.OS==="web" && !focused && !query && {fontSize:14}]}
              onFocus={() => { setFocused(true); if (animated) setFocusCount((count) => count + 1); }} onBlur={() => setFocused(false)} />
            <SearchClear query={query} clear={() => setQuery("")} />
            {filters && <Pressable accessibilityRole="button" accessibilityLabel="ترتيب وتصفية المنتجات" testID="products-filters" onPress={filters}
              style={({pressed})=>[styles.filters,{width:width<360?51:52},pressed&&styles.pressed]}>{jasmine ? <JasmineIcon name="sliders" size={24} /> : <SlidersHorizontal size={20} color={color.ink} aria-hidden />}</Pressable>}
          </Pressable>
        </View>);
  if(wide) return <View testID="products-band" style={{backgroundColor:color.heroFrom,alignItems:"center"}}>
    <View style={[rtlRow,{width:"100%",maxWidth:1370,paddingHorizontal:width<990?16:40,minHeight:71,gap:width<990?10:24,justifyContent:"space-between"}]}>
      <View style={[rtlRow,{width:width<990?214:235,gap:width<990?0:4}]}>{options}{mark}{plusLink}</View>
      {search}
      <View style={[rtlRow,{gap:width<990?0:6,minWidth:width<990?0:154,justifyContent:"flex-end"}]}>{teamLink}
        {favorites&&width>=820&&<Pressable onPress={favorites} accessibilityRole="button" accessibilityLabel="المفضّلة"
          style={({pressed})=>[styles.plus,{minWidth:44},pressed&&styles.pressed]}>{jasmine ? <JasmineIcon name="heart" size={25} /> : <Heart size={21} color={color.onHero}/>}</Pressable>}
        {cart}
      </View>
    </View>
  </View>;
  return (
    <View testID="products-band">
      <View style={[styles.band, {backgroundColor:color.heroFrom,paddingBottom:short?7:10}]}>
        <View style={[styles.bandRow, webColumn, {height:short?44:53}]}>
          <View style={[styles.bandSide,{width:width<360?79:94}]}>{options}
            {plusLink}</View>
          {mark}
          <View style={[styles.bandSide, styles.bandEnd,{width:width<360?79:94}]}>
            {teamLink}{cart}</View>
        </View>
        {search}
      </View>
    </View>
  );
}

/** The grid's rows share one settle: after a category is chosen they start 6dp low and transparent and rise together. The
 *  rails take the same settle when they come back with the entry (a category cleared): one entrance for the whole swap. */
function GridRow({ appear, children, style }: { appear: SharedValue<number>; children: React.ReactNode; style?: object }) {
  const settle = useAnimatedStyle(() => ({ opacity: appear.get(), transform: [{ translateY: (1 - appear.get()) * 6 }] }));
  return <Animated.View style={[style, settle]}>{children}</Animated.View>;
}

const railAspect = 1.3;

/** A shop card's slot: the grid, or one of the rails. The same product can be in more than one at once. */
type Slot = "grid" | HomeRail["key"];
const slots: Slot[] = ["grid", "offers", "new", "popular", "own", "routine"];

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
    <SkeletonRegion label="جارٍ تحميل المنتجات" style={[styles.skeleton, { paddingHorizontal: gutter }]} testID="products-home-skeleton">
      <View style={styles.skeletonBody}>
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
    </SkeletonRegion>
  );
}

/** Memoized: Shell hands it stable callbacks, so it re-renders only when what it shows changes. */
export const ProductsHome = memo(function ProductsHome({ catalog, cart, favorites, profits, hideAmounts, priceDisplay, category, setCategory, query, setQuery, open, quickAdd,
  toggleFavorite, openAll, openBanner, frame, here, loading, failed, onRetry, addCombo, design, pricing, actions, ownRails, ownBlock, hero, allTitle, selling, filterOpen, closeFilter }: {
  selling?: boolean;
  filterOpen?: boolean;
  closeFilter?: () => void;
  pricing?: (product: Product) => PricingTile;
  actions?: React.ReactNode;
  /** The customer showcase: her own rails (picks, collections) before the automatic ones; their «عرض الكل» opens each. */
  ownRails?: HomeRail[];
  /** The customer showcase draws a rail of its own kind (her routines) in that rail's place, in her order. */
  ownBlock?: (rail: HomeRail) => React.ReactNode;
  /** The customer showcase: her cover in the banner's place (the administration's banner is not hers to show). */
  hero?: React.ReactNode;
  /** The grid's name at the entry when it is not the catalogue's («كل منتجاتي»). */
  allTitle?: string;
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
  design?: (id: string) => void;
  addCombo?: (comboId: string) => void;
}) {
  // Room for the floating NatureCare Plus mark at rest, so the last row's button is never under it (plus/portal).
  const inset = usePortalInset();
  const color = usePalette();
  const styles = useStyles();
  const { width: windowWidth, height, fontScale } = useWindowDimensions();
  // In a wide browser window the screen reads in the centred column (design/webColumn): size from that, not the window.
  const desktop=!!selling && Platform.OS==="web" && windowWidth>=990;
  const width=desktop?catalogueDesktop(windowWidth).grid:selling?windowWidth:columnWidth(windowWidth, Platform.OS);
  const view = useCollection(), palette = useCollectionPalette(), now=useOfferTime();
  const [filters,setFilters]=useState<CatalogueFilters>(defaultFilters);
  const [sort,setSort]=useState<Sort>("default");
  const fast=!!(selling && view?.fast);
  const chosen=collectionLayout(width,height,fontScale,desktop);
  const layout = selling?chosen:homeLayout(width, height, fontScale);
  const availability = useAvailabilityCatalogue();
  const searchTools=useCatalogueSearch(query,catalog,!!selling && !hideAmounts);
  const {provinceFilter,changeProvince,pickingProvince,setPickingProvince,need}=searchTools;
  const filtered=!!selling && (!!filterCount(filters) || sort!=="default" || !!provinceFilter || !!need);

  const aspect = layout.columns === 1 ? 1.9 : 1.45;
  const search = useDeferredValue(query).trim();
  const entrySearch = !category && !!search;
  const banner = useMemo(() => homeBanner(catalog), [catalog]);
  const row = useMemo(() => categoryRow(catalog), [catalog]);
  const section = useMemo(() => sectionTitle(catalog, category), [catalog, category]);
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);
  const source = useMemo(()=> fast && !category && !search ? {...catalog,products:[...catalog.products].sort((a,b)=>(a.popular_rank??Infinity)-(b.popular_rank??Infinity))}:catalog,[fast,category,search,catalog]);
  const find = useCallback((next: CatalogueFilters, order:Sort, cat=category, province=provinceFilter)=>{
    const activeNeed = province === provinceFilter ? need : null;
    const found=catalogueResults(source,cat,activeNeed?"":search,next,order,favoriteIds,now,undefined,profits);
    const selected = inStock(found, next.immediate, province, availability);
    return activeNeed ? needResults(selected,activeNeed,source,now,availability,province,profits) : selected;
  }, [source,category,search,favoriteIds,now,profits,need,availability,provinceFilter]);
  const items = useMemo(() => filtered || fast ? find(filters,sort) : homeProducts(catalog, category, search), [filtered,fast,find,filters,sort,catalog,category,search]);
  const matches = useMemo(() => (entrySearch ? matchCategories(catalog, search) : []), [catalog, search, entrySearch]);
  // Each category's count and picture, for the search's results (the same rule as the circles).
  const places = useMemo(() => new Map(row.items.map((item) => [item.id, item])), [row]);
  const columns = fast ? (desktop && width >= 820 && fontScale <= 1.15 ? 2 : 1) : layout.columns;
  const { rows, scope: answer, more } = useProductRows(items, columns, JSON.stringify([search, category, fast, filters, sort, provinceFilter?.province_id, need]));
  const inCart = useMemo(() => inCartIds(cart, catalog), [cart, catalog]);
  const automatic = useHomeRails(catalog);
  const rails = useMemo(() => (ownRails?.length ? [...ownRails, ...automatic] : selling ? [...automatic].sort((a,b)=>Number(b.key==="popular")-Number(a.key==="popular")) : automatic), [ownRails, automatic,selling]);
  // The rails belong to the entry itself: a category or a search steps them aside, as it does the banner.
  const railsShown = !fast && !filtered && !category && !search && rails.length > 0;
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
    if (motionOff) { appear.set(1); return; }
    appear.set(0);
    appear.set(withTiming(1, { duration: gridSettleMs, easing: settleCurve, reduceMotion: ReduceMotion.System }));
  }, [category, fast, motionOff, appear]);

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

  // A short viewport has already scrolled past part of the banner to reveal the circles.
  // Keep that header in place when tapping a circle. Search and external filters start at the top.
  const stripChoice = useRef<{ id: string; y: number } | null>(null);
  const chooseCircle = useCallback((id: string) => {
    const current = listRef.current?.getAbsoluteLastScrollOffset() ?? offset.current;
    stripChoice.current = { id, y: Math.max(0, current) };
    setCategory(id);
  }, [setCategory]);
  const placeAnswer = useEffectEvent(() => {
    const choice = stripChoice.current;
    stripChoice.current = null;
    const y = choice?.id === category && !selling ? choice.y : 0;
    offset.current = y;
    listRef.current?.scrollToOffset({ offset: y, animated: false });
  });
  // `answer` changes with the rows, once they are in the list (useProductRows).
  useEffect(() => { placeAnswer(); }, [answer]);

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
  const sectionName = entrySearch ? "نتائج البحث" : fast && !category ? "المنتجات" : !category && allTitle ? allTitle : section.title;
  const pad = { paddingHorizontal: layout.gutter };
  const railWidth = selling ? (width-2*layout.gutter-(layout.columns-1)*13)/layout.columns : railCardWidth(width, layout.columns, layout.gutter);
  /** A shop card in the grid or in a rail (a rail's card is narrower, with a taller picture, and leaves out its rail's tag). */
  const shopCard = (product: Product, slot: Slot) => (
    <ProductTile variant="shop" pricing={pricing?.(product)} aspect={slot === "grid" ? aspect : railAspect} product={product} compact={fast} favorite={favoriteIds.has(product.id)}
      inCart={inCart.has(product.id)} hideAmounts={hideAmounts} display={filtered && filters.priceBase?filters.priceBase:priceDisplay} remembered={profits[product.id]} open={open}
      toggleFavorite={toggleFavorite} quickAdd={adds[slot]} here={pricing ? true : here} frame={frames[slot]} omitTag={slot === "new" || slot === "popular" ? slot : undefined} />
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
          <View style={styles.chipArt}><CategoryArt image={places.get(place.id)?.image} name={place.name} /></View>
          <Txt kind="small" numberOfLines={1} style={[styles.bold, styles.chipName]}>{place.name}</Txt>
          <ArrowLeft size={15} color={color.brand} aria-hidden />
        </Pressable>
      ))}
    </View>
  ) : null;

  const header = (
    <View>
      {selling && !hideAmounts && query.trim().length>2 &&
        <View style={pad}><NeedControls state={searchTools} items={items} profits={profits} offerTime={now}/></View>}
      {selling && !!availability && (!!provinceFilter || !!category || !!search) && <View style={[pad,rtlRow]}>
        <ProvinceFilterChip filter={provinceFilter} open={()=>setPickingProvince(true)} clear={()=>changeProvince(null)} />
      </View>}
      {!need && found}
      {!!hero && !search && hero}
      {selling && !search && <View style={pad}><SellingModes>{actions}</SellingModes></View>}
      {selling && !category && !search && !fast && !filtered && <View style={pad}><CampaignBanner catalog={catalog} height={layout.banner} open={openBanner} /></View>}
      {!selling && !hero && !!banner && !search && (
        <View style={pad}>
          <PromoBanner testID="products-banner" height={layout.banner} eyebrow={banner.eyebrow} title={banner.title} body={banner.body} action={banner.action}
            onPress={() => openBanner(banner)} art={<BannerArt uri={banner.image} label={banner.title} />} />
        </View>
      )}
      {!selling && actions}
      {!entrySearch && <CategoryStrip selling={selling} items={row.items} selected={category} choose={chooseCircle} size={layout.circle}
        width={width} gutter={Math.max(0,layout.gutter - 4)} here={here} />}
      {fast && !category && !search && !filtered && <View style={pad}><Shortcuts /></View>}
      {filtered && <Button variant="ghost" title="مسح الفلاتر" onPress={()=>{setFilters(defaultFilters);setSort("default");changeProvince(null);}}/>}
      {/* Today's 24-hour offer and the bundles (8 December 2026), above the rails; out of the way of a search. */}

      {railsShown && (
        <GridRow appear={appear}>
          {rails.map((rail, order) => rail.key === "routine" ? <React.Fragment key={rail.id}>{ownBlock?.(rail)}</React.Fragment> : (
            <React.Fragment key={rail.id ?? rail.key}>
            {/* A collection with a cover: its name is on the cover, as on the customer's page. */}
            {!!rail.cover && ownBlock?.(rail)}
            <HomeRailRow selling={selling} rail={rail.cover ? { ...rail, title: "منتجات المجموعة" } : rail} order={order} wave={wave} reduced={motionOff} cardWidth={railWidth} gutter={layout.gutter}
              showWindow={layout.columns > 1} seeAll={(chosen) => openAll(chosen.key === "own" ? { category: "", collection: railCollection(chosen.id ?? "") }
                : { category: "", sort: chosen.sort, offersOnly: chosen.key === "offers" })} card={shopCard} />
            </React.Fragment>
          ))}
        </GridRow>
      )}
      {!pricing && !search && !category && !fast && !filtered && <HomeDeals catalog={catalog} cart={cart} gutter={layout.gutter} open={open} addCombo={addCombo} design={design} refresh={onRetry} />}
      <View style={[styles.section, pad,selling&&{minHeight:chosen.short ? 40 : desktop ? 54 : 46,marginTop:fast && !filtered && !category && !search ? (chosen.short ? 1 : desktop ? 4 : width>=640 ? 3 : width<375 || width>=420 ? 5 : 6) : 2}]}>
        <View style={styles.sectionTitle}>
          <Txt kind="heading" accessibilityRole="header" numberOfLines={1} style={[styles.bold, styles.sectionName,selling&&{fontSize:chosen.short?18:desktop?22:20,color:palette.ink}]} testID="section-title"
            accessibilityLabel={layout.columns > 1 ? undefined : `${sectionName}، ${countLabel}`}>{sectionName}</Txt>
          {/* One column (a narrow window or large text): the title keeps the room; the count moves into its label. */}
          {layout.columns > 1 && <Txt kind="caption" tone="soft" numberOfLines={1} accessibilityLiveRegion="polite">{countLabel}</Txt>}
        </View>
        {selling && (fast || !railsShown) && <Comparison items={items} />}
        {!fast && <Pressable accessibilityRole="button" accessibilityLabel={`عرض الكل: ${sectionName}`} accessibilityHint="يفتح القائمة كاملة مع الفلاتر والترتيب"
          onPress={() => openAll(allScope)} testID="see-all" hitSlop={{ top: 6, bottom: 6 }} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
          <Txt kind="small" tone="brand" style={styles.bold}>عرض الكل</Txt>
          <BrandIcon name="arrow" classic={{ draw: () => <ArrowLeft size={16} color={color.brand} aria-hidden /> }} size={16} color={color.brand} />
        </Pressable>}
      </View>
    </View>
  );

  return (
    <View style={styles.flex} accessibilityLabel={scope.placeholder}>
      {filterOpen && closeFilter && <Filters filters={filters} display={{sort,view:fast?"list":"grid"}} options={sortsFor(catalog,sort,now)} hidePrices={hideAmounts}
        catalog={catalog} profits={profits} find={find} category={category} province={provinceFilter}
        changeScope={(cat, province) => {
          if (cat !== category) setCategory(cat);
          if (province !== provinceFilter) changeProvince(province);
        }} close={closeFilter} apply={(next,display)=>{
          setFilters(next);setSort(display.sort);view?.setFast(display.view==="list");closeFilter();
        }} />}
      {pickingProvince && <ProvinceFilterSheet catalog={catalog} current={provinceFilter?.province_id} close={()=>setPickingProvince(false)} apply={changeProvince} />}
      <ProvinceScope.Provider value={provinceFilter}>
      <CollectionPull enabled={!!selling && here && !filterOpen && !pickingProvince} atTop={()=>offset.current<=0} refresh={view?.refresh}>
      {(refreshing,refresh)=><ImageWindow>{imageScroll => <FlashList ref={listRef} key={layout.columns}
        refreshing={refreshing} onRefresh={selling && platformRefresh ? refresh : undefined} data={rows} onEndReached={here ? more : undefined} onEndReachedThreshold={1} keyExtractor={productRowKey}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
        onScroll={(event) => { imageScroll(); cardPass.scroll(); if (hereNow.current) offset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={64}
        contentContainerStyle={{ paddingTop: selling?0:12 + inset.top, paddingBottom: space.lg + inset.bottom }}
        ListHeaderComponent={header}
        ListEmptyComponent={need || filtered ? <Notice icon={SearchX} title="لا نتائج مناسبة ضمن هذه الشروط" body="جرّبي ميزانية أو نطاقاً مختلفاً، أو غيّري المحافظة."/> : entrySearch
          ? <Notice icon={SearchX} title={`لا منتج يطابق «${search}»`} body={matches.length ? "لكن التصنيفات أعلاه تطابقها." : "جرّبي كلمة أخرى، أو اسماً أقصر."}
            secondary={{ title: "مسح البحث", onPress: () => setQuery("") }} />
          : search
          ? <Notice icon={SearchX} title={`لا نتائج لـ«${search}» في ${section.title}`} body="جرّبي كلمة أخرى، أو ابحثي في كل المنتجات."
            primary={{ title: "ابحثي في كل المنتجات", onPress: () => openAll({ category: "", query: search }) }} secondary={{ title: "مسح البحث", onPress: () => setQuery("") }} />
          : <Notice icon={Leaf} title="لا منتجات في هذا التصنيف بعد" body="اختاري تصنيفاً آخر، أو اعرضي كل المنتجات."
            primary={{ title: "عرض كل المنتجات", onPress: () => setCategory("") }} />}
        renderItem={({ item }) => renderProductRow(item, (cells) => (
          <GridRow appear={appear} style={[styles.gridRow, desktop?{gap:fast?24:13}:{paddingHorizontal:Math.max(0,layout.gutter - (selling && !fast ? 6.5 : 6))}]}>
            {cells.map((product, column) => <View key={column} style={[styles.cell,selling && !fast && {paddingHorizontal:6.5},desktop&&{paddingHorizontal:0},fast&&{paddingBottom:chosen.short?7:12}]}>{shopCard(product, "grid")}</View>)}
            {Array.from({ length: columns - cells.length }, (_, index) => <View key={index + cells.length} style={[styles.cell,selling && !fast && {paddingHorizontal:6.5},desktop&&{paddingHorizontal:0},fast&&{paddingBottom:chosen.short?7:12}]} />)}
          </GridRow>
        ))} />}</ImageWindow>}
      </CollectionPull>
      </ProvinceScope.Provider>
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
  band: { overflow: "hidden" },
  bandRow: { ...rtlRow, paddingHorizontal: 5, justifyContent:"space-between" },
  bandSide: { ...rtlRow,justifyContent:"flex-start" },
  bandEnd: { justifyContent:"flex-end" },
  plus:{minHeight:42,minWidth:34,alignItems:"center",justifyContent:"center"},
  bandTitle: { ...rtlRow, flex: 1, justifyContent: "center", gap: 5, minWidth: 0 },
  wordmark: { fontFamily: font.wordmark, lineHeight: 28, writingDirection: "ltr" },
  pill: { ...rtlRow, borderRadius:15, backgroundColor: color.surface, paddingRight:4,paddingLeft:3, gap:2,borderWidth:2,borderColor:"transparent" },
  filters:{width:49,height:26,borderRightColor:color.line,borderRightWidth:1,alignItems:"center",justifyContent:"center"},
  pillFocused: { borderColor: color.gold },
  // 16 on the web: Safari on iPhone zooms the page into a smaller field on focus and leaves it zoomed.
  pillInput: { flex: 1, minWidth: 0, minHeight:36, fontSize: inputFontSize(14), fontFamily: font.regular, color: color.ink, textAlign: "right", writingDirection: "rtl", outlineWidth: 0, outlineStyle: "solid" },
  pillIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  // The row is 36 high; «عرض الكل» keeps a 48dp target through its hit slop.
  section: { ...rtlRow, justifyContent: "space-between", gap: space.sm, marginTop: 2, minHeight: 36 },
  sectionTitle: { ...rtlRow, flex: 1, minWidth: 0, gap: space.sm },
  sectionName: { flexShrink: 1 },
  seeAll: { ...rtlRow, minHeight: 36, gap: 4, paddingHorizontal: space.xs },
  gridRow: { ...rtlRow, alignItems: "stretch" },
  cell: { flex: 1, minWidth: 0, paddingHorizontal: 6, paddingBottom: 10 },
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
