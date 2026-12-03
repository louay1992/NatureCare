// What the Plus portal remembers on this phone, per account (the vault key holds the account, so another account never
// reads it): where she put the mark, its personality, the first-time introduction and drag hint (once each), and the
// events a capsule already announced (once per event). A device preference: nothing here is sent to the server, and
// it stays across sign-outs like the other layout preferences. Pure, no React (tests/portal-memory.test.ts).
import { readSpot, type Personality, type PortalSpot } from "../../../../../../packages/naturecare-ui/src/portal.ts";

export type PortalMemory = {
  spot: PortalSpot | null;
  personality: Personality;
  /** The introduction «هذه مساحتكِ للمكافآت والنمو» was answered (entered or dismissed). */
  intro: boolean;
  /** The drag hint «اسحبي لتغيير المكان» was shown once. */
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
  return {
    spot: readSpot(value.spot),
    personality: PERSONALITIES.includes(value.personality as Personality) ? value.personality as Personality : DEFAULT_MEMORY.personality,
    intro: value.intro === true,
    hint: value.hint === true,
    seen: Array.isArray(value.seen) ? value.seen.filter((key): key is string => typeof key === "string" && key.length <= 120).slice(-SEEN_LIMIT) : [],
  };
}

/** The memory with `key` announced, keeping only the most recent keys. */
export function withSeen(memory: PortalMemory, key: string): PortalMemory {
  if (memory.seen.includes(key)) return memory;
  return { ...memory, seen: [...memory.seen, key].slice(-SEEN_LIMIT) };
}
