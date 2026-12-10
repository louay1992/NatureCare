import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, Pressable, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { CalendarClock, ChevronLeft, ChevronRight, Flag, Gift } from "lucide-react-native";
import { GradientFill, MeaningBadge, type Meaning } from "@naturecare/ui";
import { CardGallery, ViewToggle } from "@naturecare/ui/src/CardGallery";
import { useFeedback } from "../../design/Feedback";
import { Button, Card, Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { themedStyles, usePalette, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";
import { font, space, touch } from "../../design/tokens";
import { useSound } from "../../sound/SoundProvider";
import { GalleryBackdropFallback, GalleryPicture, layoutOptions, type ViewLayout } from "../gallery/GalleryParts";
import { Progress } from "../plus/Progress";
import { tabular } from "../storefront/ClubParts";
import { rtlRow } from "../storefront/controls";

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
  fraction: number | null;
  remaining?: string;
  context?: string;
  progressLabel?: string;
  period?: string;
  reward?: string;
};

const itemKey = (item: GoalPreview) => item.id;
const readSummary = (item: GoalPreview, position?: string | null) =>
  [item.title, item.state, item.progress, item.remaining, item.context, item.period, item.reward, position].filter(Boolean).join("، ");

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
  if (detail && detail.visible !== dialogOpen) {
    if (dialogOpen) setDetail({ ...detail, visible: true });
    else {
      setReturning({ id: detail.id, visit: (returning?.visit ?? 0) + 1 });
      setDetail(undefined);
    }
  }
  useEffect(() => {
    if (layout !== "list" || !returning) return;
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
  return (
    <View style={s.deck}>
      <ViewToggle label="طريقة عرض الأهداف" options={layoutOptions} value={layout} testID={testID + "-view"} minTarget={touch} onTick={tick} onChange={(next) => {
        sound(next === "list" ? "toggle_on" : "toggle_off");
        onLayoutChange(next);
      }} />
      {layout === "cards" ? (
        <CardGallery testID={testID} items={items} keyOf={itemKey} focus={focus} bleed={space.lg} page={c.ivory} dim={dark} reduced={reduced}
          onFocus={(id) => { tick(); sound("swipe_card"); onFocus(id); }} onOpen={(item) => open(item.id)} restoreFocus={returning?.visit}
          steps={{ next: "الهدف التالي", previous: "الهدف السابق" }}
          hint={{ one: "يفتح تفاصيل الهدف", many: "يفتح التفاصيل. يمكنكِ السحب أو استخدام زري السابق والتالي." }}
          labelOf={readSummary}
          edgeOf={(item) => item.meaning === "done" ? { color: c.gold, width: 1.5 } : undefined}
          backdropFallback={<GalleryBackdropFallback />}
          renderBackdrop={(item) => <GradientFill colors={item.art === "points" || item.art === "repeat"
            ? [c.brandSoft, c.ivory] : [c.goldSoft, c.brandSoft]} />}
          renderCard={(item, { inner, active }) => (
            <>
              <View style={[s.art, { width: inner }]}>
                <GalleryPicture uri={undefined} inner={inner} tile={c.brandSoft} fallback={<Artwork item={item} />} />
                <View style={s.overlay}><MeaningBadge label={item.state} meaning={item.meaning ?? "info"} icon={false} /></View>
              </View>
              <GoalFacts item={item} testID={active ? testID : undefined} />
            </>
          )}
          navigation={({ position, next, previous }) => (
            <View style={s.navigation}>
              <Arrow label="الهدف السابق" icon={ChevronRight} onPress={previous} testID={testID + "-previous"} />
              <Txt kind="small" tone="soft" style={tabular} accessibilityLiveRegion="polite">{position}</Txt>
              <Arrow label="الهدف التالي" icon={ChevronLeft} onPress={next} testID={testID + "-next"} />
            </View>
          )}
          footer={(item) => action?.(item) ?? <Button title={openLabel} icon={ChevronLeft} testID={testID + "-open"} onPress={() => open(item.id)} />} />
      ) : (
        <View style={s.deck} testID={testID + "-list"}>
          {items.map((item) => (
            <Pressable key={item.id} ref={(node) => { if (node) rows.current.set(item.id, node); else rows.current.delete(item.id); }} accessibilityRole="button" accessibilityLabel={readSummary(item)} testID={testID + "-row-" + item.id}
              onPress={() => { onFocus(item.id); open(item.id); }} style={({ pressed }) => [s.listPress, { opacity: pressed ? 0.79 : 1 }]}>
              <Card style={[s.listCard, focus === item.id && s.selected]}>
                <View style={s.thumbnail}><Artwork item={item} /></View>
                <GoalFacts item={item} list />
                <ChevronLeft size={17} color={c.brand} aria-hidden />
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function Artwork({ item }: { item: GoalPreview }) {
  return <Image source={illustrations[item.art]} contentFit="cover" style={StyleSheet.absoluteFill} accessible={false} cachePolicy="memory" />;
}

function GoalFacts({ item, list = false, testID }: { item: GoalPreview; list?: boolean; testID?: string }) {
  const c = usePalette();
  const s = useStyles();
  const small = list ? s.right : s.center;
  return (
    <View style={list ? s.listFacts : s.facts}>
      {list && <Txt kind="caption" tone="soft">{item.state}</Txt>}
      <Txt kind={list ? "small" : "body"} testID={testID && testID + "-title"} numberOfLines={list ? undefined : 2} style={[s.title, small]}>{item.title}</Txt>
      <Txt kind="small" tone="brand" style={[s.title, tabular, small]}>{item.progress ?? "التقدّم غير متاح"}</Txt>
      {item.fraction != null && <Progress value={item.fraction} label={item.progressLabel ?? item.progress ?? item.title} height={5} testID={testID && testID + "-progress"} />}
      {!!item.remaining && <Txt kind="small" testID={testID && testID + "-remaining"} style={[s.title, small]}>{item.remaining}</Txt>}
      {!!item.context && <Txt kind="caption" tone="soft" testID={testID && testID + "-context"} style={small}>{item.context}</Txt>}
      {!!item.period && (
        <View style={[s.factLine, !list && s.factCenter]}>
          <CalendarClock size={14} color={c.inkSoft} aria-hidden />
          <Txt kind="caption" tone="soft" style={[s.factText, small]}>{item.period}</Txt>
        </View>
      )}
      {!!item.reward && (
        <View style={[s.factLine, s.reward, !list && s.factCenter]}>
          <Gift size={15} color={c.goldInk} aria-hidden />
          <Txt kind="caption" tone="gold" style={[s.factText, s.title, small]}>{item.reward}</Txt>
        </View>
      )}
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
  art: { position: "relative" },
  overlay: { position: "absolute", right: space.xs, top: space.xs, left: space.xs, alignItems: "flex-end" },
  facts: { alignSelf: "stretch", flex: 1, gap: space.xs },
  listFacts: { flex: 1, minWidth: 0, gap: space.xs },
  title: { fontFamily: font.bold },
  center: { textAlign: "center" },
  right: { textAlign: "right" },
  thumbnail: { width: 52, height: 52, borderRadius: corners.sm, overflow: "hidden", backgroundColor: c.brandSoft, alignSelf: "flex-start" },
  listPress: { borderRadius: corners.lg },
  listCard: { ...rtlRow, alignItems: "center", gap: space.sm },
  selected: { borderColor: c.brand },
  factLine: { ...rtlRow, alignItems: "center", gap: space.xs },
  factCenter: { justifyContent: "center" },
  factText: { flexShrink: 1 },
  reward: { backgroundColor: c.goldSoft, padding: space.xs, borderRadius: corners.sm, borderCurve: "continuous" },
  navigation: { ...rtlRow, justifyContent: "center", alignItems: "center", gap: space.md },
  arrow: { width: touch, height: touch, borderRadius: touch / 2, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.line, backgroundColor: c.surface },
  arrowPressed: { backgroundColor: c.brandSoft },
  unavailable: { opacity: 0.47 },
}));
