// The marketer's side of the moving gallery of cards (the kit's CardGallery): what every gallery of the app draws the
// same way, so the rewards store, «استثماري المختار» and «الفرص الجماعية» read as one family (owner's brief, 6 December
// 2026). The toggle's two views, the square picture of a card, the blurred backdrop, the status chip under a card's
// figure, and the arrival on a row when she switches from the cards to the list.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { GalleryHorizontalEnd, LayoutList, type LucideIcon } from "lucide-react-native";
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
  if (list.length) Image.prefetch(list, "memory-disk").catch(() => {});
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
 * competes with it. Without a picture, the brand's two soft tones. */
export function GalleryBackdrop({ uri }: { uri: string | null | undefined }) {
  const c = usePalette();
  return uri
    ? <Image source={{ uri }} contentFit="cover" blurRadius={22} cachePolicy="memory-disk" transition={150} recyclingKey={uri} style={StyleSheet.absoluteFill} />
    : <LinearGradient colors={[c.brandSoft, c.goldSoft]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} />;
}

export type ChipTone = "success" | "warning" | "gold" | "soft";

/** The decision line of a card as a chip: green when it is within reach, amber for what is missing or running out, gold
 * for what is already hers, grey for what is only information. Rounded as the sheets' rows (12), not a pill: with large
 * text on a narrow card it wraps to two lines. */
export function StatusChip({ text, tone, icon: Icon }: { text: string; tone: ChipTone; icon: LucideIcon }) {
  const c = usePalette();
  const colours = {
    success: { ink: c.success, fill: c.successSoft, tone: "success" as const },
    warning: { ink: c.warning, fill: c.warningSoft, tone: "warning" as const },
    gold: { ink: c.goldInk, fill: c.goldSoft, tone: "gold" as const },
    soft: { ink: c.inkSoft, fill: c.surfaceAlt, tone: "soft" as const },
  }[tone];
  return (
    <View style={[rtlRow, styles.chip, { backgroundColor: colours.fill }]}>
      <Icon size={14} color={colours.ink} strokeWidth={2} aria-hidden />
      <Txt kind="caption" tone={colours.tone} numberOfLines={2} style={styles.chipText}>{text}</Txt>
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
  const register = useCallback((id: string) => (node: RowNode | null) => { if (node) rows.current.set(id, node); else rows.current.delete(id); }, []);
  const laidOut = useCallback((id: string) => {
    if (id === arrived && revealedFor.current !== arrived) { revealedFor.current = arrived; reveal(arrived); }
  }, [arrived, reveal]);
  return { arrived, arrive, register, laidOut };
}

const styles = StyleSheet.create({
  picture: { overflow: "hidden", borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
  chip: { gap: 6, alignSelf: "center", maxWidth: "100%", paddingHorizontal: space.sm + 2, paddingVertical: 3, borderRadius: 12, borderCurve: "continuous" },
  chipText: { flexShrink: 1, textAlign: "center", fontFamily: "ArabicBold", fontVariant: ["tabular-nums"] },
});
