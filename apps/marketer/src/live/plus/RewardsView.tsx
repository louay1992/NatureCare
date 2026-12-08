// The two ways of showing the rewards store of «مكافآتي» (owner's brief, 6 December 2026, after the reference reel of a
// card carousel): the moving gallery of cards (the default) and the list of rows it replaced as the default. Both read
// the same filtered rewards (club.ts › clubRewards) in the same order, with the same standing (rewardGallery.ts), and
// open the same reward sheet. The choice is one per account (preferences.ts › rewardsLayout), set from the toggle under
// the filters or from «تفضيلات العرض». Switching keeps the search, the filter and the reward she was browsing.
//
// The gallery is the shared kit's CardGallery (the stage, the drag, the 300 ms settle, the lean, the backdrop tied to the
// drag, reduced motion), also used by «استثماري المختار» and «الفرص الجماعية». This file draws a reward's card: the
// picture, the tag, the name, the cost and her standing, with the favourite heart; «عرض المكافأة» stays under the gallery
// and opens the reward in the middle.
import React, { useCallback } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { CircleCheck, Gift, Heart, Hourglass, PackageX } from "lucide-react-native";
import { CardGallery, RevealRing, ViewToggle } from "@naturecare/ui/src/CardGallery";
import { focusIndex } from "@naturecare/ui/src/gallery";
import { Button, Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { useFeedback } from "../../design/Feedback";
import { EASE_OUT, ReduceMotion, useReducedMotionSetting } from "../../design/motion";
import { keepUnit, pointsCount } from "../../design/format";
import { themedStyles, usePalette, useThemeName } from "../../design/Theme";
import { isDark } from "../../design/palettes";
import { radius, space, tabular } from "../../design/tokens";
import type { Reward } from "../programme";
import { OfferCard, RewardTag } from "../storefront/ClubParts";
import { offerBadge, rewardLabel } from "../storefront/club";
import type { RewardsLayout } from "../storefront/preferences";
import { GalleryBackdrop, GalleryBackdropFallback, GalleryPicture, layoutOptions, prefetchPictures, StatusChip, useRowArrival, type Viewport } from "../gallery/GalleryParts";
import { offerStanding, rewardsCount, type Standing } from "./rewardGallery";

/** The page's side padding (Programme › page): the gallery bleeds over it to the screen's edges. */
const BLEED = space.lg;

type ViewProps = {
  offers: Reward[]; available: number; favourites: ReadonlySet<string>; club: boolean; busy: boolean; hidden: boolean;
  onReview: (reward: Reward) => void; onFavourite: (reward: Reward) => void;
};

// ─── The toggle under the filters ───────────────────────────────────────────────────────────────────────────────────

/** «بطاقات» and «قائمة» side by side under the filters, with how many rewards the results hold (the kit's ViewToggle). */
export function RewardsViewToggle({ value, count, onChange }: { value: RewardsLayout; count: number; onChange: (next: RewardsLayout) => void }) {
  const tick = useFeedback();
  return <ViewToggle label="طريقة عرض الجوائز" testID="rewards-view-toggle" options={layoutOptions} value={value} onChange={onChange} aside={rewardsCount(count)} onTick={tick} />;
}

// ─── The list ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** The list of rows (the existing store row, OfferCard). `arrival` rings the row she arrives on from the cards and brings
 * it into view. */
export function RewardsList({ offers, available, favourites, club, busy, hidden, onReview, onFavourite, arrival }: ViewProps & {
  arrival?: ReturnType<typeof useRowArrival>;
}) {
  const s = useStyles();
  const reduced = useReducedMotionSetting();
  return (
    <View style={s.list} testID="rewards-list">
      {offers.map((r) => (
        <View key={r.id} ref={arrival?.register(r.id)} onLayout={() => arrival?.laidOut(r.id)}>
          <OfferCard reward={r} available={available} favourite={favourites.has(r.id)} club={club} busy={busy} hidden={hidden}
            onReview={onReview} onFavourite={onFavourite} />
          {r.id === arrival?.arrived && <RevealRing reduced={reduced} />}
        </View>
      ))}
    </View>
  );
}

// ─── The gallery ────────────────────────────────────────────────────────────────────────────────────────────────────

const rewardKey = (r: Reward) => r.id;

/** The moving gallery of reward cards. `focus`: the reward she was browsing (kept by the screen across views, sections
 * and the reward sheet); `onFocus` reports each reward the gallery settles on. */
export function RewardGallery({ offers, available, favourites, club, busy, hidden, onReview, onFavourite, focus, onFocus }: ViewProps & {
  focus?: string; onFocus: (id: string) => void;
}) {
  const c = usePalette();
  const s = useStyles();
  const tick = useFeedback();
  const reduced = useReducedMotionSetting();
  const dark = isDark(useThemeName());
  const prefetch = useCallback((items: readonly Reward[]) => prefetchPictures(items.map((r) => r.image_url)), []);
  return (
    <CardGallery testID="rewards-gallery" items={offers} keyOf={rewardKey} focus={focus} onFocus={onFocus} reduced={reduced} dim={dark} page={c.ivory} bleed={BLEED}
      prefetch={prefetch} onStep={tick} onOpen={onReview}
      steps={{ next: "الجائزة التالية", previous: "الجائزة السابقة" }}
      hint={{ one: "يفتح تفاصيل المكافأة", many: "يفتح تفاصيل المكافأة. الجائزة التالية والسابقة في إجراءات البطاقة" }}
      labelOf={(r, place) => `${rewardLabel(r.name, r.kind, hidden)}، ${pointsCount(r.points)}، ${offerStanding(r, available).text}${place ? `، الجائزة ${place}` : ""}`}
      dots={(r, place) => `الجائزة ${place}: ${rewardLabel(r.name, r.kind, hidden)}`}
      edgeOf={(r) => (offerBadge(r) === "featured" && r.quantity > 0 ? { color: c.gold, width: 1.5 } : undefined)}
      renderBackdrop={(r) => (r.image_url ? <GalleryBackdrop uri={r.image_url} /> : null)} backdropFallback={<GalleryBackdropFallback />}
      renderCard={(r, { inner }) => <RewardCardBody reward={r} inner={inner} available={available} hidden={hidden} />}
      renderOverlay={club ? (r, active, guard) => {
        const favourite = favourites.has(r.id);
        // The heart answers on the card in the middle only: a tap on a neighbour's edge brings that reward forward.
        return (
          <Pressable accessibilityRole="button" accessibilityLabel={`${favourite ? "إزالة من" : "إضافة إلى"} المفضلة: ${rewardLabel(r.name, r.kind, hidden)}`}
            pointerEvents={active ? "auto" : "none"} focusable={active} tabIndex={active ? 0 : -1}
            accessibilityState={{ selected: favourite, disabled: busy }} disabled={busy} hitSlop={4}
            onPress={() => guard(() => onFavourite(r))} style={({ pressed }) => [s.heart, pressed && { transform: [{ scale: 0.94 }] }]}>
            {({ pressed }) => <MotionIcon icon={Heart} color={c.brand} fill={favourite ? c.brand : "none"} size={20} pressed={pressed} />}
          </Pressable>
        );
      } : undefined}
      footer={(r) => (
        <Button title="عرض المكافأة" testID="rewards-gallery-open" hint={`يفتح تفاصيل ${rewardLabel(r.name, r.kind, hidden)}، ${keepUnit(offerStanding(r, available).text)}`}
          onPress={() => onReview(r)} />
      )} />
  );
}

/** A reward's card: the picture with its tag, and the name at the top; the cost and her standing pinned to the bottom, so a
 * short name never leaves an empty band under the standing of a card as tall as the tallest one. */
function RewardCardBody({ reward: r, inner, available, hidden }: { reward: Reward; inner: number; available: number; hidden: boolean }) {
  const c = usePalette();
  const s = useStyles();
  const badge = offerBadge(r);
  const soldOut = r.quantity <= 0;
  const featured = badge === "featured" && !soldOut;
  return (
    <>
      {/* The tag sits on the picture's top-right corner, opposite the heart, as the campaign's state does in «الفرص
          الجماعية»: the text under the picture stays one centred column. */}
      <View>
        <GalleryPicture uri={r.image_url} inner={inner} tile={featured ? c.goldSoft : c.surfaceAlt} faded={soldOut}
          fallback={<Gift color={featured ? c.goldInk : c.brand} size={56} strokeWidth={1.4} aria-hidden />} />
        {!soldOut && !!badge && <View style={s.tag}><RewardTag badge={badge} /></View>}
      </View>
      <View style={s.cardText}>
        <View style={s.cardGroup}>
          <Txt kind="body" tone={soldOut ? "soft" : "ink"} numberOfLines={2} style={s.centred}>{rewardLabel(r.name, r.kind, hidden)}</Txt>
        </View>
        <View style={s.cardGroup}>
          <Txt kind="heading" tone={soldOut ? "soft" : "brand"} style={[s.centred, tabular]}>{keepUnit(pointsCount(r.points))}</Txt>
          <StandingChip standing={offerStanding(r, available)} soldOut={soldOut} />
        </View>
      </View>
    </>
  );
}

const standingIcons = { success: CircleCheck, soft: Hourglass, warning: Hourglass } as const;

/** Her standing with the reward, the decision line of the card: green when her balance covers it, amber for what is
 * missing (as in the reward sheet) and for a short stock, with the out-of-stock box when it is gone. */
function StandingChip({ standing, soldOut }: { standing: Standing; soldOut: boolean }) {
  return <StatusChip text={keepUnit(standing.text)} tone={standing.tone === "success" ? "success" : "warning"} icon={soldOut ? PackageX : standingIcons[standing.tone]} span />;
}

// ─── The store's results in the chosen view ────────────────────────────────────────────────────────────────────────

/** The results under the filters: the toggle, then the gallery or the list. Keeps the reward she was browsing when she
 * switches: back to the gallery, on the reward she was on; from the gallery, the list shows that reward's row (scrolling
 * only if it is not already in full view) and rings it once. The new view fades in over 180 ms. */
export function RewardsResults(p: ViewProps & {
  layout: RewardsLayout; onLayoutChange: (next: RewardsLayout) => void;
  focus?: string; onFocus: (id: string | undefined) => void;
  /** The part of the page she sees, measured on the screen (above the bottom bar). */
  viewport: Viewport;
  /** Scrolls the page by an amount (positive: down). */
  scrollBy: (dy: number) => void;
}) {
  const { layout, onLayoutChange, focus, onFocus, viewport, scrollBy } = p;
  const arrival = useRowArrival(viewport, scrollBy);
  function change(next: RewardsLayout) {
    const ids = p.offers.map((r) => r.id);
    // To the list: the row of the reward she was on, unless it is the first (already under the toggle). To the cards: the
    // gallery opens on the reward she was on (opened from a row, or the one she arrived on). The toggle sits above the
    // list, so the rows on screen when she reaches it are always its first ones: they say nothing.
    arrival.arrive(next === "list" && focus && ids.includes(focus) && focusIndex(ids, focus) > 0 ? focus : undefined);
    onLayoutChange(next);
  }
  return (
    <>
      <RewardsViewToggle value={layout} count={p.offers.length} onChange={change} />
      <Animated.View key={layout} entering={FadeIn.duration(180).easing(EASE_OUT).reduceMotion(ReduceMotion.System)}>
        {layout === "cards"
          ? <RewardGallery {...p} focus={focus} onFocus={onFocus} />
          : <RewardsList {...p} arrival={arrival} onReview={(r) => { onFocus(r.id); p.onReview(r); }} />}
      </Animated.View>
    </>
  );
}

const useStyles = themedStyles((c) => StyleSheet.create({
  list: { gap: space.sm },
  cardText: { flex: 1, alignSelf: "stretch", justifyContent: "space-between", gap: space.sm },
  // Each line spans the card and centres its text, the chip centres itself: a line sized to its own text breaks on
  // Android (it laid «5,000 نقطة» out as «5,000 نق» over «طة» in a box measured for one line).
  cardGroup: { alignItems: "stretch", gap: 4 },
  centred: { textAlign: "center", fontFamily: "ArabicBold" },
  tag: { position: "absolute", top: space.sm, right: space.sm },
  heart: { position: "absolute", top: space.md + 6, left: space.md + 6, width: 40, height: 40, borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
    backgroundColor: c.surface, borderWidth: 1, borderColor: c.line },
}));
