// The place a customer sent from the page of his order. The list only says that he sent one; the place itself is read for one order at a time,
// when it is opened or driven to, and kept while the app is open.
import { useEffect, useRef, useState } from "react";
import type { FastJob } from "../domain/fast";
import { titled } from "../domain/where";
import { api } from "../services/api";

export type Place = NonNullable<FastJob["destination"]>;
/** «قرب الصيدلية، بناء 14، الطابق 3». */
export const placeWords = (p: Place) => [p.landmark?.trim(), titled("بناء", p.building?.trim() ?? ""), titled("الطابق", p.floor?.trim() ?? "")].filter(Boolean).join("، ");
export const placeLink = (p: Place) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${p.lat},${p.lng}`)}`;

export function usePlaces({ open, offline }: { /** The order whose page is open, when its customer sent a place. */ open?: string; offline: boolean }) {
  const reads = useRef(new Map<string, Promise<Place | null>>()), [here, setHere] = useState<{ id: string; place: Place } | null>(null);
  const read = (id: string) => {
    const known = reads.current.get(id);
    if (known) return known;
    const next = api.express("read", { order: id }).then((s) => s.jobs.find((job) => job.id === id)?.destination ?? null);
    // A read that failed is no answer: the next press asks again.
    next.catch(() => reads.current.delete(id));
    reads.current.set(id, next);
    return next;
  };
  useEffect(() => {
    if (!open || offline) return;
    let on = true;
    read(open).then((place) => { if (on && place) setHere({ id: open, place }); }).catch(() => {});
    return () => { on = false; };
  }, [open, offline]);
  return {
    here: here?.id === open ? here?.place : undefined,
    /** Never keeps him waiting on a weak connection: after three seconds he is taken to the written address. */
    find: (id: string): Promise<Place | null> => (offline ? Promise.resolve(null) : Promise.race([read(id).catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 3000))])),
  };
}
