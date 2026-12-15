// The supervisor's lists as pure rules (findings NC355-05 and 06): paging to the end and the team's capacity bar.
import { PAGE } from "./client.ts";

/** The offset of the next page, or null once the last page came back shorter than a page. */
export function nextOffset(rows: readonly unknown[], lastPageSize: number, size = PAGE): number | null {
  return lastPageSize < size ? null : rows.length;
}

/** The list with a further page, each row once (a row that moved between pages is not shown twice). */
export function mergeRows<T extends { id: string }>(rows: readonly T[], page: readonly T[]): T[] {
  const seen = new Set(rows.map((r) => r.id));
  return [...rows, ...page.filter((r) => !seen.has(r.id))];
}

/**
 * The cap counts active (approved) members only, as the server does (team_capacity_guard); pending requests show apart.
 * The warning is the server's threshold (`capacity_warn`, a number of active members), not a flag.
 */
export function capacityView(team: { active_members: number; pending_members: number; capacity: number; capacity_warn: number }) {
  const active = Number(team.active_members) || 0;
  const capacity = Math.max(Number(team.capacity) || 0, 1);
  const pending = Number(team.pending_members) || 0;
  return {
    label: `${active} / ${capacity}`,
    ratio: Math.min(1, active / capacity),
    warn: active >= (Number(team.capacity_warn) || capacity),
    full: active >= capacity,
    pending: pending > 0 ? `${pending} بانتظار قراركِ` : "",
  };
}

/**
 * NC355-54: when «فريقي» reads the team-wide totals again (her session: active members against the capacity, and the
 * pending badge). "first" on the first visit and when she switches team while on it; "return" each time she comes back
 * to it; "none" while she stays or while it is hidden. Her explicit refresh reads them too. The member list's counts
 * follow its filter and search and never stand in for them.
 */
export function totalsRead(was: { active: boolean; team: string } | undefined, now: { active: boolean; team: string }): "first" | "return" | "none" {
  if (!now.active) return "none";
  if (!was || was.team !== now.team) return "first";
  return was.active ? "none" : "return";
}

/**
 * NC355-55: on her return to «فريقي» every page she loaded is read again, from the first: a member who moved to another
 * team, or came from one, shows even when the totals did not change (one out, one in). The offsets of those reads.
 */
export function revalidateOffsets(loaded: number, size = PAGE, inFlight = false): number[] {
  // A further page asked before she left is read again with the others (its late answer is dropped: pageStillCurrent).
  const pages = Math.max(1, Math.ceil((loaded + (inFlight ? size : 0)) / size));
  return Array.from({ length: pages }, (_, i) => i * size);
}

/**
 * The list those reads give back: the fresh first page (its counts follow her filter and search) with every row once, and
 * the size of the last page read, so the paging goes on from there or knows it is at the end.
 */
export function revalidated<P extends { rows: readonly R[] }, R extends { id: string }>(pages: readonly P[]): { data: P; last: number } {
  const rows = pages.reduce<R[]>((all, p) => mergeRows(all, p.rows), []);
  return { data: { ...pages[0], rows }, last: pages[pages.length - 1].rows.length };
}

/**
 * NC355-55: a further page answers into the list only if no newer read of the list started after it was asked (her
 * return revalidates every page, the one in flight included). `asked` and `now` count the list's reads.
 */
export function pageStillCurrent(asked: number, now: number): boolean {
  return asked === now;
}

/** Refresh every loaded page in its original slot, without opening a request per page at once. */
export async function readTeamPages<T>(offsets: number[], read: (offset: number) => Promise<T>, current: () => boolean) {
  const pages: T[] = [];
  let cursor = 0, failed = false;
  async function worker() {
    while (!failed && cursor < offsets.length && current()) {
      const index = cursor++;
      try { pages[index] = await read(offsets[index]); }
      catch (error) { failed = true; throw error; }
    }
  }
  await Promise.all([worker(), worker()]);
  return pages;
}
