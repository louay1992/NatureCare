// The seasonal scene inside the membership card: drawn in its bottom-left corner (weather over the whole card), behind
// the name, the rank and the two points chips, clipped by the card's corners and transparent to touch.
// - An occasion's entrance plays once per cycle for this account, at her first eligible visit, after the rank badge's
//   own entrance has finished (they never compete), then the art settles. A tap on the card replays it: the settled art
//   fades out quickly (180 ms) and the entrance plays again.
// - It counts as seen once most of it has played: leaving Plus a moment after it started keeps it owed.
// - She saw the Ramadan lantern before the schedule moved to Eid al-Fitr: its light fades, then the jasmine blooms on
//   the same edge. Someone opening Plus for the first time during Eid sees the jasmine directly.
// - Reduced motion: the settled art at once (the weather as a still frame), also when she turns it on mid-entrance.
// - Nothing starts before Plus has settled (its arrival has finished and its programme is current, empty or failed), so
//   the entrance and the weather never share frames with the screen's own arrival and first data.
// - Nothing moves while the card is scrolled away, covered by a window («رتبتي», a sheet, the greeting) or the
//   notifications panel, or the app is in the background: an entrance holds where it was and continues when she is back.
// - A settled scene that arrives after the screen (the phone's memory read a moment later, a new answer) fades in rather
//   than appearing in one frame.
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { cancelAnimation, Easing, useAnimatedReaction, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { ENTRANCE_MS, eveningAt, HANDOFF_MS, type OccasionId } from "@naturecare/ui/src/ambience";
import { EASE_OUT, useReducedMotionSetting } from "../../../design/motion";
import { useThemeName } from "../../../design/Theme";
import { useRankStage } from "../../rank/context";
import type { SceneId } from "./catalog";
import { entryFor, type Ambience, type Seen } from "./model";
import { sceneLive, SEEN_AT } from "./plan";
import { SceneArt } from "./SceneArt";
import { useCardAway, useSceneCovered, useSceneGate } from "./screen";
import { Weather } from "./weather";

/** The pause after the rank badge settles (or Plus settles), before the scene starts. */
const AFTER_RANK_MS = 250;
/** A settled scene arriving after the screen. */
const ARRIVE_MS = 240;
/** A replay's exit, before the entrance plays again. */
const EXIT_MS = 180;
const linear = (duration: number) => ({ duration: Math.max(0, duration), easing: Easing.linear });

export const isWeather = (scene: SceneId): scene is "snow" | "rain" => scene === "snow" || scene === "rain";

export function useAppActive() {
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (status) => setActive(status === "active"));
    return () => sub.remove();
  }, []);
  return active;
}

/** Evening in Damascus, looked at again every minute (Ramadan's lantern turns amber). */
export function useEvening() {
  const [evening, setEvening] = useState(() => eveningAt(Date.now()));
  useEffect(() => {
    const timer = setInterval(() => setEvening(eveningAt(Date.now())), 60_000);
    return () => clearInterval(timer);
  }, []);
  return evening;
}

/** One cycle of an occasion: keyed by its cycle, so its entrance is decided once, from the memory as read then. */
function Occasion({ ambience, seen, markSeen, live, reduced, night, replay, late }: {
  ambience: Ambience; seen: Seen | null; markSeen: (ambience: Ambience) => void; live: boolean; reduced: boolean; night: boolean; replay: number;
  /** Mounted after the screen was already shown: a settled scene fades in. */
  late: boolean;
}) {
  const [entry] = useState(() => entryFor(ambience, seen));
  const [startsPlaying] = useState(() => entry.play && !reduced);
  // still: the settled art as plain views (only what shows at rest); playing: every part, moved on the UI thread.
  const [playing, setPlaying] = useState(startsPlaying);
  const [handedOver, setHandedOver] = useState(false);
  const handoff = startsPlaying && !handedOver && !reduced ? (entry.handoff as OccasionId | null) : null;
  const p = useSharedValue(startsPlaying ? 0 : 1);
  const q = useSharedValue(handoff ? 0 : 1);
  const settled = useSharedValue(1);
  const veil = useSharedValue(late && !startsPlaying && !reduced ? 0 : 1);
  const evening = useEvening();
  const started = useRef(!startsPlaying);
  const pending = useRef(startsPlaying);
  const marked = useRef(false);

  const markOnce = useCallback(() => {
    if (marked.current) return;
    marked.current = true;
    markSeen(ambience);
  }, [ambience, markSeen]);

  // Reduced motion: shown settled, and counted as seen.
  useEffect(() => { if (entry.play && reduced) markOnce(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A settled scene arriving after the screen: a short fade, not a pop.
  useEffect(() => { if (veil.get() < 1) veil.set(withTiming(1, { duration: ARRIVE_MS, easing: EASE_OUT })); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Seen once most of the entrance has played.
  useAnimatedReaction(() => p.value >= SEEN_AT, (now, before) => {
    if (now && before === false) scheduleOnRN(markOnce);
  }, [markOnce]);

  const release = useCallback(() => setHandedOver(true), []);
  /** Continue the entrance from where it is: the leaving scene's exit first, then the entrance (started on the UI thread
   * the moment the exit ends: no write at all while it waits). The leaving scene is let go once the entrance has ended,
   * so no commit lands at its start. */
  const run = () => {
    const left = q.get() < 1 ? (1 - q.get()) * HANDOFF_MS : 0;
    const rest = (1 - p.get()) * ENTRANCE_MS;
    const timing = linear(rest);
    const enter = () => {
      "worklet";
      p.value = withTiming(1, timing, (done) => { if (done) scheduleOnRN(release); });
    };
    if (left > 0) q.set(withTiming(1, linear(left), (done) => { if (done && p.value < 1) enter(); }));
    else if (p.get() < 1) enter();
  };

  // Start (after the rank badge, on a settled screen), hold while hidden, continue when she is back.
  useEffect(() => {
    if (!pending.current) return;
    if (!live) {
      cancelAnimation(p);
      cancelAnimation(q);
      // A replay caught in its exit: the reset happens now, so she sees the whole entrance when she is back.
      if (veil.get() < 1) {
        cancelAnimation(veil);
        p.set(0);
        veil.set(1);
      }
      return;
    }
    const timer = setTimeout(() => {
      started.current = true;
      run();
    }, started.current ? 0 : AFTER_RANK_MS);
    return () => clearTimeout(timer);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps -- shared values, refs and run are stable

  // A tap on the card: the entrance again (with reduced motion the settled art simply stays). The settled art leaves
  // first (180 ms, accelerating), unless the entrance had barely begun.
  // The tree first: every part mounts (the settled art held only what shows at rest) and the leaving scene goes.
  const [replaySeen, setReplaySeen] = useState(replay);
  if (replay !== replaySeen) {
    setReplaySeen(replay);
    if (!reduced) {
      setHandedOver(true);
      setPlaying(true);
    }
  }
  const first = useRef(true);
  const restart = useCallback(() => {
    p.set(0);
    veil.set(1);
    if (live) run();
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps -- shared values and run are stable
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced) return;
    cancelAnimation(p);
    cancelAnimation(q);
    cancelAnimation(veil);
    q.set(1);
    started.current = true;
    pending.current = true;
    if (p.get() < 0.15 || !live) {
      p.set(0);
      veil.set(1);
      if (live) run();
      return;
    }
    veil.set(withTiming(0, { duration: EXIT_MS, easing: Easing.in(Easing.quad) }, (done) => { if (done) scheduleOnRN(restart); }));
  }, [replay]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new tap replays

  // Reduced motion turned on mid-entrance: the settled art at once.
  useEffect(() => {
    if (!reduced) return;
    cancelAnimation(p);
    cancelAnimation(q);
    cancelAnimation(veil);
    p.set(1);
    q.set(1);
    veil.set(1);
    if (entry.play) markOnce();
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps -- shared values are stable

  return (
    <>
      {handoff && <SceneArt scene={handoff} u={1} p={settled} q={q} night={night} evening={evening} year={null} years={null} restOnly />}
      <SceneArt scene={ambience.scene as OccasionId} u={1} p={p} veil={veil} night={night} evening={evening} year={ambience.year} years={ambience.years}
        restOnly={!playing} still={!playing} />
    </>
  );
}

/** The weather starts AFTER_RANK_MS after it may first move (its field mounts at that first moment). */
function useStartedAfter(live: boolean) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    if (!live || go) return;
    const timer = setTimeout(() => setGo(true), AFTER_RANK_MS);
    return () => clearTimeout(timer);
  }, [live, go]);
  return go;
}

export const AmbienceLayer = memo(function AmbienceLayer({ ambience, seen, ready, markSeen, still, replay, radius }: {
  ambience: Ambience;
  seen: Seen | null;
  /** The phone's memory has been read (the entrance is decided once it is). */
  ready: boolean;
  markSeen: (ambience: Ambience) => void;
  /** The card is covered by one of Plus's own windows, or Plus is not watched. */
  still: boolean;
  /** Changes when she asks to see the entrance again. */
  replay: number;
  radius: number;
}) {
  const night = useThemeName() === "night";
  const reduced = useReducedMotionSetting();
  const stage = useRankStage();
  const rankBusy = !!stage && (stage.pending || !!stage.command);
  const appActive = useAppActive();
  const away = useCardAway();
  const covered = useSceneCovered();
  const gate = useSceneGate();
  const live = sceneLive({ still: still || away, covered, appActive, rankBusy, gate });
  // The scene arrived with the screen when the memory was already read on its first frame, before Plus settled.
  const [withScreen] = useState(() => ready && !gate);
  const weather = isWeather(ambience.scene);
  const go = useStartedAfter(weather && live);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      {weather
        ? <Weather kind={ambience.scene as "snow" | "rain"} intensity={ambience.intensity ?? 2} armed={live || go} running={live && go} veiled={go && rankBusy}
            reduced={reduced} night={night} />
        : ready && <Occasion key={ambience.cycle} ambience={ambience} seen={seen} markSeen={markSeen} live={live} reduced={reduced} night={night}
            replay={replay} late={!withScreen} />}
    </View>
  );
});
