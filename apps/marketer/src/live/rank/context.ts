// What a living rank badge needs from the screen's <RankStage>: whether it is its turn to play, and how to report
// that it is on screen, that it finished, and that she asked for «رتبتي».
import { createContext, useContext, type ComponentRef, type RefObject } from "react";
import type { View } from "react-native";
import type { RankUpgrade } from "./memory";
import type { Rank, RankFrom } from "./rank";
import type { SceneId } from "./scenes";
import type { StageMode } from "./stage";

export type RankCommand = { slot: string; mode: StageMode; token: number; scene: SceneId | null; upgrade: RankUpgrade | null };
export type StageApi = {
  account: string;
  /** The page is visible (a visit is under way). */
  active: boolean;
  /** Counts page visits, so a badge measures itself again on each one. */
  visit: number;
  /** This visit's entrance is still to be decided: a candidate badge waits on its ring and core, the first frame of
   * every scene (no flash of the rest pose before its scene), and its motif and name appear quietly if the scene goes
   * elsewhere. */
  pending: boolean;
  /** Something is still to play in this visit (the entrance, or a confirmed upgrade): a badge that is off screen (the
   * page scrolled away) keeps looking until it is seen, then joins. */
  waiting: boolean;
  /** Called whenever the screen's scroll view scrolls or changes size while something is still to play (RankScrollView),
   * so a badge looks again whether it is on screen; returns the way to stop. */
  look: (again: () => void) => () => void;
  command: RankCommand | null;
  ready: (slot: string, priority: number, rank: Rank) => void;
  gone: (slot: string) => void;
  finish: (slot: string, token: number) => void;
  /** Opens «رتبتي»; focus returns to `from` when it closes. */
  open: (from?: RefObject<ComponentRef<typeof View> | null>) => void;
  rank: Rank | null;
  /** A confirmed upgrade has not played yet: the rank she last saw, which every badge keeps showing until the upgrade
   * plays in its place (the new rank never appears at rest first). */
  held: RankFrom | null;
  /** She held a higher rank before on this device: «رتبتي» explains the rolling window. */
  dropped: boolean;
};
export const RankStageContext = createContext<StageApi | null>(null);
export const useRankStage = () => useContext(RankStageContext);
