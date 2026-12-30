// What the shell tells every page about its place: the room at its edges, whether it is one of the places of the bar, and where he left it.
import { createContext, useContext, useEffect, useMemo, useRef } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent } from "react-native";
import type { GroundTone } from "./Ground";

/** Where a page stood when he left it. */
export type Kept = { read: () => number; keep: (y: number) => void };
export type Frame = {
  /** The phone's own edges; `top` counts the offline strip in. */
  top: number; bottom: number;
  /** One of the places of the bottom bar: its head stands on the leaf, and it has no way back. */
  root: boolean;
  /** The bar stands over its foot. */
  bar: boolean;
  back?: () => void; backLabel?: string;
  /** Coming back finds the page where it was. */
  kept?: Kept;
  /** The leaf behind the places takes the tone of what stands on it. */
  onTone?: (tone: GroundTone) => void;
};
const PageFrame = createContext<Frame>({ top: 0, bottom: 0, root: false, bar: false });
export const PageFrameProvider = PageFrame.Provider;
export const usePageFrame = () => useContext(PageFrame);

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
