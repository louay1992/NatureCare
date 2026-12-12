// The home's offers (owner, 8 December 2026): today's 24-hour offer with its live countdown to Damascus midnight
// (opens the product), then the bundles on sale in a rail, each with «أضيفي الباقة», which puts one more set of its
// pieces in the cart (the server prices every whole set at the bundle price). Drawn by the kit (Deals.tsx); hidden
// while she searches. An older server sends neither: nothing is drawn.
import React, { memo, useMemo } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { CalendarClock, ImageIcon, PackagePlus, Timer } from "lucide-react-native";
import { ComboCard, DailyDealCard, comboSets, readCombos, readDailyDeals } from "@naturecare/ui";
import { Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { themedStyles, usePalette } from "../../design/Theme";
import { formatAmount, formatMoney } from "../../design/format";
import { useKitHaptics } from "../../design/Feedback";
import type { Catalog, Item, Product } from "../model";
import { liveOffer } from "./offers";
import { Button as StudioButton } from "../../design/kit";
import { RtlRail } from "./RtlRail";

export const HomeDeals = memo(function HomeDeals({ catalog, cart, gutter, open, addCombo, refresh, design }: {
  catalog: Catalog; cart: Item[]; gutter: number;
  open: (product: Product) => void;
  /** One more set of a bundle in the cart. */
  design?: (id: string) => void;
  addCombo?: (comboId: string) => void;
  /** Today's offer ended on screen: read the catalogue again for tomorrow's. */
  refresh?: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const haptic = useKitHaptics();
  const { width } = useWindowDimensions();
  const deals = useMemo(() => readDailyDeals(catalog.daily_deals), [catalog.daily_deals]);
  const combos = useMemo(() => readCombos(catalog.combos), [catalog.combos]);
  const today = deals.live ? catalog.products.find((p) => p.id === deals.live!.product_id) : undefined;
  const offer = today && liveOffer(today);
  if (!deals.live && !combos.length) return null;
  const card = Math.min(320, Math.max(256, width - gutter * 2 - 48));
  return (
    <View style={styles.block} testID="home-deals">
      {!!deals.live && <View style={{ paddingHorizontal: gutter }}>
        <DailyDealCard deals={deals} price={today ? formatMoney(today.price) : undefined}
          regular={offer?.regular != null ? formatAmount(offer.regular) : undefined}
          icons={{ clock: (ink) => <Timer size={15} color={ink} strokeWidth={2} aria-hidden />, image: (ink) => <ImageIcon size={26} color={ink} strokeWidth={1.6} aria-hidden />,
            next: (ink) => <CalendarClock size={14} color={ink} strokeWidth={2} aria-hidden /> }}
          onOpen={today ? () => open(today) : undefined} onEnd={refresh} />
        {today && design && <StudioButton small variant="secondary" title="صمّمي إعلان العرض" onPress={() => design(today.id)} />}
      </View>}
      {!!combos.length && <View style={styles.combos}>
        <View style={[styles.title, { paddingHorizontal: gutter }]}>
          <Txt kind="heading" accessibilityRole="header" style={styles.bold}>باقات بسعر أقل</Txt>
          <Txt kind="caption" tone="soft">كل باقة كاملة في الطلب تُحسب بسعرها</Txt>
        </View>
        <RtlRail fade={color.ivory} contentContainerStyle={[styles.rail, { paddingHorizontal: gutter }]}>
          {combos.map((combo, index) => (
            <View key={combo.id} style={{width:card,gap:8}}>
            <ComboCard combo={combo} index={index} money={formatMoney} voice="her" inCart={comboSets(combo, cart)}
              testID={`combo-${combo.id}`} onHaptic={haptic} onAdd={addCombo && (() => addCombo(combo.id))} style={{ width: card }}
              icons={{ image: (ink) => <ImageIcon size={18} color={ink} strokeWidth={1.6} aria-hidden />, add: (ink) => <PackagePlus size={17} color={ink} strokeWidth={2} aria-hidden />,
                clock: (ink) => <Timer size={14} color={ink} strokeWidth={2} aria-hidden /> }} />
            {design && <StudioButton small variant="secondary" title="صمّمي إعلان الباقة" onPress={() => design("combo:"+combo.id)} />}
            </View>
          ))}
        </RtlRail>
      </View>}
    </View>
  );
});

const useStyles = themedStyles(() => StyleSheet.create({
  block: { gap: space.lg, marginBottom: space.lg },
  combos: { gap: space.sm },
  title: { gap: 2 },
  rail: { gap: space.md, paddingVertical: space.xs },
  bold: { fontFamily: font.bold },
}));
