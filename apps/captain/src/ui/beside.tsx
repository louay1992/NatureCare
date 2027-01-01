// What lies over the list. On an open phone, or one turned on its side, a page he opens lies at the left of the list and the list stays in
// sight; on a screen wide enough for the bar at the side but not for two pages, the page has the window and draws that bar again, in its place.
import React, { createContext, useContext, useMemo, useState } from "react";
import { View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LeafRail, RAIL_ROOM, TWO_PAGES, gutter, splitAt, useLetters, type BarStyle, type BarTab, type Frame, type Holding } from "@naturecare/ui";

export type ShellFlower = { lit: number; delivered: number; all: number; cart: number; onPress: () => void; hold?: Holding };
export const flowerOf = (f: ShellFlower, short: boolean) => ({ lit: f.lit, label: short ? "الكيس" : "من الكيس", name: `من الكيس: أي كيس في يدك؟ سُلّم ${f.delivered} من ${f.all}`, count: f.cart || undefined, onPress: f.onPress, hold: f.hold });

type Bar = { tabs: BarTab[]; active?: string; onTab: (key: string) => void; bar: BarStyle; flower: ShellFlower; insets: { top: number; bottom: number } };
/** The bar of a wide screen. */
export function SideBar({ tabs, active, onTab, bar, flower, insets }: Bar) {
  return <LeafRail tabs={tabs} active={active} onChange={onTab} top={insets.top} bottom={insets.bottom} kind={bar} flower={flowerOf(flower, useLetters() > 1.2)} />;
}

/** The bar as it stands on this screen, for the pages that cover it. None on a phone in one hand. */
export const BesidePage = createContext<Bar | null>(null);
/** That bar over such a page. A touch asks the page first: `leave` closes it, or says that it keeps him. `keep`: the flower opens over the page. */
export function BarOver({ leave, keep }: { leave: () => boolean; keep?: boolean }) {
  const bar = useContext(BesidePage);
  if (!bar) return null;
  return <SideBar {...bar} onTab={(key) => { if (leave()) bar.onTab(key); }} flower={keep ? bar.flower : { ...bar.flower, hold: undefined, onPress: () => { if (leave()) bar.flower.onPress(); } }} />;
}

/** How wide the app is: the window without what the phone keeps at its sides. */
export function useAppWidth() {
  const { width } = useWindowDimensions(), { left, right } = useSafeAreaInsets();
  return width - left - right;
}

type Strip = { draw: (testID: string) => React.ReactNode; /** How far the head of a page goes down for it. */ room: number; measure: (height: number) => void };
const StripContext = createContext<Strip | null>(null);
/** No connection, or a reading that failed. It is said over the head of the places, and of every page that lies over them. */
export function StripProvider({ strip, children }: { strip?: (testID: string) => React.ReactNode; children: React.ReactNode }) {
  const [height, measure] = useState(0);
  return <StripContext.Provider value={strip ? { draw: strip, room: height + 10, measure } : null}>{children}</StripContext.Provider>;
}
export const useStripRoom = () => useContext(StripContext)?.room ?? 0;
/** The strip in its place at the top of the app. `rail`: the bar's part at the right; `left`: what the phone keeps at the left of a page that has the whole window. */
export function StripOver({ rail = 0, left = 0, testID }: { rail?: number; left?: number; testID: string }) {
  const strip = useContext(StripContext), width = useAppWidth(), { top } = useSafeAreaInsets();
  if (!strip) return null;
  return (
    <View pointerEvents="box-none" onLayout={(event) => strip.measure(event.nativeEvent.layout.height)} style={{ position: "absolute", top: top + 8, left, width: width - rail, paddingHorizontal: gutter(width), alignItems: "center", zIndex: 30 }}>
      <View style={{ width: "100%", maxWidth: 728 }}>{strip.draw(testID)}</View>
    </View>
  );
}

/** Where a page lies that opens over the list: how much of the app the list keeps beside it (0: the page has it whole), and what the page's
 *  own frame says of that. */
export function usePageOver(): { list: number; frame: Pick<Frame, "width" | "across" | "rail"> & { /** Under the strip. */ top?: number } } {
  const width = useAppWidth(), bar = !!useContext(BesidePage), { top } = useSafeAreaInsets(), room = useStripRoom();
  return useMemo(() => {
    const list = width >= TWO_PAGES ? splitAt(width) : 0;
    return { list, frame: { ...(list ? { width: width - list, across: width } : { width, rail: bar ? RAIL_ROOM : 0 }), ...(room ? { top: top + room } : null) } };
  }, [width, bar, top, room]);
}
