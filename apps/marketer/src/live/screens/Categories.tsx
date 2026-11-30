import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { Image } from "expo-image";
import { ArrowLeft, Layers3 } from "lucide-react-native";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { Button, Chip, Empty, Field, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import type { Catalog } from "../model";
import { coverOf } from "../parts";
import { CatalogSkeleton } from "../storefront/CatalogSkeleton";
import { fold } from "../storefront/catalogue";
import { rtlRow } from "../storefront/controls";

function CategoryPhoto({ image, fallback, label, style }: { image?: string; fallback?: string; label: string; style?: StyleProp<ViewStyle> }) {
  const color = usePalette();
  const styles = useStyles();
  const [failed, setFailed] = useState<string[]>([]);
  const source = image && !failed.includes(image) ? image : fallback && !failed.includes(fallback) ? fallback : undefined;
  return <View style={[styles.picture, style]}>
    {source ? <Image key={source} source={source} style={StyleSheet.absoluteFill} contentFit="cover"
      accessibilityLabel={label} cachePolicy="memory-disk" onError={() => setFailed((previous) => [...previous, source])} />
      : <Layers3 size={28} color={color.brand} />}
  </View>;
}

const layouts = { grid: "شبكة", rail: "بطاقات", list: "قائمة" } as const;
export type CategoryLayout = keyof typeof layouts;

export function CategoriesScreen({ catalog, layout, setLayout, browse, loading = false }: {
  loading?: boolean; catalog: Catalog; layout: CategoryLayout; setLayout: (layout: CategoryLayout) => void; browse: (category: string) => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();
  const [query, setQuery] = useState("");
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
  if (loading && !catalog.categories.length) return <CatalogSkeleton categoryLayout={layout} />;
  const visible = rows.filter((item) => fold(item.name).includes(fold(query)));
  const single = width < 355 || fontScale > 1.25;
  const railWidth = Math.min(280, Math.max(200, (width - space.lg * 2) * 0.76));
  const items = visible.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.name}، ${item.count} منتجات`}
    onPress={() => browse(item.id)}
    style={({ pressed }) => [
      styles.tile, layout === "list" ? styles.listTile : layout === "rail" ? { width: railWidth } : single ? styles.wide : styles.grid,
      pressed && styles.pressed,
    ]}>
    <CategoryPhoto key={item.image ?? item.id} image={item.image} fallback={item.fallback} label={item.name}
      style={layout === "list" ? styles.thumb : undefined} />
    <View style={styles.text}>
      <Txt kind="heading" numberOfLines={2}>{item.name}</Txt>
      <Txt kind="caption" tone="soft">{item.count} منتجات</Txt>
    </View>
    {layout === "list" && <ArrowLeft color={color.brand} size={18} />}
  </Pressable>);
  return <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.page}>
    <Field label="البحث في التصنيفات" value={query} onChangeText={setQuery} />
    <View style={styles.control}>
      {(Object.keys(layouts) as CategoryLayout[]).map((option) => <Chip key={option} radio title={layouts[option]} active={option === layout} onPress={() => setLayout(option)} />)}
    </View>
    <Button title="كل المنتجات" small variant="secondary" onPress={() => browse("")} />
    {!items.length ? <Empty title="لا توجد تصنيفات مطابقة" />
      : layout === "rail" ? <ScrollView horizontal fadingEdgeLength={20} showsHorizontalScrollIndicator={false} decelerationRate="fast"
          snapToInterval={railWidth + space.md} snapToAlignment="start" disableIntervalMomentum
          contentContainerStyle={styles.railRow}>{items}</ScrollView>
        : <Animated.View key={layout} entering={FadeInUp.duration(160).reduceMotion(ReduceMotion.System)} style={layout === "grid" ? styles.gridRow : styles.listRow}>{items}</Animated.View>}
  </ScrollView>;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  page: { padding: space.lg, gap: space.md },
  control: { ...rtlRow, flexWrap: "wrap", gap: space.xs },
  gridRow: { ...rtlRow, alignItems: "stretch", flexWrap: "wrap", justifyContent: "space-between", rowGap: space.md },
  listRow: { gap: space.sm },
  railRow: { flexDirection: "row-reverse", gap: space.md },
  tile: { minHeight: touch, overflow: "hidden", borderRadius: radius.lg, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  picture: { height: 102, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  thumb: { width: 64, height: 60, borderRadius: radius.md },
  text: { flex: 1, minWidth: 0, padding: space.md },
  listTile: { ...rtlRow, padding: space.sm },
  grid: { width: "48%" },
  wide: { width: "100%" },
  pressed: { opacity: 0.75 },
}));
