// The stage of the living rank badge for one screen: it decides which badge plays (stage.ts), keeps the per-account
// rank memory (store.ts) shared by every screen, records the rank quietly on a first load or a drop, raises a confirmed
// upgrade once, picks the next entrance scene and holds «رتبتي». Screens wrap their content in <RankStage>; each badge
// joins it with a `slot` and a priority (the larger badge wins when two are on one screen). The entrance plays on the
// first appearance of the screen's placement after the app opens (memory.ts scenePlays); later visits show it settled.
//
// Nothing plays from a rank that is not trusted (still loading, or the last refresh failed and the rank shown is from
// before): the badge shows it at rest.
import React, { useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ComponentRef, type RefObject } from "react";
import { AccessibilityInfo, AppState, Platform, ScrollView, type View } from "react-native";
import { acknowledge, heldRank, lastScene, markPlayed, reconcile, rememberScene, scenePlays, wasHigher } from "./memory";
import { rankKey, type Rank } from "./rank";
import { nextScene, type SceneId } from "./scenes";
import { initialStage, stageReducer } from "./stage";
import { RankStageContext, type RankCommand } from "./context";
import { rankSession, updateRankMemory, useRankMemory } from "./store";
import { RankSheet } from "./RankSheet";
import { useCoversScene } from "../plus/ambience/screen";

type ViewRef = ComponentRef<typeof View>;

export { updateRankMemory, useRankMemory } from "./store";
export { useRankStage } from "./context";

/** Returns keyboard and screen-reader focus to the badge that opened «رتبتي». */
export function focusBack(target: RefObject<ViewRef | null> | undefined) {
  const node = target?.current;
  if (!node) return;
  if (Platform.OS === "web") (node as unknown as { focus?: () => void }).focus?.();
  else AccessibilityInfo.sendAccessibilityEvent(node, "focus");
}

export function RankStage({ account, place, active, rank, trusted, loading = false, failed = false, retry, onGoals, children }: {
  account: string;
  /** The placement, for the owner's rule: its entrance plays on its first appearance in the session. */
  place: "account" | "club" | "plus";
  /** The page is visible: a real visit (navigation), never a re-render, a refresh or a sheet closing. */
  active: boolean;
  rank: Rank | null;
  /** The rank comes from a successful, current read. */
  trusted: boolean;
  loading?: boolean;
  failed?: boolean;
  retry?: () => void;
  /** «مستواي» in «مكافآتي»: her level, its challenges and how it is computed. */
  onGoals?: () => void;
  children: React.ReactNode;
}) {
  const { memory, loaded } = useRankMemory(account);
  const [state, dispatch] = useReducer(stageReducer, undefined, initialStage);
  const key = rankKey(rank);
  const latest = useRef({ rank });
  const stateRef = useRef(state);
  useEffect(() => { latest.current = { rank }; stateRef.current = state; });

  // The owner's rule: the entrance is due on this placement's first appearance after the app opened; every later visit
  // shows the badge settled at once (no wait, no fade). Read in render, so the visit's first frame already knows.
  const due = scenePlays(rankSession, account, place, "appearance");
  // A real page visit starts when the page becomes visible; hiding it ends the visit.
  useEffect(() => {
    dispatch(active ? { type: "visit", entrance: scenePlays(rankSession, account, place, "appearance") } : { type: "leave" });
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps -- a visit is the page becoming visible
  // In the background nothing plays; back in the foreground nothing replays (an unfinished upgrade resumes).
  useEffect(() => {
    const sub = AppState.addEventListener("change", (status) => dispatch({ type: status === "active" ? "foreground" : "background" }));
    return () => sub.remove();
  }, []);
  // The rank memory: a first load or a drop is recorded quietly, and only by the page on screen (a hidden page may hold
  // an older snapshot); a climb above everything celebrated is an upgrade, recorded once it has been seen.
  useEffect(() => {
    if (!rank || !loaded || !trusted) return;
    const next = reconcile(memory, rank, active);
    if (next.upgrade) dispatch({ type: "upgrade", ...next.upgrade });
    else dispatch({ type: "noUpgrade" }); // the rank fell back before the upgrade was seen: nothing to celebrate
    if (next.memory !== memory) updateRankMemory(account, (m) => reconcile(m, rank, active).memory);
  }, [account, key, loaded, memory, trusted, active]); // eslint-disable-line react-hooks/exhaustive-deps

  // Decide on the next frame, so badges that mount in the same commit are all candidates (the larger one wins).
  useEffect(() => {
    if (!loaded || !trusted) return;
    const frame = requestAnimationFrame(() => dispatch({ type: "resolve" }));
    return () => cancelAnimationFrame(frame);
  }, [loaded, trusted, state.slots, state.active, state.paused, state.upgrade, state.player, state.visit]);

  // The scene for this play: never the one played last for this rank, remembered per account and rank.
  // Picked once per play (derived state): remembering it changes the memory, which must not pick again.
  const player = state.player;
  const [picked, setPicked] = useState<{ token: number; scene: SceneId | null }>({ token: -1, scene: null });
  let scene = player?.mode === "entrance" && picked.token === player.token ? picked.scene : null;
  if (player?.mode === "entrance" && picked.token !== player.token) {
    scene = nextScene(player.symbol, lastScene(memory, player.tier, player.symbol));
    setPicked({ token: player.token, scene });
  }
  useEffect(() => {
    if (player && scene) updateRankMemory(account, (m) => rememberScene(m, player.tier, scene));
  }, [account, player, scene]);
  // The entrance, or an upgrade, has played here in this session.
  useEffect(() => { if (player) markPlayed(rankSession, account, place); }, [account, place, player]);

  const ready = useCallback((slot: string, priority: number, r: Rank) =>
    dispatch({ type: "ready", slot, priority, symbol: r.symbol, tier: r.tier.id }), []);
  const gone = useCallback((slot: string) => dispatch({ type: "gone", slot }), []);
  const finish = useCallback((slot: string, token: number) => {
    // Acknowledge the upgrade once it has been seen to the end (or skipped by a tap): it never plays again.
    const current = stateRef.current.player;
    if (current?.mode === "upgrade" && current.slot === slot && current.token === token && latest.current.rank) {
      const shown = latest.current.rank;
      updateRankMemory(account, (m) => acknowledge(m, shown));
    }
    dispatch({ type: "finished", slot, token });
  }, [account]);

  // The screen's scroll view tells the badges to look again (RankScrollView), only while something is still to play.
  const lookers = useRef(new Set<() => void>());
  const look = useCallback((again: () => void) => {
    lookers.current.add(again);
    return () => { lookers.current.delete(again); };
  }, []);
  const poke = useCallback(() => lookers.current.forEach((again) => again()), []);

  // «رتبتي»
  const [sheet, setSheet] = useState(false);
  // Over Plus, «رتبتي» holds the card's seasonal scene like any window.
  useCoversScene(sheet);
  const opener = useRef<RefObject<ViewRef | null> | undefined>(undefined);
  const open = useCallback((from?: RefObject<ViewRef | null>) => { opener.current = from; setSheet(true); }, []);
  const close = useCallback(() => {
    setSheet(false);
    const target = opener.current;
    setTimeout(() => focusBack(target), 60);
  }, []);

  const command = useMemo<RankCommand | null>(() => player ? { slot: player.slot, mode: player.mode, token: player.token, scene, upgrade: player.upgrade } : null, [player, scene]);
  const dropped = !!rank && loaded && wasHigher(memory, rank);
  // Until a confirmed upgrade plays, every badge keeps the rank she last saw. Read from the memory in this render, so the
  // render that brings the new rank already holds it (the stage's own upgrade state only follows in an effect).
  // Held whether or not the rank is current: a copy not current yet that already shows a higher rank never shows it at rest
  // before its upgrade (the upgrade itself only plays from a current rank).
  const held = useMemo(() => (rank && loaded ? heldRank(memory, rank) : null), [rank, loaded, memory]);
  // The prop turns true one render before the visit is dispatched: already pending then, so nothing flashes.
  const pending = due && active && trusted && loaded && !!rank && !state.paused && !(state.active && state.entranceDone);
  const waiting = pending || (state.active && !state.paused && trusted && !!state.upgrade && state.player?.mode !== "upgrade");
  const value = useMemo(() => ({ account, active: state.active, visit: state.visit, pending, waiting, look, command, ready, gone, finish, open, rank, held, dropped }),
    [account, state.active, state.visit, pending, waiting, look, command, ready, gone, finish, open, rank, held, dropped]);
  return <RankPoke.Provider value={poke}><RankStageContext.Provider value={value}>
    {children}
    {sheet && <RankSheet account={account} rank={rank} loading={loading} failed={failed} dropped={dropped} retry={retry}
      onGoals={onGoals} onClose={close} />}
  </RankStageContext.Provider></RankPoke.Provider>;
}

const RankPoke = React.createContext<(() => void) | null>(null);

/** The screen's scroll view inside a <RankStage>. While a badge still has something to play (this visit's entrance, or
 * an upgrade), scrolling and a change in the content's size make it look again whether it is on screen, so nothing
 * polls; otherwise it is a plain ScrollView with no scroll events. */
export function RankScrollView(props: React.ComponentProps<typeof ScrollView>) {
  const poke = useContext(RankPoke);
  const stage = useContext(RankStageContext);
  const watch = !!poke && !!stage?.active && stage.waiting;
  if (!watch) return <ScrollView {...props} />;
  const again = <A extends unknown[]>(own?: (...args: A) => void) => (...args: A) => { own?.(...args); poke!(); };
  return <ScrollView {...props} scrollEventThrottle={props.scrollEventThrottle || 100}
    onScroll={again(props.onScroll)} onScrollEndDrag={again(props.onScrollEndDrag)} onMomentumScrollEnd={again(props.onMomentumScrollEnd)}
    onContentSizeChange={again(props.onContentSizeChange)} />;
}
