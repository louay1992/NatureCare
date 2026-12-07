// Loading templates for the marketer's screens (skeleton loading brief, 7 December 2026). Each one takes the places and
// sizes of the component it stands for (cards.tsx, Orders.tsx, Product.tsx, PriceCard.tsx), so the real data lands where
// the template was and nothing moves. The shimmer, its pause off screen and in the background, its stillness with
// reduced motion and the single announcement are the kit's (SkeletonBlock, SkeletonRegion).
import React from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { CloudOff } from "lucide-react-native";
import { SkeletonBlock, SkeletonRegion } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { font, radius, space, touch } from "../../design/tokens";
import { themedStyles, useCorners, usePalette, useTextScale } from "../../design/Theme";
import { rtlRow } from "./controls";
import { productDeckHeight, stackedProductAction } from "./productLayout";
import { LiveBrandMark } from "../BrandLogo";
import { useChrome } from "../../design/Chrome";
import { isDark, schemes } from "../../design/palettes";
import type { AppearanceOptions } from "../../design/appearance";
import { BottomNav } from "./BottomNav";

/** A catalogue cell (ProductTile): the square photo, two lines of name, the price, and the quick-add footer; or, in the
 *  list view, the compact row (thumbnail, name, price, the heart and the add). */
export function TileTemplate({ compact }: { compact: boolean }) {
  const styles = useStyles();
  if (compact) return (
    <View style={[styles.tile, styles.row]}>
      <View style={styles.rowOpen}>
        <SkeletonBlock width={76} height={76} radius={radius.sm} />
        <View style={styles.rowCopy}>
          <SkeletonBlock width="85%" height={13} />
          <SkeletonBlock width="55%" height={13} />
          <SkeletonBlock width="45%" height={16} style={styles.gapTop} />
        </View>
      </View>
      <View style={styles.rowActions}>
        <SkeletonBlock width={touch} height={touch} radius={radius.sm} />
      </View>
    </View>
  );
  return (
    <View style={styles.tile}>
      <View style={styles.tileOpen}>
        <SkeletonBlock height={0} radius={radius.md} style={styles.square} />
        <View style={styles.tileCopy}>
          <View style={styles.name}><SkeletonBlock width="90%" height={14} /><SkeletonBlock width="60%" height={14} /></View>
          <SkeletonBlock width="55%" height={18} />
        </View>
      </View>
      <View style={styles.tileFooter}><SkeletonBlock width="48%" height={13} /></View>
    </View>
  );
}

/** The catalogue's results while the products load: rows of cells in the chosen view, under the real search, filters
 *  and sort. */
export function ResultsTemplate({ columns }: { columns: number }) {
  const styles = useStyles();
  const rows = columns === 1 ? 6 : 3;
  return (
    <SkeletonRegion label="جارٍ تحميل المنتجات" testID="catalog-results-template">
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} style={styles.gridRow}>
          {Array.from({ length: columns }, (_, cell) => <View key={cell} style={styles.cell}><TileTemplate compact={columns === 1} /></View>)}
        </View>
      ))}
    </SkeletonRegion>
  );
}

/** An order card (OrderCard) in her chosen density: the number and the customer, the status badge (and, compact, the
 *  moment beside it), the date line when detailed, quantity and area, and the totals box. */
export function OrderCardTemplate({ density }: { density: "compact" | "detailed" }) {
  const styles = useStyles();
  const corners = useCorners();
  return (
    <View style={styles.record}>
      <View style={styles.spread}>
        <View style={styles.flexGap}>
          <SkeletonBlock width="42%" height={18} />
          <SkeletonBlock width="62%" height={13} />
        </View>
        <View style={styles.badgeColumn}>
          <SkeletonBlock width={76} height={24} radius={12} />
          {density === "compact" && <SkeletonBlock width={58} height={11} />}
        </View>
      </View>
      {density === "detailed" && <SkeletonBlock width="48%" height={12} />}
      <View style={styles.spread}>
        <SkeletonBlock width={52} height={12} />
        <SkeletonBlock width="34%" height={12} />
      </View>
      <SkeletonBlock height={54} radius={corners.md} />
    </View>
  );
}

/** «طلباتي» while her orders load: as many cards as fill a phone, in her density. */
export function OrdersTemplate({ density }: { density: "compact" | "detailed" }) {
  return (
    <SkeletonRegion label="جارٍ تحميل الطلبات" testID="orders-template">
      {Array.from({ length: density === "detailed" ? 3 : 4 }, (_, index) => <OrderCardTemplate key={index} density={density} />)}
    </SkeletonRegion>
  );
}

/** The product page before its product has arrived (a direct link opened before the catalogue): the deck, the category
 *  line and the name, the price equation card, the quantity, the description, and the action bar with its add held off
 *  until the product is known. */
export function ProductTemplate() {
  const styles = useStyles();
  const { width, height: windowHeight, fontScale } = useWindowDimensions();
  const stacked = stackedProductAction(width, fontScale * useTextScale());
  const deck = productDeckHeight(width, windowHeight, stacked);
  return (
    <View style={styles.page}>
      <SkeletonRegion label="جارٍ تحميل المنتج" style={styles.flex} testID="product-template">
        <View style={styles.content}>
          <View style={styles.deck}><SkeletonBlock height={deck} radius={radius.xl} /></View>
          <View style={styles.keys}>{[0, 1, 2].map((key) => <SkeletonBlock key={key} height={touch} radius={touch / 2} style={styles.flex} />)}</View>
          <View style={styles.title}>
            <View style={[styles.spread, styles.stretch]}>
              <SkeletonBlock width="30%" height={13} />
              <View style={styles.titleActions}><SkeletonBlock width={36} height={36} radius={18} /><SkeletonBlock width={36} height={36} radius={18} /></View>
            </View>
            <SkeletonBlock width="82%" height={24} />
            <SkeletonBlock width="48%" height={24} />
          </View>
          <View style={styles.priceCard}>
            <View style={styles.equation}>
              {[0, 1, 2].map((part) => <View key={part} style={styles.term}>
                <SkeletonBlock width="70%" height={11} />
                <SkeletonBlock height={part === 1 ? 52 : 28} radius={radius.md} />
              </View>)}
            </View>
            <View style={styles.spread}><SkeletonBlock width="40%" height={12} /><SkeletonBlock width={92} height={touch} radius={touch / 2} /></View>
            <View style={styles.earning}><SkeletonBlock width="38%" height={13} /><SkeletonBlock width="26%" height={16} /></View>
          </View>
          <View style={styles.spread}>
            <SkeletonBlock width={64} height={18} />
            <View style={styles.titleActions}><SkeletonBlock width={touch} height={touch} radius={radius.md} /><SkeletonBlock width={36} height={24} /><SkeletonBlock width={touch} height={touch} radius={radius.md} /></View>
          </View>
          <View style={styles.description}>
            <SkeletonBlock width="28%" height={16} />
            <SkeletonBlock height={13} /><SkeletonBlock width="92%" height={13} /><SkeletonBlock width="70%" height={13} />
          </View>
        </View>
      </SkeletonRegion>
      <View style={styles.action}>
        <View style={[styles.actionRow, stacked && styles.stacked]}>
          <View style={[styles.flexGap, !stacked && styles.flex]}>
            <Txt kind="caption" tone="soft" numberOfLines={1}>إجمالي المنتجات للزبون</Txt>
            <Txt kind="heading" tone="brand">—</Txt>
          </View>
          <View style={!stacked && styles.actionButton}>
            <Button title="أضيفي إلى السلة" disabled onPress={() => undefined} testID="product-add-waiting" />
          </View>
        </View>
        <Txt kind="caption" tone="faint" numberOfLines={2} style={styles.center}>أجرة التوصيل تُحسب عند المراجعة</Txt>
      </View>
    </View>
  );
}

/** Home's catalogue sections while the catalogue loads: «تسوّقي حسب الصنف» with its rail of category cards (photo,
 *  name, count), and «من الكتالوج» with its rail of products (photo, two lines of name, the price). Their titles are
 *  real: only what waits for data shimmers. */
export function HomeCatalogTemplate({ productWidth }: { productWidth: number }) {
  const styles = useStyles();
  const corners = useCorners();
  return (
    <SkeletonRegion label="جارٍ تحميل الكتالوج" testID="home-catalog-template" style={styles.homeSections}>
      <View style={styles.homeCategoryArea}>
        <View style={[styles.homeTitle, styles.homeGutter]}><Txt kind="heading">تسوّقي حسب الصنف</Txt></View>
        <View style={[styles.homeRail, styles.homeGutter]}>
          {[0, 1, 2].map((card) => <View key={card} style={styles.homeCategory}>
            <SkeletonBlock width={touch} height={touch} radius={corners.sm} />
            <View style={styles.flexGap}><SkeletonBlock width="80%" height={13} /><SkeletonBlock width="50%" height={11} /></View>
          </View>)}
        </View>
      </View>
      <View>
        <View style={styles.homeTitle}><Txt kind="heading">من الكتالوج</Txt></View>
        <View style={styles.homeRail}>
          {[0, 1, 2].map((card) => <View key={card} style={[styles.homeProduct, { width: productWidth }]}>
            <SkeletonBlock height={0} radius={corners.md} style={styles.homeProductPhoto} />
            <SkeletonBlock width="88%" height={13} /><SkeletonBlock width="56%" height={13} />
            <SkeletonBlock width="50%" height={16} />
          </View>)}
        </View>
      </View>
    </SkeletonRegion>
  );
}

/** The cart before the catalogue has arrived (its prices and offers come from it): her lines as compact rows and the
 *  summary under them. */
export function CartTemplate() {
  const styles = useStyles();
  return (
    <SkeletonRegion label="جارٍ تحميل السلة" testID="cart-template" style={styles.cart}>
      {[0, 1].map((line) => <TileTemplate key={line} compact />)}
      <SkeletonBlock height={120} radius={radius.lg} />
      <SkeletonBlock height={touch} radius={touch / 2} />
    </SkeletonRegion>
  );
}

/** A region whose part could not load: what happened and a retry, in the region itself (the rest of the screen stays
 *  usable). */
export function RegionProblem({ title, message, retry, testID }: { title: string; message: string; retry: () => void; testID?: string }) {
  const styles = useStyles();
  const color = usePalette();
  return (
    <View style={styles.problem} testID={testID} accessibilityLiveRegion="polite">
      <View style={styles.problemIcon}><CloudOff size={26} color={color.warning} aria-hidden /></View>
      <Txt kind="heading" style={styles.center} accessibilityRole="header">{title}</Txt>
      <Txt tone="soft" style={styles.center} selectable>{message}</Txt>
      <Button title="إعادة المحاولة" variant="secondary" onPress={retry} />
    </View>
  );
}

/** The app's frame while her profile is on its way, right after sign-in or on a first open: the home's header (logo and
 *  its three buttons), the welcome card, the catalogue sections and the real tab bar, held, in the place the shell then
 *  takes. Mirrors Shell.tsx (styles.header) and Home.tsx (page padding, product width). */
export function ShellTemplate({ appearance }: { appearance: AppearanceOptions }) {
  const styles = useStyles();
  // The page, the status bar and the shared kit take her colours now, as the shell does (Shell.tsx), so nothing flips.
  const chrome = useChrome();
  React.useEffect(() => {
    chrome(schemes[appearance.theme].palette.ivory, isDark(appearance.theme), appearance);
  }, [appearance, chrome]);
  const corners = useCorners();
  const scale = useTextScale();
  const { width } = useWindowDimensions();
  const productWidth = scale > 1.3 ? width - space.lg * 2 : Math.max(148, (width - space.lg * 2 - space.sm) / 2);
  return (
    <View style={styles.shell} testID="shell-template">
      <View style={styles.shellHeader}>
        <View style={styles.shellTitle}>
          <LiveBrandMark size={46} animated={false} />
          <View style={styles.flexGap}>
            <Txt kind="heading" maxFontSizeMultiplier={1.2} style={[styles.wordmark, width < 380 && { fontSize: 17 }]} numberOfLines={1}>NatureCare</Txt>
            <Txt kind="caption" tone="soft">المسوّقة</Txt>
          </View>
        </View>
        {[0, 1, 2].map((index) => <SkeletonBlock key={index} width={44} height={44} radius={22} />)}
      </View>
      <View style={styles.shellPage}>
        <SkeletonBlock height={188} radius={corners.xl} />
        <HomeCatalogTemplate productWidth={productWidth} />
      </View>
      <BottomNav selected="home" disabled orderDisabled attention={false} select={() => {}} newOrder={() => {}} />
    </View>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1 },
  // The app lays rows out right to left with row-reverse (rtlRow) in an LTR root, so a column's lines sit against its right edge, like
  // the text they stand for.
  flexGap: { flex: 1, minWidth: 0, gap: space.xs, alignItems: "flex-end" },
  center: { textAlign: "center" },
  stretch: { alignSelf: "stretch" },
  gapTop: { marginTop: 4 },
  spread: { ...rtlRow, justifyContent: "space-between", alignItems: "center", gap: space.sm },
  // ProductTile
  tile: { flex: 1, borderWidth: 1, borderColor: color.line, borderRadius: radius.lg, backgroundColor: color.surface, overflow: "hidden" },
  tileOpen: { padding: space.sm, gap: space.sm },
  square: { height: undefined, aspectRatio: 1 },
  tileCopy: { paddingHorizontal: 3, gap: space.xs, alignItems: "flex-end" },
  name: { minHeight: 43, gap: 7, paddingTop: 3, alignSelf: "stretch", alignItems: "flex-end" },
  tileFooter: { minHeight: touch, justifyContent: "center", paddingHorizontal: space.sm, borderTopWidth: 1, borderColor: color.line },
  row: { ...rtlRow, alignItems: "center", paddingLeft: space.xs },
  rowOpen: { ...rtlRow, flex: 1, alignItems: "center", gap: space.md, padding: space.sm },
  rowCopy: { flex: 1, minWidth: 0, gap: 7, alignItems: "flex-end" },
  rowActions: { paddingLeft: 2 },
  gridRow: { ...rtlRow, alignItems: "stretch" },
  cell: { flex: 1, minWidth: 0, padding: space.xs },
  // OrderCard
  record: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.lg, padding: space.md, gap: space.sm, marginBottom: space.sm },
  badgeColumn: { alignItems: "flex-start", gap: space.xs },
  // Product page
  page: { flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" },
  content: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  deck: { paddingHorizontal: 10 },
  keys: { ...rtlRow, gap: space.xs },
  title: { gap: space.sm, alignItems: "flex-end" },
  titleActions: { ...rtlRow, gap: space.xs, alignItems: "center" },
  priceCard: { borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, padding: space.md, backgroundColor: color.surface, gap: space.md },
  equation: { ...rtlRow, gap: space.sm, alignItems: "flex-end" },
  term: { flex: 1, gap: space.xs, alignItems: "center" },
  earning: { ...rtlRow, justifyContent: "space-between", paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderColor: color.line },
  description: { borderTopWidth: 1, borderColor: color.line, gap: space.sm, paddingTop: space.md, alignItems: "flex-end" },
  action: { paddingTop: space.md, paddingBottom: space.sm, paddingHorizontal: space.lg, gap: space.xs, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  actionRow: { ...rtlRow, gap: space.md, alignItems: "center" },
  stacked: { flexDirection: "column", alignItems: "stretch", gap: space.xs },
  actionButton: { flex: 1.15 },
  cart: { padding: space.lg, gap: space.md },
  // Home (Home.tsx)
  homeSections: { gap: space.md },
  shell: { flex: 1, backgroundColor: color.ivory },
  shellHeader: { ...rtlRow, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm, minHeight: 64 },
  shellTitle: { ...rtlRow, flex: 1, minWidth: 0, gap: space.sm },
  wordmark: { fontFamily: font.wordmark, fontSize: 19, lineHeight: 26, letterSpacing: 0.2, writingDirection: "ltr" },
  shellPage: { flex: 1, overflow: "hidden", paddingHorizontal: space.lg, gap: space.md },
  homeCategoryArea: { marginHorizontal: -space.lg, marginTop: -space.xs, gap: space.xs },
  homeGutter: { paddingHorizontal: space.lg },
  homeTitle: { ...rtlRow, minHeight: touch, alignItems: "center" },
  homeRail: { ...rtlRow, gap: space.sm, overflow: "hidden" },
  homeCategory: { ...rtlRow, width: 170, minHeight: touch + space.lg, backgroundColor: color.surface, borderWidth: 1, borderColor: color.line, borderRadius: corners.md, padding: space.sm, gap: space.sm },
  homeProduct: { backgroundColor: color.surface, borderColor: color.line, borderWidth: 1, borderRadius: corners.lg, padding: space.sm, gap: space.xs, alignItems: "flex-end" },
  homeProductPhoto: { height: undefined, aspectRatio: 1.4 },
  // A region that could not load
  problem: { alignItems: "center", gap: space.sm, paddingVertical: space.xl, paddingHorizontal: space.lg },
  problemIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: color.warningSoft, alignItems: "center", justifyContent: "center" },
}));
