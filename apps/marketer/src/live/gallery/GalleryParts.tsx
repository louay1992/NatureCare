// The marketer's side of the moving gallery of cards (the kit's CardGallery): what every gallery of the app draws the
// same way, so the rewards store, «استثماري المختار» and «الفرص الجماعية» read as one family (owner's brief, 6 December
// 2026). The toggle's two views, the square picture of a card, the blurred backdrop, the status chip under a card's
// figure, and the arrival on a row when she switches from the cards to the list.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View, useWindowDimensions } from "react-native";
import { Image as ExpoImage } from "expo-image";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { prepareNearby } from "../imageCache/runtime";
import { GalleryHorizontalEnd, LayoutList, type LucideIcon } from "lucide-react-native";
import { GradientFill, SkeletonBlock } from "@naturecare/ui";
import { revealDelta } from "@naturecare/ui/src/gallery";
import type { ViewToggleOption } from "@naturecare/ui/src/CardGallery";
import { Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { rewardsLayouts, type RewardsLayout } from "../storefront/preferences";

export type ViewLayout = RewardsLayout;

const toggleIcons = { cards: GalleryHorizontalEnd, list: LayoutList } as const;

/** «بطاقات» and «قائمة», with their icons, for the kit's ViewToggle. */
export const layoutOptions: ViewToggleOption<ViewLayout>[] = (Object.keys(rewardsLayouts) as ViewLayout[]).map((key) => {
  const Icon = toggleIcons[key];
  return { key, label: rewardsLayouts[key], icon: (color: string) => <Icon size={16} color={color} strokeWidth={2} aria-hidden /> };
});

/** Pictures fetched ahead of the gallery, so a card never shows empty for a frame. */
export function prefetchPictures(urls: (string | null | undefined)[]) {
  const list = urls.filter((u): u is string => !!u);
  if (list.length) prepareNearby(list, (other) => void ExpoImage.prefetch(other, "memory-disk").catch(() => {}));
}

/** A card's square picture: the item's picture whole on its tile, or the fallback drawing when it has none. */
export function GalleryPicture({ uri, inner, tile, faded, fallback }: { uri: string | null | undefined; inner: number; tile: string; faded?: boolean; fallback: React.ReactNode }) {
  const corners = useCorners();
  return (
    <View pointerEvents="none" style={[styles.picture, { width: inner, height: inner, borderRadius: corners.md, backgroundColor: tile, opacity: faded ? 0.5 : 1 }]}>
      {uri
        ? <Image source={{ uri }} contentFit="contain" cachePolicy="memory-disk" transition={150} recyclingKey={uri} accessible={false} style={StyleSheet.absoluteFill} />
        : fallback}
    </View>
  );
}

/** The item's picture in the gallery's backdrop, blurred as in the reel: it sets the mood behind the card and never
 * competes with it. Nothing without a picture: the gallery shows `GalleryBackdropFallback` under every card then. */
export function GalleryBackdrop({ uri }: { uri: string | null | undefined }) {
  return uri ? <Image source={{ uri }} contentFit="cover" blurRadius={22} cachePolicy="memory-disk" transition={150} recyclingKey={uri} style={StyleSheet.absoluteFill} /> : null;
}

/** The backdrop of an item without a picture: the brand's two soft tones, drawn once under the gallery. */
export function GalleryBackdropFallback() {
  const c = usePalette();
  return <GradientFill colors={[c.brandSoft, c.goldSoft]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />;
}

export type ChipTone = "success" | "warning" | "gold" | "soft";

/** The decision line of a card as a chip: green when it is within reach, amber for what is missing or running out, gold
 * for what is already hers, grey for what is only information. Rounded as the sheets' rows (12), not a pill: with large
 * text on a narrow card it wraps to two lines. */
/** On Android the chip spans the card, its text centred in the room the icon leaves (and as much again on the other side,
 * so the text stays centred): a line sized to its own text, mixing Arabic with a figure, is drawn a little wider than
 * Android measured it, and «ينقصكِ 1,700 نقطة» wrapped onto two lines in a chip hugging it (the emulator's captures; two
 * trailing spaces did not help). The card's other lines span it for the same reason. The web keeps the chip hugging, and
 * so does a chip outside a gallery card (`span` off). */
const SPANS = Platform.OS === "android";

export function StatusChip({ text, tone, icon: Icon, span = false }: { text: string; tone: ChipTone; icon: LucideIcon; span?: boolean }) {
  const SPAN = span && SPANS;
  const c = usePalette();
  const colours = {
    success: { ink: c.success, fill: c.successSoft, tone: "success" as const },
    warning: { ink: c.warning, fill: c.warningSoft, tone: "warning" as const },
    gold: { ink: c.goldInk, fill: c.goldSoft, tone: "gold" as const },
    soft: { ink: c.inkSoft, fill: c.surfaceAlt, tone: "soft" as const },
  }[tone];
  return (
    <View style={[rtlRow, styles.chip, SPAN && styles.chipSpan, { backgroundColor: colours.fill }]}>
      <Icon size={14} color={colours.ink} strokeWidth={2} aria-hidden />
      <Txt kind="caption" tone={colours.tone} numberOfLines={2} style={[styles.chipText, SPAN && styles.chipTextSpan]}>{text}</Txt>
      {SPAN && <View style={styles.chipBalance} />}
    </View>
  );
}

/** The gallery while it loads, in its own shape: the intro, the toggle, a card in the middle (a square picture, a name, a
 * figure and the chip) with its neighbours' edges, the counter and the action. The page does not jump from rows to a
 * tall gallery when the items arrive. Same card width as the kit's CardGallery. `embedded`: inside a larger skeleton that
 * already says it is loading (the rewards store's), without the intro lines the store does not have. */
export function GallerySkeleton({ testID, bleed, embedded = false }: { testID: string; bleed: number; embedded?: boolean }) {
  const c = usePalette();
  const corners = useCorners();
  const screen = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const stage = width + bleed * 2;
  const card = Math.round(Math.max(160, Math.min(460, stage * 0.62, screen.height * 0.45)));
  const frame = { width: card, padding: space.md, gap: space.sm, borderRadius: corners.lg, borderCurve: "continuous" as const, borderWidth: 1, borderColor: c.line,
    backgroundColor: c.surface, alignItems: "center" as const };
  return (
    <View testID={testID} accessible={!embedded} accessibilityLabel={embedded ? undefined : "جارٍ التحميل"} accessibilityState={embedded ? undefined : { busy: true }}
      style={styles.skeleton} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {!embedded && <View style={styles.skeletonIntro}><SkeletonBlock width="92%" height={12} /><SkeletonBlock width="58%" height={12} /></View>}
      <View style={[rtlRow, styles.skeletonToggle]}><SkeletonBlock width={196} height={44} radius={22} /><SkeletonBlock width={56} height={12} /></View>
      {width > 0 && (
        // Wider than the stage and centred: the neighbours are cut at the screen's edges, as in the gallery. The gallery
        // opens on the first item, which has no card on its right (RTL), so only the next one's edge waits on the left.
        <View style={[rtlRow, styles.skeletonStage, { marginHorizontal: -bleed, gap: Math.max(12, Math.round((stage - card) / 2 - card * 0.22)) }]}>
          {[0, 1, 2].map((k) => (
            <View key={k} style={[frame, k !== 1 && styles.skeletonEdge, k === 0 && styles.skeletonNone]}>
              <SkeletonBlock width={card - space.md * 2} height={card - space.md * 2} radius={corners.md} />
              <SkeletonBlock width="72%" height={14} />
              <SkeletonBlock width="46%" height={20} />
              <SkeletonBlock width="54%" height={22} radius={11} />
            </View>
          ))}
        </View>
      )}
      <View style={styles.skeletonAction}><SkeletonBlock width={40} height={12} /><SkeletonBlock width={148} height={48} radius={24} /></View>
    </View>
  );
}

/** A row's native view, measured on the screen when she switches views. */
export type RowNode = React.ComponentRef<typeof View>;
export type Viewport = (done: (view: { top: number; height: number }) => void) => void;

/** The arrival on a row from the cards: the list shows the row of the item she was browsing (scrolling only if it is not
 * already in full view) and rings it once. The row and the page are measured on the screen, so the page's own layout
 * above the list never enters the sum. `arrive(id)` names the row as she switches; `register` and `laidOut` go on the
 * rows. */
export function useRowArrival(viewport: Viewport, scrollBy: (dy: number) => void) {
  const rows = useRef(new Map<string, RowNode>());
  const [arrived, setArrived] = useState<string>();
  // A row is brought into view once per arrival, never again on a later layout (a refresh) while she scrolls.
  const revealedFor = useRef<string>(undefined);
  // The ring is shown once; the row stops being «the one she arrived on» after it.
  useEffect(() => {
    if (!arrived) return;
    const timer = setTimeout(() => setArrived(undefined), 1700);
    return () => clearTimeout(timer);
  }, [arrived]);
  const reveal = useCallback((id: string) => {
    const node = rows.current.get(id);
    if (!node) return;
    viewport((view) => node.measureInWindow((_x, y, _w, height) => {
      const dy = revealDelta(y, height, view.top, view.height, space.xl);
      if (dy != null) scrollBy(dy);
    }));
  }, [scrollBy, viewport]);
  const arrive = useCallback((id: string | undefined) => { revealedFor.current = undefined; setArrived(id); }, []);
  // One ref callback per row, kept: a new one on every render would detach and attach every row's ref each time.
  const callbacks = useRef(new Map<string, (node: RowNode | null) => void>());
  const register = useCallback((id: string) => {
    let callback = callbacks.current.get(id);
    if (!callback) {
      callback = (node: RowNode | null) => { if (node) rows.current.set(id, node); else rows.current.delete(id); };
      callbacks.current.set(id, callback);
    }
    return callback;
  }, []);
  const laidOut = useCallback((id: string) => {
    if (id === arrived && revealedFor.current !== arrived) { revealedFor.current = arrived; reveal(arrived); }
  }, [arrived, reveal]);
  return { arrived, arrive, register, laidOut };
}

const styles = StyleSheet.create({
  picture: { overflow: "hidden", borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  chip: { gap: 6, alignSelf: "center", maxWidth: "100%", paddingHorizontal: space.sm + 2, paddingVertical: 3, borderRadius: 12, borderCurve: "continuous" },
  chipText: { flexShrink: 1, textAlign: "center", fontFamily: "ArabicBold" },
  chipSpan: { alignSelf: "stretch" },
  chipTextSpan: { flexGrow: 1, flexBasis: 0 },
  chipBalance: { width: 14 },
  skeleton: { gap: space.md },
  skeletonIntro: { gap: 6, alignItems: "flex-end" },
  skeletonToggle: { justifyContent: "space-between", alignItems: "center" },
  skeletonStage: { justifyContent: "center", alignItems: "flex-start", overflow: "hidden", paddingTop: 40, paddingBottom: 22 },
  skeletonNone: { opacity: 0 },
  skeletonEdge: { opacity: 0.6, marginTop: 14 },
  skeletonAction: { alignItems: "center", gap: space.sm },
});
