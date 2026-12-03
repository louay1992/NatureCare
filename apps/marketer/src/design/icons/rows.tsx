// Rows of a settings screen («حسابي») in the «متحرّك وتفاعلي» style: each row's icon enters the first time the row is
// on screen in a real visit, once, in one light wave over the rows that are visible together (80 ms, then 60 ms apart,
// top to bottom, the rest with the sixth). A row below the fold waits until she scrolls to it; scrolling back never
// replays anything; a row the screen hides is not visible. A state motion of a row that is off screen waits until the
// row is seen (`seen`). Only rows still waiting for one of these are measured, at most every 160 ms while she scrolls
// or the window changes size (rotation, split screen: rows can come into view without a scroll); once every row has
// entered and nothing waits, this measures nothing. Nothing here runs in classic.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { Dimensions } from "react-native";
import { entranceMemory } from "./memory";
import { rowStagger } from "./account-states";

type Frame = { y: number; height: number } | null;
type Measurable = { measureInWindow?: (done: (x: number, y: number, width: number, height: number) => void) => void };
export type RowEntrance = { seq: number; delay: number };
/** Runs a state motion now if the row is on screen, else the first time it is (only the latest one waits). */
export type WhenSeen = (run: () => void) => void;
type Entry = { item: string; target: () => unknown; enter: (delay: number) => void; skip: () => void; pending: (() => void) | null };

function measure(target: unknown): Promise<Frame> {
  const view = target as Measurable | null;
  return new Promise((resolve) => {
    if (typeof view?.measureInWindow !== "function") { resolve(null); return; }
    view.measureInWindow((_x, y, width, height) => resolve(width > 0 && height > 0 ? { y, height } : null));
  });
}
const inside = (frame: Frame, view: Frame) => {
  if (!frame || !view) return false;
  const middle = frame.y + frame.height / 2;
  return middle >= view.y && middle <= view.y + view.height;
};

export type RowStage = ReturnType<typeof createRowStage>;
export function createRowStage() {
  const entries = new Set<Entry>();
  let scroll: () => unknown = () => null;
  let visit: string | undefined;
  let live = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  let windowWatch: { remove: () => void } | undefined;
  const waiting = (entry: Entry) => !!entry.pending || (!!visit && !entranceMemory.seen(visit, entry.item));
  async function run() {
    if (running) { again = true; return; }
    running = true;
    const list = [...entries].filter(waiting);
    const view = live && list.length ? await measure(scroll()) : null;
    if (view) {
      const frames = await Promise.all(list.map((entry) => measure(entry.target())));
      const fresh: { entry: Entry; y: number }[] = [];
      list.forEach((entry, i) => {
        if (!inside(frames[i], view)) return;
        if (visit && !entranceMemory.seen(visit, entry.item)) fresh.push({ entry, y: frames[i]!.y });
        else if (entry.pending) { const motion = entry.pending; entry.pending = null; motion(); }
      });
      // One wave, top to bottom, over the rows that came into view together. A row whose entrance is skipped (the style
      // was just switched) comes to rest at once. A motion that waited plays after its row's entrance (the icon's clock).
      fresh.sort((a, b) => a.y - b.y).forEach(({ entry }, index) => {
        if (visit && entranceMemory.claim(visit, entry.item)) entry.enter(rowStagger(index));
        else entry.skip();
        if (entry.pending) { const motion = entry.pending; entry.pending = null; motion(); }
      });
    }
    running = false;
    if (again) { again = false; schedule(16); }
  }
  function schedule(wait: number) {
    if (timer) return;
    timer = setTimeout(() => { timer = undefined; void run(); }, wait);
  }
  return {
    register(entry: Entry) {
      entries.add(entry);
      schedule(16);
      return () => { entries.delete(entry); };
    },
    /** Where the visible window is: the screen's scroll view. */
    setScroll(target: () => unknown) { scroll = target; },
    /** The screen's real visit and whether its rows can be seen (animated style, screen in front, app active). */
    set(nextVisit: string | undefined, nextLive: boolean) {
      visit = nextVisit;
      live = nextLive;
      schedule(16);
      // Once more after the layout has settled (a tab that was hidden is laid out on this frame).
      setTimeout(() => schedule(0), 160);
      // A window that changes size can bring waiting rows into view without any scroll: measure them then too.
      windowWatch ??= Dimensions.addEventListener("change", () => { schedule(160); setTimeout(() => schedule(0), 400); });
    },
    /** A state motion of a row: now if it is on screen, else when it first is. */
    when(entry: Entry, motion: () => void) {
      entry.pending = motion;
      schedule(0);
    },
    /** A scroll, a layout or a size change: measure the rows that still wait (at most every 160 ms). */
    tick() { schedule(160); },
    stop() { if (timer) clearTimeout(timer); timer = undefined; entries.clear(); windowWatch?.remove(); windowWatch = undefined; },
  };
}

/** The stage, the screen's real visit ("account:3") and whether its rows can be seen now (read during render, so an
 *  icon that is still to enter in this visit is drawn in its starting pose from the first frame: no flash of rest). */
export type RowStageValue = { stage: RowStage; visit?: string; live: boolean };
const RowStageContext = createContext<RowStageValue | null>(null);
export const RowStageProvider = RowStageContext.Provider;

const immediately: WhenSeen = (run) => run();

/** A row's entrance (once per visit, with its place in the wave; delay −1 = skipped, come to rest), whether its icon
 *  waits in the starting pose, and `seen` for its state motions. Outside a row stage (an icon somewhere else) it rests,
 *  has no entrance, and plays state motions at once. */
export function useRowMotion(item: string | undefined, target: RefObject<unknown>) {
  const value = useContext(RowStageContext);
  const stage = value?.stage;
  const [entrance, setEntrance] = useState<RowEntrance>();
  const registered = useRef<Entry | null>(null);
  useEffect(() => {
    if (!stage || !item) return;
    const entry: Entry = {
      item, pending: null, target: () => target.current,
      enter: (delay) => setEntrance((now) => ({ seq: (now?.seq ?? 0) + 1, delay })),
      skip: () => setEntrance((now) => ({ seq: (now?.seq ?? 0) + 1, delay: -1 })),
    };
    const stop = stage.register(entry);
    registered.current = entry;
    return () => { stop(); entry.pending = null; registered.current = null; };
  }, [stage, item, target]);
  const seen = useCallback<WhenSeen>((run) => {
    const entry = registered.current;
    if (stage && entry) stage.when(entry, run);
    else run();
  }, [stage]);
  const pre = !!value?.live && !!value.visit && !!item && !entranceMemory.seen(value.visit, item);
  return { seen: stage && item ? seen : immediately, entrance: stage ? entrance : undefined, pre };
}
