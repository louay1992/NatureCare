import React, { useRef, useState } from "react";
import { HomeCatalogTemplate, RegionProblem } from "../storefront/LoadingTemplates";
import { usePortalInset } from "../plus/portal/PortalHost";
import { NightDim } from "../../design/NightDim";
import { LinearGradient } from "expo-linear-gradient";
import { Image } from "expo-image";
import { ArrowLeft, ChevronLeft, ChevronRight, ListChecks, Package, ReceiptText, ShoppingBag } from "lucide-react-native";
import { Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { columnWidth } from "../../design/webColumn";
import { Txt } from "../../design/kit";
import Animated, { FadeInUp, ReduceMotion } from "react-native-reanimated";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { type Catalog, type Order, type Product, type Profile } from "../model";
import { deliveredProfit } from "../storefront/orderHistory";
import { coverOf, StatusBadge, needsFollowUp } from "../parts";
import { ProductPrice } from "../storefront/cards";
import { IconButton, rtlRow } from "../storefront/controls";
import { ContactButtons } from "../storefront/ContactButtons";
import { WelcomeCarousel } from "../storefront/WelcomeCarousel";
import { SteadyWhilePressed, usePressHeld } from "../SteadyWhilePressed";
import type { HomeDestination } from "../storefront/homeCards";
import { PersonalHomeCard } from "../storefront/PersonalHomeCards";
import type { HomeLayout } from "../storefront/personalHome";
import { homeTaskKinds as defaultTaskKinds, type HomeTaskKind } from "../storefront/preferences";
import { HomeTrackingCard } from "../storefront/HomeTrackingCard";
import type { OrderTracking } from "../storefront/orderTracking";
import type { PriceDisplay } from "../storefront/pricing";
import { RtlRail } from "../storefront/RtlRail";
import { railEdges, type RailEdges } from "../storefront/productsHome";
import { BrandIcon } from "../../design/icons";
import { snapItem, snapRail } from "@naturecare/ui";

// A right-to-left rail: its first card sits at the start edge, behind the content's gutter.
const railSnap = snapRail(space.lg);
const cardSnap = snapItem("start");

function HomeLink({ label, onPress }: { label: string; onPress: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <Txt kind="small" tone="brand" style={styles.bold}>{label}</Txt>
      <ArrowLeft size={15} color={color.brand} />
    </Pressable>
  );
}

export function HomeScreen({ owner, profile, catalog, orders, cartCount, hideAmounts, startOrder, browse, openProduct, openOrder, goOrders, active, revised, openPromotion, homeLayout, openWallet, priceDisplay, profits, pausePromotions, actionCards, actionCount, openActions, homeTaskKinds = defaultTaskKinds, pickupShortcut = false, openPickups, managedFollowups, trackingRows = [], trackingStale = false, offersEntry, catalogLoading = false, catalogProblem, retryCatalog }: {
  offersEntry?: React.ReactNode;
  /** The catalogue is on its way (the staged load): its two sections show templates in their places. */
  catalogLoading?: boolean;
  /** Why the catalogue could not load, with its retry, in the catalogue's place on this screen. */
  catalogProblem?: string;
  retryCatalog?: () => void;
  trackingRows?: OrderTracking[];
  trackingStale?: boolean;
  owner: string;
  profile: Profile;
  actionCards?: React.ReactNode;
  actionCount?: number;
  openActions?: () => void;
  homeTaskKinds?: HomeTaskKind[];
  pickupShortcut?: boolean;
  openPickups?: () => void;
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
  // Room for the floating NatureCare Plus mark at rest, so it never covers the first or last row (plus/portal).
  const inset = usePortalInset();
  const color = usePalette();
  const styles = useStyles();
  const { width: windowWidth, fontScale } = useWindowDimensions();
  // In a wide browser window the screen reads in the centred column (design/webColumn): size from that, not the window.
  const width = columnWidth(windowWidth, Platform.OS);
  const productWidth = fontScale > 1.3 ? width - space.lg * 2 : Math.max(148, (width - space.lg * 2 - space.sm) / 2);
  const allFollow = orders.filter((order) => needsFollowUp(order.status) && (!managedFollowups || order.status !== "no_answer"));
  const follow = homeTaskKinds.includes("followup") ? allFollow : [];
  const day = new Intl.DateTimeFormat("ar-SY", { timeZone: "Asia/Damascus", dateStyle: "short" });
  const today = day.format(new Date());
  const todays = orders.filter((order) => {
    const date = Date.parse(order.created_at);
    return Number.isFinite(date) && day.format(date) === today;
  });
  const todayProfit = todays
    .filter((order) => !["cancelled", "returned"].includes(order.status))
    .reduce((total, order) => total + deliveredProfit(order), 0);
  // The catalogue rail's measurements and offset live in refs; only its two edge fades are state, and they change only
  // when an edge flips. As state, the offset re-rendered this whole screen on every 32ms scroll event while she swiped
  // the rail (railEdges).
  const railSize = useRef({ width: 0, content: 0 });
  const railOffset = useRef(0);
  const [railFades, setRailFades] = useState<RailEdges>({ moved: false, more: false });
  const measureRail = () => {
    const { width, content } = railSize.current, offset = railOffset.current;
    setRailFades((prev) => railEdges(prev, offset, width, content));
  };
  const [selectedTask, setSelectedTask] = useState<string>();
  const taskCards = [
    ...React.Children.toArray(actionCards),
    ...follow.map((order) => (
      <View key={"order:" + order.id} style={styles.followRow}>
        <Pressable style={({ pressed }) => [styles.followText, pressed && styles.pressed]}
          accessibilityRole="button" accessibilityLabel={`فتح طلب ${order.order_no}، ${order.customer_name}`}
          onPress={() => openOrder(order.id)}>
          <Txt kind="small" style={styles.bold} numberOfLines={2}>طلب {order.order_no} · {order.customer_name}</Txt>
          <StatusBadge status={order.status} />
        </Pressable>
        <ContactButtons name={order.customer_name} phone={order.customer_phone} orderNo={order.order_no} />
      </View>
    )),
  ];
  const taskKey = (node: React.ReactNode, index: number) => React.isValidElement(node) ? String(node.key ?? index) : String(index);
  const taskIndex = Math.max(0, taskCards.findIndex((node, index) => taskKey(node, index) === selectedTask));
  const taskCount = (actionCount ?? React.Children.count(actionCards)) + allFollow.length;
  function changeTask(by: number) {
    const next = (taskIndex + by + taskCards.length) % taskCards.length;
    setSelectedTask(taskKey(taskCards[next], next));
  }
  const pressHeld = usePressHeld();
  return (
    <ScrollView contentContainerStyle={[styles.page, { paddingTop: inset.top, paddingBottom: space.xl + inset.bottom }]} showsVerticalScrollIndicator={false}>
      {/* What sits above the carousel arrives with late answers (the offers, the tasks, a pickup to follow): while she is
          pressing, it waits until her press is delivered, so «البطاقة التالية» never moves away under her finger. */}
      <SteadyWhilePressed held={pressHeld}>
      {offersEntry}
      {taskCount > 0 && <View style={styles.actionSection}>
        <View style={styles.titleLine}>
          <View style={styles.followTitle}>
            <ListChecks size={20} color={color.brand} aria-hidden />
            <Txt kind="heading" accessibilityRole="header" style={styles.flex}>بحاجة لتصرّفك</Txt>
            <Txt kind="small" tone="brand" style={styles.count} accessibilityLabel={`${taskCount} مهام بحاجة لتصرّفك`}>{taskCount}</Txt>
          </View>
          <HomeLink label={openActions ? "كل المهام" : "الطلبات"} onPress={openActions ?? goOrders} />
        </View>
        <Animated.View key={taskKey(taskCards[taskIndex], taskIndex)} entering={FadeInUp.duration(180).reduceMotion(ReduceMotion.System)}>{taskCards[taskIndex]}</Animated.View>
        {taskCount > taskCards.length && <Txt kind="caption" tone="soft">{taskCount - taskCards.length} مهام أخرى متاحة من الإشعارات والطلبات.</Txt>}
        {taskCards.length > 1 && <View style={styles.taskControls}>
          <IconButton icon={ChevronRight} label="المهمة السابقة" onPress={() => changeTask(-1)} />
          <Txt kind="caption" tone="soft" accessibilityLiveRegion="polite">المهمة {taskIndex + 1} من {taskCards.length}</Txt>
          <IconButton icon={ChevronLeft} label="المهمة التالية" onPress={() => changeTask(1)} />
        </View>}
      </View>}
      {pickupShortcut && openPickups && <Pressable accessibilityRole="button" accessibilityLabel="طلبات القبض" onPress={openPickups}
        style={({ pressed }) => [styles.pickupShortcut, pressed && styles.pressed]}>
        <View style={styles.shortcutIcon}><ReceiptText size={20} color={color.brand} aria-hidden /></View>
        <View style={styles.flex}><Txt kind="body" style={styles.bold}>طلبات القبض</Txt><Txt kind="caption" tone="soft">طلب جديد، متابعة وإيصالات</Txt></View>
        <ArrowLeft size={19} color={color.brand} />
      </Pressable>}
      </SteadyWhilePressed>
      <WelcomeCarousel owner={owner} profile={profile} catalog={catalog} cartCount={cartCount} active={active}
        revised={revised} startOrder={startOrder} open={openPromotion} layout={homeLayout} pausePromotions={pausePromotions}
        trackingAvailable={trackingRows.length > 0}
        renderPersonal={(card,navigation) => card === "tracking" ? <HomeTrackingCard navigation={navigation} rows={trackingRows} hidden={hideAmounts} stale={trackingStale} open={openOrder} /> : <PersonalHomeCard card={card} layout={homeLayout} orders={orders} hidden={hideAmounts}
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

      {catalogLoading && !catalog.products.length && <HomeCatalogTemplate productWidth={productWidth} />}
      {!catalogLoading && !catalog.products.length && catalogProblem && retryCatalog &&
        <RegionProblem title="تعذّر تحميل الكتالوج" message={catalogProblem} retry={retryCatalog} testID="home-catalog-problem" />}
      {catalog.categories.length > 0 && (
        <View style={styles.categoryArea}>
          <View style={[styles.titleLine, styles.categoryTitle]}>
            <Txt kind="heading" accessibilityRole="header">تسوّقي حسب الصنف</Txt>
          </View>
          <RtlRail scrollEnabled={catalog.categories.length > 1} fadingEdgeLength={20} contentContainerStyle={styles.homeCategories}>
            {catalog.categories.map((category) => {
              const products = catalog.products.filter((item) => item.category_id === category.id);
              const picture = category.image_url ?? (products[0] && coverOf(products[0]));
              // Plain shortcuts to a category (no chosen state): the family's drawings, the arrow nudging under the finger.
              return <Pressable key={category.id} accessibilityRole="button" accessibilityLabel={category.name} onPress={() => browse(category.id)}
                style={({ pressed }) => [styles.categoryCard, catalog.categories.length === 1 ? { flex: 1 } : { width: 170 }, pressed && styles.pressed]}>
                {({ pressed }) => <>
                  <View style={styles.categoryPhoto}>{picture ? <Image source={picture} contentFit="cover" style={StyleSheet.absoluteFill} />
                    : <BrandIcon name="box" item={category.id} classic={{ draw: () => <Package color={color.brand} size={24} aria-hidden /> }} size={24} color={color.brand} testID="brand-icon-box-category" />}</View>
                  <View style={styles.flex}><Txt kind="small" style={styles.bold}>{category.name}</Txt><Txt kind="caption" tone="soft">{products.length === 1 ? "منتج واحد" : `${products.length} منتجات`}</Txt></View>
                  <BrandIcon name="arrow" pressed={pressed} classic={{ draw: () => <ArrowLeft color={color.brand} size={16} /> }} size={16} color={color.brand} testID="brand-icon-arrow-category" />
                </>}
              </Pressable>;
            })}
          </RtlRail>
        </View>
      )}

      {catalog.products.length > 0 && (
        <View>
          <View style={styles.titleLine}>
            <Txt kind="heading" accessibilityRole="header">من الكتالوج</Txt>
            <HomeLink label="عرض الكل" onPress={() => browse("")} />
          </View>
          <View style={styles.productRailWrap} onLayout={({ nativeEvent }) => { railSize.current = { ...railSize.current, width: nativeEvent.layout.width }; measureRail(); }}>
          {/* The web lands each card on the rail's right edge too (CSS scroll snap; snapToInterval is the phones'). */}
          <ScrollView horizontal style={[styles.rtlScroll, railSnap]} onContentSizeChange={(content) => { railSize.current = { ...railSize.current, content }; measureRail(); }}
            onScroll={({ nativeEvent }) => { railOffset.current = nativeEvent.contentOffset.x; measureRail(); }} scrollEventThrottle={32} contentContainerStyle={styles.productRail} showsHorizontalScrollIndicator={false} snapToInterval={productWidth + space.sm} decelerationRate="fast" disableIntervalMomentum>
            {catalog.products.slice(0, 8).map((product) => {
              const uri = coverOf(product);
              return (
                <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={product.name} onPress={() => openProduct(product)}
                  style={({ pressed }) => [styles.railProduct, { width: productWidth }, cardSnap, pressed && styles.pressed]}>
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
          {railFades.more && <LinearGradient pointerEvents="none" colors={[color.ivory, "transparent"]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.railFade, { left: 0 }]} />}
          {railFades.moved && <LinearGradient pointerEvents="none" colors={["transparent", color.ivory]}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.railFade, { right: 0 }]} />}
          </View>
        </View>
      )}

    </ScrollView>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  page: { paddingHorizontal: space.lg, paddingBottom: space.xl, gap: space.md },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.78 },
  daily: { ...rtlRow, alignItems: "stretch", backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.lg, paddingVertical: space.md },
  metric: { flex: 1, paddingHorizontal: space.md, gap: 1 },
  metricLabel: { ...rtlRow, gap: 6 },
  divider: { width: 1, backgroundColor: color.line },
  titleLine: { ...rtlRow, justifyContent: "space-between", gap: space.sm, minHeight: touch },
  categoryArea: { marginHorizontal: -space.lg, marginTop: -space.xs, gap: space.xs },
  homeCategories: { paddingHorizontal: space.lg, gap: space.sm, flexDirection: "row", flexGrow: 1 },
  categoryCard: { ...rtlRow, minHeight: touch + space.lg, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.md, padding: space.sm, gap: space.sm },
  categoryPhoto: { width: touch, height: touch, borderRadius: corners.sm, overflow: "hidden", backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  categoryTitle: { paddingHorizontal: space.lg },
  link: { ...rtlRow, gap: space.xs, minHeight: touch, paddingHorizontal: space.xs },
  productRailWrap: { marginHorizontal: -space.lg },
  railFade: { position: "absolute", top: 0, bottom: 0, width: space.lg },
  rtlScroll: { direction: "rtl" },
  productRail: { gap: space.sm, paddingHorizontal: space.lg },
  railProduct: { width: 148, backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: corners.lg, padding: space.sm, gap: space.xs },
  railImage: { width: "100%", aspectRatio: 1.4, borderRadius: corners.md, backgroundColor: color.surfaceAlt, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  pickupShortcut: { ...rtlRow, paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.md, borderRadius: corners.lg, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  shortcutIcon: { width: 36, height: 36, borderRadius: corners.sm, alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft },
  actionSection: { gap: space.xs },
  taskControls: { ...rtlRow, justifyContent: "space-between" },
  followTitle: { ...rtlRow, gap: space.sm, flex: 1, minWidth: 0 },
  count: { fontFamily: font.bold, backgroundColor: color.brandSoft, borderRadius: radius.pill, minWidth: 28, paddingHorizontal: space.sm, textAlign: "center" },
  followRow: { backgroundColor: color.surface, borderRadius: corners.lg, borderWidth: 1, borderColor: color.line, ...rtlRow, padding: space.sm, gap: space.sm, minHeight: 58 },
  followText: { flex: 1, minWidth: 0, minHeight: touch, justifyContent: "center", alignItems: "flex-end", gap: space.xs },
}));
