// «نمط الأيقونات» in التفضيلات ← المظهر (owner's brief §3): two cards side by side, each with a real mini preview of the
// gear, the bell, the bag and the eye in its style, the choice marked by its text and a check, and a control that plays
// the animated preview. Choosing a card only changes her draft (the sheet's «N تغييرات» bar applies or discards it); the
// preview never changes what is saved, and the card of the saved style says so while the draft differs.
//
// Motion: choosing «متحرّك وتفاعلي» plays its preview once (explanation); «تشغيل المعاينة» plays it again on demand. The
// four icons start 160 ms apart (gear, bell, bag, eye), each with its own character; nothing loops. The gear also turns
// one tooth whenever another appearance choice changes (adjust). Under reduced motion the preview shows the end states.
import React, { useEffect, useReducer, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Check, Eye, Play, Settings } from "lucide-react-native";
import Animated, { FadeIn, ReduceMotion, ZoomIn } from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { Button, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { continuous, font, radius, space, touch } from "../../design/tokens";
import { iconStyleNotes, iconStyles, type IconStyle } from "../../design/appearance";
import { CartMark } from "../../design/CartMark";
import { motionDuration, useReducedMotionSetting } from "../../design/motion";
import { BagGlyph, BellGlyph, EyeDemo, GearIcon, IconBadge, bagBeat, iconTiming } from "../../design/icons";
import { bagReducer, initialBag } from "../../design/icons/bag";
import { BELL_BATCH_MS, bellReducer, initialBell } from "../../design/icons/bell";
import type { BagShape } from "../../design/icons/bag";
import { rtlRow } from "../storefront/controls";

const order: IconStyle[] = ["classic", "animated"];
const GAP = 160;

export function IconStyleCards({ value, saved, busy, cartShape, onChange }: {
  /** Her current choice (the draft). */
  value: IconStyle;
  /** What is saved for this account. */
  saved: IconStyle;
  busy: boolean;
  cartShape: BagShape;
  onChange: (style: IconStyle) => void;
}) {
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const [demo, setDemo] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => setPlaying(false), reduced ? 400 : GAP * 3 + 1500);
    return () => clearTimeout(timer);
  }, [playing, demo, reduced]);
  // The counts both cards show. Each play adds one notice, then one piece, in both cards at the same moment: the
  // classic card changes in place, the animated one with its motion, so the two always show the same states.
  const [counts, setCounts] = useState<PreviewCounts>(PREVIEW);
  useEffect(() => {
    if (!demo) return;
    const timers = [
      setTimeout(() => setCounts((c) => ({ ...c, unread: c.unread + 1 })), GAP),
      setTimeout(() => setCounts((c) => ({ ...c, pieces: c.pieces + 1 })), GAP * 2),
    ];
    return () => timers.forEach(clearTimeout);
  }, [demo]);
  const play = () => { setDemo((n) => n + 1); setPlaying(true); };
  // Choosing the animated style shows what it does, once per choice.
  const choose = (style: IconStyle) => {
    onChange(style);
    if (style === "animated" && value !== "animated") play();
  };
  return (
    <View style={styles.section}>
      <Txt kind="heading" accessibilityRole="header">نمط الأيقونات</Txt>
      <View style={styles.cards} accessibilityRole="radiogroup" accessibilityLabel="نمط الأيقونات">
        {order.map((style) => <StyleCard key={style} style={style} selected={value === style} savedHere={saved === style && value !== saved}
          busy={busy} demo={style === "animated" ? demo : 0} counts={counts} cartShape={cartShape} onPress={() => choose(style)} />)}
      </View>
      <View style={styles.playRow}>
        <Button small variant="ghost" icon={Play} title={playing ? "تُعرض المعاينة…" : reduced ? "عرض الحالات" : "تشغيل المعاينة"}
          hint="يعرض حركة النمط المتحرّك دون تغيير اختيارك" disabled={playing} onPress={play} />
        <Txt kind="caption" tone="soft" style={styles.flex}>{reduced
          ? "الحركة مخففة على هذا الهاتف، فتظهر الحالات مباشرة. المعاينة لا تغيّر المحفوظ."
          : "المعاينة لا تغيّر المحفوظ قبل الاعتماد."}</Txt>
      </View>
    </View>
  );
}

function StyleCard({ style, selected, savedHere, busy, demo, counts, cartShape, onPress }: {
  style: IconStyle; selected: boolean; savedHere: boolean; busy: boolean; demo: number; counts: PreviewCounts; cartShape: BagShape; onPress: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const label = `${iconStyles[style]}، ${iconStyleNotes[style]}${style === "classic" ? "، الافتراضي" : ""}`;
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} aria-checked={selected} accessibilityState={{ checked: selected, disabled: busy }}
      disabled={busy} onPress={onPress} testID={`icon-style-${style}`}
      style={({ pressed }) => [styles.card, selected && styles.cardSelected, pressed && styles.pressed]}>
      <View style={[styles.strip, selected && styles.stripSelected]} aria-hidden>
        {style === "classic" ? <ClassicStrip counts={counts} shape={cartShape} />
          : <AnimatedStrip demo={demo} counts={counts} shape={cartShape} halo={selected ? color.surface : color.surfaceAlt} />}
      </View>
      <View style={styles.titleRow}>
        <View style={[styles.mark, selected && styles.markOn]}>
          {selected && <Animated.View entering={reduced ? undefined : ZoomIn.duration(motionDuration.feedback).reduceMotion(ReduceMotion.System)}>
            <Check size={13} strokeWidth={3} color={color.onBrand} aria-hidden />
          </Animated.View>}
        </View>
        <Txt style={styles.title} numberOfLines={2}>{iconStyles[style]}</Txt>
      </View>
      <Txt kind="caption" tone="soft">{iconStyleNotes[style]}</Txt>
      <View style={styles.tags}>
        {/* The tag arrives with the check (one choice, one beat). */}
        {selected && <Animated.View entering={reduced ? undefined : FadeIn.duration(motionDuration.feedback).reduceMotion(ReduceMotion.System)} style={styles.tagOn}>
          <Txt kind="caption" style={styles.tagOnText}>مختار</Txt>
        </Animated.View>}
        {style === "classic" && <Txt kind="caption" tone="soft">الافتراضي</Txt>}
        {savedHere && <Txt kind="caption" tone="brand" testID="icon-style-saved">المحفوظ حالياً</Txt>}
      </View>
    </Pressable>
  );
}

/** The four icons of the preview in the same states in both cards: the gear at rest, the bell with 2 unread, the bag
 *  holding 2 pieces, the eye open (amounts shown). Only the drawing and its motion differ. */
type PreviewCounts = { unread: number; pieces: number };
const PREVIEW: PreviewCounts = { unread: 2, pieces: 2 };

/** The current icons, as they are in the app (static: classic icons only answer a press). */
function ClassicStrip({ counts, shape }: { counts: PreviewCounts; shape: BagShape }) {
  const color = usePalette();
  const styles = useStyles();
  return <>
    <View style={styles.cell}><Settings size={20} strokeWidth={1.8} color={color.ink} /></View>
    <View style={styles.cell}>
      {/* The drawn bell of the header (NotificationBell) with unread, still, and its badge. */}
      <Svg width={27} height={27} viewBox="0 0 40 40" fill="none">
        <Path d="M10 18a10 10 0 0120 0v7l4 5H6l4-5z" stroke={color.brand} strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill={color.brandSoft} />
        <Path d="M16 34a5 5 0 008 0M20 5V3" stroke={color.brand} strokeWidth={2.3} strokeLinecap="round" />
        <Path d="M5 11L3 8M35 11l2-3" stroke={color.brand} strokeWidth={2} strokeLinecap="round" />
        <Circle cx={29} cy={8} r={3} fill={color.gold} />
      </Svg>
      <View style={[styles.miniBadge, styles.classicBadge, { backgroundColor: color.danger }]}><Txt kind="caption" maxFontSizeMultiplier={1} style={[styles.classicCount, { color: color.surface }]}>{counts.unread}</Txt></View>
    </View>
    <View style={styles.cell}>
      <CartMark count={counts.pieces} icon={shape} />
      <View style={[styles.miniBadge, styles.classicBadge, { backgroundColor: color.brand }]}><Txt kind="caption" maxFontSizeMultiplier={1} style={[styles.classicCount, { color: color.onBrand }]}>{counts.pieces}</Txt></View>
    </View>
    <View style={styles.cell}><Eye size={20} strokeWidth={1.8} color={color.brand} /></View>
  </>;
}

/** The family's icons, playing their preview: the gear enters and adjusts, one new notice rings the bell, the bag
 *  receives one product, the eye hides and shows again. One step per play; synthetic events, never her data. */
function AnimatedStrip({ demo, counts, shape, halo }: { demo: number; counts: PreviewCounts; shape: BagShape; halo: string }) {
  const color = usePalette();
  const styles = useStyles();
  const notices = (count: number) => Array.from({ length: count }, (_, i) => ({ id: "demo-" + i, read_at: null }));
  // Mounted again (a theme or text size change), it starts from the counts both cards already show, without motion.
  const [bell, ring] = useReducer(bellReducer, undefined, () => ({ ...initialBell(counts.unread), seen: new Set(notices(counts.unread).map((n) => n.id)) }));
  const [bag, fill] = useReducer(bagReducer, undefined, () => initialBag(counts.pieces, counts.pieces));
  const [beat, setBeat] = useState(0);
  // The preview's own clock: every play is a fresh arrival that rings, however soon she plays it again.
  const arrivals = useRef(0);
  const shown = useRef(counts);
  useEffect(() => {
    if (counts.unread === shown.current.unread) return;
    shown.current = { ...shown.current, unread: counts.unread };
    arrivals.current += 1;
    ring({ type: "notices", notices: notices(counts.unread), unread: counts.unread, at: arrivals.current * (BELL_BATCH_MS + 1) });
    setBeat((b) => b + 1);
  }, [counts.unread]);
  useEffect(() => {
    if (counts.pieces === shown.current.pieces) return;
    shown.current = { ...shown.current, pieces: counts.pieces };
    fill({ type: "observe", count: counts.pieces, lines: counts.pieces, at: Date.now() });
  }, [counts.pieces]);
  const impact = bag.seq ? { seq: bag.seq, motion: bag.motion } : undefined;
  return <>
    <View style={styles.cell}><GearIcon size={22} color={color.brand} demo={demo} adjusts saves testID="preview-gear" /></View>
    <View style={styles.cell}>
      <BellGlyph state={bell} size={24} color={color.brand} halo={halo} testID="preview-bell" />
      <View style={styles.miniBadge}><IconBadge count={bell.unread} tone="danger" beat={beat ? { kind: "pulse", seq: beat } : undefined} /></View>
    </View>
    <View style={styles.cell}>
      <BagGlyph state={bag} impact={impact} shape={shape} size={24} color={color.brand} testID="preview-bag" />
      <View style={styles.miniBadge}><IconBadge count={bag.count} tone="brand" beat={impact ? bagBeat(impact) : undefined} /></View>
    </View>
    <View style={styles.cell}><EyeDemo demo={demo} delay={GAP * 3} size={22} color={color.brand} halo={halo} /></View>
  </>;
}

/** One icon of each style for the review row «نمط الأيقونات: كلاسيكي ← متحرّك وتفاعلي». The animated gear follows the real
 *  save: the loading path while «اعتماد المظهر» runs, a recoil if it fails. */
export function IconStyleMini({ style }: { style: IconStyle }) {
  const color = usePalette();
  return style === "animated" ? <GearIcon size={20} color={color.brand} saves testID="review-gear" />
    : <Settings size={18} strokeWidth={1.8} color={color.ink} aria-hidden />;
}

export const iconPreviewTiming = { gap: GAP, total: GAP * 3 + iconTiming.state + 520 };

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  section: { gap: space.sm },
  cards: { ...rtlRow, alignItems: "stretch", flexWrap: "wrap", gap: space.sm },
  card: { flexBasis: "46%", flexGrow: 1, minWidth: 150, minHeight: touch, padding: space.sm, gap: space.xs,
    borderRadius: corners.md, ...continuous, borderWidth: 2, borderColor: color.lineStrong, backgroundColor: color.surface },
  cardSelected: { borderColor: color.brand, backgroundColor: color.brandSoft },
  pressed: { opacity: 0.8 },
  strip: { ...rtlRow, justifyContent: "space-around", height: 52, borderRadius: corners.sm, ...continuous, backgroundColor: color.surfaceAlt, paddingHorizontal: space.xs },
  stripSelected: { backgroundColor: color.surface },
  cell: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  // Badges at 80 % so they stay inside their own cell.
  miniBadge: { position: "absolute", top: -6, right: -6, transform: [{ scale: 0.8 }] },
  classicBadge: { minWidth: 20, height: 20, paddingHorizontal: 3, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  classicCount: { fontSize: 11, lineHeight: 17, textAlign: "center", fontFamily: font.bold, writingDirection: "ltr" },
  titleRow: { ...rtlRow, gap: space.xs, marginTop: 2 },
  mark: { width: 20, height: 20, borderRadius: radius.pill, borderWidth: 2, borderColor: color.lineStrong, alignItems: "center", justifyContent: "center" },
  markOn: { borderColor: color.brand, backgroundColor: color.brand },
  title: { fontFamily: font.bold, flex: 1, minWidth: 0 },
  tags: { ...rtlRow, gap: space.sm, flexWrap: "wrap", minHeight: 22 },
  tagOn: { paddingHorizontal: space.sm, borderRadius: radius.pill, backgroundColor: color.brand },
  tagOnText: { color: color.onBrand, fontFamily: font.bold },
  playRow: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  flex: { flex: 1, minWidth: 160 },
}));
