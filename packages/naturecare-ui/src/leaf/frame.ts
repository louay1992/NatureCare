// What the shell tells every page about its place: the room at its edges, whether it is one of the places of the bar, and where he left it.
import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import { useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import type { GroundTone } from "./Ground";
import { useUITheme } from "../theme";

/** Where a page stood when he left it. */
export type Kept = { read: () => number; keep: (y: number) => void };
export type Frame = {
  /** The phone's own edges; `top` counts the offline strip in. */
  top: number; bottom: number;
  /** One of the places of the bottom bar: its head stands on the leaf, and it has no way back. */
  root: boolean;
  /** The bar stands over its foot. */
  bar: boolean;
  /** On a wide screen the bar stands at the side, over the page: the room the page leaves for it at its right. */ rail?: number;
  /** How wide the page is, with that room, where it does not have the whole window. */ width?: number;
  /** It lies beside the list, on the left half of an open phone: its windows and its leaf keep to that. */ pane?: boolean;
  /** How wide the window is there: one leaf runs under both pages. */ across?: number;
  back?: () => void; backLabel?: string;
  /** Coming back finds the page where it was. */
  kept?: Kept;
  /** The leaf behind the places takes the tone of what stands on it. */
  onTone?: (tone: GroundTone) => void;
};
const PageFrame = createContext<Frame>({ top: 0, bottom: 0, root: false, bar: false });
export const PageFrameProvider = PageFrame.Provider;
export const usePageFrame = () => useContext(PageFrame);

/** From this width on two pages lie side by side: the list with the bar at the right, and at its left what he opens from it. */
export const TWO_PAGES = 780;
/** How much of the window the list keeps, the bar's part in it. */
export const splitAt = (width: number) => Math.round(Math.max(468, width * 0.44 + 38));

/** The room what is drawn on a page has: the phone's window, or on a wide screen what is left of it beside the bar and the other page. Every
 *  size that follows the width asks here, not the window. */
export function useRoom() {
  const window = useWindowDimensions(), { rail = 0, width = window.width } = useContext(PageFrame);
  return { height: window.height, fontScale: window.fontScale, width: width - rail };
}

/** An equal part of its line (`flex: 1`), for a piece that is one only at times: with the other letters, on the turned phone, once the figure
 *  beside it has come. React Native measures the share of `flex: 1` and of `flexBasis` once, so such a piece would keep the width it had before
 *  and push the others out of the line; a `width` it measures every time. In a row alone: in a column the piece takes the whole line anyway. */
export const evenShare = (share = 1) => ({ width: 0, minWidth: 0, flexGrow: share, flexShrink: 1 });

/** The direction of a row of acts whose main one stands under the thumb of the hand that holds the phone. */
export const useThumbRow = () => (useUITheme().hand === "left" ? "row" as const : "row-reverse" as const);

/** What a page of the bar tells the leaf under it. A page that lies over the places brings its own leaf. */
export function useShellTone(tone: GroundTone) {
  const { root, onTone } = usePageFrame();
  useEffect(() => { if (root) onTone?.(tone); }, [root, onTone, tone]);
}

type Scroller = { scrollTo?: (to: { y: number; animated: boolean }) => void; scrollToOffset?: (to: { offset: number; animated: boolean }) => void };
type Scrolled = NativeSyntheticEvent<NativeScrollEvent>;
/** Brings a list back to where he left it, as soon as there is enough of it, and remembers where it stands from then on. */
export function useKeptPlace() {
  const kept = usePageFrame().kept, node = useRef<Scroller | null>(null), view = useRef(0), want = useRef<number | null>(null);
  return useMemo(() => {
    const start = kept?.read() ?? 0;
    want.current = start > 0 ? start : null;
    return {
      initial: start > 0 ? { x: 0, y: start } : undefined,
      attach: (value: unknown) => { node.current = value as Scroller | null; },
      onLayout: (height: number) => { view.current = height; },
      onSize: (height: number) => {
        const y = want.current;
        if (y === null || !view.current || height - view.current < y - 1) return;
        want.current = null;
        if (node.current?.scrollTo) node.current.scrollTo({ y, animated: false }); else node.current?.scrollToOffset?.({ offset: y, animated: false });
      },
      /** His finger says where it stands: nothing brings it anywhere any more. */
      onTouch: () => { want.current = null; },
      onScroll: (event: Scrolled) => { if (want.current === null) kept?.keep(Math.max(0, event.nativeEvent.contentOffset.y)); },
    };
  }, [kept]);
}
