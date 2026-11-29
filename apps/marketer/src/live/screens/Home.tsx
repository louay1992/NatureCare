import React from "react";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeft, Leaf, ListChecks, Package, ShoppingBag } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Txt } from "../../design/kit";
import { color, font, radius, space, touch } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { orderProfit, type Catalog, type Order, type Product, type Profile } from "../model";
import { coverOf, StatusBadge, needsFollowUp } from "../parts";
import { Categories } from "../storefront/cards";
import { rtlRow } from "../storefront/controls";

function HomeLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Txt kind="small" tone="brand" style={styles.bold}>{label}</Txt>
      <ArrowLeft size={15} color={color.brand} />
    </Pressable>
  );
}

export function HomeScreen({ profile, catalog, orders, cartCount, hideAmounts, startOrder, browse, openProduct, openOrder, goOrders }: {
  profile: Profile;
  catalog: Catalog;
  orders: Order[];
  cartCount: number;
  hideAmounts: boolean;
  startOrder: () => void;
  browse: (category: string) => void;
  openProduct: (product: Product) => void;
  openOrder: (id: string) => void;
  goOrders: () => void;
}) {
  const follow = orders.filter((order) => needsFollowUp(order.status));
  const day = new Intl.DateTimeFormat("ar-SY", { timeZone: "Asia/Damascus", dateStyle: "short" });
  const today = day.format(new Date());
  const todays = orders.filter((order) => {
    const date = Date.parse(order.created_at);
    return Number.isFinite(date) && day.format(date) === today;
  });
  const todayProfit = todays
    .filter((order) => !["cancelled", "returned"].includes(order.status))
    .reduce((total, order) => total + orderProfit(order).profit, 0);
  const featured = catalog.products.find(coverOf);
  const featuredCover = featured && coverOf(featured);
  const firstName = profile.name.trim().split(/\s+/)[0];

  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <LinearGradient colors={[color.brandDeep, color.brand, "#285a47"]} start={{ x: 0.96, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={styles.heroCopy}>
          <View style={styles.heroGreeting}>
            <Leaf color={color.gold} size={16} />
            <Txt kind="caption" tone="onBrand" numberOfLines={1} style={styles.heroNote}>{profile.team || "NatureCare"}</Txt>
          </View>
          <Txt kind="display" tone="onBrand" accessibilityRole="header" numberOfLines={2}>أهلاً {firstName || "بكِ"}</Txt>
          <Pressable accessibilityRole="button" onPress={startOrder} style={({ pressed }) => [styles.heroAction, pressed && styles.pressed]}>
            <Txt kind="small" tone="brand" style={styles.bold}>{cartCount ? `أكملي السلة (${cartCount})` : "استكشفي المنتجات"}</Txt>
            <ArrowLeft size={17} color={color.brand} />
          </Pressable>
        </View>
        {!!featuredCover && (
          <View accessible={false} style={styles.heroArt}>
            <View style={styles.halo} />
            <Image source={featuredCover} contentFit="contain" cachePolicy="memory-disk" transition={140}
              recyclingKey={featuredCover} style={styles.featuredCover} />
          </View>
        )}
      </View>

      {todays.length > 0 && (
        <View style={styles.daily}>
          <View style={styles.metric}>
            <View style={styles.metricLabel}><Package size={16} color={color.brand} /><Txt kind="small" tone="soft">طلبات اليوم</Txt></View>
            <Txt kind="title">{todays.length}</Txt>
          </View>
          <View style={styles.divider} />
          <View style={styles.metric}>
            <View style={styles.metricLabel}><ShoppingBag size={16} color={color.brand} /><Txt kind="small" tone="soft">ربح متوقّع اليوم</Txt></View>
            <Txt kind="heading" tone="brand" numberOfLines={1}>{hideAmounts ? "••••" : formatMoney(todayProfit)}</Txt>
          </View>
        </View>
      )}

      {catalog.categories.length > 0 && (
        <View style={styles.categoryArea}>
          <View style={[styles.titleLine, styles.categoryTitle]}>
            <Txt kind="title" accessibilityRole="header">تسوّقي حسب الصنف</Txt>
          </View>
          <Categories places={catalog.categories} select={browse} includeAll={false} />
        </View>
      )}

      {catalog.products.length > 0 && (
        <View>
          <View style={styles.titleLine}>
            <Txt kind="title" accessibilityRole="header">من الكتالوج</Txt>
            <HomeLink label="عرض الكل" onPress={() => browse("")} />
          </View>
          <ScrollView horizontal style={styles.rtlScroll} contentContainerStyle={styles.productRail} showsHorizontalScrollIndicator={false}>
            {catalog.products.slice(0, 8).map((product) => {
              const uri = coverOf(product);
              return (
                <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={product.name} onPress={() => openProduct(product)}
                  style={({ pressed }) => [styles.railProduct, pressed && styles.pressed]}>
                  <View style={styles.railImage}>
                    {uri ? (
                      <Image source={uri} contentFit="contain" cachePolicy="memory-disk" transition={140} style={StyleSheet.absoluteFill} />
                    ) : <Package size={24} strokeWidth={1.2} color={color.inkFaint} />}
                  </View>
                  <Txt kind="small" numberOfLines={2} style={styles.bold}>{product.name}</Txt>
                  <Txt kind="small" tone="brand" style={styles.bold}>{formatMoney(product.price)}</Txt>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      {follow.length > 0 && (
        <View>
          <View style={styles.titleLine}>
            <View style={styles.metricLabel}><ListChecks size={20} color={color.brand} /><Txt kind="heading" accessibilityRole="header">بحاجة لمتابعتك</Txt></View>
            <HomeLink label="الطلبات" onPress={goOrders} />
          </View>
          <View style={styles.followList}>
            {follow.slice(0, 3).map((order) => (
              <Pressable key={order.id} style={styles.followRow} accessibilityRole="button" onPress={() => openOrder(order.id)}>
                <View style={styles.metric}>
                  <Txt kind="small" style={styles.bold}>طلب {order.order_no}</Txt>
                  <Txt kind="caption" tone="soft" numberOfLines={1}>{order.customer_name}</Txt>
                </View>
                <StatusBadge status={order.status} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.lg },
  bold: { fontFamily: font.bold },
  hero: { ...rtlRow, alignItems: "stretch", minHeight: 168, borderRadius: 24, backgroundColor: color.brandDeep, overflow: "hidden" },
  heroCopy: { flex: 1, padding: space.lg, paddingVertical: 18, justifyContent: "center", gap: space.xs },
  heroGreeting: { ...rtlRow, gap: space.xs },
  heroNote: { flexShrink: 1, color: "#d9e5cd" },
  heroAction: { ...rtlRow, alignSelf: "flex-end", justifyContent: "center", gap: space.sm, minHeight: touch, borderRadius: radius.pill, backgroundColor: color.onBrand, paddingHorizontal: space.md, marginTop: 6 },
  heroArt: { width: "37%", justifyContent: "center", alignItems: "center", padding: space.sm, paddingLeft: space.md },
  halo: { position: "absolute", width: "120%", aspectRatio: 1, borderRadius: radius.pill, backgroundColor: "rgba(237,240,197,0.14)", left: "-30%", bottom: "-21%" },
  featuredCover: { width: "100%", height: "82%", maxHeight: 168, borderRadius: radius.md, backgroundColor: "rgba(255,255,255,0.08)" },
  pressed: { opacity: 0.78 },
  daily: { ...rtlRow, alignItems: "stretch", backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: radius.lg, paddingVertical: space.md },
  metric: { flex: 1, paddingHorizontal: space.md, gap: 1 },
  metricLabel: { ...rtlRow, gap: 6 },
  divider: { width: 1, backgroundColor: color.line },
  titleLine: { ...rtlRow, justifyContent: "space-between", gap: space.sm, minHeight: touch },
  categoryArea: { marginHorizontal: -space.lg, marginTop: -space.xs, gap: space.xs },
  categoryTitle: { paddingHorizontal: space.lg },
  link: { ...rtlRow, gap: space.xs, minHeight: touch, paddingHorizontal: space.xs },
  rtlScroll: { direction: "rtl", marginHorizontal: -space.lg },
  productRail: { gap: space.sm, paddingHorizontal: space.lg },
  railProduct: { width: 148, backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: radius.lg, padding: space.sm, gap: space.xs },
  railImage: { width: "100%", height: 98, borderRadius: radius.md, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  followList: { backgroundColor: color.surface, borderRadius: radius.lg, borderColor: color.line, borderWidth: 1 },
  followRow: { ...rtlRow, padding: space.sm, gap: space.sm, minHeight: 58 },
});
