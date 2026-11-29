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
import { Categories } from "../storefront/cards";
import { rtlRow } from "../storefront/controls";
import { ContactButtons } from "../storefront/ContactButtons";
import { WelcomeCarousel } from "../storefront/WelcomeCarousel";
import type { HomeDestination } from "../storefront/homeCards";
import { PersonalHomeCard } from "../storefront/PersonalHomeCards";
import type { HomeLayout } from "../storefront/personalHome";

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

export function HomeScreen({ profile, catalog, orders, cartCount, hideAmounts, startOrder, browse, openProduct, openOrder, goOrders, active, revised, openPromotion, homeLayout, openWallet }: {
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
  active: boolean;
  revised: number;
  openPromotion: (destination: HomeDestination) => void;
  homeLayout: HomeLayout;
  openWallet: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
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
  return (
    <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
      <WelcomeCarousel profile={profile} catalog={catalog} cartCount={cartCount} active={active}
        revised={revised} startOrder={startOrder} open={openPromotion} layout={homeLayout}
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

      {/* What needs her action comes before browsing. */}
      {follow.length > 0 && (
        <View>
          <View style={styles.titleLine}>
            <View style={styles.metricLabel}><ListChecks size={20} color={color.brand} /><Txt kind="heading" accessibilityRole="header">بحاجة لمتابعتك</Txt></View>
            <HomeLink label="الطلبات" onPress={goOrders} />
          </View>
          <View style={styles.followList}>
            {follow.slice(0, 3).map((order) => (
              <Pressable key={order.id} style={styles.followRow} accessibilityRole="button" onPress={() => openOrder(order.id)}>
                {/* The status sits under the name, so the name keeps its width next to the call buttons. */}
                <View style={[styles.metric, styles.followText]}>
                  <Txt kind="small" style={styles.bold} numberOfLines={1}>طلب {order.order_no} · {order.customer_name}</Txt>
                  <StatusBadge status={order.status} />
                </View>
                {/* A follow-up usually means calling her: the buttons are on the row itself. */}
                <ContactButtons name={order.customer_name} phone={order.customer_phone} orderNo={order.order_no} />
              </Pressable>
            ))}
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
                  <Txt kind="small" tone="brand" style={styles.bold}>{formatMoney(product.price)}</Txt>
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
  followRow: { ...rtlRow, padding: space.sm, gap: space.sm, minHeight: 58 },
  followText: { alignItems: "flex-end", gap: space.xs },
}));
