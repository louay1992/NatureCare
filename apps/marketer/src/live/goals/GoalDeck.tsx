import React, { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { ArrowLeftRight, CalendarClock, ChevronLeft, ChevronRight, CircleCheck, Flag, Gift, UsersRound } from "lucide-react-native";
import type { Meaning } from "@naturecare/ui";
import { dotScale, dotWindow } from "@naturecare/ui/src/dots";
import Animated from "react-native-reanimated";
import { PlusScene } from "./PlusScene";
import { CardGallery, ViewToggle } from "@naturecare/ui/src/CardGallery";
import { keepUnit } from "../../design/format";
import { useFeedback } from "../../design/Feedback";
import { Card, Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { useSound } from "../../sound/SoundProvider";
import { layoutOptions, type ViewLayout } from "../gallery/GalleryParts";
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
  coverLine?: string;
  progressDetail?: { value: string; unit: string };
  meter?: GoalMeterValues;
  fraction: number | null;
  remaining?: string;
  context?: string;
  progressLabel?: string;
  period?: string;
  reward?: string;
  ticket?: React.ReactNode;
  claim?: { team?: boolean; switching?: boolean; label: string; done: boolean; disabled: boolean; onPress: () => void };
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
  const tick = useFeedback();
  const sound = useSound();
  const [claimHeight, setClaimHeight] = useState(touch);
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
  // A direct receive/join can disable or remove its own button. Return to the
  // same card or row as for Details, once the last sheet in the flow closes.
  const open = (id: string, action?: () => void) => {
    setDetail({ id, visible: false });
    if (action) action();
    else onOpen(id);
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
        <CardGallery testID={testID} items={items} keyOf={itemKey} focus={focus} bleed={0} cardShare={GOAL_GALLERY_RATIO} stageInsets={GOAL_STAGE_INSETS} page={c.ivory} reduced={reduced}
          onFocus={(id) => { tick(); sound("swipe_card"); onFocus(id); }} onOpen={(item) => open(item.id)} restoreFocus={returning?.visit}
          steps={{ next: "الهدف التالي", previous: "الهدف السابق" }}
          hint={{ one: `يفتح ${openLabel}`, many: `يفتح ${openLabel}. يمكنكِ السحب أو استخدام زري السابق والتالي.` }}
          labelOf={readSummary}
          edgeOf={(item) => item.meaning === "done" ? { color: c.gold, width: 1.5 } : undefined}
          backdropFallback={null} renderBackdrop={() => null}
          renderOverlay={(item, active, guard) => active && item.claim ? (
            <View style={s.overlay} onLayout={(e) => setClaimHeight(e.nativeEvent.layout.height)}>
              <GoalClaim claim={item.claim} onPress={() => guard(() => open(item.id, item.claim!.onPress))} />
            </View>
          ) : null}
          renderCard={(item, { inner, active, pressed }) => (
            <>
              <GoalCover item={item} inner={inner} active={active} testID={active ? testID : undefined} />
              <View style={s.facts}>
                <GoalMeter item={item} width={inner} animate={active} reduced={reduced}
                  onEntry={active && !entered ? onEntry : undefined} testID={active ? testID : undefined} />
                {item.ticket ?? <GoalFoot item={item} withCover testID={active ? testID : undefined} />}
                {item.claim && <View style={{ height: claimHeight }} />}
                <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                  style={[s.cue, { backgroundColor: item.claim ? "transparent" : pressed ? c.brandDeep : c.brand }]}>
                  <ChevronLeft size={17} color={item.claim ? c.brand : c.onBrand} aria-hidden />
                  <Txt tone={item.claim ? "brand" : "onBrand"} kind="small" style={s.title}>
                    <Txt tone={item.claim ? "brand" : "onBrand"} kind="small" style={s.title} testID={active ? testID + "-details-cue" : undefined}>التفاصيل</Txt>
                    {item.ticket || (item.art !== "team" && item.art !== "personal") ? " والشروط" : ""}
                  </Txt>
                </View>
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
          footer={(item) => items.length < 2 ? action?.(item) : <View style={s.actions}>
            <GoalDots count={items.length} index={items.indexOf(item)} reduced={reduced} testID={testID + "-dots"}
              labelOf={(index) => `الهدف ${index + 1} من ${items.length}`}
              onPick={(index) => { if (index !== items.indexOf(item)) { tick(); sound("swipe_card"); onFocus(items[index].id); } }} />
            {action?.(item)}
          </View>} />
      ) : (
        <>
          <View style={s.tools}>{layoutControl}<Txt kind="caption" tone="soft">عدد الأهداف · {items.length}</Txt></View>
          <View style={s.deck} testID={testID + "-list"}>
            {items.map((item) => (
              <View key={item.id} style={{ gap: space.xs }}>
              <Pressable ref={(node) => { if (node) rows.current.set(item.id, node); else rows.current.delete(item.id); }} accessibilityRole="button" accessibilityLabel={readSummary(item)} accessibilityHint={`يفتح ${openLabel}`} testID={testID + "-row-" + item.id}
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
              {item.claim && <GoalClaim claim={item.claim} onPress={() => open(item.id, item.claim!.onPress)} />}
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

// Keep each six-point dot independently reachable. The window moves with the selected card
// on a small phone, instead of squeezing the controls or removing the button alternative.
function GoalDots({ count, index, onPick, labelOf, testID, reduced }: {
  count: number; index: number; onPick: (at: number) => void; labelOf: (at: number) => string; testID: string; reduced: boolean;
}) {
  const c = usePalette();
  const [width, setWidth] = useState(0);
  if (count < 2) return null;
  const { start, end } = dotWindow(count, index, Math.max(2, Math.min(7, Math.floor(width / touch))));
  return <View style={dots.row} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
    {Array.from({ length: end - start }, (_, offset) => {
      const at = start + offset;
      const selected = at === index;
      return <Pressable key={at} accessibilityRole="button" accessibilityLabel={labelOf(at)} accessibilityState={{ selected }}
        onPress={() => onPick(at)} testID={testID + "-" + at} style={({pressed})=>[dots.target,pressed&&{opacity:.63}]}>
        <Animated.View style={[dots.dot, { width: selected ? 24 : 6 * dotScale(at, start, end, count),
          backgroundColor: selected ? c.brand : c.lineStrong, transitionDuration: reduced ? 0 : 220, transitionProperty: "width" }]} />
      </Pressable>;
    })}
  </View>;
}

const dots = StyleSheet.create({
  row: { ...rtlRow, width: "100%", justifyContent: "center", flexWrap: "wrap" },
  target: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
  dot: { height: 6, borderRadius: 4 },
});

function Artwork({ item }: { item: GoalPreview }) {
  return <Image source={illustrations[item.art]} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} cachePolicy="memory" />;
}

export function GoalCover({ item, inner, active, testID }: { item: GoalPreview; inner: number; active: boolean; testID?: string }) {
  const c = usePalette();
  const s = useStyles();
  const title = <Txt kind="heading" tone="onHero" testID={testID && testID + "-title"} style={s.coverTitle}>{item.title}</Txt>;
  if (item.coverLine) return <View style={{ width: inner }}>
    <PlusScene scene="goals" active={active} title={item.state} testID={testID && testID + "-cup"}>
      {title}
      <Txt kind="caption" tone="onHero">{item.coverLine}</Txt>
    </PlusScene>
  </View>;
  return <LinearGradient colors={[c.heroFrom, c.heroTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
    style={[s.cover, { width: inner, minHeight: goalCoverHeight(inner) }]}>
    <View pointerEvents="none" style={s.coverArt}><Artwork item={item} />
      <LinearGradient colors={[`${c.heroFrom}00`, c.heroFrom]} locations={[0.40, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
    </View>
    <View style={s.coverCopy}>
      <Txt kind="caption" style={[s.title, s.artState]}>{item.state}</Txt>
      {title}
      {!!item.period && <Txt kind="caption" tone="onHero">{keepCalendarDate(item.period)}</Txt>}
    </View>
  </LinearGradient>;
}

function GoalFoot({ item, testID, withCover }: { item: GoalPreview; testID?: string; withCover?: boolean }) {
  const c = usePalette();
  const s = useStyles();
  const period = item.coverLine || !withCover ? item.period : undefined;
  if (!period && !item.context && !item.reward) return null;
  return (
    <View style={s.foot}>
      {item.context && <Txt kind="caption" tone="soft" testID={testID && testID + "-context"}>{keepUnit(item.context)}</Txt>}
      <View style={s.meta}>
        {period && <View style={[s.factLine, s.metaDate]}>
          <CalendarClock size={14} color={c.inkSoft} style={s.factIcon} aria-hidden />
          <Txt kind="caption" tone="soft" style={s.factText}>{keepCalendarDate(period)}</Txt>
        </View>}
        {item.reward && <View style={[s.factLine, s.reward]}>
          <Gift size={15} color={c.goldInk} style={s.factIcon} aria-hidden />
          <Txt kind="caption" tone="gold" style={[s.factText, s.title]}>{keepUnit(item.reward)}</Txt>
        </View>}
      </View>
    </View>
  );
}

// Kept outside the card's Pressable: the swipe guard still owns the gesture, and the
// details and receive actions remain separate keyboard and screen-reader targets.
function GoalClaim({ claim, onPress }: { claim: NonNullable<GoalPreview["claim"]>; onPress: () => void }) {
  const c = usePalette();
  const s = useStyles();
  const Icon = claim.done ? CircleCheck : claim.switching ? ArrowLeftRight : claim.team ? UsersRound : Gift;
  const disabled = claim.done || claim.disabled;
  return <Pressable accessibilityRole="button" accessibilityLabel={claim.label} accessibilityState={{ disabled }}
    onPress={onPress} disabled={disabled} testID={claim.switching ? "team-goal-switch" : claim.team ? "team-goal-join" : "company-goal-receive"}
    style={({ pressed }) => [s.cue, { backgroundColor: claim.done ? c.brandSoft : pressed ? c.brandDeep : c.brand,
      opacity: !claim.done && disabled ? 0.6 : 1 }]}>
    <Icon size={18} color={claim.done ? c.brand : c.onBrand} aria-hidden />
    <Txt kind="small" tone={claim.done ? "brand" : "onBrand"} style={[s.title, { flexShrink: 1 }]}>{claim.label}</Txt>
  </Pressable>;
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
  actions: { gap: space.sm, width: "100%", alignItems: "center" },
  cover: { overflow: "hidden", borderRadius: 17, borderCurve: "continuous", justifyContent: "center", backgroundColor: c.heroFrom },
  coverArt: { position: "absolute", left: 0, top: 0, bottom: 0, width: "58%" },
  coverCopy: { gap: 5, padding: 15, alignSelf: "flex-end", width: "65%" },
  coverTitle: { fontFamily: font.bold, textShadowColor: c.heroFrom, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  overlay: { position: "absolute", left: space.md, right: space.md, bottom: space.md + touch + space.sm + 1 },
  cue: { ...rtlRow, alignItems: "center", justifyContent: "center", minHeight: touch, gap: 6, borderRadius: 15, paddingHorizontal: space.sm, marginTop: "auto" },
  facts: { alignSelf: "stretch", flex: 1, gap: space.sm },
  listFacts: { flex: 1, minWidth: 0, gap: space.sm },
  title: { fontFamily: font.bold },
  titleRow: { ...rtlRow, alignItems: "center", gap: space.xs },
  flex: { flex: 1, minWidth: 0 },
  artState: { color: c.heroAccent },
  foot: { gap: space.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line, paddingTop: space.sm },
  metaDate: { maxWidth: "100%", flexShrink: 1 },
  meta: { ...rtlRow, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between", columnGap: space.sm, rowGap: space.xs, width: "100%" },
  thumbnail: { width: "24%", maxWidth: 82, aspectRatio: 1, borderRadius: corners.sm, overflow: "hidden", backgroundColor: c.brandSoft, alignSelf: "flex-start" },
  listPress: { borderRadius: corners.lg },
  listCard: { ...rtlRow, alignItems: "flex-start", gap: space.md },
  selected: { borderColor: c.brand },
  factLine: { ...rtlRow, alignItems: "center", gap: space.xs },
  factIcon: { flexShrink: 0 },
  factText: { flexShrink: 1, fontSize: 12, lineHeight: 19 },
  reward: { backgroundColor: c.goldSoft, maxWidth: "100%", padding: space.sm, borderRadius: corners.sm, borderCurve: "continuous" },
  tools: { ...rtlRow, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: space.xs },
  navigation: { ...rtlRow, alignItems: "center", gap: space.xs },
  arrow: { width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  arrowPressed: { backgroundColor: c.brandSoft },
  unavailable: { opacity: 0.47 },
}));
