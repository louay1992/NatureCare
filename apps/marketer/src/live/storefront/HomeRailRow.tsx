// Shared catalogue rail: the products entry and the home tab draw the same header, cards and entrance wave.
import { Comparison } from "../collection/SellingModes";
import { cardPass } from "../imageCache/idlePass";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { Easing, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { ArrowLeft, BadgePercent, Flame, FolderHeart, Heart, Pin, Sprout } from "lucide-react-native";
import { duration, offerTagColors, useUITheme } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { BrandIcon } from "../../design/icons";
import { productsCount } from "../invest/labels";
import type { Product } from "../model";
import { rtlRow } from "./controls";
import { RtlRail } from "./RtlRail";
import { railEntrance, type HomeRail } from "./productsHome";

const settleCurve = Easing.bezier(0.16, 1, 0.3, 1);

/** The rails' first wave: «waiting» until the entry is first on screen with a rail, «playing» once, «played» from the moment
 *  the rails step aside (a category or a search). Rails drawn after that settle with the grid instead. */
export type Wave = "waiting" | "playing" | "played";

/** One element's part in the rails' wave (railEntrance): it rises `rise` dp and fades in after `delay`. Reduced motion (the
 *  system's or the browser's, followed live) and anything drawn after the wave show it in place. Never blocks a press. */
function Arrive({ wave, reduced, delay, duration: ms, rise, style, children }: {
  wave: Wave; reduced: boolean; delay: number; duration: number; rise: number; style?: object; children: React.ReactNode;
}) {
  const progress = useSharedValue(wave === "played" || reduced ? 1 : 0);
  useEffect(() => {
    if (wave === "waiting" && !reduced) return;
    if (wave !== "playing" || reduced) { progress.set(1); return; }
    progress.set(withDelay(delay, withTiming(1, { duration: ms, easing: settleCurve, reduceMotion: ReduceMotion.System })));
  }, [wave, reduced, delay, ms, progress]);
  const enter = useAnimatedStyle(() => ({ opacity: progress.get(), transform: [{ translateY: (1 - progress.get()) * rise }] }));
  return <Animated.View style={[style, enter]}>{children}</Animated.View>;
}

/** One of the entry's rails: its mark, title and the window it covers, «عرض الكل», then a right-to-left row of shop cards
 *  with the next one peeking at the left edge (railCardWidth). Its cards leave out the tag its title already says. */
export function HomeRailRow({ selling, rail, order, wave, reduced, cardWidth, gutter, showWindow, seeAll, card, testIDPrefix = "" }: {
  selling?:boolean; rail: HomeRail; order: number; wave: Wave; reduced: boolean; cardWidth: number; gutter: number; showWindow: boolean;
  seeAll: (rail: HomeRail) => void; card: (product: Product, slot: HomeRail["key"]) => React.ReactNode; testIDPrefix?: string;
}) {
  const color = usePalette();
  const styles = useStyles();
  // Leave the full track measurable, but only mount nearby cards. Keep
  // visited cards to avoid changes in rail height and repeated downloads.
  const [reached, setReached] = React.useState(0);
  // Keep a short offer strip complete, including the end card across narrow and wide layouts.
  // Longer strips still mount progressively as the reader moves away from the RTL origin.
  const viewport = useWindowDimensions();
  const compact = viewport.height<=660 && viewport.width<500;
  const visible = Math.max(rail.key === "offers" ? 5 : 4, Math.ceil((viewport.width - gutter) / (cardWidth + 10)) + 1);
  const lead = railEntrance(order, 0, duration.enter, duration.stagger);
  const popular = rail.key === "popular";
  const offers = rail.key === "offers";
  const own = rail.key === "own";
  const name = rail.id ?? rail.key;
  const deal = offerTagColors(useUITheme(), "deal");
  const hint = own ? "يفتح القائمة كاملة" : offers ? "يفتح كل المنتجات، العروض أولاً" : popular ? "يفتح كل المنتجات، الأكثر طلباً أولاً" : "يفتح كل المنتجات، الأحدث أولاً";
  return (
    <View style={[styles.rail,selling && {paddingBottom:18,marginBottom:0}]} testID={`${testIDPrefix}rail-${name}`}>
      {/* The header is decoration in the wave: it fades with the rail's first card and does not move. */}
      <Arrive wave={wave} reduced={reduced} delay={lead.delay} duration={duration.feedback} rise={0} style={[styles.section, { paddingHorizontal: gutter },selling&&{minHeight:compact?38:viewport.width>=990?54:46,marginTop:0}]}>
        <View style={styles.sectionTitle}>
          {!selling && <View style={[styles.railMark, offers ? { backgroundColor: deal.fill } : popular || rail.id === "picks" ? styles.railMarkGold : styles.railMarkBrand]} accessible={false} importantForAccessibility="no-hide-descendants">
            {own ? (rail.id === "pins" ? <Pin size={15} color={color.goldInk} fill={color.goldInk} strokeWidth={2.2} aria-hidden />
              : rail.id === "picks" ? <Heart size={15} color={color.goldInk} fill={color.goldInk} strokeWidth={2.2} aria-hidden />
              : <FolderHeart size={15} color={color.brand} strokeWidth={2.2} aria-hidden />)
              : offers ? <BadgePercent size={15} color={deal.ink} strokeWidth={2.2} aria-hidden />
              : popular ? <Flame size={15} color={color.goldInk} strokeWidth={2.2} aria-hidden /> : <Sprout size={15} color={color.brand} strokeWidth={2.2} aria-hidden />}
          </View>}
          <Txt kind="heading" accessibilityRole="header" style={[styles.bold, styles.sectionName,selling&&{fontSize:compact?18:viewport.width>=990?22:20,lineHeight:compact?27:31}]} testID={`${testIDPrefix}rail-title-${name}`}
            accessibilityLabel={rail.window ? `${rail.title}، ${rail.window}` : undefined}>{rail.title}</Txt>
          {selling && popular && <Comparison items={rail.items} />}
          {!selling && showWindow && !!rail.window && <Txt kind="caption" tone="soft" numberOfLines={1} style={styles.railWindow} accessible={false}>{rail.window}</Txt>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={`عرض الكل: ${rail.title}`}
          accessibilityHint={hint}
          onPress={() => seeAll(rail)} testID={`${testIDPrefix}see-all-${name}`} hitSlop={{ top: 6, bottom: 6 }} style={({ pressed }) => [styles.seeAll, pressed && styles.pressed]}>
          <Txt kind="small" tone="brand" style={styles.bold}>عرض الكل</Txt>
          <BrandIcon name="arrow" classic={{ draw: () => <ArrowLeft size={16} color={color.brand} aria-hidden /> }} size={16} color={color.brand} />
        </Pressable>
      </Arrive>
      <RtlRail fade={selling ? undefined:color.ivory} scrollEventThrottle={48} onScroll={({ nativeEvent: e }) => {
        cardPass.scroll();
        const moved = Math.max(0, e.contentSize.width - e.layoutMeasurement.width - e.contentOffset.x);
        const index = Math.ceil(moved / (cardWidth + 10));
        if (index > reached) setReached(old => Math.max(old, index));
      }} contentContainerStyle={[styles.railStrip, { paddingHorizontal: gutter }, selling && {gap:13,flexGrow:1}]}
        accessibilityLabel={`${rail.title}، ${productsCount(rail.items.length)}`}>
        {rail.items.map((product, index) => {
          if (index >= visible + reached) return <View key={product.id} style={{ width: cardWidth }} />;
          const step = railEntrance(order, index, duration.enter, duration.stagger);
          return (
            <Arrive key={product.id} wave={wave} reduced={reduced} delay={step.delay} duration={step.duration} rise={step.rise} style={{ width: cardWidth }}>
              {card(product, rail.key)}
            </Arrive>
          );
        })}
      </RtlRail>
      {selling && <View style={{position:"absolute",bottom:0,left:gutter,right:gutter,height:1,backgroundColor:color.line}} />}
    </View>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.8 },
  rail: { marginBottom: space.sm },
  railStrip: { gap: 10, paddingBottom: 4, paddingTop: 2 },
  railMark: { width: 26, height: 26, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  railMarkBrand: { backgroundColor: color.brandSoft },
  railMarkGold: { backgroundColor: color.goldSoft },
  railWindow: { flexShrink: 1 },
  section: { ...rtlRow, justifyContent: "space-between", gap: space.sm, marginTop: 2, minHeight: 36 },
  sectionTitle: { ...rtlRow, flex: 1, minWidth: 0, gap: space.sm },
  sectionName: { flexShrink: 1 },
  // The visible 36dp row keeps a 48dp touch target through hit slop.
  seeAll: { ...rtlRow, minHeight: 36, gap: 4, paddingHorizontal: space.xs },
}));
