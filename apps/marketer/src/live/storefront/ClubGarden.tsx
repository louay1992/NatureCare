// «حديقة إنجازك»: the marketer's club progress as a small living garden. One plant per tier in tier order (the first
// tier on the right). Reached tiers are in bloom, the tier she is earning grows with her points and opens the moment
// she reaches it, and the tiers after it wait as faint outlines. It moves only for a reason: the growing plant grows
// once on arrival, a drop of water falls when points were gained since she last looked, a new tier opens with gold
// pollen, a success haptic and a toast, and a deduction folds a leaf back, honestly. Reduced motion shows the final
// state with a crossfade.
//
// It stays in the app (not packages/naturecare-ui) because it draws from the app's theme palettes, the club data and
// the app's Sheet.
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from "react-native-svg";
import Animated, { cancelAnimation, FadeIn, ReduceMotion, useAnimatedProps, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withTiming } from "react-native-reanimated";
import { useToast } from "@naturecare/ui";
import { usePalette, useCorners, useThemeName } from "../../design/Theme";
import type { Palette } from "../../design/palettes";
import { Button, Txt } from "../../design/kit";
import { font, space, touch } from "../../design/tokens";
import { formatQty } from "../../design/format";
import { useFeedback, useSuccessHaptic } from "../../design/Feedback";
import { vault } from "../vault";
import { Sheet } from "./controls";
import { RtlRail } from "./RtlRail";
import { GardenPlant, EASE_OUT, type PlantColors } from "./GardenPlant";
import { plantForm, type Origin, type PlantForm, type Species } from "./gardenArt";
import {
  GARDEN_TIMING,
  gardenHeadline,
  gardenPlants,
  gardenScripts,
  gardenSummary,
  percent,
  plantLabel,
  plantStatus,
  pointsWord,
  type GardenPlant as Plant,
  type GardenTier,
  type PlantScript,
} from "./garden";

const PLANT_H = 136;
const MIN_SLOT = 56;

const alpha = (hex: string, a: number) => {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};

function plantColors(c: Palette, night: boolean, species: Species): PlantColors {
  const light = night ? c.ink : c.surface;
  const cream = night ? c.goldInk : c.goldSoft;
  const flower: Record<Species, [string, string, string, string]> = {
    // back petals, front petals, petal edge, centre
    daisy: [light, light, alpha(c.goldInk, 0.28), c.gold],
    blossom: [cream, light, alpha(c.gold, 0.7), c.goldInk],
    tulip: [c.gold, cream, alpha(c.goldInk, 0.4), c.gold],
    crown: [c.gold, night ? c.goldInk : c.goldSoft, alpha(c.goldInk, 0.45), c.goldInk],
  };
  const [petalBack, petalFront, petalEdge, center] = flower[species];
  return {
    stem: c.brand, leafFront: c.success, leafBack: c.brand, vein: light, bud: c.success, budInner: species === "crown" ? c.gold : cream,
    petalBack, petalFront, petalEdge, center, ghost: c.brand, glow: c.gold, water: c.info, pollen: c.gold,
    seed: alpha(c.goldInk, 0.75), mound: alpha(c.goldInk, night ? 0.3 : 0.13),
  };
}

/** The sky, hills and soil bed. Static and memoised: it only redraws when the size or the theme changes. */
const Backdrop = memo(function Backdrop({ width, height, c, night }: { width: number; height: number; c: Palette; night: boolean }) {
  const soil = PLANT_H - 9;
  const wave = (y: number, amp: number, phase: number) => {
    let d = `M0 ${height} L0 ${y}`;
    for (let x = 0; x <= width; x += width / 6) d += ` Q${x + width / 12} ${y + Math.sin(x / width * 6 + phase) * amp - amp} ${x + width / 6} ${y}`;
    return d + ` L${width} ${height}Z`;
  };
  const sky = night ? [c.heroFrom, c.surface] : [c.surface, c.brandSoft];
  const sunX = 24;
  const flies = [0.22, 0.47, 0.71, 0.36, 0.86].map((f, i) => ({ x: width * f, y: 30 + ((i * 29) % 52) }));
  const stars = [0.3, 0.42, 0.58, 0.66, 0.8, 0.93, 0.5].map((f, i) => ({ x: width * f, y: 10 + ((i * 17) % 34) }));
  const tufts = Array.from({ length: Math.max(4, Math.round(width / 46)) }, (_, i) => width * ((i + 0.5) / Math.max(4, Math.round(width / 46))) + ((i * 13) % 9) - 4);
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} accessible={false} aria-hidden>
      <Defs>
        <LinearGradient id="gardenSky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={sky[0]} />
          <Stop offset="1" stopColor={sky[1]} />
        </LinearGradient>
        <LinearGradient id="gardenHillFar" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.brand} stopOpacity={night ? 0.1 : 0.07} />
          <Stop offset="0.3" stopColor={c.brand} stopOpacity={night ? 0.04 : 0.02} />
        </LinearGradient>
        <LinearGradient id="gardenHill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={c.brand} stopOpacity={night ? 0.16 : 0.13} />
          <Stop offset="0.25" stopColor={c.brand} stopOpacity={night ? 0.06 : 0.04} />
        </LinearGradient>
        <LinearGradient id="gardenSoil" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={night ? c.surfaceAlt : c.goldSoft} />
          <Stop offset="1" stopColor={night ? c.surface : c.surface} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#gardenSky)" />
      {night ? <>
        {stars.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={i % 3 ? 0.8 : 1.1} fill={c.inkSoft} opacity={0.55} />)}
        <Circle cx={sunX} cy={22} r={20} fill={alpha(c.goldInk, 0.08)} />
        <Circle cx={sunX} cy={22} r={9} fill={c.goldInk} />
        <Circle cx={sunX + 4.5} cy={18.5} r={7.8} fill={c.heroFrom} />
      </> : <>
        <Circle cx={sunX - 4} cy={18} r={30} fill={alpha(c.gold, 0.08)} />
        <Circle cx={sunX - 4} cy={18} r={18} fill={alpha(c.gold, 0.14)} />
        <Circle cx={sunX - 4} cy={18} r={10} fill={alpha(c.gold, 0.4)} />
      </>}
      <Path d={wave(soil - 34, 8, 0.6)} fill="url(#gardenHillFar)" />
      <Path d={wave(soil - 16, 5, 2.1)} fill="url(#gardenHill)" />
      <Path d={wave(soil, 2.5, 1.2)} fill="url(#gardenSoil)" stroke={alpha(c.goldInk, night ? 0.35 : 0.22)} strokeWidth={1} />
      {tufts.map((x, i) => (
        <Path key={i} d={`M${x - 3} ${soil + 1} q1 -5 ${-1.5} -8 M${x} ${soil + 1} q0 -6 1 -10 M${x + 3} ${soil + 1} q0 -4 2.5 -6`}
          stroke={alpha(c.brand, night ? 0.45 : 0.32)} strokeWidth={1.1} strokeLinecap="round" fill="none" />
      ))}
      {[0.12, 0.33, 0.61, 0.79, 0.95].map((f, i) => (
        <Ellipse key={i} cx={width * f} cy={height - 7 - (i % 2) * 6} rx={2.4 + (i % 3)} ry={1.5} fill={alpha(c.goldInk, night ? 0.25 : 0.1)} />
      ))}
      {night && flies.map((f, i) => <React.Fragment key={i}>
        <Circle cx={f.x} cy={f.y} r={4.5} fill={alpha(c.gold, 0.18)} />
        <Circle cx={f.x} cy={f.y} r={1.4} fill={c.gold} />
      </React.Fragment>)}
    </Svg>
  );
});

/** How far along the stepping-stone path between the plants she is, in stretches (one per gap between plants): whole
 * stretches for reached tiers, part of the stretch into the growing plant. Measured from the first plant (on the right). */
function trailReach(plants: Plant[]) {
  if (plants.length < 2) return 0;
  const g = plants.findIndex((p) => p.status === "growing");
  if (g === -1) return plants.length - 1;
  return g === 0 ? 0 : g - 1 + plants[g].progress;
}
const ATrailPath = Animated.createAnimatedComponent(Path);
/** The path joining the plants, drawn in gold as far as she has come. It extends on arrival with the growing plant. */
const Trail = memo(function Trail({ width, slot, count, from, to, changeAt, arrive, token, reduced, c, night }: {
  width: number; slot: number; count: number; from: number; to: number; changeAt: number; arrive: boolean; token: number; reduced: boolean; c: Palette; night: boolean;
}) {
  const total = slot * (count - 1), y = PLANT_H - 3, start = width - slot / 2;
  const drawn = useSharedValue(reduced ? to : arrive ? 0 : from);
  useEffect(() => {
    if (reduced) { drawn.set(to); return; }
    const ease = { easing: EASE_OUT, reduceMotion: ReduceMotion.System };
    const change = withDelay(Math.max(0, changeAt - (arrive ? GARDEN_TIMING.arrive : 0)), withTiming(to, { duration: GARDEN_TIMING.grow, ...ease }));
    if (arrive) {
      drawn.set(0);
      const grow = withTiming(from, { duration: GARDEN_TIMING.arrive, ...ease });
      drawn.set(from === to ? grow : withSequence(grow, change));
    } else { drawn.set(from); drawn.set(change); }
    return () => cancelAnimation(drawn);
    // Replayed per played timeline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, reduced]);
  const gold = useAnimatedProps(() => ({ strokeDashoffset: total - drawn.get() * slot, opacity: drawn.get() > 0.01 ? 1 : 0 }));
  if (count < 2) return null;
  const d = `M${start} ${y} L${start - total} ${y}`;
  return (
    <Svg width={width} height={PLANT_H + 4} style={StyleSheet.absoluteFill} accessible={false} aria-hidden>
      <Path d={d} stroke={alpha(c.goldInk, night ? 0.45 : 0.3)} strokeWidth={2.2} strokeLinecap="round" strokeDasharray="0.1 7" />
      <ATrailPath d={d} stroke={c.gold} strokeWidth={2.6} strokeLinecap="round" strokeDasharray={`${total} ${total}`} animatedProps={gold} />
    </Svg>
  );
});

/** One plant with its name: a button that opens the tier's sheet. Press feedback is a quick scale to 0.97. */
const PlantSlot = memo(function PlantSlot({ plant, width, form, colors, script, token, reduced, onPress }: {
  plant: Plant; width: number; form: PlantForm; colors: PlantColors; script: PlantScript; token: number; reduced: boolean;
  onPress: (plant: Plant) => void;
}) {
  const press = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: press.get() }] }));
  const origin = useMemo<Origin>(() => ({ x: width / 2, y: PLANT_H - 5, s: Math.max(0.6, Math.min(0.92, width / 98)) }), [width]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={plantLabel(plant)} accessibilityHint="يعرض مزايا المستوى وحالته"
      onPressIn={() => press.set(withTiming(0.97, { duration: 100, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))}
      onPressOut={() => press.set(withTiming(1, { duration: 160, easing: EASE_OUT, reduceMotion: ReduceMotion.System }))}
      onPress={() => onPress(plant)} style={{ width, minHeight: PLANT_H + 44 }}>
      <Animated.View style={style}>
        <GardenPlant form={form} origin={origin} width={width} height={PLANT_H} colors={colors} script={script} token={token}
          reduced={reduced} silhouette={plant.status === "growing"} faded={plant.status === "ghost"} />
        <View style={styles.label}>
          <Txt kind="caption" numberOfLines={1} style={[styles.center, { fontFamily: font.bold }]} tone={plant.status === "ghost" ? "soft" : "ink"}>
            {plant.tier.title}
          </Txt>
          <Txt kind="caption" numberOfLines={1} style={styles.center} tone={plant.current ? "gold" : plant.status === "growing" ? "brand" : "soft"}>
            {plant.status === "bloomed" ? plant.current ? "مستواكِ" : "مكتمل"
              // Narrow slots (many tiers at 360) keep the number alone; the button label and sheet carry the words.
              : `${width < 76 ? "" : plant.status === "growing" ? "باقي " : "عند "}${formatQty(plant.status === "growing" ? plant.remaining : plant.tier.threshold)}`}
          </Txt>
        </View>
      </Animated.View>
    </Pressable>
  );
});

export function ClubGarden({
  progress,
  compact = false,
  personalTarget = false,
  tiers,
  levelPoints,
  levelDays,
  memoryKey,
  onPlantPress,
  onNewOrder,
}: {
  progress: number;
  compact?: boolean;
  personalTarget?: boolean;
  /** Club tiers; with them (and levelPoints) the garden grows one plant per tier. */
  tiers?: GardenTier[];
  levelPoints?: number;
  levelDays?: number;
  /** Remembers the points last shown (per marketer) so a later visit can show what changed. */
  memoryKey?: string;
  /** Replaces the built-in tier sheet. */
  onPlantPress?: (tier: GardenTier) => void;
  /** Shown as «طلب جديد» in the growing plant's sheet. */
  onNewOrder?: () => void;
}) {
  const c = usePalette(), corners = useCorners(), night = useThemeName() === "night";
  const reduced = useReducedMotion();
  const toast = useToast(), success = useSuccessHaptic(), select = useFeedback();
  const club = !!tiers?.length && levelPoints != null && Number.isFinite(levelPoints);
  // Without tiers the garden is one plant for the given progress (backward compatible).
  // Keyed by content: a refresh that returns equal tiers in a new array must not replay or re-celebrate anything.
  const tiersKey = club ? JSON.stringify(tiers) : personalTarget ? "target" : "level";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const gardenTiers = useMemo<GardenTier[]>(() => club ? tiers! : [{ id: 0, title: personalTarget ? "هدفك" : "المستوى التالي", threshold: 1, benefits: "" }], [tiersKey]);
  const points = club ? levelPoints! : Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const plants = useMemo(() => gardenPlants(points, gardenTiers), [points, gardenTiers]);
  const count = plants.length;
  const forms = useMemo(() => Array.from({ length: count }, (_, i) => plantForm(i, count)), [count]);
  const colors = useMemo(() => forms.map((f) => plantColors(c, night, f.species)), [forms, c, night]);

  // What to play: the arrival (with what changed since her last visit), then each later change of points.
  const key = club && memoryKey ? "garden." + memoryKey : null;
  const [play, setPlay] = useState<{ token: number; from: number | null; to: number; arrive: boolean } | null>(null);
  const latest = useRef(points), shown = useRef<number | null>(null), celebrated = useRef<number>(undefined);
  useEffect(() => { latest.current = points; }, [points]);
  useEffect(() => {
    let live = true;
    const start = (previous: number | null) => {
      if (!live) return;
      shown.current = latest.current;
      setPlay({ token: 1, from: previous, to: latest.current, arrive: true });
      if (key) void vault.set(key, latest.current).catch(() => {});
    };
    if (key) vault.get<number>(key).then((v) => start(typeof v === "number" ? v : null), () => start(null));
    else start(null);
    return () => { live = false; };
  }, [key]);
  useEffect(() => {
    if (!play || shown.current === points) return;
    const from = shown.current;
    shown.current = points;
    setPlay((p) => ({ token: (p?.token ?? 0) + 1, from, to: points, arrive: false }));
    if (key) void vault.set(key, points).catch(() => {});
  }, [points, play, key]);
  const timeline = useMemo(() => play ? gardenScripts(play.from, play.to, gardenTiers, play.arrive) : null, [play, gardenTiers]);
  useEffect(() => {
    const party = timeline?.celebrate, token = play?.token;
    if (!party || !club || celebrated.current === token) return;
    const t = setTimeout(() => {
      celebrated.current = token;
      success();
      toast.show({ title: `أزهر مستوى جديد: ${party.tier.title}`, meaning: "done" });
    }, reduced ? 0 : party.at);
    return () => clearTimeout(t);
    // Celebrate once per played timeline.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeline]);

  const [open, setOpen] = useState<Plant>();
  const choose = useCallback((plant: Plant) => {
    select();
    if (onPlantPress && club) onPlantPress(plant.tier);
    else if (club) setOpen(plant);
  }, [select, onPlantPress, club]);

  const [width, setWidth] = useState(0);
  const measure = (e: LayoutChangeEvent) => { const w = Math.round(e.nativeEvent.layout.width); if (w !== width) setWidth(w); };
  const summary = gardenSummary(club ? plants : [], progress, personalTarget && !club);
  const growing = plants.find((p) => p.status === "growing");
  const caption = club
    ? growing ? `${percent(growing.progress)}% نحو ${growing.tier.title} · باقي ${pointsWord(growing.remaining)}` : "وصلتِ إلى أعلى مستوى تقدير"
    : `${percent(progress)}% ${personalTarget ? "من هدفك الحالي" : "نحو المستوى التالي"}`;
  const sheet = open && <TierSheet plant={plants[open.index] ?? open} form={forms[open.index]} colors={colors[open.index]} levelDays={levelDays}
    onNewOrder={onNewOrder} onClose={() => setOpen(undefined)} />;

  if (compact) {
    // The hero vignette: the plant that is growing now (or the top flower once every tier is reached).
    const focus = growing ?? plants[plants.length - 1];
    const i = focus.index;
    return (
      <View style={styles.compact}>
        <Pressable accessibilityRole="button" accessibilityLabel={plantLabel(focus)} disabled={!club} onPress={() => choose(focus)}
          style={({ pressed }) => [styles.vignette, { backgroundColor: night ? c.surfaceAlt : c.brandSoft, transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
          {play && <GardenPlant form={forms[i]} origin={VIGNETTE} width={72} height={72} colors={colors[i]} script={timeline!.scripts[i]}
            token={play.token} reduced={reduced} silhouette={focus.status === "growing"} />}
        </Pressable>
        <View style={styles.flex} accessible accessibilityLabel={summary}>
          <Txt kind="small" tone="brand">حديقة إنجازك</Txt>
          <Txt kind="heading">{club ? gardenHeadline(plants) : progress >= 1 ? "أزهرت إنجازاتك" : progress >= 0.5 ? "إنجازك ينمو" : "بداية تنمو معكِ"}</Txt>
          <Txt kind="caption" tone="soft">{caption}</Txt>
        </View>
        {sheet}
      </View>
    );
  }

  const fits = width >= plants.length * MIN_SLOT;
  const slot = width ? (fits ? width / plants.length : 68) : 0;
  const row = play && timeline && slot > 0 && (
    <Animated.View key={reduced ? play.token : 0} entering={reduced ? FadeIn.duration(220).reduceMotion(ReduceMotion.Never) : undefined} style={styles.row}>
      {club && <Trail width={slot * plants.length} slot={slot} count={plants.length} from={trailReach(timeline.before)} to={trailReach(timeline.after)}
        changeAt={timeline.changeAt} arrive={play.arrive} token={play.token} reduced={reduced} c={c} night={night} />}
      {plants.map((plant, i) => (
        <PlantSlot key={plant.tier.id} plant={plant} width={slot} form={forms[i]} colors={colors[i]} script={timeline!.scripts[i]}
          token={play.token} reduced={reduced} onPress={choose} />
      ))}
    </Animated.View>
  );
  return (
    <View style={{ gap: space.sm }}>
      <View accessible accessibilityRole="summary" accessibilityLabel={summary}>
        <Txt kind="small" tone="brand">حديقة إنجازك</Txt>
        <Txt kind="heading">{club ? gardenHeadline(plants) : progress >= 1 ? "أزهرت إنجازاتك" : "بداية تنمو معكِ"}</Txt>
        <Txt kind="caption" tone="soft">{caption}</Txt>
      </View>
      <View onLayout={measure} style={[styles.scene, { borderRadius: corners.md, backgroundColor: night ? c.surfaceAlt : c.surface, borderColor: c.line }]}>
        {width > 0 && <Backdrop width={fits ? width : slot * plants.length} height={PLANT_H + 46} c={c} night={night} />}
        {fits ? row : <RtlRail>{row}</RtlRail>}
      </View>
      {sheet}
    </View>
  );
}
const VIGNETTE: Origin = { x: 36, y: 67, s: 0.55 };

function TierSheet({ plant, form, colors, levelDays, onNewOrder, onClose }: {
  plant: Plant; form: PlantForm; colors: PlantColors; levelDays?: number; onNewOrder?: () => void; onClose: () => void;
}) {
  const c = usePalette(), corners = useCorners(), night = useThemeName() === "night";
  const still = useMemo<PlantScript>(() => ({ from: plant.life, steps: [] }), [plant.life]);
  const tone = plant.status === "bloomed" ? (plant.current ? c.goldInk : c.success) : plant.status === "growing" ? c.brand : c.inkSoft;
  return (
    <Sheet title={plant.tier.title} onClose={onClose}>
      <View style={{ gap: space.md }}>
        <View style={styles.sheetHead}>
          <View style={[styles.vignette, { backgroundColor: night ? c.surfaceAlt : c.brandSoft }]}>
            <GardenPlant form={form} origin={VIGNETTE} width={72} height={72} colors={colors} script={still} token={0} reduced
              silhouette={plant.status === "growing"} faded={plant.status === "ghost"} />
          </View>
          <View style={[styles.pill, { borderRadius: corners.sm, backgroundColor: plant.current ? c.goldSoft : plant.status === "ghost" ? c.surfaceAlt : c.brandSoft }]}>
            <Txt kind="small" style={{ color: tone, fontFamily: font.bold }}>{plantStatus(plant)}</Txt>
          </View>
        </View>
        <Txt kind="body">{plant.tier.threshold > 0 ? `يبدأ هذا المستوى عند ${pointsWord(plant.tier.threshold)} إنجاز.` : "مستوى البداية لكل مسوّقة في النادي."}</Txt>
        {plant.status === "growing" && (
          <View style={{ gap: space.xs }}>
            <View style={[styles.track, { backgroundColor: c.surfaceAlt, borderRadius: corners.sm }]}>
              <View style={{ width: `${Math.max(2, percent(plant.progress))}%`, height: "100%", backgroundColor: c.brand, borderRadius: corners.sm }} />
            </View>
            <Txt kind="caption" tone="soft">{percent(plant.progress)}% من الطريق · باقي {pointsWord(plant.remaining)}</Txt>
          </View>
        )}
        <View style={{ gap: space.xs }}>
          <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>مزايا المستوى</Txt>
          <Txt kind="body" tone={plant.tier.benefits ? "ink" : "soft"}>{plant.tier.benefits || "تُعلن مزايا هذا المستوى من إدارة النادي."}</Txt>
        </View>
        {plant.status === "growing" && (
          <View style={[styles.how, { borderRadius: corners.md, backgroundColor: c.surfaceAlt }]}>
            <Txt kind="small" tone="brand" style={{ fontFamily: font.bold }}>كيف أنمّيها؟</Txt>
            <Txt kind="caption">• كل طلب يُسلَّم يضيف نقاط إنجاز بحسب نقاط منتجاته، بعد معالجة المرتجعات.</Txt>
            <Txt kind="caption">• يُحسب مستواكِ من صافي الإنجاز خلال آخر {levelDays ?? 30} يوماً.</Txt>
            <Txt kind="caption">• إضافات الإدارة ترفعه وخصوماتها تخفضه، والاستبدال لا يخفضه.</Txt>
            {onNewOrder && <Button title="طلب جديد" small onPress={onNewOrder} />}
          </View>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  compact: { flexDirection: "row-reverse", gap: space.md, alignItems: "center" },
  vignette: { width: 72, height: 72, borderRadius: 36, overflow: "hidden", alignItems: "center", justifyContent: "center", minHeight: touch },
  flex: { flex: 1, minWidth: 0 },
  scene: { overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, minHeight: PLANT_H + 46 },
  row: { flexDirection: "row-reverse" },
  label: { marginTop: -2, paddingHorizontal: 2, paddingBottom: space.xs },
  center: { textAlign: "center" },
  pill: { flexShrink: 1, paddingHorizontal: space.md, paddingVertical: space.xs },
  sheetHead: { flexDirection: "row-reverse", alignItems: "center", gap: space.md },
  track: { height: 8, overflow: "hidden", alignItems: "flex-end" },
  how: { gap: space.xs, padding: space.md },
});
