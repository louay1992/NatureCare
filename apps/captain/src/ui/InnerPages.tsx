// The pages that lie under one screen: a list and the one thing he opened from it, a form and what it recorded. They come in over each other and
// uncover each other as the app's own pages do, the head's arrow and the phone's own back lead one step back, and the list is where he left it.
import React, { useEffect, useRef, useState } from "react";
import { PageStack, usePageFrame, type Kept } from "@naturecare/ui";

const steps: { back: () => void }[] = [];
/** The phone's back, while something of the screen lies open: one step inside it instead of leaving it. */
export function useInnerBack(step: (() => void) | null) {
  const latest = useRef(step), on = !!step;
  useEffect(() => { latest.current = step; });
  useEffect(() => {
    if (!on) return;
    const entry = { back: () => latest.current?.() };
    steps.push(entry);
    return () => { steps.splice(steps.indexOf(entry), 1); };
  }, [on]);
}
/** Whether a step was made inside the screen. The app asks before it leaves it. */
export function innerBack() {
  const last = steps.at(-1);
  last?.back();
  return !!last;
}

export function InnerPages({ id, depth, back, backLabel, places: given, children }: {
  /** What lies open now. */ id: string; /** How deep it is; 0 is the screen itself. */ depth: number; back?: () => void; backLabel?: string;
  /** Where he left each of them, kept by who opens the screen again. */ places?: Map<string, number>; children: React.ReactNode;
}) {
  const frame = usePageFrame(), [turn, setTurn] = useState<{ id: string; depth: number; kind: "forward" | "back" }>({ id, depth, kind: "forward" });
  const [places] = useState(() => given ?? new Map<string, number>()), [kept] = useState(() => new Map<string, Kept>());
  if (turn.id !== id) setTurn({ id, depth, kind: depth < turn.depth ? "back" : "forward" });
  useInnerBack(depth > 0 && back ? back : null);
  let own = kept.get(id);
  if (!own) { own = { read: () => places.get(id) ?? 0, keep: (y) => { places.set(id, y); } }; kept.set(id, own); }
  // A page he opens begins at its top; the one he comes back to stands where he left it, also after another screen.
  const shown = useRef(id);
  useEffect(() => { if (shown.current === id) return; shown.current = id; if (turn.kind === "forward") places.delete(id); }, [id, turn, places]);
  return <PageStack id={id} kind={turn.kind} order={[]} frame={depth ? { ...frame, root: false, back, backLabel, kept: own } : frame}>{children}</PageStack>;
}
