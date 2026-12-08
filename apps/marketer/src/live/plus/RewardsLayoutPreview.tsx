// «طريقة عرض الجوائز» and «طريقة عرض الاستثمار» in «تفضيلات العرض»: the two views (of the rewards store, and of
// «استثماري المختار» with «الفرص الجماعية») as two choice tiles, each with a small drawing of what it looks like
// (owner's brief, 6 December 2026). The cards: a backdrop fading into the surface, a card in
// the middle and the edges of its neighbours leaning outwards. The list: three rows with a thumbnail, two lines and the
// heart. Drawn in the palette of the chosen theme, never in pictures, so every theme previews itself. Both drawings rest
// in their settled pose; when a tile is chosen its drawing plays its view once (the cards slide one step, the rows settle
// in); reduced motion keeps it still.
import React, { useEffect, useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Check, Heart } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { useFeedback } from "../../design/Feedback";
import { EASE_OUT } from "../../design/motion";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { rewardsLayouts, type RewardsLayout } from "../storefront/preferences";

const details: Record<RewardsLayout, string> = {
  cards: "معرض متحرك بالسحب",
  list: "صفوف مختصرة",
};

type ChoiceProps = { value: RewardsLayout; onChange: (next: RewardsLayout) => void; disabled?: boolean };

export function RewardsLayoutChoice(p: ChoiceProps) {
  return <LayoutChoice {...p} title="طريقة عرض الجوائز" caption="في متجر NatureCare Plus، لكل الفلاتر ونتائج البحث. تبدّلينها من المتجر أيضاً." testID="rewards-layout" hearts />;
}

export function InvestLayoutChoice(p: ChoiceProps) {
  return <LayoutChoice {...p} title="طريقة عرض الاستثمار" caption="في «استثماري المختار» و«الفرص الجماعية». تبدّلينها من الشاشتين أيضاً." testID="invest-layout" />;
}

/** `hearts`: the rows of the list drawing carry the favourite heart (the rewards store has one; the investment rows do not). */
function LayoutChoice({ value, onChange, disabled, title, caption, testID, hearts = false }: ChoiceProps & { title: string; caption: string; testID: string; hearts?: boolean }) {
  const s = useStyles();
  return (
    <View style={s.wrap}>
      <View style={s.head}>
        <Txt style={{ fontFamily: font.bold }}>{title}</Txt>
        <Txt kind="caption" tone="soft">{caption}</Txt>
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={title} style={s.tiles}>
        {(Object.keys(rewardsLayouts) as RewardsLayout[]).map((key) => (
          <Tile key={key} layout={key} active={key === value} disabled={disabled} onPress={() => onChange(key)} testID={`${testID}-${key}`} hearts={hearts} />
        ))}
      </View>
    </View>
  );
}

function Tile({ layout, active, disabled, onPress, testID, hearts }: { layout: RewardsLayout; active: boolean; disabled?: boolean; onPress: () => void; testID: string; hearts: boolean }) {
  const c = usePalette();
  const s = useStyles();
  const tick = useFeedback();
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={rewardsLayouts[layout]} accessibilityHint={details[layout]}
      accessibilityState={{ checked: active, disabled }} aria-checked={active} disabled={disabled} testID={testID}
      onPress={() => { if (!active) { tick(); onPress(); } }}
      style={({ pressed }) => [s.tile, { borderColor: active ? c.brand : c.line, borderWidth: active ? 2 : 1 }, pressed && { transform: [{ scale: 0.98 }] }]}>
      <View style={s.drawing} accessible={false} importantForAccessibility="no-hide-descendants">
        {layout === "cards" ? <CardsDrawing play={active} /> : <ListDrawing play={active} hearts={hearts} />}
      </View>
      <View style={[rtlRow, { gap: 6, justifyContent: "flex-start" }]}>
        <View style={[s.check, active ? { backgroundColor: c.brand, borderColor: c.brand } : { borderColor: c.lineStrong }]}>
          {active && <Check size={12} color={c.onBrand} strokeWidth={3} aria-hidden />}
        </View>
        <Txt kind="small" tone={active ? "brand" : "ink"} style={{ fontFamily: font.bold }}>{rewardsLayouts[layout]}</Txt>
      </View>
      <Txt kind="caption" tone="soft" numberOfLines={2}>{details[layout]}</Txt>
    </Pressable>
  );
}

/** Both drawings rest in their settled pose (each view previews itself before she picks it); a tile plays its view once
 * when it becomes the chosen one. Reduced motion: no replay. */
function usePlay(play: boolean) {
  const t = useSharedValue(1);
  const was = useRef(play);
  useEffect(() => {
    if (play && !was.current) {
      t.set(withSequence(withTiming(0, { duration: 0, reduceMotion: ReduceMotion.System }), withTiming(1, { duration: 520, easing: EASE_OUT, reduceMotion: ReduceMotion.System })));
    }
    was.current = play;
  }, [play, t]);
  return t;
}

function CardsDrawing({ play }: { play: boolean }) {
  const c = usePalette();
  const s = useStyles();
  const t = usePlay(play);
  // The middle card arrives from the left (the next reward, in Arabic) and stands straight; the old one leans away right.
  const middle = useAnimatedStyle(() => ({ transform: [{ translateX: (1 - t.get()) * -22 }, { rotate: `${(1 - t.get()) * -6}deg` }] }));
  const backdrop = useAnimatedStyle(() => ({ opacity: 0.55 + t.get() * 0.45 }));
  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View style={[s.backdrop, backdrop]}>
        <LinearGradient colors={[c.gold, c.brandSoft]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={[`${c.surfaceAlt}00`, c.surfaceAlt]} locations={[0.25, 1]} style={StyleSheet.absoluteFill} />
      </Animated.View>
      <View style={[s.miniCard, s.side, { right: -18, transform: [{ rotate: "6deg" }] }]}><View style={s.miniPicture} /></View>
      <View style={[s.miniCard, s.side, { left: -18, transform: [{ rotate: "-6deg" }] }]}><View style={s.miniPicture} /></View>
      <Animated.View style={[s.miniCard, s.centre, middle]}>
        <View style={s.miniPicture} />
        <View style={[s.line, { width: "80%" }]} />
        <View style={[s.line, { width: "50%", backgroundColor: c.brand }]} />
      </Animated.View>
      <View style={s.button} />
    </View>
  );
}

function ListDrawing({ play, hearts }: { play: boolean; hearts: boolean }) {
  const c = usePalette();
  const t = usePlay(play);
  return (
    <View style={[StyleSheet.absoluteFill, { padding: 8, gap: 6, justifyContent: "center" }]}>
      {[0, 1, 2].map((row) => <ListRow key={row} row={row} t={t} heart={c.brand} showHeart={hearts} />)}
    </View>
  );
}

function ListRow({ row, t, heart, showHeart }: { row: number; t: SharedValue<number>; heart: string; showHeart: boolean }) {
  const s = useStyles();
  // The rows settle in one after the other (a 60 ms offset each).
  const style = useAnimatedStyle(() => {
    const local = Math.max(0, Math.min(1, t.get() * 1.4 - row * 0.2));
    return { opacity: 0.4 + local * 0.6, transform: [{ translateY: (1 - local) * 6 }] };
  });
  return (
    <Animated.View style={[s.row, style]}>
      <View style={s.thumb} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={[s.line, s.lineStart, { width: "85%" }]} />
        <View style={[s.line, s.lineStart, { width: "55%", backgroundColor: heart }]} />
      </View>
      {showHeart && <Heart size={10} color={heart} strokeWidth={2.4} aria-hidden />}
    </Animated.View>
  );
}

const useStyles = themedStyles((c) => StyleSheet.create({
  wrap: { paddingHorizontal: space.md, paddingVertical: space.md, gap: space.sm },
  head: { gap: 1 },
  tiles: { ...rtlRow, alignItems: "stretch", gap: space.sm },
  tile: { flex: 1, minWidth: 0, borderRadius: radius.md, borderCurve: "continuous", padding: space.sm, gap: 4, backgroundColor: c.surface },
  drawing: { height: 104, borderRadius: radius.sm, overflow: "hidden", backgroundColor: c.surfaceAlt },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, height: 64 },
  miniCard: { position: "absolute", top: 14, width: 46, height: 66, borderRadius: 7, backgroundColor: c.surface, padding: 4, gap: 3, borderWidth: 1, borderColor: c.line },
  side: { opacity: 0.85 },
  centre: { left: "50%", marginLeft: -23 },
  miniPicture: { height: 30, borderRadius: 4, backgroundColor: c.goldSoft },
  line: { height: 4, borderRadius: 2, backgroundColor: c.lineStrong, alignSelf: "center" },
  lineStart: { alignSelf: "flex-end" },
  button: { position: "absolute", bottom: 8, alignSelf: "center", width: 40, height: 8, borderRadius: 4, backgroundColor: c.brand },
  row: { ...rtlRow, gap: 6, padding: 5, borderRadius: 6, backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
  thumb: { width: 18, height: 18, borderRadius: 4, backgroundColor: c.goldSoft },
  check: { width: 18, height: 18, borderRadius: radius.pill, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
}));
