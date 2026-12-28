// What the Plus portal remembers on this phone, per account (the vault key holds the account, so another account never
// reads it): where she put the mark, its personality, the first-time introduction and drag hint (once each), and the
// events a capsule already announced (once per event). A device preference: nothing here is sent to the server, and
// it stays across sign-outs like the other layout preferences. Pure, no React (tests/portal-host.test.ts).
import { DEFAULT_SPOT, readSpot, spotOnSide, type Personality, type PortalSpot } from "../../../../../../packages/naturecare-ui/src/portal.ts";
import type { JasmineDock } from "./jasmineDock.ts";

type JasminePage = JasmineDock["page"];
type JasmineSpots = Partial<Record<JasminePage, PortalSpot>>;

export type PortalMemory = {
  spot: PortalSpot | null;
  /** Each Jasmine page has a different home for Plus. An absent entry means it is back in its own dock. */
  jasmineSpots?: JasmineSpots;
  personality: Personality;
  /** The introduction «هذه مساحتكِ للمكافآت والنمو» was answered (entered or dismissed). */
  intro: boolean;
  /** The first drag's hint (hint.ts: «اسحبي لتغيير المكان»، و«أو ارميه» when a throw can happen) was shown once. */
  hint: boolean;
  /** Keys of the events a capsule announced, newest last. */
  seen: string[];
};

export const portalKey = (owner: string) => "plus.portal." + owner;
export const DEFAULT_MEMORY: PortalMemory = { spot: null, personality: "lively", intro: false, hint: false, seen: [] };
const PERSONALITIES: readonly Personality[] = ["lively", "calm", "still"];
const SEEN_LIMIT = 40;

/** The stored memory, with every damaged or missing part replaced by its default. */
export function readMemory(raw: unknown): PortalMemory {
  if (!raw || typeof raw !== "object") return DEFAULT_MEMORY;
  const value = raw as Record<string, unknown>;
  const jasmineSpots: JasmineSpots = {};
  if (value.jasmineSpots && typeof value.jasmineSpots === "object") {
    for (const page of ["home", "orders", "account", "team"] as const) {
      const spot = readSpot((value.jasmineSpots as Record<string, unknown>)[page]);
      if (spot) jasmineSpots[page] = spot;
    }
  }
  return {
    spot: readSpot(value.spot),
    ...(Object.keys(jasmineSpots).length ? { jasmineSpots } : {}),
    personality: PERSONALITIES.includes(value.personality as Personality) ? value.personality as Personality : DEFAULT_MEMORY.personality,
    intro: value.intro === true,
    hint: value.hint === true,
    seen: Array.isArray(value.seen) ? value.seen.filter((key): key is string => typeof key === "string" && key.length <= 120).slice(-SEEN_LIMIT) : [],
  };
}

/** Drag, throw and accessibility actions share the account's existing ordered vault writes.
 * Returning to a dock forgets only that page. The Original position is independent. */
export function withJasmineSpot(memory: PortalMemory, page: JasminePage, next: PortalSpot | null): PortalMemory {
  const previous = memory.jasmineSpots?.[page];
  if (previous?.fx === next?.fx && previous?.fy === next?.fy) return memory;
  const { jasmineSpots: saved, ...rest } = memory;
  const jasmineSpots = { ...saved };
  if (next) jasmineSpots[page] = next;
  else delete jasmineSpots[page];
  return Object.keys(jasmineSpots).length ? { ...rest, jasmineSpots } : rest;
}

/** The memory with `key` announced, keeping only the most recent keys. */
export function withSeen(memory: PortalMemory, key: string): PortalMemory {
  if (memory.seen.includes(key)) return memory;
  return { ...memory, seen: [...memory.seen, key].slice(-SEEN_LIMIT) };
}

/** Her two portal preferences in «تفضيلات NatureCare Plus»: how lively it is, and the side it rests on. */
export type PortalPrefs = { motion: Personality; place: "default" | "left" | "right" };
export const motionLabels: Record<Personality, string> = { lively: "حيوية", calm: "هادئة", still: "ثابتة" };
export const placeLabels: Record<PortalPrefs["place"], string> = { default: "الموضع الافتراضي", left: "اليسار", right: "اليمين" };

/** The preferences as the memory holds them: no kept place is the default one; otherwise the side of the screen. */
export function portalPrefs(memory: PortalMemory): PortalPrefs {
  return { motion: memory.personality, place: memory.spot == null ? "default" : memory.spot.fx < 0.5 ? "left" : "right" };
}

/** The memory with her preferences applied: a new side moves the mark across at the same height, the same side keeps
 * exactly where she dragged it, and the default forgets her place. Unchanged preferences return the same memory. */
export function withPortalPrefs(memory: PortalMemory, prefs: PortalPrefs): PortalMemory {
  const now = portalPrefs(memory);
  if (now.motion === prefs.motion && now.place === prefs.place) return memory;
  const spot = prefs.place === "default" ? null : now.place === prefs.place ? memory.spot : spotOnSide(memory.spot ?? DEFAULT_SPOT, prefs.place);
  return { ...memory, personality: prefs.motion, spot };
}

type WriteMemory = (change: (current: PortalMemory) => PortalMemory) => void;
/** The existing settings screen works with one spot. Read and update the dock of the
 * page that opened it, without changing the Original spot or other pages' positions. */
export function portalSettings(memory: PortalMemory, update: WriteMemory, page?: JasminePage) {
  if (!page) return { memory, update };
  const here = (m: PortalMemory) => ({ ...m, spot: m.jasmineSpots?.[page] ?? null });
  const write: WriteMemory = change => update(current => {
    const view = here(current);
    const next = change(view);
    if (next === view) return current;
    return withJasmineSpot({ ...next, spot: current.spot }, page, next.spot);
  });
  return { memory: here(memory), update: write };
}
