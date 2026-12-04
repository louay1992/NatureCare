// The real events the Plus portal announces beside the mark, once each (owner's brief 1.2 §8): a reward she can redeem
// now, or a new unread points notice. Never an amount (the label names the kind of news only), never a made-up event,
// and an announced key is remembered per account on this phone (memory.ts), so it never comes back. Pure, no React
// (tests/portal-host.test.ts).
import { noticePlace, type PlusTarget } from "../place.ts";
import type { Notice } from "../../storefront/activity.ts";
import type { Programme } from "../../programme.ts";

export type PortalCapsule = { key: string; label: "مكافأة جاهزة" | "جديد في مكافآتكِ"; target: PlusTarget | null; notice: string | null };
/** A notice older than this is old news: the notifications centre still has it, the portal does not announce it. */
export const CAPSULE_WINDOW = 14 * 24 * 3600_000;

export function portalCapsule({ notices, programme, seen, now }: {
  notices: readonly Notice[] | null | undefined;
  programme: Pick<Programme, "available" | "target"> | null | undefined;
  seen: readonly string[];
  now: number;
}): PortalCapsule | null {
  const target = programme?.target;
  if (target && target.available_now && target.quantity > 0 && target.points > 0 && programme!.available >= target.points) {
    const key = "ready:" + target.id;
    if (!seen.includes(key)) return { key, label: "مكافأة جاهزة", target: { tab: "rewards", section: "store" }, notice: null };
  }
  const fresh = (notices ?? [])
    .filter((n) => n.kind === "points" && !n.read_at && now - Date.parse(n.created_at) <= CAPSULE_WINDOW && !seen.includes("notice:" + n.id))
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const latest = fresh[0];
  return latest ? { key: "notice:" + latest.id, label: "جديد في مكافآتكِ", target: noticePlace(latest), notice: latest.id } : null;
}
