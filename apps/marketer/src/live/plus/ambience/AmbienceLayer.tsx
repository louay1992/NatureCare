// The seasonal scene inside the membership card: drawn in its bottom-left corner (weather over the whole card), behind
// the name, the rank and the two points chips, clipped by the card's corners and transparent to touch.
// - An occasion's entrance plays once per cycle for this account, at her first eligible visit, after the rank badge's
//   own entrance has finished (they never compete), then the art settles. A tap on the card replays it.
// - She saw the Ramadan lantern before the schedule moved to Eid al-Fitr: its light fades, then the jasmine blooms on
//   the same edge. Someone opening Plus for the first time during Eid sees the jasmine directly.
// - Reduced motion: the settled art at once (the weather as a still frame).
// - Nothing moves while the card is scrolled away, covered by a window or the notifications panel, or the app is in the
//   background: an entrance holds where it was and continues when she is back.
import React, { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { cancelAnimation, Easing, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { ENTRANCE_MS, eveningAt, HANDOFF_MS, type OccasionId } from "@naturecare/ui/src/ambience";
import { useReducedMotionSetting } from "../../../design/motion";
import { useThemeName } from "../../../design/Theme";
import { useRankStage } from "../../rank/context";
import type { SceneId } from "./catalog";
import { entryFor, type Ambience, type Seen } from "./model";
import { SceneArt } from "./SceneArt";
import { Weather } from "./weather";

/** The pause after the rank badge settles, before the scene starts. */
const AFTER_RANK_MS = 250;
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
function Occasion({ ambience, seen, markSeen, live, reduced, night, replay }: {
  ambience: Ambience; seen: Seen | null; markSeen: (ambience: Ambience) => void; live: boolean; reduced: boolean; night: boolean; replay: number;
}) {
  const [entry] = useState(() => entryFor(ambience, seen));
  const playing = entry.play && !reduced;
  const handoff = playing ? (entry.handoff as OccasionId | null) : null;
  const p = useSharedValue(playing ? 0 : 1);
  const q = useSharedValue(handoff ? 0 : 1);
  const settled = useSharedValue(1);
  const evening = useEvening();
  const started = useRef(!playing);
  const pending = useRef(playing);

  // Reduced motion: shown settled, and counted as seen.
  useEffect(() => { if (entry.play && reduced) markSeen(ambience); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = () => {
    const left = q.get() < 1 ? (1 - q.get()) * HANDOFF_MS : 0;
    if (left > 0) q.set(withTiming(1, linear(left)));
    if (p.get() < 1) p.set(withDelay(left, withTiming(1, linear((1 - p.get()) * ENTRANCE_MS))));
  };

  // Start (after the rank badge), hold while hidden, continue when she is back.
  useEffect(() => {
    if (!pending.current) return;
    if (!live) {
      cancelAnimation(p);
      cancelAnimation(q);
      return;
    }
    const timer = setTimeout(() => {
      if (!started.current) {
        started.current = true;
        markSeen(ambience);
      }
      run();
    }, started.current ? 0 : AFTER_RANK_MS);
    return () => clearTimeout(timer);
  }, [live]); // eslint-disable-line react-hooks/exhaustive-deps -- shared values, refs and run are stable

  // A tap on the card: the entrance again (with reduced motion the settled art simply stays).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduced) return;
    cancelAnimation(p);
    cancelAnimation(q);
    q.set(1);
    p.set(0);
    started.current = true;
    pending.current = true;
    if (live) run();
  }, [replay]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new tap replays

  // Reduced motion turned on mid-entrance: the settled art at once.
  useEffect(() => {
    if (!reduced) return;
    cancelAnimation(p);
    cancelAnimation(q);
    p.set(1);
    q.set(1);
  }, [reduced]); // eslint-disable-line react-hooks/exhaustive-deps -- shared values are stable

  return (
    <>
      {handoff && <SceneArt scene={handoff} u={1} p={settled} q={q} night={night} evening={evening} year={null} years={null} />}
      <SceneArt scene={ambience.scene as OccasionId} u={1} p={p} night={night} evening={evening} year={ambience.year} years={ambience.years} />
    </>
  );
}

export function AmbienceLayer({ ambience, seen, ready, markSeen, still, replay, radius }: {
  ambience: Ambience;
  seen: Seen | null;
  /** The phone's memory has been read (the entrance is decided once it is). */
  ready: boolean;
  markSeen: (ambience: Ambience) => void;
  /** The card is scrolled away or covered. */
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
  const live = !still && appActive && !rankBusy;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: "hidden" }]}>
      {isWeather(ambience.scene)
        ? <Weather kind={ambience.scene} intensity={ambience.intensity ?? 2} running={live} reduced={reduced} night={night} />
        : ready && <Occasion key={ambience.cycle} ambience={ambience} seen={seen} markSeen={markSeen} live={live} reduced={reduced} night={night} replay={replay} />}
    </View>
  );
}
