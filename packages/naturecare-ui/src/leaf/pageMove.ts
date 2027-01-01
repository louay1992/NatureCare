// What a page on its way draws of it, each part for itself: the shell (Stack.tsx) and the page of an order that opens out of its number say it,
// the page's head, lead, paper and foot follow. Nothing of it while the page stands.
import { createContext, useContext } from "react";
import type { Animated, View } from "react-native";

type Value = Animated.AnimatedInterpolation<number>;
export type PageMove = {
  /** Its words on the leaf: how strong, and how far aside. */ words?: Value; aside?: Value;
  /** The white paper: how far from its place, and how strong. */ paper?: Value; paperSeen?: Value; /** What stands on it. */ inside?: Value;
  /** An order that opens: what does not travel in its lead, its own ground, and its buttons at the foot. */ rest?: { seen: Value; y: Value }; ground?: Value; foot?: Value;
};
const Moving = createContext<PageMove | null>(null);
export const PageMoveProvider = Moving.Provider;
export const usePageMove = () => useContext(Moving);

type Node = React.ComponentRef<typeof View>;
/** Where the white paper of a page begins: the paper, and the frame that cuts it while it is scrolled. */
export type PaperSpot = { paper: Node | null; frame: Node | null; /** How far the page is scrolled. */ y?: number;
  /** Where the paper belongs by the part over it, wherever it is drawn now. */ belongs?: () => number | null; /** That part has another height than it had: who measured the paper asks again. */ moved?: () => void };
const Spot = createContext<PaperSpot | null>(null);
export const PaperSpotProvider = Spot.Provider;
export const usePaperSpot = () => useContext(Spot);
export const newPaperSpot = (): PaperSpot => ({ paper: null, frame: null });
export function paperEdge(spot?: PaperSpot | null): number | null {
  const top = (node?: Node | null) => { const box = node?.getBoundingClientRect?.(); return box && box.width > 0 ? box.y : null; };
  const paper = top(spot?.paper), frame = top(spot?.frame);
  return paper === null ? null : frame === null ? paper : Math.max(paper, frame);
}
/** The paper of the page that stands in the shell now: a page over it asks where it begins. */
let standing: PaperSpot | null = null;
export const standingPaper = () => paperEdge(standing);
export const standsNow = (spot: PaperSpot | null) => { standing = spot; };
