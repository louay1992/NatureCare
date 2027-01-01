// What an order takes with it into its page and back: its number, its name, its amount. Each of them says here where it stands, in the list and
// on the page; the page that opens asks which line it came from, and its own number, name and amount set out from there (travel.ts).
import React, { createContext, useContext, useLayoutEffect, useRef, useState } from "react";
import { Animated, View, type StyleProp, type ViewStyle } from "react-native";
import { along, grown, inView, openingMoves, arriving, sameFigures, type Box } from "./travel";

type Part = "leaf" | "no" | "name" | "amount";
type Edge = "left" | "right" | "center";
type Flight = { at: Animated.Value; dx: number; dy: number; k: number; edge: Edge; top: boolean } | { at: Animated.Value; alone: true; dy: number } | { hidden: true };
type Spot = { box: () => Box | null; put: (flight: Flight | null) => void; px: number; edge: Edge; say?: string; /** What it draws. */ what: React.ReactNode };
type Place = { id: string; page: boolean; hero: boolean; spots: Map<Part, Spot> };
const places = new Map<string, Set<Place>>();
const Shared = createContext<Place | null>(null);
/** Inside a copy of an order that only goes its way or fades: it stands nowhere. */
const Copy = createContext(false);
export const CopyOf = ({ children }: { children: React.ReactNode }) => <Copy.Provider value><Shared.Provider value={null}>{children}</Shared.Provider></Copy.Provider>;

/** One order in one place. `hero`: it is the one that stands large on the leaf. `page`: it is the order's own page. */
export function OrderPlace({ id, page = false, hero = false, children }: { id: string; page?: boolean; hero?: boolean; children: React.ReactNode }) {
  const copy = useContext(Copy), [spots] = useState(() => new Map<Part, Spot>()), place = React.useMemo<Place>(() => ({ id, page, hero, spots }), [id, page, hero, spots]);
  useLayoutEffect(() => {
    if (copy) return;
    const here = places.get(id) ?? new Set<Place>();
    here.add(place);
    places.set(id, here);
    return () => { here.delete(place); if (!here.size && places.get(id) === here) places.delete(id); };
  }, [id, place, copy]);
  return <Shared.Provider value={copy ? null : place}>{children}</Shared.Provider>;
}

/** A piece of an order that goes with it. `px`: how large its letters are; `edge`: the side of its box where its words begin. */
export function Goes({ part: name, px = 1, edge = "right", say, style, children }: { part: Part; px?: number; edge?: Edge; say?: string; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const place = useContext(Shared), node = useRef<React.ComponentRef<typeof View>>(null), [flight, put] = useState<Flight | null>(null), mine = useRef<Spot | null>(null);
  useLayoutEffect(() => {
    if (!place) return;
    const spot: Spot = { box: () => node.current?.getBoundingClientRect?.() ?? null, put, px, edge, say, what: children };
    place.spots.set(name, spot);
    mine.current = spot;
  });
  // Forgotten only when it leaves: a neighbour may ask for it in the same moment in which it is drawn again.
  useLayoutEffect(() => () => { if (place && mine.current && place.spots.get(name) === mine.current) place.spots.delete(name); }, [place, name]);
  if (!place) return style ? <View style={style}>{children}</View> : <>{children}</>;
  if (!place.page) return <View ref={node} collapsable={false} style={[style, flight && { opacity: 0 }]}>{children}</View>;
  const move: StyleProp<ViewStyle> = !flight ? null : "hidden" in flight ? { opacity: 0 } : "alone" in flight ? { opacity: flight.at.interpolate(along(0, 1, arriving)) as never, transform: [{ translateY: flight.at.interpolate(along(flight.dy, 0, grown)) as never }] } : {
    transformOrigin: `${flight.edge} ${flight.top ? "top" : "center"}`,
    transform: [{ translateX: flight.at.interpolate(along(flight.dx, 0, grown)) as never }, { translateY: flight.at.interpolate(along(flight.dy, 0, grown)) as never }, { scale: flight.at.interpolate(along(flight.k, 1, grown)) as never }],
  };
  return <Animated.View ref={node as never} style={[style, move]}>{children}</Animated.View>;
}

/** Where the large number of an order stands on its own page. */
export function numberOn(id: string): { box: Box; px: number } | null {
  const spot = [...(places.get(id) ?? [])].filter((place) => place.page).at(-1)?.spots.get("no"), box = spot?.box();
  return spot && box?.width ? { box, px: spot.px } : null;
}

/** The small leaf of an order in a list: where it stands, and out of sight while another one goes its way for it. */
export function leafOn(id: string): { box: Box; hide: (away: boolean) => void } | null {
  for (const place of places.get(id) ?? []) {
    if (place.page || place.hero) continue;
    const spot = place.spots.get("leaf"), box = spot?.box();
    if (box?.width) return { box, hide: (away) => place.spots.get("leaf")?.put(away ? { hidden: true } : null) };
  }
  return null;
}

export type Stand = { box: Box; px: number; edge: Edge; say?: string; what: React.ReactNode; hide: (away: boolean) => void };
/** The pieces of an order as they stand on this page: on the leaf (`hero`), or in its line. */
export function piecesOf(id: string, hero: boolean): Partial<Record<Part, Stand>> | null {
  for (const place of places.get(id) ?? []) {
    if (place.page || place.hero !== hero) continue;
    const found: Partial<Record<Part, Stand>> = {};
    for (const [name, spot] of place.spots) { const box = spot.box(); if (box?.width) found[name] = { box, px: spot.px, edge: spot.edge, say: spot.say, what: spot.what, hide: (away) => spot.put(away ? { hidden: true } : null) }; }
    if (found.no) return found;
  }
  return null;
}

export type Journey = { hero: boolean; from: Box; /** How far the name has to go: what stands beside it on the page goes with it. */ dy: number; opening: ReturnType<typeof openingMoves>; /** The pieces set out. */ setOut: (at: Animated.Value) => void; /** Each is where it belongs, whichever end that is. */ stop: () => void };
/** The way between the page of an order and the place it stands in on the page under it: none when it is not to be seen there. `real`: where a part
 *  of the page stands when no finger holds the page. `under`: where a part of the page under it stands when nothing lies over that one. */
export function journeyOf(id: string, room: { width: number; height: number; top: number; bottom: number }, real: (box: Box) => Box = (box) => box, under: (box: Box) => Box = (box) => box): Journey | null {
  const all = [...(places.get(id) ?? [])], stands = (spot?: Spot) => { const box = spot?.box(); return box ? under(box) : null; }, page = all.filter((place) => place.page).at(-1);
  if (!page) return null;
  const seen = all.filter((place) => !place.page).map((place) => ({ place, box: stands(place.spots.get(place.hero ? "no" : "leaf")) })).filter(({ box }) => inView(box, room));
  const source = seen.find(({ place }) => place.hero) ?? seen[0];
  if (!source?.box) return null;
  const { place, box } = source, parts: Part[] = ["no", "name", "amount"];
  // The amount of a line would cross its name on the way: it comes with the rest. Scrolled away on the page, a piece does not come from under its head: it only goes out.
  const flights = parts.map((name) => {
    const to = page.spots.get(name), from = place.spots.get(name), a = stands(from), seenAt = to?.box(), b = seenAt && real(seenAt);
    if (!to) return null;
    if (!from || !a || !b || !a.width || !b.width || b.y < 40 || (name === "amount" && (!place.hero || !sameFigures(from.say, to.say)))) return { to, from: undefined, a, b };
    return { to, from, a, b };
  });
  const point = (rect: Box, edge: Edge, top: boolean) => ({ x: edge === "left" ? rect.x : edge === "right" ? rect.x + rect.width : rect.x + rect.width / 2, y: top ? rect.y : rect.y + rect.height / 2 });
  const name = flights[1], dy = name?.from && name.a && name.b ? name.a.y - name.b.y : 0;
  return {
    hero: place.hero, from: box, dy, opening: openingMoves(box, room),
    setOut: (at) => flights.forEach((flight, i) => {
      if (!flight) return;
      const { to, from, a, b } = flight;
      if (!from || !a || !b) { to.put({ at, alone: true, dy }); return; }
      const top = parts[i] === "name", edge = from.edge, s = point(a, edge, top), d = point(b, edge, top);
      to.put({ at, dx: s.x - d.x, dy: s.y - d.y, k: from.px / to.px, edge, top });
      if (place.hero) from.put({ hidden: true });
    }),
    stop: () => flights.forEach((flight) => { flight?.to.put(null); flight?.from?.put(null); }),
  };
}
