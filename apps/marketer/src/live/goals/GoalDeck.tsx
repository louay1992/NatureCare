import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { CalendarClock, ChevronLeft, ChevronRight, Flag, Gift } from "lucide-react-native";
import { GradientFill, MeaningBadge, type Meaning } from "@naturecare/ui";
import { CardGallery, ViewToggle } from "@naturecare/ui/src/CardGallery";
import { keepUnit } from "../../design/format";
import { useFeedback } from "../../design/Feedback";
import { Card, Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { themedStyles, usePalette, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";
import { font, space, touch } from "../../design/tokens";
import { useSound } from "../../sound/SoundProvider";
import { GalleryBackdropFallback, layoutOptions, type ViewLayout } from "../gallery/GalleryParts";
import { rtlRow } from "../storefront/controls";
import { GoalMeter, goalPercent } from "./GoalMeter";
import { GOAL_GALLERY_RATIO, GOAL_STAGE_INSETS, goalCoverHeight } from "./GoalGalleryWaiting";
import type { GoalMeterValues } from "./goalViews";
import { keepCalendarDate } from "./model";

const illustrations = {
  orders: require("../../../assets/goals/orders.webp"),
  repeat: require("../../../assets/goals/repeat.webp"),
  points: require("../../../assets/goals/points.webp"),
  team: require("../../../assets/goals/team.webp"),
  personal: require("../../../assets/goals/personal.webp"),
} as const;

export type GoalPreview = {
  id: string;
  title: string;
  art: keyof typeof illustrations;
  state: string;
  meaning?: Meaning;
  progress: string | null;
  progressDetail?: { value: string; unit: string };
  meter?: GoalMeterValues;
  fraction: number | null;
  remaining?: string;
  context?: string;
  progressLabel?: string;
  period?: string;
  reward?: string;
};

const itemKey = (item: GoalPreview) => item.id;
const readSummary = (item: GoalPreview, position?: string | null) =>
  [item.title, item.state, item.progress ?? item.progressLabel, item.fraction == null ? null : `الإنجاز المؤكّد ${goalPercent(item.fraction)} بالمئة`,
    item.remaining, item.context, item.period, item.reward, position].filter(Boolean).join("، ");

type Props = {
  items: GoalPreview[];
  layout: ViewLayout;
  focus?: string;
  onFocus: (id: string) => void;
  onLayoutChange: (layout: ViewLayout) => void;
  onOpen: (id: string) => void;
  action?: (item: GoalPreview) => React.ReactNode;
  openLabel?: string;
  dialogOpen?: boolean;
  testID: string;
};

export function GoalDeck({ items, layout, focus, onFocus, onLayoutChange, onOpen, action, openLabel = "تفاصيل الهدف", dialogOpen = false, testID }: Props) {
  const c = usePalette();
  const s = useStyles();
  const reduced = useReducedMotionSetting();
  const dark = isDark(useThemeName());
  const tick = useFeedback();
  const sound = useSound();
  const [detail, setDetail] = useState<{ id: string; visible: boolean }>();
  const [returning, setReturning] = useState<{ id: string; visit: number }>();
  const rows = useRef(new Map<string, React.ComponentRef<typeof View>>());
  const restored = useRef(0);
  const [entered, setEntered] = useState(false);
  const onEntry = useCallback(() => setEntered(true), []);
  if (detail && detail.visible !== dialogOpen) {
    if (dialogOpen) setDetail({ ...detail, visible: true });
    else {
      setReturning({ id: detail.id, visit: (returning?.visit ?? 0) + 1 });
      setDetail(undefined);
    }
  }
  useEffect(() => {
    if (!returning || restored.current === returning.visit) return;
    restored.current = returning.visit;
    if (layout !== "list") return;
    const node = rows.current.get(returning.id);
    if (!node) return;
    if (Platform.OS === "web") (node as unknown as HTMLElement).focus?.({ preventScroll: true });
    else AccessibilityInfo.sendAccessibilityEvent(node, "focus");
  }, [layout, returning]);
  const open = (id: string) => {
    setDetail({ id, visible: false });
    onOpen(id);
  };
  if (!items.length) return null;
  const focused = items.find((item) => item.id === focus) ?? items[0];
  const layoutControl = (
    <ViewToggle label="طريقة عرض الأهداف" options={layoutOptions} value={layout} testID={testID + "-view"} minTarget={touch} onTick={tick} onChange={(next) => {
      sound(next === "list" ? "toggle_on" : "toggle_off");
      onLayoutChange(next);
    }} />
  );
  return (
    <View style={s.deck}>
      {layout === "cards" ? (
        <CardGallery testID={testID} items={items} keyOf={itemKey} focus={focus} bleed={space.lg} cardShare={GOAL_GALLERY_RATIO} stageInsets={GOAL_STAGE_INSETS} page={c.ivory} dim={dark} reduced={reduced}
          onFocus={(id) => { tick(); sound("swipe_card"); onFocus(id); }} onOpen={(item) => open(item.id)} restoreFocus={returning?.visit}
          steps={{ next: "الهدف التالي", previous: "الهدف السابق" }}
          hint={{ one: `يفتح ${openLabel}`, many: `يفتح ${openLabel}. يمكنكِ السحب أو استخدام زري السابق والتالي.` }}
          labelOf={readSummary}
          edgeOf={(item) => item.meaning === "done" ? { color: c.gold, width: 1.5 } : undefined}
          backdropFallback={<GalleryBackdropFallback />}
          renderBackdrop={(item) => <GradientFill colors={item.art === "points" || item.art === "repeat"
            ? [c.brandSoft, c.ivory] : [c.goldSoft, c.brandSoft]} />}
          renderCard={(item, { inner, active, pressed }) => (
            <>
              <GoalCover item={item} inner={inner} pressed={active && pressed} testID={active ? testID : undefined} />
              <View style={s.facts}>
                <GoalMeter item={item} width={inner} animate={active} reduced={reduced}
                  onEntry={active && !entered ? onEntry : undefined} testID={active ? testID : undefined} />
                <GoalFoot item={item} testID={active ? testID : undefined} />
              </View>
            </>
          )}
          toolbar={({ position, next, previous }) => (
            <View style={s.tools} testID={testID + "-toolbar"}>
              {layoutControl}
              {position && <View style={s.navigation}>
                <Arrow label="الهدف السابق" icon={ChevronRight} onPress={previous} testID={testID + "-previous"} />
                <Txt kind="caption" tone="soft" numeric accessibilityLiveRegion="polite">{position}</Txt>
                <Arrow label="الهدف التالي" icon={ChevronLeft} onPress={next} testID={testID + "-next"} />
              </View>}
            </View>
          )}
          footer={(item) => action?.(item)} />
      ) : (
        <>
          <View style={s.tools}>{layoutControl}</View>
          <View style={s.deck} testID={testID + "-list"}>
            {items.map((item) => (
              <Pressable key={item.id} ref={(node) => { if (node) rows.current.set(item.id, node); else rows.current.delete(item.id); }} accessibilityRole="button" accessibilityLabel={readSummary(item)} accessibilityHint={`يفتح ${openLabel}`} testID={testID + "-row-" + item.id}
                onPress={() => { onFocus(item.id); open(item.id); }} style={({ pressed }) => [s.listPress, { opacity: pressed ? 0.79 : 1 }]}>
                <Card style={[s.listCard, focus === item.id && s.selected]}>
                  <View style={s.thumbnail}><Artwork item={item} /></View>
                  <View style={s.listFacts}>
                    <View style={s.titleRow}>
                      <Txt kind="body" style={[s.title, s.flex]}>{item.title}</Txt>
                      <ChevronLeft size={16} color={c.brand} strokeWidth={2} aria-hidden />
                    </View>
                    <Txt kind="caption" tone="soft">{item.state}</Txt>
                    <GoalMeter item={item} animate={item.id === focused.id} reduced={reduced} compact
                      onEntry={item.id === focused.id && !entered ? onEntry : undefined} />
                    <GoalFoot item={item} />
                  </View>
                </Card>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

function Artwork({ item }: { item: GoalPreview }) {
  return <Image source={illustrations[item.art]} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} cachePolicy="memory" />;
}

function GoalState({ item }: { item: GoalPreview }) {
  const s = useStyles();
  if (item.meaning && item.meaning !== "info") return <MeaningBadge label={item.state} meaning={item.meaning} icon={false} />;
  return <Txt kind="caption" style={[s.title, s.artState]}>{item.state}</Txt>;
}

function GoalCover({ item, inner, pressed, testID }: { item: GoalPreview; inner: number; pressed: boolean; testID?: string }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <View style={[s.cover, { width: inner, minHeight: goalCoverHeight(inner) }]}>
      <View pointerEvents="none" style={s.coverArt}><Artwork item={item} /></View>
      <LinearGradient pointerEvents="none" colors={[c.heroFrom, c.heroFrom, `${c.heroFrom}00`]} locations={[0, 0.41, 0.91]}
        start={{ x: 1, y: 0.55 }} end={{ x: 0, y: 0.55 }} style={StyleSheet.absoluteFill} />
      <LinearGradient pointerEvents="none" colors={[`${c.heroFrom}00`, `${c.heroFrom}E6`, c.heroFrom]} locations={[0.22, 0.76, 1]}
        style={StyleSheet.absoluteFill} />
      <View style={s.coverCopy}>
        <View style={s.coverState}><GoalState item={item} /></View>
        <Txt kind="heading" tone="onHero" testID={testID && testID + "-title"} style={s.coverTitle}>{item.title}</Txt>
        <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          testID={testID && testID + "-details-cue"} style={s.coverCue}>
          <Txt kind="caption" tone="onHero" style={[s.title, pressed && s.cuePressed]}>التفاصيل</Txt>
          <ChevronLeft size={15} strokeWidth={2} color={pressed ? c.heroAccent : c.onHero} aria-hidden />
        </View>
      </View>
    </View>
  );
}

function GoalFoot({ item, testID }: { item: GoalPreview; testID?: string }) {
  const c = usePalette();
  const s = useStyles();
  if (!item.period && !item.context && !item.reward) return null;
  return (
    <View style={s.foot}>
      {item.context && <Txt kind="caption" tone="soft" testID={testID && testID + "-context"}>{keepUnit(item.context)}</Txt>}
      <View style={s.meta}>
        {item.period && <View style={[s.factLine, s.metaDate]}>
          <CalendarClock size={14} color={c.inkSoft} style={s.factIcon} aria-hidden />
          <Txt kind="caption" tone="soft" style={s.factText}>{keepCalendarDate(item.period)}</Txt>
        </View>}
        {item.reward && <View style={[s.factLine, s.reward]}>
          <Gift size={15} color={c.goldInk} style={s.factIcon} aria-hidden />
          <Txt kind="caption" tone="gold" style={[s.factText, s.title]}>{keepUnit(item.reward)}</Txt>
        </View>}
      </View>
    </View>
  );
}

function Arrow({ label, icon: Icon, onPress, testID }: { label: string; icon: typeof Flag; onPress?: () => void; testID: string }) {
  const c = usePalette();
  const s = useStyles();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!onPress} accessibilityState={{ disabled: !onPress }}
      onPress={onPress} testID={testID} style={({ pressed }) => [s.arrow, !onPress && s.unavailable, pressed && s.arrowPressed]}>
      <Icon size={20} color={onPress ? c.brand : c.inkSoft} aria-hidden />
    </Pressable>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  deck: { gap: space.sm },
  cover: { overflow: "hidden", borderRadius: corners.md, borderCurve: "continuous", justifyContent: "flex-end", backgroundColor: c.heroFrom },
  coverArt: { position: "absolute", left: 0, top: 0, bottom: 0, width: "69%" },
  coverCopy: { gap: space.sm, padding: space.sm, paddingRight: space.md },
  coverState: { alignSelf: "flex-end", maxWidth: "90%" },
  coverTitle: { fontFamily: font.bold, textShadowColor: c.heroFrom, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  coverCue: { ...rtlRow, alignSelf: "flex-end", alignItems: "center", gap: space.xs },
  cuePressed: { color: c.heroAccent },
  facts: { alignSelf: "stretch", flex: 1, gap: space.sm },
  listFacts: { flex: 1, minWidth: 0, gap: space.sm },
  title: { fontFamily: font.bold },
  titleRow: { ...rtlRow, alignItems: "center", gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
  artState: { backgroundColor: c.surface, paddingHorizontal: space.sm, paddingVertical: space.xs, borderRadius: corners.sm, overflow: "hidden" },
  foot: { gap: space.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingTop: space.sm },
  metaDate: { maxWidth: "100%", flexShrink: 1 },
  meta: { ...rtlRow, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", columnGap: space.sm, rowGap: space.xs, width: "100%" },
  thumbnail: { width: 52, height: 52, borderRadius: corners.sm, overflow: "hidden", backgroundColor: c.brandSoft, alignSelf: "flex-start" },
  listPress: { borderRadius: corners.lg },
  listCard: { ...rtlRow, alignItems: "flex-start", gap: space.md },
  selected: { borderColor: c.brand },
  factLine: { ...rtlRow, alignItems: "center", gap: space.xs },
  factIcon: { flexShrink: 0 },
  factText: { flexShrink: 1 },
  reward: { backgroundColor: c.goldSoft, maxWidth: "100%", padding: space.sm, borderRadius: corners.sm, borderCurve: "continuous" },
  tools: { ...rtlRow, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: space.xs },
  navigation: { ...rtlRow, alignItems: "center", gap: space.xs },
  arrow: { width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  arrowPressed: { backgroundColor: c.brandSoft },
  unavailable: { opacity: 0.47 },
}));
