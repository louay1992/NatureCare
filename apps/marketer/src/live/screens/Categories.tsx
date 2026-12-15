import { RtlRail } from "../storefront/RtlRail";
import React, { useMemo, useState } from "react";
import { usePortalInset } from "../plus/portal/PortalHost";
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { ArrowLeft, Grid2X2, Layers3, List, Rows3, Search, ShoppingBag } from "lucide-react-native";
import { Empty, Field, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { StateReveal } from "../../design/StateReveal";
import { themedStyles, usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import type { Catalog } from "../model";
import { coverOf } from "../parts";
import { RegionProblem } from "../storefront/LoadingTemplates";
import { SkeletonBlock, SkeletonRegion, snapItem } from "@naturecare/ui";
import { fold } from "../storefront/catalogue";
import { rtlRow } from "../storefront/controls";
import { BrandIcon, useIconStyle } from "../../design/icons";

// The web: each card of the rail lands on the rail's edge, as snapToInterval does on the phones (RtlRail).
const railSnap = snapItem("end");

function CategoryPhoto({ enabled, image, fallback, label, style }: { enabled: boolean; image?: string; fallback?: string; label: string; style?: StyleProp<ViewStyle> }) {
  const color = usePalette();
  const styles = useStyles();
  const [failed, setFailed] = useState<string[]>([]);
  const source = image && !failed.includes(image) ? image : fallback && !failed.includes(fallback) ? fallback : undefined;
  return <View style={[styles.picture, style]}>
    {source ? enabled && <Image key={source} source={source} style={StyleSheet.absoluteFill} contentFit="cover"
      accessibilityLabel={label} cachePolicy="memory-disk" onError={() => setFailed((previous) => [...previous, source])} />
      : <BrandIcon name="layers" selected={false} classic={{ draw: () => <Layers3 size={28} color={color.brand} /> }} size={28} color={color.brand} testID="brand-icon-layers-category" />}
  </View>;
}

const layouts = { grid: "شبكة", rail: "بطاقات", list: "قائمة" } as const;
const layoutIcons = { grid: Grid2X2, rail: Rows3, list: List } as const;
export type CategoryLayout = keyof typeof layouts;

export function CategoriesScreen({ catalog, layout, setLayout, browse, loading = false, problem, retry, offersEntry, visibleTab = true }: {
  visibleTab?: boolean;
  offersEntry?: React.ReactNode; loading?: boolean;
  /** Why the catalogue could not load (the staged load), with its retry: said in the categories' own place. */
  problem?: string; retry?: () => void;
  catalog: Catalog; layout: CategoryLayout; setLayout: (layout: CategoryLayout) => void; browse: (category: string) => void;
}) {
  // Room for the floating NatureCare Plus mark at rest, so it never covers the first or last row (plus/portal).
  const inset = usePortalInset();
  const color = usePalette();
  const styles = useStyles();
  const { width, height, fontScale } = useWindowDimensions();
  // Preserve the actual tiles and scroll position. Only gate the image requests.
  // Minimum tile heights overestimate visible rows even at large font scales.
  const [reached, setReached] = useState(0);
  const [railReached, setRailReached] = useState(0);
  const [visited, setVisited] = useState(visibleTab);
  const [query, setQuery] = useState("");
  // «متحرّك وتفاعلي»: each focus of the search field sweeps its lens (at most once per 1.2 s).
  const animated = useIconStyle() === "animated";
  const [focusCount, setFocusCount] = useState(0);
  const rows = useMemo(() => {
    const inventory = new Map<string, { count: number; image?: string }>();
    for (const product of catalog.products) {
      const previous = inventory.get(product.category_id);
      inventory.set(product.category_id, { count: (previous?.count ?? 0) + 1, image: previous?.image ?? coverOf(product) });
    }
    return catalog.categories.map((category) => ({
      ...category, count: inventory.get(category.id)?.count ?? 0, image: category.image_url ?? inventory.get(category.id)?.image, fallback: inventory.get(category.id)?.image,
    }));
  }, [catalog]);
  // While the catalogue loads, the search and the layout switch stay usable and the categories' place shows templates in
  // the chosen layout (the same tiles, photo, name and count), so the real tiles land where they were.
  const waiting = loading && !catalog.categories.length;
  const term = fold(query);
  const visible = term ? rows.filter((item) => fold(item.name).includes(term)) : rows;
  const single = width < 355 || fontScale > 1.25;
  const railWidth = Math.min(280, Math.max(200, (width - space.lg * 2) * 0.76));
  const photoLimit = layout === "rail" ? Math.ceil((railReached + width) / railWidth) + 3
    : (Math.ceil((reached + height) / (layout === "list" ? 60 : 102)) + 3) * (layout === "grid" && !single ? 2 : 1);
  const items = visible.map((item, index) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.name}، ${item.count} منتجات`}
    onPress={() => browse(item.id)}
    style={({ pressed }) => [
      styles.tile, layout === "list" ? styles.listTile : layout === "rail" ? [{ width: railWidth }, railSnap] : single ? styles.wide : styles.grid,
      pressed && styles.pressed,
    ]}>
    {({ pressed }) => <>
      <CategoryPhoto enabled={(visibleTab || visited) && index < photoLimit} key={item.image ?? item.id} image={item.image} fallback={item.fallback} label={item.name}
        style={layout === "list" ? styles.thumb : undefined} />
      <View style={styles.text}>
        <Txt kind={layout === "list" ? "body" : "heading"} numberOfLines={2}>{item.name}</Txt>
        <Txt kind="caption" tone="soft">{item.count === 1 ? "منتج واحد" : `${item.count} منتجات`}</Txt>
      </View>
      {layout === "list" && <BrandIcon name="arrow" classic={{ draw: () => <ArrowLeft color={color.brand} size={18} /> }} size={18} color={color.brand} pressed={pressed} />}
    </>}
  </Pressable>);
  return <ScrollView keyboardShouldPersistTaps="handled" scrollEventThrottle={64}
    onLayout={({ nativeEvent }) => {
      if (visibleTab && !visited && nativeEvent.layout.height > 0) setVisited(true);
    }}
    onScroll={({ nativeEvent }) => {
      const y = Math.max(0, Math.ceil(nativeEvent.contentOffset.y / 180) * 180);
      if (y > reached) setReached(y);
    }} contentContainerStyle={[styles.page, { paddingTop: space.lg + inset.top, paddingBottom: space.lg + inset.bottom }]}>
    {offersEntry}
    <Field label="البحث في التصنيفات" placeholder="ابحثي عن صنف…" icon={Search} value={query} onChangeText={setQuery}
      onFocus={animated ? () => setFocusCount((count) => count + 1) : undefined}
      leading={({ ink }) => <BrandIcon name="search" focus={focusCount} classic={{ draw: () => <Search size={18} strokeWidth={1.8} color={ink} aria-hidden /> }}
        size={18} color={ink} testID="brand-icon-search-categories" />} />
    <View style={styles.toolbar}>
      <Pressable accessibilityRole="button" accessibilityLabel="كل المنتجات" onPress={() => browse("")}
        style={({ pressed }) => [styles.allProducts, pressed && styles.pressed]}>
        {({ pressed }) => <>
          <BrandIcon name="layers" selected={false} pressed={pressed} classic={{ draw: () => <ShoppingBag size={18} color={color.brand} aria-hidden /> }}
            size={18} color={color.brand} testID="brand-icon-layers-all-products" />
          <Txt kind="small" tone="brand" style={styles.toolbarCopy}>كل المنتجات</Txt>
          {waiting ? <SkeletonBlock width={22} height={12} /> : <Txt kind="caption" tone="soft">{catalog.products.length}</Txt>}
          <BrandIcon name="arrow" classic={{ draw: () => <ArrowLeft size={16} color={color.brand} aria-hidden /> }} size={16} color={color.brand} pressed={pressed} />
        </>}
      </Pressable>
      <View style={styles.control} accessible accessibilityRole="radiogroup" accessibilityLabel="طريقة عرض التصنيفات">
        {(Object.keys(layouts) as CategoryLayout[]).map((option) => <Pressable key={option} accessible importantForAccessibility="yes" accessibilityRole="radio"
          accessibilityLabel={layouts[option]} accessibilityState={{ checked: option === layout }} aria-checked={option === layout} onPress={() => setLayout(option)}
          style={({ pressed }) => [styles.layoutOption, option === layout && styles.layoutSelected, pressed && styles.pressed]}>
          {({ pressed }) => <BrandIcon name="layout" layout={option} selected={option === layout} size={18} color={option === layout ? color.onBrand : color.inkSoft} testID={`brand-icon-layout-${option}`}
            classic={{ draw: () => <MotionIcon icon={layoutIcons[option]} selected={option === layout} pressed={pressed}
              size={18} color={option === layout ? color.onBrand : color.inkSoft} /> }} />}
        </Pressable>)}
      </View>
    </View>
    {waiting ? <SkeletonRegion label="جارٍ تحميل التصنيفات" testID="categories-template"
        style={layout === "grid" ? styles.gridRow : layout === "rail" ? [styles.railRow, styles.railClip] : styles.listRow}>
        {Array.from({ length: layout === "rail" ? 3 : layout === "list" ? 5 : single ? 3 : 6 }, (_, index) => (
          <View key={index} style={[styles.tile, layout === "list" ? styles.listTile : layout === "rail" ? { width: railWidth } : single ? styles.wide : styles.grid]}>
            {layout === "list" ? <SkeletonBlock width={64} height={60} radius={radius.md} /> : <SkeletonBlock height={102} radius={0} />}
            <View style={[styles.text, styles.templateText]}>
              <SkeletonBlock width="68%" height={layout === "list" ? 15 : 18} />
              <SkeletonBlock width="38%" height={11} />
            </View>
          </View>
        ))}
      </SkeletonRegion>
      : !catalog.categories.length && problem && retry ? <RegionProblem title="تعذّر تحميل التصنيفات" message={problem} retry={retry} testID="categories-problem" />
      : !items.length ? <Empty title={query ? "لا توجد تصنيفات مطابقة" : "التصنيفات قيد التجهيز"}
      body={query ? "جرّبي اسم صنف آخر أو امسحي البحث." : "ستظهر هنا أصناف المنتجات المتاحة من الإدارة."}
      action={query ? { title: "مسح البحث", onPress: () => setQuery("") } : undefined} />
      : layout === "rail" ? <RtlRail fadingEdgeLength={20} decelerationRate="fast" scrollEventThrottle={64}
          onScroll={({ nativeEvent: e }) => {
            const x = e.contentOffset.x < 0 ? -e.contentOffset.x : e.contentSize.width - e.layoutMeasurement.width - e.contentOffset.x;
            const edge = Math.ceil(x / railWidth) * railWidth;
            if (edge > railReached) setRailReached(edge);
          }}
          snapToInterval={railWidth + space.md} snapToAlignment="start" disableIntervalMomentum
          contentContainerStyle={styles.railRow}>{items}</RtlRail>
        : <StateReveal stateKey={layout} style={layout === "grid" ? styles.gridRow : styles.listRow}>{items}</StateReveal>}
  </ScrollView>;
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  toolbar: { ...rtlRow, alignItems: "stretch", flexWrap: "wrap", gap: space.sm },
  toolbarCopy: { flex: 1, minWidth: 0 },
  allProducts: { ...rtlRow, flexGrow: 1, minHeight: touch, paddingHorizontal: space.md, gap: space.sm,
    borderRadius: corners.md, backgroundColor: color.brandSoft },
  control: { ...rtlRow, gap: 0, borderRadius: corners.md, backgroundColor: color.surfaceAlt, padding: 0 },
  layoutOption: { width: touch, minHeight: touch, borderRadius: corners.md, alignItems: "center", justifyContent: "center" },
  layoutSelected: { backgroundColor: color.brand },
  gridRow: { ...rtlRow, alignItems: "stretch", flexWrap: "wrap", justifyContent: "space-between", rowGap: space.md },
  listRow: { gap: space.sm },
  railRow: { flexDirection: "row-reverse", gap: space.md },
  tile: { minHeight: touch, overflow: "hidden", borderRadius: corners.lg, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  picture: { height: 102, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  thumb: { width: 64, height: 60, borderRadius: radius.md },
  text: { flex: 1, minWidth: 0, padding: space.md },
  listTile: { ...rtlRow, padding: space.sm },
  grid: { width: "48%" },
  wide: { width: "100%" },
  pressed: { opacity: 0.75 },
  railClip: { overflow: "hidden" },
  templateText: { gap: space.sm, alignItems: "flex-end" },
}));
