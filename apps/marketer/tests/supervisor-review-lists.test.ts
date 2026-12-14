// Findings NC355-05, 06 and 08 of the first review round on pull request #355: the team list pages to its end, the
// capacity bar counts what the server counts, and a list never shows (or extends) another team's rows.
import assert from "node:assert/strict";
import test from "node:test";
import { loadAppended, loadFailed, loadResolved, loadView, shouldRead, type LoadState } from "../src/live/supervisor/loadState.ts";
import { capacityView, mergeRows, nextOffset, pageStillCurrent, readTeamPages, revalidated, revalidateOffsets, totalsRead } from "../src/live/supervisor/lists.ts";
import { PAGE, supervisorClient } from "../src/live/supervisor/client.ts";

type Row = { id: string; name: string };
const members = (team: string, n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: `${team}-${i + 1}`, name: `مسوّقة ${i + 1}` }));

test("NC355-05: the team list pages until the server has no more, reaching member 100 without a search", async () => {
  const all = members("A", 100);
  const server = async (offset: number) => all.slice(offset, offset + PAGE);   // supervisor_members(p_offset, p_limit 30)
  let page = await server(0);
  let rows: Row[] = page;
  let requests = 1;
  for (let offset = nextOffset(rows, page.length); offset !== null; offset = nextOffset(rows, page.length)) {
    page = await server(offset);
    rows = mergeRows(rows, page);
    requests++;
  }
  assert.equal(new Set(rows.map((r) => r.id)).size, 100);
  assert.equal(rows.at(-1)?.id, "A-100");
  assert.equal(requests, 4, "30 + 30 + 30 + 10");
  // A row that shifted between pages is not shown twice.
  assert.deepEqual(mergeRows([{ id: "1", name: "a" }, { id: "2", name: "b" }], [{ id: "2", name: "b" }, { id: "3", name: "c" }]).map((r) => r.id), ["1", "2", "3"]);
  assert.equal(nextOffset(members("B", 12), 12), null, "a first page shorter than a page is the end");
});

test("NC355-06: the bar counts active members against the cap; pending ones apart; the warning from the server's threshold", () => {
  const team = { active_members: 94, pending_members: 6, capacity: 100, capacity_warn: 95 };
  assert.deepEqual(capacityView(team), { label: "94 / 100", ratio: 0.94, warn: false, full: false, pending: "6 بانتظار قراركِ" });
  assert.equal(capacityView({ ...team, active_members: 95 }).warn, true);
  assert.equal(capacityView({ ...team, active_members: 100 }).full, true);
  assert.equal(capacityView({ ...team, pending_members: 0 }).pending, "");
  assert.equal(capacityView({ ...team, active_members: "94", capacity_warn: "95", capacity: "100" } as never).warn, false, "numerics as strings");
});

test("NC355-08: switching from team A to B never shows A's rows, a late page of A is dropped, a failed refresh of B shows its error", () => {
  let s: LoadState<Row[]> = { error: "" };
  s = loadResolved(s, "A:all#0", members("A", 30));
  assert.equal(loadView(s, "A:all#0").data?.length, 30);
  const pageOfA = "A:all#0";                       // loadMore started on A
  // She switches to B: nothing of A is shown while B loads.
  assert.deepEqual(loadView(s, "B:all#0"), { data: undefined, error: "", loading: true });
  s = loadAppended(s, pageOfA, (rows) => mergeRows(rows, members("A", 60).slice(30)));  // A's page arrives late
  s = loadResolved(s, "B:all#0", members("B", 5));
  assert.deepEqual(loadView(s, "B:all#0").data?.map((r) => r.id), members("B", 5).map((r) => r.id));
  s = loadAppended(s, pageOfA, (rows) => [...rows, ...members("A", 1)]);  // still late: not B's list
  assert.equal(loadView(s, "B:all#0").data?.length, 5);
  // A refresh of B (same scope, next turn) keeps B's rows on screen while it reads; a failure shows the error with them.
  assert.equal(loadView(s, "B:all#1").data?.length, 5);
  assert.equal(loadView(s, "B:all#1").loading, true);
  s = loadFailed(s, "B:all#1", "انقطع الاتصال");
  assert.deepEqual([loadView(s, "B:all#1").data?.length, loadView(s, "B:all#1").error, loadView(s, "B:all#1").loading], [5, "انقطع الاتصال", false]);
  // Back to A after a failed first read of C: C shows its error, never B's rows.
  s = loadFailed(s, "C:all#0", "غير مسموح");
  assert.deepEqual(loadView(s, "C:all#0"), { data: undefined, error: "غير مسموح", loading: false });
  // A page for the list on screen extends it.
  s = loadResolved(s, "B:all#2", members("B", 30));
  s = loadAppended(s, loadView(s, "B:all#2").page!, (rows) => mergeRows(rows, members("B", 45).slice(30)));
  assert.equal(loadView(s, "B:all#2").data?.length, 45);
});

test("NC355-07: the team list sends its figure's period and cutoff, and pages on (time, id)", async () => {
  const sent: Record<string, unknown>[] = [];
  const client = supervisorClient(async <T,>(_name: string, args?: Record<string, unknown>) => { sent.push(args ?? {}); return { rows: [] } as T; });
  await client.orders("t1", "delivered", 7, "2026-12-06T10:00:00Z");
  await client.orders("t1", "delivered", 7, "2026-12-06T10:00:00Z", { at: "2026-12-12T09:00:00Z", id: "o9" });
  assert.deepEqual(sent, [
    { p_team: "t1", p_state: "delivered", p_days: 7, p_since: "2026-12-06T10:00:00Z", p_before: null, p_before_id: null, p_limit: PAGE },
    { p_team: "t1", p_state: "delivered", p_days: 7, p_since: "2026-12-06T10:00:00Z", p_before: "2026-12-12T09:00:00Z", p_before_id: "o9", p_limit: PAGE },
  ]);
});

test("hidden tabs read when she opens them: a team switch reads the tab on screen only", () => {
  const tabs = ["home", "orders", "team", "account"] as const;
  const started: Record<string, string | undefined> = {};
  let reads = 0;
  const render = (team: string, onScreen: string | null) => {
    for (const tab of tabs) {
      const wanted = `${tab}:${team}#0`;
      if (shouldRead(started[tab], wanted, tab === onScreen)) { started[tab] = wanted; reads++; }
    }
  };
  for (const tab of tabs) render("A", tab);           // she visits the four tabs on team A
  assert.equal(reads, 4);
  render("A", null);                                   // a marketer's file opens over the tabs
  render("A", "team");                                 // Back: nothing read again
  assert.equal(reads, 4);
  render("B", "team");                                 // she switches to team B on «فريقي»
  assert.equal(reads, 5, "one read, not four");
  render("B", "home");
  assert.equal(reads, 6);
});

test("NC355-54: the team-wide totals are read on each visit and on a team switch, and the bar shows what that read says", () => {
  // Signed in with 1 active member; 45 more joined and 3 asked to join since: the session snapshot still says 1 and 0.
  const snapshot = { active_members: 1, pending_members: 0, capacity: 100, capacity_warn: 95 };
  assert.equal(capacityView(snapshot).label, "1 / 100");
  // First visit, staying, leaving, coming back, and switching team while she stays on «فريقي».
  assert.equal(totalsRead(undefined, { active: true, team: "A" }), "first", "the first visit reads the totals");
  assert.equal(totalsRead({ active: true, team: "A" }, { active: true, team: "A" }), "none", "staying does not read again");
  assert.equal(totalsRead({ active: true, team: "A" }, { active: false, team: "A" }), "none", "leaving does not read");
  assert.equal(totalsRead({ active: false, team: "A" }, { active: true, team: "A" }), "return", "coming back reads again");
  assert.equal(totalsRead({ active: true, team: "A" }, { active: true, team: "B" }), "first", "a switch to B reads B's totals and badge");
  assert.equal(totalsRead(undefined, { active: false, team: "A" }), "none", "a hidden tab waits");
  // The fresh session read: the bar and the badge follow it, whatever the list's filter or search counts.
  const fresh = { active_members: 46, pending_members: 3, capacity: 100, capacity_warn: 95 };
  assert.deepEqual(capacityView(fresh), { label: "46 / 100", ratio: 0.46, warn: false, full: false, pending: "3 بانتظار قراركِ" });
  assert.equal(capacityView({ ...fresh, active_members: 100 }).full, true, "a full team says so once the totals are read");
});

test("NC355-55: on her return every page she loaded is read again, so a swap with unchanged totals still shows", async () => {
  // She loaded both pages of A (46 active), then left «فريقي». Meanwhile one member moved A→B and another B→A: the totals
  // stay 46 active and 3 pending, so only reading the list again can show it.
  const before = members("A", 46);
  const after = [...before.filter((r) => r.id !== "A-40"), { id: "B-7", name: "مسوّقة قادمة" }];
  const server = async (offset: number) => ({ counts: { all: after.length }, rows: after.slice(offset, offset + PAGE) });
  const offsets = revalidateOffsets(before.length);
  assert.deepEqual(offsets, [0, PAGE]);
  const { data, last } = revalidated(await Promise.all(offsets.map(server)));
  assert.equal(data.rows.length, 46);
  assert.ok(!data.rows.some((r) => r.id === "A-40"), "the outgoing member left the list");
  assert.ok(data.rows.some((r) => r.id === "B-7"), "the incoming member joined it");
  assert.equal(data.counts.all, 46, "the counts are the fresh first page's");
  assert.equal(nextOffset(data.rows, last), null, "the last page came back short: the list is at its end again");
  // One page, or none yet: the first page alone is read again.
  assert.deepEqual(revalidateOffsets(12), [0]);
  assert.deepEqual(revalidateOffsets(0), [0]);
  // Exactly two full pages: the next page may exist, and the paging can go on from the last one read.
  const full = revalidated([{ counts: {}, rows: members("A", PAGE) }, { counts: {}, rows: members("A", 2 * PAGE).slice(PAGE) }]);
  assert.equal(nextOffset(full.data.rows, full.last), 2 * PAGE);
});

test("NC355-55: a page still being read when she left is dropped, and her return reads it with the pages before it", () => {
  // Page two (offset 30) was asked before she left «فريقي»; a swap happened; she came back before it answered.
  let epoch = 0;
  const asked = epoch;                                    // loadMore of offset 30 starts
  epoch += 1;                                             // her return revalidates: a newer read of the list
  assert.deepEqual(revalidateOffsets(PAGE, PAGE, true), [0, PAGE], "the return reads the page in flight too");
  assert.deepEqual(revalidateOffsets(PAGE, PAGE, false), [0]);
  assert.equal(pageStillCurrent(asked, epoch), false, "the old page answers late: it is dropped, not appended");
  assert.equal(pageStillCurrent(epoch, epoch), true, "a page asked after her return is kept");
});

test("team refresh preserves page order, limits concurrency and stops on a newer read", async () => {
  let active = 0, peak = 0;
  const offsets = revalidateOffsets(600, 30);
  const pages = await readTeamPages(offsets, async offset => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, offset === 0 ? 6 : 1));
    active--;
    return offset;
  }, () => true);
  assert.deepEqual(pages, offsets);
  assert.equal(peak, 2);
  let current = true;
  const stopped = await readTeamPages(offsets, async offset => { current = false; return offset; }, () => current);
  assert.deepEqual(stopped, [0]);
});
