import { cardPass } from "../imageCache/idlePass";
import React, { useDeferredValue, useEffect, useEffectEvent, useImperativeHandle, useMemo, useRef, useState } from "react";
import { usePortalInset } from "../plus/portal/PortalHost";
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from "react-native";
import { columnWidth } from "../../design/webColumn";
import { productRowKey, renderProductRow } from "../cataloguePages";
import { useProductRows } from "../storefront/useProductRows";
import { FlashList, type FlashListRef, type ViewToken } from "@shopify/flash-list";
import { createPaneOffset } from "../web/paneOffset";
import { Grid2X2, List, Search, SlidersHorizontal, Sparkles } from "lucide-react-native";
import { Button, Chip, Empty, Field, Txt } from "../../design/kit";
import { inputFontSize, SkeletonBlock } from "@naturecare/ui";
import { RegionProblem, ResultsTemplate } from "../storefront/LoadingTemplates";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { collectionProducts, type Catalog, type Item, type Product } from "../model";
import { Categories, ProductTile, type PricingTile } from "../storefront/cards";
import { arrivalsOnly, catalogueResults, defaultDisplay, defaultFilters, filterCount, priceBound, sorts, sortsFor, type CatalogueDisplay, type CatalogueFilters, type Sort } from "../storefront/catalogue";
import { IconButton, SearchClear, Sheet, rtlRow } from "../storefront/controls";
import type { PriceDisplay } from "../storefront/pricing";
import { BrandIcon, catalogueSight, createListPlace, productTiming, useIconStyle, useVisit } from "../../design/icons";
import { useOfferTime } from "../storefront/useHomeRails";
import { familyOptions, inCartIds } from "../storefront/options";
import { offerOrder } from "../storefront/offers";
import { ProvinceFilterChip, ProvinceFilterSheet, ProvinceScope } from "../storefront/AvailabilityParts";
import { emptyFilterText, inProvince, type ProvinceAvailability } from "../storefront/availability";
import { availabilityService, useAvailabilityCatalogue } from "../storefront/availabilityService";
import { client } from "../api";
import { needRequest, needResults, type Need } from "../storefront/needs";
import { formatMoney } from "../../design/format";

/** Both price bounds readable and «إلى» below «من». A bound that cannot be read is explained when she applies (priceBound). */
function boundsInverted(minimum: string, maximum: string) {
  try {
    const low = priceBound(minimum), high = priceBound(maximum);
    return low != null && high != null && low > high;
  } catch {
    return false;
  }
}

function Filters({ filters, display, options, close, apply, countResults, inline, hidePrices }: {
  inline?: boolean;
  hidePrices?: boolean;
  countResults: (filters: CatalogueFilters, display: CatalogueDisplay) => number;
  filters: CatalogueFilters;
  display: CatalogueDisplay;
  /** The sorts this catalogue can use (sortsFor: «الأحدث» and «الأكثر طلباً» only when it holds them). */
  options: { key: Sort; label: string }[];
  close: () => void;
  apply: (filters: CatalogueFilters, display: CatalogueDisplay) => void;
}) {
  const styles = useStyles();
  const [draft, setDraft] = useState(display);
  const [onlyFavorites, setOnlyFavorites] = useState(filters.onlyFavorites);
  const [minimum, setMinimum] = useState(filters.minimum?.toString() ?? "");
  const [maximum, setMaximum] = useState(filters.maximum?.toString() ?? "");
  const [error, setError] = useState("");
  // «إلى» below «من» is said under «إلى» while she types, and «عرض النتائج» waits until it is fixed (before, the count
  // only vanished from the button and the reason came after the tap).
  const inverted = boundsInverted(minimum, maximum);
  let count: number | null = null;
  try { const low = priceBound(minimum), high = priceBound(maximum);
    if (!inverted) count = countResults({ onlyFavorites, minimum: low, maximum: high }, draft);
  } catch { /* Invalid drafts are explained when applying. */ }
  function submit() {
    try {
      const low = priceBound(minimum), high = priceBound(maximum);
      if (low != null && high != null && low > high) throw Error("الحد الأدنى أكبر من الحد الأعلى.");
      apply({ onlyFavorites, minimum: low, maximum: high }, draft);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const footer = <Button title={count == null ? "عرض النتائج" : `عرض النتائج (${count})`} disabled={inverted} onPress={submit} />;
  const content = (
    <>
      <Txt kind="heading">ترتيب العرض</Txt>
      <View style={styles.options}>
        {options.filter(({ key }) => !hidePrices || (key !== "high" && key !== "low")).map(({ key, label }) => <Chip key={key} title={label} active={draft.sort === key} onPress={() => setDraft({ ...draft, sort: key })} />)}
      </View>
      <Txt kind="heading">عرض المنتجات</Txt>
      <View style={styles.options}>
        <Chip title="شبكة" active={draft.view === "grid"} onPress={() => setDraft({ ...draft, view: "grid" })} />
        <Chip title="قائمة" active={draft.view === "list"} onPress={() => setDraft({ ...draft, view: "list" })} />
        <Chip title="المفضلة فقط" active={onlyFavorites} onPress={() => setOnlyFavorites(!onlyFavorites)} />
      </View>
      {!hidePrices && <><Txt kind="heading">{inline ? "نطاق سعر المسوّقة (ل.س)" : "نطاق سعر القطعة (ل.س)"}</Txt>
      <View style={styles.bounds}>
        <View style={styles.flex}><Field label="من" value={minimum} onChangeText={(text) => { setMinimum(text); setError(""); }} keyboardType="decimal-pad" ltr /></View>
        <View style={styles.flex}><Field label="إلى" value={maximum} onChangeText={(text) => { setMaximum(text); setError(""); }} keyboardType="decimal-pad" ltr error={inverted ? "أقل من الحد الأدنى. صحّحي أحد الحدّين." : undefined} /></View>
      </View></>}
      {!!error && <Txt tone="danger" accessibilityRole="alert">{error}</Txt>}
      <Button title="إعادة الضبط" variant="ghost" onPress={() => apply(defaultFilters, defaultDisplay)} />
    </>
  );
  // The team pricing gallery is already inside a modal. Keep its filters
  // on this screen so the Android back key always has a single owner.
  if (inline) return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md }}>
    <Txt kind="title" accessibilityRole="header">تصفية وترتيب المنتجات</Txt>
    {content}{footer}
    <Button title="إلغاء" variant="ghost" onPress={close} />
  </ScrollView>;
  return <Sheet title="تصفية وترتيب المنتجات" onClose={close} footer={footer}>{content}</Sheet>;
}

export function CatalogScreen({ catalog, cart, favorites, toggleFavorite, open, quickAdd, category, setCategory, openCategories, display, setDisplay, hideAmounts, profits, priceDisplay, onRetry, loading = false, problem, here = true, offersOnly = false, initialCollection = "", initialQuery = "", initialFavorites = false, initialSort, pricing, actions, closeFilters }: {
  pricing?: (product: Product) => PricingTile;
  actions?: React.ReactNode;
  closeFilters?: React.RefObject<(() => void) | null>;
  loading?: boolean;
  /** Why the products could not load (the staged load): said in the results' place, with `onRetry`. */
  problem?: string;
  /** Where the catalogue's entry sent her («عرض الكل», the banner, the search, the options): read once, when it opens. */
  initialCollection?: string;
  initialQuery?: string;
  initialFavorites?: boolean;
  /** A rail's «عرض الكل» («الأحدث», «الأكثر طلباً»): the list opens in that sort for this visit, her saved sort untouched. */
  initialSort?: Sort;
  /** The limited-offers list keeps its scope when the visitor searches, sorts or clears filters. */
  offersOnly?: boolean;
  /** The catalogue is on screen, not under a sheet or another screen (its icons enter and answer only then). */
  here?: boolean;
  catalog: Catalog;
  cart: Item[];
  favorites: string[];
  toggleFavorite: (id: string) => void;
  open: (p: Product) => void;
  quickAdd: (p: Product) => void;
  category: string;
  setCategory: (id: string) => void;
  openCategories?: () => void;
  display: CatalogueDisplay;
  setDisplay: (value: CatalogueDisplay) => void;
  hideAmounts: boolean;
  priceDisplay: PriceDisplay;
  profits: Record<string, number>;
  onRetry: () => void;
}) {
  // Room for the floating NatureCare Plus mark at rest, so it never covers the first or last row (plus/portal).
  const inset = usePortalInset();
  const color = usePalette();
  const styles = useStyles();
  const { width: windowWidth, height, fontScale } = useWindowDimensions();
  // In a wide browser window the screen reads in the centred column (design/webColumn): size from that, not the window.
  const width = columnWidth(windowWidth, Platform.OS);
  const scrollToolbar = width > height && width >= 500 && height < 470;
  const [query, setText] = useState(initialQuery);
  const [need, setNeed] = useState<Need | null>(null);
  const [notice, setNotice] = useState("");
  const [thinking, setThinking] = useState(false);
  const sequence = useRef(0);
  function setQuery(value: string) {
    sequence.current++; setThinking(false); setNeed(null); setNotice(""); setText(value);
  }
  const [collection, setCollection] = useState(initialCollection);
  const search = useDeferredValue(query);
  const [filters, setFilters] = useState(() => (initialFavorites ? { ...defaultFilters, onlyFavorites: true } : defaultFilters));
  const [choosing, setChoosing] = useState(false);
  useImperativeHandle(choosing ? closeFilters : undefined, () => () => setChoosing(false), []);
  // «المتوفر في محافظة…» (product availability, server 20261213100000): only what can be ordered there now, no figures.
  const availability = useAvailabilityCatalogue();
  const [provinceFilter, setProvinceFilter] = useState<ProvinceAvailability | null>(null);
  const [pickingProvince, setPickingProvince] = useState(false);
  // The rail's sort holds until she applies her own in the sheet; her saved display preference is never changed by it.
  const [visitSort, setVisitSort] = useState(offersOnly ? "offers" : initialSort);
  const shown: CatalogueDisplay = visitSort ? { ...display, sort: visitSort } : display;
  const listRef = useRef<FlashListRef<Product[]>>(null);
  const columns = display.view === "list" || width < 340 || fontScale > 1.25 ? 1 : width >= 900 ? 4 : width >= 650 ? 3 : 2;
  const favoriteIds = useMemo(() => new Set(favorites), [favorites]);
  const inCart = useMemo(() => inCartIds(cart, catalog), [cart, catalog]);
  const offerTime = useOfferTime();
  const scoped = useMemo(() => offersOnly
    ? { ...catalog, products: catalog.products.filter((product) => offerOrder(product, offerTime) !== undefined) }
    : initialSort === "new" ? arrivalsOnly(catalog) : catalog, [catalog, initialSort, offerTime, offersOnly]);
  const current = scoped.collections?.find((item) => item.id === collection);
  const source = useMemo(() => current ? { ...scoped, products: collectionProducts(scoped, current.id) } : scoped, [current, scoped]);
  async function byNeed() {
    const ticket=++sequence.current;
    setThinking(true); setNotice(""); setNeed(null);
    const parsed=needRequest(query,catalog);
    try {
      const area=parsed.province;
      if (parsed.locationRequired && !area && !provinceFilter) {
        setPickingProvince(true); setNotice("اختاري المحافظة ثم أعيدي البحث حسب الحاجة."); return;
      }
      const result=area ? await availabilityService.province(area.id) : provinceFilter;
      if(ticket!==sequence.current)return;
      if(area && result?.province_id!==area.id)throw Error();
      const ai=await client.functions.invoke("catalogue-companion",{body:{mode:"need",query}}).catch(()=>null);
      if(ticket!==sequence.current)return;
      const next=needRequest(query,catalog,ai?.data?.choice);
      if(!next.topic && !next.profitable && !next.routine && next.budget==null && !area && !next.locationRequired && !next.cheap) {
        setNotice("لم تتضح الحاجة، جرّبي مثلاً روتين عناية بالبشرة بحدود ٣٠٠٠ ليرة.");return;
      }
      if(area && result)setProvinceFilter({...result,province_name:result.province_name||area.name});
      setNotice(ai?.data?.choice ? "" : "استخدمنا قواعد الكتالوج لأن التحليل الذكي غير متاح.");
      setNeed(next);
    } catch { if(ticket===sequence.current)setNotice("تعذّر تأكيد توافر المحافظة. أعيدي المحاولة."); }
    finally { if(ticket===sequence.current)setThinking(false); }
  }
  function changeProvince(next: ProvinceAvailability | null) {
    sequence.current++;setThinking(false);setNeed(null);setNotice("");setProvinceFilter(next);
  }
  const results = useMemo(() => (next: CatalogueFilters, sort: Sort) => {
    const found = catalogueResults(source, category, need ? "" : search, next, sort, favoriteIds, offerTime, pricing);
    if(need && !hideAmounts && !pricing)return needResults(found,need,source,offerTime,availability,provinceFilter);
    return provinceFilter ? found.filter((p) => inProvince(provinceFilter, p.id, familyOptions(p).map((o) => o.id))) : found;
  }, [source, category, search, favoriteIds, offerTime, provinceFilter, pricing, availability, need, hideAmounts]);
  const items = useMemo(() => results(filters,shown.sort),[results,filters,shown.sort]);
  const { rows, scope, more } = useProductRows(items, columns, JSON.stringify([search, category, collection, filters, shown.sort, provinceFilter?.province_id]));
  const active = filterCount(filters);
  const hasFilters = Boolean(query || active || category || current || provinceFilter);
  // The chip shows inside a category and a search (and stays while it filters, with its ✕).
  const showProvinceChip = !pricing && availability != null && Boolean(provinceFilter || category || search.trim());
  const categoryName = catalog.categories.find((place) => place.id === category)?.name;
  // A new answer starts from its top, once its rows are in the list.
  useEffect(() => { listRef.current?.scrollToOffset({ offset: 0, animated: false }); }, [scope]);
  // The web hides this tab with display:none while a product is open, and the browser forgets the list's offset: it is
  // kept here and put back when the tab shows again (web/paneOffset.ts). The phones keep their native scroll.
  const [paneOffset] = useState(() => (Platform.OS === "web" ? createPaneOffset() : null));
  // «متحرّك وتفاعلي»: the visit of the catalogue (entrances once per real visit), its focus and filter events, and
  // which products are on screen (list icons enter on first visibility only, never off screen).
  const animated = useIconStyle() === "animated";
  const visit = useVisit("products", here);
  const visitKey = visit ? `products:${visit}` : undefined;
  const [focusCount, setFocusCount] = useState(0);
  const [searchFocused, setSearchFocused] = useState(false);
  const [applied, setApplied] = useState(0);
  // Grid ↔ list keeps her place: the first product on screen stays the first one after the change of columns
  // (createListPlace); the same report tells the animated icons what is on screen.
  const [place] = useState(() => createListPlace(catalogueSight, columns, here));
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: ViewToken<Product[]>[] }) =>
    place.viewable(viewableItems.filter((token) => token.isViewable && token.item).map((token) => ({ index: token.index, ids: token.item.map((product) => product.id) }))));
  useEffect(() => { place.setHere(here); }, [here, place]);
  useEffect(() => { place.setColumns(columns); }, [columns, place]);
  useEffect(() => () => catalogueSight.clear(), []);
  // Where the rows are seen (below a fixed toolbar, the list's bottom), and a settled scroll: the placeholders that
  // have not entered measure themselves again (createSight). Only in the animated style.
  const root = useRef<React.ComponentRef<typeof View>>(null);
  const bar = useRef<React.ComponentRef<typeof View>>(null);
  const measureArea = () => root.current?.measureInWindow((_x, top, _width, height) => {
    if (scrollToolbar || !bar.current) { catalogueSight.setList(top, top + height); return; }
    bar.current.measureInWindow((_bx, barTop, _bw, barHeight) => catalogueSight.setList(barTop + barHeight, top + height));
  });
  // A switch to the animated style during a visit brings no layout event: measure the area the moment it turns on.
  const measureOnSwitch = useEffectEvent(() => measureArea());
  useEffect(() => { if (animated) measureOnSwitch(); }, [animated]);
  const [settle] = useState(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    return (then: () => void) => { clearTimeout(timer); timer = setTimeout(then, productTiming.scrollSettle); };
  });
  const reset = () => { setFilters(defaultFilters); setCategory(""); setQuery(""); setCollection(""); setProvinceFilter(null); };

  // While the products load, the search, the filters, the view and the sort keep their places and stay usable; only the
  // results wait, as cells of the chosen view (ResultsTemplate).
  const waiting = loading && !catalog.products.length;

  const toolbar = (
    <View ref={bar} onLayout={animated ? measureArea : undefined}>
      <View style={styles.searchArea}>
        {/* The box shows the focus (a 2-point brand edge, as in the orders search) instead of the browser's ring inside it. The
            second point is an inset ring, not a wider border, so the field never moves when it takes the focus. */}
        <View style={[styles.searchBox, searchFocused && styles.searchFocused]}>
          <BrandIcon name="search" classic={{ draw: () => <Search size={20} color={color.inkSoft} /> }} size={20} color={color.inkSoft}
            focus={focusCount} visit={visitKey} />
          <TextInput accessibilityLabel="بحث" placeholder={pricing ? "ابحثي عن منتج" : "اسم المنتج أو حاجتك وميزانيتك"} value={query} onChangeText={setQuery} returnKeyType="search"
            onFocus={() => { setSearchFocused(true); if (animated) setFocusCount((count) => count + 1); }} onBlur={() => setSearchFocused(false)}
            placeholderTextColor={color.inkFaint} style={styles.searchInput} maxLength={140} />
          <SearchClear query={query} clear={() => setQuery("")} />
        </View>
        <IconButton icon={SlidersHorizontal} label={active ? `الفلاتر والترتيب، ${active} مفعّلة` : "الفلاتر والترتيب"}
          selected={active > 0} onPress={() => setChoosing(true)}
          brand={{ name: "filters", size: 20, color: active > 0 ? color.brand : color.ink, halo: active > 0 ? color.brandSoft : color.surface, active, open: choosing, applied }} />
        <IconButton icon={display.view === "grid" ? List : Grid2X2} label={display.view === "grid" ? "عرض القائمة" : "عرض الشبكة"}
          onPress={() => setDisplay({ ...display, view: display.view === "grid" ? "list" : "grid" })}
          brand={{ name: "view", size: 20, color: color.ink, shows: display.view === "grid" ? "list" : "grid" }} />
      </View>
      {!pricing && !hideAmounts && query.trim().length>2 && <View style={{gap:4}}>
        <Button variant="ghost" title={thinking?"نراجع طلبك…":need?"العودة للبحث بالاسم":"بحث ذكي حسب الحاجة"} disabled={thinking}
          onPress={()=>need?setQuery(query):void byNeed()} />
        {!!notice && <Txt kind="caption" tone="warning" accessibilityLiveRegion="polite">{notice}</Txt>}
        {need && <Txt kind="caption" tone="brand" accessibilityLiveRegion="polite">
          {need.routine?"روتين مقترح · مجموع القطع "+formatMoney(items.reduce((sum,p)=>sum+p.price,0)):need.profitable?"الأعلى سقف ربح أولاً":need.cheap?"الأرخص أولاً":"حسب حاجتك"}
          {need.budget!=null?" · حتى "+formatMoney(need.budget):""} · بسعر الفريق قبل ربحك والتوصيل
        </Txt>}
      </View>}
      {/* One row: "all", the marketing collections (gold, with a mark), then the categories. */}
      <View>
        <Categories places={catalog.categories} selected={category} select={setCategory} lead={catalog.collections?.map((item) => {
          const chosen = current?.id === item.id;
          return (
            <Pressable key={item.id} accessibilityRole="button" accessibilityState={{ selected: chosen }} accessibilityLabel={`مجموعة ${item.name}`}
              onPress={() => setCollection(chosen ? "" : item.id)} style={({ pressed }) => [styles.collection, chosen && styles.collectionActive, pressed && styles.pressed]}>
              <BrandIcon name="sparkles" classic={{ draw: () => <Sparkles size={15} color={chosen ? color.onBrand : color.warning} /> }} size={15}
                color={chosen ? color.onBrand : color.warning} selected={chosen} />
              <Txt kind="small" tone={chosen ? "onBrand" : "ink"} style={styles.bold} numberOfLines={1}>{item.name}</Txt>
            </Pressable>
          );
        })} />
      </View>
      {!!current?.description && <Txt tone="soft" kind="small" style={styles.collectionDescription}>{current.description}</Txt>}
      <View style={styles.resultsBar}>
        {waiting ? <SkeletonBlock width={48} height={13} /> : <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">{items.length} منتج</Txt>}
        {!offersOnly && openCategories && <Pressable accessibilityRole="button" onPress={openCategories} style={({ pressed }) => [styles.sortInfo, pressed && styles.pressed]}><Txt kind="small" tone="brand">التصنيفات</Txt></Pressable>}
        {(active > 0 || shown.sort !== "default") && (
          <Pressable accessibilityRole="button" onPress={() => setChoosing(true)} style={({ pressed }) => [styles.sortInfo, pressed && styles.pressed]} testID="catalogue-sort">
            <Txt kind="caption" tone="brand" numberOfLines={1}>{active ? `${active} فلتر` : sorts.find((sort) => sort.key === shown.sort)?.label}</Txt>
          </Pressable>
        )}
        {hasFilters && <Pressable accessibilityRole="button" onPress={reset} style={({ pressed }) => [styles.sortInfo, pressed && styles.pressed]}><Txt kind="caption" tone="brand">مسح الفلاتر</Txt></Pressable>}
      </View>
      {showProvinceChip && <View style={styles.provinceRow}>
        <ProvinceFilterChip filter={provinceFilter} open={() => setPickingProvince(true)} clear={() => changeProvince(null)} />
      </View>}
    </View>
  );

  const filterPanel = choosing && <Filters inline={!!pricing} hidePrices={!!pricing && hideAmounts} filters={filters} display={shown} options={sortsFor(scoped, shown.sort, offerTime)} countResults={(next, preferences) => results(next,preferences.sort).length} close={() => setChoosing(false)}
        apply={(next, preferences) => {
          setFilters(next);
          if (offersOnly) {
            setVisitSort(preferences.sort);
            if (preferences.view !== display.view) setDisplay({ ...display, view: preferences.view });
          } else { setDisplay(preferences); setVisitSort(undefined); }
          setChoosing(false);
          setApplied((count) => count + 1);
        }} />;
  if (pricing && choosing) return filterPanel;
  return (
    <View ref={root} style={styles.flex} onLayout={animated ? measureArea : undefined}>
      {!scrollToolbar && toolbar}
      <ProvinceScope.Provider value={provinceFilter}>
      <FlashList ref={listRef} key={columns} data={rows} onEndReached={here ? more : undefined} onEndReachedThreshold={1} keyExtractor={productRowKey}
        initialScrollIndex={place.startRow(columns, rows.length)}
        viewabilityConfig={viewability} onViewableItemsChanged={onViewable} scrollEventThrottle={64} onScroll={(event) => {
          cardPass.scroll();
          paneOffset?.scrolled(event.nativeEvent.contentOffset.y);
          if (animated) settle(() => { measureArea(); catalogueSight.tick(); });
        }}
        onLayout={paneOffset ? (event) => paneOffset.laidOut(event.nativeEvent.layout.height, (offset) => listRef.current?.scrollToOffset({ offset, animated: false })) : undefined}
        keyboardShouldPersistTaps="handled" contentContainerStyle={{ ...styles.list, paddingTop: inset.top, paddingBottom: space.lg + inset.bottom }}
        ListHeaderComponent={actions ? <>{scrollToolbar && toolbar}{actions}</> : scrollToolbar ? toolbar : undefined}
        ListEmptyComponent={waiting ? <ResultsTemplate columns={columns} />
          : problem && !catalog.products.length ? <RegionProblem title="تعذّر تحميل المنتجات" message={problem} retry={onRetry} testID="catalog-problem" />
          : need ? <Empty title="لا نتائج مناسبة ضمن هذه الشروط" body="جرّبي ميزانية أو نطاقاً مختلفاً." action={{title:"مسح الفلاتر",onPress:reset}} />
          : provinceFilter ? <Empty title={emptyFilterText(provinceFilter.province_name, categoryName)} body="جرّبي محافظة أخرى، أو اعرضي كل المنتجات مع وسم توفّر كل منها."
            action={{ title: "عرض الكل", onPress: () => setProvinceFilter(null) }} />
          : offersOnly ? (!scoped.products.length ? <Empty title="لا توجد عروض سارية حالياً" action={{ title: "تحديث العروض", onPress: onRetry }} />
            : <Empty title="لا توجد عروض مطابقة" action={{ title: "مسح فلاتر البحث", onPress: reset }} />)
          : <Empty title={hasFilters ? "لا توجد منتجات مطابقة" : "الكتالوج فارغ حالياً"}
            action={hasFilters ? { title: "عرض كل المنتجات", onPress: reset } : { title: "تحديث الكتالوج", onPress: onRetry }} />
        }
        renderItem={({ item }) => renderProductRow(item, (row) => (
          <View style={styles.gridRow}>
            {row.map((item, column) => (
              <View key={column} style={styles.cell}>
                <ProductTile product={item} pricing={pricing?.(item)} compact={columns === 1} favorite={favoriteIds.has(item.id)} inCart={inCart.has(item.id)}
                  hideAmounts={hideAmounts} display={priceDisplay} remembered={profits[item.id]} open={open}
                  toggleFavorite={toggleFavorite} quickAdd={quickAdd} visit={visitKey} here={pricing ? true : here} />
              </View>
            ))}
            {Array.from({ length: columns - row.length }, (_, index) => <View key={index + row.length} style={styles.cell} />)}
          </View>
        ))} />
      </ProvinceScope.Provider>
      {pickingProvince && <ProvinceFilterSheet catalog={catalog} current={provinceFilter?.province_id} close={() => setPickingProvince(false)} apply={changeProvince} />}
      {filterPanel}
    </View>
  );
}

const viewability = { itemVisiblePercentThreshold: 40 } as const;

const useStyles = themedStyles((color) => StyleSheet.create({
  collection: { ...rtlRow, minHeight: touch, gap: 6, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: color.goldSoft },
  collectionActive: { backgroundColor: color.brand },
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.78 },
  collectionDescription: { paddingHorizontal: space.lg, marginTop: space.xs },
  flex: { flex: 1 },
  searchArea: { ...rtlRow, gap: space.sm, paddingHorizontal: space.lg, marginTop: space.sm, marginBottom: space.sm },
  searchBox: { ...rtlRow, flex: 1, minHeight: touch + 2, borderRadius: radius.md, borderColor: color.fieldLine, borderWidth: 1, backgroundColor: color.surface, paddingRight: space.md, gap: space.sm },
  // Focus: the edge thickens inward (padding gives back the extra point), so nothing in the row moves.
  searchFocused: { borderColor: color.brand, boxShadow: `inset 0 0 0 1px ${color.brand}` },
  // 16 on the web: Safari on iPhone zooms the page into a smaller field on focus and leaves it zoomed.
  searchInput: { minWidth: 0, minHeight: touch, flex: 1, fontSize: inputFontSize(15), fontFamily: font.regular, color: color.ink, textAlign: "right", writingDirection: "rtl",
    paddingHorizontal: space.xs, outlineWidth: 0, outlineStyle: "solid" },
  resultsBar: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xs, minHeight: 32 },
  sortInfo: { minHeight: touch, justifyContent: "center", flexShrink: 1 },
  list: { paddingHorizontal: space.md, paddingBottom: space.lg },
  gridRow: { ...rtlRow, alignItems: "stretch" },
  cell: { flex: 1, minWidth: 0, padding: space.xs },
  options: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  bounds: { ...rtlRow, alignItems: "flex-start", gap: space.md },
  provinceRow: { ...rtlRow, paddingHorizontal: space.lg, paddingBottom: space.xs },
}));

export { fold } from "../storefront/catalogue";
