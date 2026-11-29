import React from "react";
import { NightDim } from "../../design/NightDim";
import { Image } from "expo-image";
import { ArrowLeft, ListChecks, Package, ShoppingBag } from "lucide-react-native";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { orderProfit, type Catalog, type Order, type Product, type Profile } from "../model";
import { coverOf, StatusBadge, needsFollowUp } from "../parts";
import { Categories, ProductPrice } from "../storefront/cards";
import { rtlRow } from "../storefront/controls";
import { ContactButtons } from "../storefront/ContactButtons";
import { WelcomeCarousel } from "../storefront/WelcomeCarousel";
import type { HomeDestination } from "../storefront/homeCards";
import { PersonalHomeCard } from "../storefront/PersonalHomeCards";
import type { HomeLayout } from "../storefront/personalHome";
import type { PriceDisplay } from "../storefront/pricing";

function HomeLink({ label, onPress }: { label: string; onPress: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.link}>
      <Txt kind="small" tone="brand" style={styles.bold}>{label}</Txt>
      <ArrowLeft size={15} color={color.brand} />
    </Pressable>
  );
}

export function HomeScreen({ owner, profile, catalog, orders, cartCount, hideAmounts, startOrder, browse, openProduct, openOrder, goOrders, active, revised, openPromotion, homeLayout, openWallet, priceDisplay, profits, pausePromotions, actionCards, managedFollowups }: {
  owner: string;
  profile: Profile;
  actionCards?: React.ReactNode;
  managedFollowups?: boolean;
  catalog: Catalog;
  orders: Order[];
  cartCount: number;
  hideAmounts: boolean;
  priceDisplay: PriceDisplay;
  profits: Record<string, number>;
  pausePromotions: boolean;
  startOrder: () => void;
  browse: (category: string) => void;
  openProduct: (product: Product) => void;
  openOrder: (id: string) => void;
  goOrders: () => void;
  active: boolean;
  revised: number;
  openPromotion: (destination: HomeDestination) => void;
  homeLayout: HomeLayout;
  openWallet: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const follow = orders.filter((order) => needsFollowUp(order.status) && (!managedFollowups || order.status !== "no_answer"));
  const day = new Intl.DateTimeFormat("ar-SY", { timeZone: "Asia/Damascus", dateStyle: "short" });
  const today = day.format(new Date());
  const todays = orders.filter((order) => {
    const date = Date.parse(order.created_at);
    return Number.isFinite(date) && day.format(date) === today;
  });
  const todayProfit = todays
    .filter((order) => !["cancelled", "returned"].includes(order.status))
    .reduce((total, order) => total + orderProfit(order).profit, 0);
  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      {actionCards}
      {follow.length > 0 && (
        <View>
          <View style={styles.titleLine}>
            <View style={styles.followTitle}>
              <ListChecks size={20} color={color.brand} aria-hidden />
              <Txt kind="heading" accessibilityRole="header" style={styles.flex}>بحاجة لمتابعتك</Txt>
              <Txt kind="small" tone="brand" style={styles.count} accessibilityLabel={`${follow.length} طلبات بحاجة لمتابعتك`}>{follow.length}</Txt>
            </View>
            <HomeLink label="الطلبات" onPress={goOrders} />
          </View>
          <View style={styles.followList}>
            {follow.slice(0, 2).map((order) => (
              <View key={order.id} style={styles.followRow}>
                <Pressable style={({ pressed }) => [styles.followText, pressed && styles.pressed]}
                  accessibilityRole="button" accessibilityLabel={`فتح طلب ${order.order_no}، ${order.customer_name}`}
                  onPress={() => openOrder(order.id)}>
                  <Txt kind="small" style={styles.bold} numberOfLines={2}>طلب {order.order_no} · {order.customer_name}</Txt>
                  <StatusBadge status={order.status} />
                </Pressable>
                <ContactButtons name={order.customer_name} phone={order.customer_phone} orderNo={order.order_no} />
              </View>
            ))}
          </View>
        </View>
      )}
      <WelcomeCarousel owner={owner} profile={profile} catalog={catalog} cartCount={cartCount} active={active}
        revised={revised} startOrder={startOrder} open={openPromotion} layout={homeLayout} pausePromotions={pausePromotions}
        renderPersonal={(card) => <PersonalHomeCard card={card} layout={homeLayout} orders={orders} hidden={hideAmounts}
          revised={revised} openOrder={openOrder} openWallet={openWallet} />} />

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
                      <Image source={uri} contentFit="cover" cachePolicy="memory-disk" transition={140} style={StyleSheet.absoluteFill} />
                    ) : <Package size={24} strokeWidth={1.2} color={color.inkFaint} />}
                    <NightDim />
                  </View>
                  <Txt kind="small" numberOfLines={2} style={styles.bold}>{product.name}</Txt>
                  <ProductPrice product={product} hideAmounts={hideAmounts} remembered={profits[product.id]} display={priceDisplay} compact />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

    </ScrollView>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  page: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.lg },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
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
  railImage: { width: "100%", aspectRatio: 1.2, borderRadius: radius.md, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  followList: { backgroundColor: color.surface, borderRadius: radius.lg, borderColor: color.line, borderWidth: 1 },
  followTitle: { ...rtlRow, gap: space.sm, flex: 1, minWidth: 0 },
  count: { fontFamily: font.bold, backgroundColor: color.brandSoft, borderRadius: radius.pill, minWidth: 28, paddingHorizontal: space.sm, textAlign: "center" },
  followRow: { ...rtlRow, padding: space.sm, gap: space.sm, minHeight: 58 },
  followText: { flex: 1, minWidth: 0, minHeight: touch, justifyContent: "center", alignItems: "flex-end", gap: space.xs },
}));
