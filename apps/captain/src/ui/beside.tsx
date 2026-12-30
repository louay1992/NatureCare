// What lies over the list. On an open phone, or one turned on its side, a page he opens lies at the left of the list and the list stays in
// sight; on a screen wide enough for the bar at the side but not for two pages, the page has the window and draws that bar again, in its place.
import React, { createContext, useContext, useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LeafRail, RAIL_ROOM, TWO_PAGES, splitAt, useLetters, type BarStyle, type BarTab, type Frame } from "@naturecare/ui";

export type ShellFlower = { lit: number; delivered: number; all: number; cart: number; onPress: () => void };
export const flowerOf = (f: ShellFlower, short: boolean) => ({ lit: f.lit, label: short ? "الكيس" : "من الكيس", name: `من الكيس: أي كيس في يدك؟ سُلّم ${f.delivered} من ${f.all}`, count: f.cart || undefined, onPress: f.onPress });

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
  return <SideBar {...bar} onTab={(key) => { if (leave()) bar.onTab(key); }} flower={keep ? bar.flower : { ...bar.flower, onPress: () => { if (leave()) bar.flower.onPress(); } }} />;
}

/** How wide the app is: the window without what the phone keeps at its sides. */
export function useAppWidth() {
  const { width } = useWindowDimensions(), { left, right } = useSafeAreaInsets();
  return width - left - right;
}

/** Where a page lies that opens over the list: how much of the app the list keeps beside it (0: the page has it whole), and what the page's
 *  own frame says of that. */
export function usePageOver(): { list: number; frame: Pick<Frame, "width" | "across" | "rail"> } {
  const width = useAppWidth(), bar = !!useContext(BesidePage);
  return useMemo(() => {
    const list = width >= TWO_PAGES ? splitAt(width) : 0;
    return { list, frame: list ? { width: width - list, across: width } : { width, rail: bar ? RAIL_ROOM : 0 } };
  }, [width, bar]);
}
