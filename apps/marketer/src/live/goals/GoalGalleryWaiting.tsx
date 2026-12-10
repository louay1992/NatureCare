import React, { useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { AnimatedLogo, SkeletonActive, SkeletonBlock } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { useReducedMotionSetting } from "../../design/motion";
import { themedStyles, useTextScale } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import type { ViewLayout } from "../gallery/GalleryParts";
import { rtlRow } from "../storefront/controls";

export const GOAL_GALLERY_RATIO = 0.82;
export const goalCoverHeight = (inner: number) => Math.min(144, Math.max(94, inner * 0.48));

export function goalDialLayout(inner: number | undefined, textScale: number) {
  const stacked = inner != null && (inner < 193 || (inner < 252 && textScale > 1.2));
  const dialWidth = inner == null || stacked ? 100 : Math.min(126, Math.floor(inner * 0.43));
  return { stacked, dialWidth, dialHeight: Math.round(dialWidth * 2 / 3) };
}

/** The original NatureCare emblem assembles once while a goal read is actually pending. */
export function GoalWaitingMark({ size = 38 }: { size?: number }) {
  const reduced = useReducedMotionSetting();
  return (
    <View pointerEvents="none" accessible={false} aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AnimatedLogo size={size} mode="intro" active={!reduced} />
    </View>
  );
}

/** Fixed placeholders for the gallery's controls, cover, values and details button. The emblem carries the movement. */
export function GoalGalleryWaiting({ label, testID, layout = "cards" }: { label: string; testID: string; layout?: ViewLayout }) {
  const s = useStyles();
  const { fontScale, height, width } = useWindowDimensions();
  const textScale = useTextScale() * fontScale;
  const [stageWidth, setStageWidth] = useState(0);
  const card = Math.round(Math.max(160, Math.min(460, (stageWidth || width) * GOAL_GALLERY_RATIO, height * 0.45)));
  const inner = card - space.md * 2;
  const cover = goalCoverHeight(inner);
  const gallery = layout === "cards";
  const { stacked: wrap, dialWidth, dialHeight } = goalDialLayout(gallery ? inner : undefined, textScale);

  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={s.waiting}>
      <SkeletonActive.Provider value={false}>
        <View style={s.toolbar}>
          <SkeletonBlock width={112} height={touch} radius={touch / 2} />
          {gallery && <SkeletonBlock width={84} height={touch} radius={touch / 2} />}
        </View>
        <View style={gallery ? s.stage : s.list} onLayout={(e) => setStageWidth(e.nativeEvent.layout.width)}>
          <View style={[s.card, gallery && { width: card }]}>
            <View style={[s.cover, gallery && { minHeight: cover }]}>
              <GoalWaitingMark />
              <Txt kind="caption" tone="soft" style={s.label}>{label}</Txt>
            </View>
            <View style={wrap ? s.stacked : s.details}>
              {gallery ? <View style={[s.dial, { width: dialWidth, height: dialHeight + 21 * textScale }]}>
                <SkeletonBlock width="45%" height={17} />
                <SkeletonBlock width="64%" height={10} />
              </View> : <SkeletonBlock width="38%" height={48} />}
              <View style={s.figures}>
                <SkeletonBlock width="68%" height={14} />
                <SkeletonBlock height={5} />
                <SkeletonBlock width="52%" height={10} />
              </View>
            </View>
            <SkeletonBlock width="70%" height={13} style={s.date} />
          </View>
        </View>
        {gallery && <SkeletonBlock width={148} height={touch} radius={touch / 2} style={s.action} />}
      </SkeletonActive.Provider>
    </View>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  waiting: { gap: space.sm },
  toolbar: { ...rtlRow, alignItems: "center", justifyContent: "space-between", gap: space.sm },
  stage: { alignItems: "center", marginHorizontal: -space.lg, paddingTop: 40, paddingBottom: 22 },
  list: { alignItems: "stretch" },
  card: { padding: space.md, gap: space.sm, borderWidth: 1, borderColor: c.line, borderRadius: corners.lg, borderCurve: "continuous", backgroundColor: c.surface },
  cover: { alignItems: "center", justifyContent: "center", gap: space.xs, padding: space.sm, borderRadius: corners.md, backgroundColor: c.brandSoft },
  label: { textAlign: "center" },
  details: { ...rtlRow, alignItems: "center", gap: space.sm },
  dial: { alignItems: "center", alignSelf: "center", justifyContent: "center", gap: space.sm },
  stacked: { gap: space.sm },
  figures: { flex: 1, minWidth: 0, alignItems: "flex-end", gap: space.sm },
  date: { alignSelf: "flex-end" },
  action: { alignSelf: "center" },
}));
