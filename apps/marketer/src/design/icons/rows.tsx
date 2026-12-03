// Rows of a settings screen («حسابي») in the «متحرّك وتفاعلي» style: each row's icon enters the first time the row is
// on screen in a real visit, once, in one light wave over the rows that are visible together (80 ms, then 60 ms apart,
// top to bottom). A row below the fold waits until she scrolls to it; scrolling back never replays anything; a row the
// screen hides is not visible. A state motion of a row that is off screen waits until it is seen (see useWhenSeen).
// The rows are measured only while the animated style is on and the screen is in front; nothing here runs in classic.
import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { entranceMemory } from "./memory";
import { rowStagger } from "./account-states";

type Frame = { y: number; height: number } | null;
type Measurable = { measureInWindow?: (done: (x: number, y: number, width: number, height: number) => void) => void };
export type RowEntrance = { seq: number; delay: number };
type Entry = { item: string; target: () => unknown; shown: boolean; visible: (on: boolean) => void; enter: (delay: number) => void; skip: () => void };

function measure(target: unknown): Promise<Frame> {
  const view = target as Measurable | null;
  return new Promise((resolve) => {
    if (typeof view?.measureInWindow !== "function") { resolve(null); return; }
    view.measureInWindow((_x, y, width, height) => resolve(width > 0 && height > 0 ? { y, height } : null));
  });
}

export type RowStage = ReturnType<typeof createRowStage>;
export function createRowStage() {
  const entries = new Set<Entry>();
  let scroll: unknown = null;
  let visit: string | undefined;
  let live = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  async function run() {
    if (running) { again = true; return; }
    running = true;
    const view = live ? await measure(scroll) : null;
    const list = [...entries];
    const frames = view ? await Promise.all(list.map((entry) => measure(entry.target()))) : list.map(() => null);
    const fresh: { entry: Entry; y: number }[] = [];
    list.forEach((entry, i) => {
      const frame = frames[i];
      const middle = frame ? frame.y + frame.height / 2 : 0;
      const visible = !!view && !!frame && middle >= view.y && middle <= view.y + view.height;
      if (visible !== entry.shown) { entry.shown = visible; entry.visible(visible); }
      if (visible && frame && visit && !entranceMemory.seen(visit, entry.item)) fresh.push({ entry, y: frame.y });
    });
    // One wave, top to bottom, over the rows that came into view together.
    // A row whose entrance is skipped (the style was just switched) comes to rest at once.
    fresh.sort((a, b) => a.y - b.y).forEach(({ entry }, index) => {
      if (visit && entranceMemory.claim(visit, entry.item)) entry.enter(rowStagger(index));
      else entry.skip();
    });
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
    /** The scroll view whose frame is the visible window. */
    setScroll(target: unknown) { scroll = target; },
    /** The screen's real visit and whether its rows can be seen (animated style, screen in front, app active). */
    set(nextVisit: string | undefined, nextLive: boolean) {
      visit = nextVisit;
      live = nextLive;
      schedule(16);
      // Once more after the layout has settled (a tab that was hidden is laid out on this frame).
      setTimeout(() => schedule(0), 160);
    },
    /** A scroll, a layout or a size change: measure again (at most every 100 ms). */
    tick() { schedule(100); },
    stop() { if (timer) clearTimeout(timer); timer = undefined; entries.clear(); },
  };
}

/** The stage, the screen's real visit ("account:3") and whether its rows can be seen now (read during render, so an
 *  icon that is still to enter in this visit is drawn in its starting pose from the first frame: no flash of rest). */
export type RowStageValue = { stage: RowStage; visit?: string; live: boolean };
const RowStageContext = createContext<RowStageValue | null>(null);
export const RowStageProvider = RowStageContext.Provider;

/** A row's entrance (once per visit, with its place in the wave; delay −1 = skipped, come to rest), whether it is on
 *  screen now, and whether its icon waits in the starting pose. Outside a row stage (an icon somewhere else) it is
 *  always visible, rests, and has no entrance. */
export function useRowMotion(item: string | undefined, target: RefObject<unknown>) {
  const value = useContext(RowStageContext);
  const stage = value?.stage;
  const [visible, setVisible] = useState(false);
  const [entrance, setEntrance] = useState<RowEntrance>();
  useEffect(() => {
    if (!stage || !item) return;
    const stop = stage.register({
      item, shown: false, target: () => target.current, visible: setVisible,
      enter: (delay) => setEntrance((now) => ({ seq: (now?.seq ?? 0) + 1, delay })),
      skip: () => setEntrance((now) => ({ seq: (now?.seq ?? 0) + 1, delay: -1 })),
    });
    return () => { stop(); setVisible(false); };
  }, [stage, item, target]);
  const pre = !!value?.live && !!value.visit && !!item && !entranceMemory.seen(value.visit, item);
  return { visible: stage ? visible : true, entrance: stage ? entrance : undefined, pre };
}

/** Runs a state motion now if the icon is seen, else the first time it is seen (only the latest one waits). */
export function useWhenSeen(visible: boolean) {
  const pending = useRef<(() => void) | null>(null);
  const shown = useRef(visible);
  useEffect(() => {
    shown.current = visible;
    if (visible && pending.current) { const run = pending.current; pending.current = null; run(); }
  }, [visible]);
  return (run: () => void) => {
    if (shown.current) run();
    else pending.current = run;
  };
}
