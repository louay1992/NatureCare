import React from "react";
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { columnWidth } from "../../design/webColumn";
import { Skeleton } from "../../design/kit";
import { radius, space } from "../../design/tokens";
import { themedStyles } from "../../design/Theme";
import { rtlRow } from "./controls";

export function CatalogSkeleton({ kind = "categories", categoryLayout = "grid", productView = "grid" }: {
  kind?: "categories" | "products";
  categoryLayout?: "grid" | "rail" | "list";
  productView?: "grid" | "list";
}) {
  const styles = useStyles();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  // In a wide browser window the screen reads in the centred column (design/webColumn): size from that, not the window.
  const width = columnWidth(windowWidth, Platform.OS);
  const categories = kind === "categories";
  const list = categories ? categoryLayout === "list" : productView === "list" || width < 340 || fontScale > 1.25;
  const columns = categories ? (width < 355 || fontScale > 1.25 ? 1 : 2) : width >= 900 ? 4 : width >= 650 ? 3 : 2;
  const railWidth = Math.min(280, Math.max(200, (width - space.lg * 2) * 0.76));
  const cards = Array.from({ length: list ? 4 : categoryLayout === "rail" && categories ? 3 : columns * 2 }, (_, index) => (
    <View key={index} style={[styles.card, list ? styles.listCard : categories && categoryLayout === "rail" ? { width: railWidth } : { width: `${100 / columns - 2}%` }]}>
      <View style={list ? styles.thumb : undefined}><Skeleton height={list ? 72 : categories ? 102 : Math.max(112, (width - space.lg * 2) / columns - space.md)} /></View>
      <View style={[styles.copy, list && styles.flex]}>
        <Skeleton height={20} />
        <View style={styles.short}><Skeleton height={14} /></View>
        {!categories && <Skeleton height={24} />}
      </View>
    </View>
  ));
  return <ScrollView contentContainerStyle={styles.page} accessible accessibilityRole="progressbar"
    accessibilityLabel={categories ? "جارٍ تحميل التصنيفات" : "جارٍ تحميل المنتجات"} accessibilityState={{ busy: true }}>
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.body}>
      <Skeleton height={48} />
      <View style={styles.filters}>{[0, 1, 2].map((index) => <View key={index} style={styles.filter}><Skeleton height={48} /></View>)}</View>
      <View style={styles.short}><Skeleton height={40} /></View>
      {categories && categoryLayout === "rail" ? <ScrollView horizontal contentContainerStyle={styles.rail} showsHorizontalScrollIndicator={false}>{cards}</ScrollView>
        : <View style={list ? styles.list : styles.grid}>{cards}</View>}
    </View>
  </ScrollView>;
}

const useStyles = themedStyles((color) => StyleSheet.create({
  page: { padding: space.lg },
  body: { gap: space.md },
  filters: { ...rtlRow, gap: space.sm },
  filter: { flex: 1 },
  short: { width: "64%", alignSelf: "flex-end" },
  grid: { ...rtlRow, flexWrap: "wrap", justifyContent: "space-between", alignItems: "stretch", rowGap: space.md },
  list: { gap: space.sm },
  rail: { ...rtlRow, gap: space.md },
  card: { overflow: "hidden", borderRadius: radius.lg, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
  listCard: { ...rtlRow, padding: space.sm },
  thumb: { width: 72 },
  copy: { padding: space.md, gap: space.sm },
  flex: { flex: 1 },
}));
