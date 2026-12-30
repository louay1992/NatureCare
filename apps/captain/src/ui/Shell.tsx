// The house every page of the captain's app stands in (the approved design, 29 December 2026): one green leaf that stays where it is, the
// pages that take their turn on it, the bottom bar with the flower of his day, and over them the strip that says there is no connection.
// It knows nothing of what the pages hold; it tells each one its room, its way back and where he left it (PageFrame of the kit).
import React, { useMemo, useState } from "react";
import { Animated, View, useWindowDimensions } from "react-native";
import type { EdgeInsets } from "react-native-safe-area-context";
import { BAR_ROOM, LeafBar, LeafGround, LeafRail, PageStack, PaperPage, RAIL_ROOM, WIDE, gutter, useLetters, usePageFrame, type BarStyle, type BarTab, type Frame, type GroundTone, type Kept } from "@naturecare/ui";
import { steppedBack, useWindowOver } from "./Sheet";
import { useTheme } from "./base";

export type ShellFlower = { lit: number; delivered: number; all: number; cart: number; onPress: () => void };
const flowerOf = (f: ShellFlower, short: boolean) => ({ lit: f.lit, label: short ? "الكيس" : "من الكيس", name: `من الكيس: أي كيس في يدك؟ سُلّم ${f.delivered} من ${f.all}`, count: f.cart || undefined, onPress: f.onPress });

/** The bar of a wide screen. It stands over every page, the page of an order included: that one draws it again, in the same place. */
export function SideBar({ tabs, active, onTab, bar, flower, insets }: { tabs: BarTab[]; active?: string; onTab: (key: string) => void; bar: BarStyle; flower: ShellFlower; insets: { top: number; bottom: number } }) {
  return <LeafRail tabs={tabs} active={active} onChange={onTab} top={insets.top} bottom={insets.bottom} kind={bar} flower={flowerOf(flower, useLetters() > 1.2)} />;
}

export function Shell({ id, place, kind, order, tabs, active, from, onTab, bar, flower, back, backLabel, kept, strip, over, insets, children }: {
  /** The page that stands now, and whether it is one of the places of the bar. */
  id: string; place: boolean; kind: "fade" | "forward" | "back"; order: readonly string[];
  tabs: BarTab[]; active?: string; /** The place he came from, under a page that lies over the places: the bar at the side still says it. */ from?: string;
  onTab: (key: string) => void; bar: BarStyle; flower: ShellFlower;
  back: () => void; backLabel: string; kept: Kept;
  /** Over the head of every page: no connection, a failure to fetch, a place he left. */ strip?: React.ReactNode;
  /** What floats over the pages and steps back with them (the cart of a sale). */ over?: React.ReactNode;
  insets: EdgeInsets; children: React.ReactNode;
}) {
  const { colors } = useTheme(), { width } = useWindowDimensions(), letters = useLetters(), covered = useWindowOver();
  const [tone, setTone] = useState<GroundTone>(""), [stripHeight, setStripHeight] = useState(0);
  const top = insets.top + (strip ? stripHeight + 10 : 0), wide = width >= WIDE, rail = wide ? RAIL_ROOM : 0;
  const frame = useMemo<Frame>(() => ({ top, bottom: insets.bottom, root: place, bar: place && !rail, rail, back: place ? undefined : back, backLabel, kept, onTone: setTone }), [top, insets.bottom, place, rail, back, backLabel, kept]);
  // A window that rises from the foot sends the page one step back: a little smaller, a little lower, its corners round. On a wide screen it
  // floats in the middle, and the page stays where it is.
  const scale = steppedBack.interpolate({ inputRange: [0, 1], outputRange: [1, wide ? 1 : 0.948] }), sink = steppedBack.interpolate({ inputRange: [0, 1], outputRange: [0, wide ? 0 : 14] });
  return (
    <View style={{ flex: 1, backgroundColor: colors.deep }}>
      {/* Not flattened away: on Android the blur target clips each child to its own box, and the flower stands out of the bar. */}
      <Animated.View collapsable={false} style={{ flex: 1, overflow: "hidden", backgroundColor: colors.leaf, borderRadius: covered && !wide ? 32 : 0, transform: [{ translateY: sink }, { scale }] }}>
        <LeafGround tone={tone} />
        <PageStack id={id} kind={kind} order={order} frame={frame} testID="captain-screen-motion">{children}</PageStack>
        {wide ? <SideBar tabs={tabs} active={active ?? from} onTab={onTab} bar={bar} flower={flower} insets={insets} /> : (
          <LeafBar tabs={tabs} active={active} onChange={onTab} inset={insets.bottom} kind={bar} hidden={!place} flower={flowerOf(flower, width / letters < 340)} />
        )}
        {over}
        {!!strip && (
          <View pointerEvents="box-none" onLayout={(event) => setStripHeight(event.nativeEvent.layout.height)} style={{ position: "absolute", top: insets.top + 8, left: 0, right: rail, paddingHorizontal: gutter(width), alignItems: "center", zIndex: 30 }}>
            <View style={{ width: "100%", maxWidth: 728 }}>{strip}</View>
          </View>
        )}
      </Animated.View>
    </View>
  );
}

/** How far over the phone's edge a passing word stands: clear of the bar and its flower. */
export const NEWS_OVER_BAR = BAR_ROOM + 30, NEWS_OVER_EDGE = 26;
/** Where the bar stands at the side a passing word keeps clear of it. */
export const NEWS_ASIDE = RAIL_ROOM - 6;

/** What stands at the end of a head on more than one page: the bell of his notices, the way to every section, his preferences. */
export type HouseTools = { bell: React.ReactNode; hub: React.ReactNode; settings: React.ReactNode };
const Tools = React.createContext<HouseTools>({ bell: null, hub: null, settings: null });
export const HouseToolsProvider = Tools.Provider;
export const useHouseTools = () => React.useContext(Tools);
/** A page whose body is still the old one: it stands in the new house, under the new head. None may be left when the work is done. */
export function OldPage({ bare, title, tools, strip, children }: { bare?: boolean; title: string; tools?: React.ReactNode; strip?: React.ReactNode; children: React.ReactNode }) {
  const { colors } = useTheme(), frame = usePageFrame();
  if (bare) return <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: frame.top, paddingBottom: frame.bottom }}>{children}</View>;
  return <PaperPage title={title} titleTestID="page-title" tools={tools} strip={strip}><View style={{ flex: 1, width: "100%", maxWidth: 760, alignSelf: "center", paddingBottom: frame.bar ? 0 : frame.bottom }}>{children}</View></PaperPage>;
}
