// The change-only catalogue sync, the driver (catalogue-delta spec §10.1). One sync asks the RPC that mirrors her
// catalogue (`catalogue_sync` for a marketer, `supervisor_catalogue_sync` for the supervisor's shared storefront, the
// same choice service.catalog makes) with her cursor, page after page, keeps the pages in memory and applies them once
// the last one arrived (merge.ts). A run that fails half-way applies nothing: her catalogue and cursor stay as they were,
// and the next sync starts again from the same cursor.
// - A patch that does not fit her copy fetches those cards (`p_page: 'cards:<ids>'`, 150 a call); a card without a
//   place or an order hash that differs fetches the order (`p_page: 'order'`), then any card it lists that she lacks.
//   Every id asked must come back or be removed; repairs that still do not converge reset to a complete set once
//   (HEAL), so a broken copy heals itself instead of failing on every sync.
// - A busy server (55P03: another member is computing the team's wide patch, or the labels are being rebuilt; 57014: a
//   statement timeout) is asked again after a random spread that doubles, so the phones of a team do not come back in
//   the same second. Every other error is thrown as it came (a gate refusal reaches App's definitive-denial path).
// - A server without the sync (PGRST202 or a 404: the migration is not there yet) is read the old way (service.catalog) for the
//   rest of this launch, with no cursor. That read runs only on the same events as the sync, never on a timer, and only
//   from a full load: a light sync (an event, the boundary timer, a wait retry) with a catalogue held fails instead, so a
//   proxy's or captive portal's 404 never starts an 8.5 MB read.
// - A wide event's page not ready yet (`mode: 'wait'`) on a page after the first: the next run from the same cursor asks
//   the first page afresh, then that page, and the pages before it last (tokenFor). Every page of a run carries the
//   first one's snapshot, and nothing is kept between runs but that page's number and her copy at the cursor.
// Pure, erasable TypeScript: the server is passed in (`io`), so the tests drive it with a stub.
import type { Catalog } from "../model.ts";
import { applyAnswers, applyNarrow, applyOrder, checkedOrder, gkey, orderHash, stateFromCatalog, type CatalogueState, type MergeResult, type NarrowResult, type SyncAnswer } from "./merge.ts";

/** A busy server is asked again after base·2^n ms, times a random 0.5–1.5, never above max; at most `tries` times. */
export const RETRY = { base: 1_000, max: 8_000, tries: 3 };
/** The first download (no cursor: nothing on the phone to show) is some sixteen pages: one whose answer was lost, or took
 *  longer than a request may, is asked again this many times with the spread above, and the pages that came are kept.
 *  Otherwise one lost page threw the whole download away until she pressed «إعادة المحاولة» or the 15-minute safety
 *  check. With a cursor her copy is on screen, and the offline mode or the next event asks. */
export const LOST_TRIES = 2;
/** Ids per `cards:` call. The server answers at most 300 families a call (supabase/migrations/…_catalogue_sync.sql:
 *  `distinct (family of id ∪ id) … limit 300`, no order): an option's id counts twice, so 150 ids never lose one. */
export const CARDS_PER_CALL = 150;
const BUSY = new Set(["55P03", "57014"]);
/** What she reads when the server stayed busy through every retry (PostgREST answers 55P03 and 57014 with HTTP 500,
 *  which api.ts takes for a lost connection): she is online, so it is not the offline message. */
export const BUSY_MESSAGE = "النظام مشغول الآن. أعيدي المحاولة بعد قليل.";
/** Repairs that do not converge reset to a complete set once per run, then not again before base·2^(n−1) ms (at most
 *  max), so a server that keeps answering an order she cannot repair is not asked for 8.5 MB on every sync. */
export const HEAL = { base: 60_000, max: 3_600_000 };
const UNREPAIRED = new Set(["catalogue_sync_unrepaired", "catalogue_sync_order"]);
/** A wide event's page not ready yet (`mode: 'wait'`, doc §19.2): the next try is the server's `retry_ms` (fallback
 *  when absent) times a random 0.75–1.25, clamped to min–max. The tries in a row end once `budget` ms of waiting were
 *  planned (App): a wide event converges within that (doc §21.2), and short hints of a small backlog do not end them
 *  early. After that the next event or the 15-minute safety check asks again. */
export const WAIT = { min: 700, max: 10_000, fallback: 2_000, budget: 300_000 };
/** A page token of the server (catalogue_sync_core: `p1.<page>.<pages>.<time>.<snapshot>.<hash>`), and the token of
 *  another page of the same answer: only the page number is changed, so it names the same snapshot. The server checks it;
 *  null for a token of another form or a page the answer does not have (the pages are then asked in order).
 *  A retry must bring every hide, price, stock change, sold-out offer and label flip made since the last one: a wait
 *  answer carries the narrow part of every page, but at its token's snapshot, and a ready page only its own families'.
 *  So the page that waited is asked with the fresh token of the first page, never with the token kept from an earlier
 *  run (review of round 5: those changes then waited up to 30 s). */
const PAGE_TOKEN = /^p1\.(\d+)\.(\d+)\./;
const pageNumber = (token: string | null) => Number(PAGE_TOKEN.exec(token ?? "")?.[1] ?? 0);
const tokenFor = (token: string | null, page: number) => {
  const m = PAGE_TOKEN.exec(token ?? "");
  return m && page > Number(m[1]) && page < Number(m[2]) ? `p1.${page}.${token!.slice(m[1].length + 4)}` : null;
};
/** What a wait answer already brought is not asked again (20261222120000_catalogue_wait_cards.sql): the ask that follows
 *  gives back its `since` after the page (`<page>|<since>`), with the ids of the cards the server named that she lacks
 *  (`.<id>,<id>…`, `names` at most), and gets what changed after it, with the first `cards` of those whole, in the
 *  catalogue's order, and their places. The rest are asked for at once, one answer after the other (`rounds` at most),
 *  then with the next retry. A server that offers no `since` is asked as before. */
export const NARROW = { cards: 100, names: 1_000, rounds: 8 };
const namesOf = (wait: CatalogueState["wait"]) => {
  if (!wait?.since || !wait.missing) return [];
  const unplaced = new Set(wait.unplaced);
  return wait.missing.filter((key) => !unplaced.has(key)).slice(0, NARROW.names);
};
const narrowSuffix = (wait: CatalogueState["wait"]) => {
  const names = namesOf(wait);
  return wait?.since ? "|" + wait.since + (names.length ? "." + names.map((key) => key.slice(2)).join(",") : "") : "";
};
/** The wait's part of the state after one of its answers, `held` being what it was asked with. */
function waitAfter(before: CatalogueState, out: NarrowResult, answer: SyncAnswer, page: number, from: CatalogueState): NonNullable<CatalogueState["wait"]> {
  const held = before.wait;
  const next = typeof answer.since === "string" && !out.stranded ? answer.since : held?.since;
  if (!next) return { page, from };
  if (!out.missing.length) return { page, from, since: next };
  const missing = new Set(out.missing), came = new Set((answer.cards ?? []).map(gkey)), names = namesOf(held);
  // A card asked for that came without a place on her screen, or did not come though there was room for it, is not asked
  // for on every retry: the event itself shows the cards around it. An answer without any place could not read them, and
  // one without `since` left some out (another viewer's call is computing them): both are asked again.
  const full = names.filter((key) => came.has(key)).length >= NARROW.cards;
  const failed = answer.place && answer.since ? names.filter((key) => missing.has(key) && (came.has(key) || !full)) : [];
  const added = out.state.order !== before.order && out.state.order.some((key) => !before.byKey.has(key));
  const unplaced = [...(added ? [] : (held?.unplaced ?? []).filter((key) => missing.has(key))), ...failed];
  return { page, from, since: next, missing: out.missing, ...(unplaced.length ? { unplaced } : {}) };
}
/** The next try after a wait: `tries` waits so far in a row and `waited` ms planned for them; null once the budget is
 *  spent. */
export function waitRetry(tries: number, retryMs: unknown, random: () => number, waited = 0): { delay: number; tries: number; waited: number } | null {
  if (waited >= WAIT.budget) return null;
  const hint = typeof retryMs === "number" && Number.isFinite(retryMs) ? retryMs : WAIT.fallback;
  const spread = Math.round(hint * (0.75 + 0.5 * Math.min(0.99999, Math.max(0, random()))));
  const delay = Math.min(WAIT.max, Math.max(WAIT.min, spread));
  return { delay, tries: tries + 1, waited: waited + delay };
}
/** `failed`: a try of this wait got no answer (failedWaitPlan). It stays until an event starts a new wait, also when a
 *  retry gets through first. `catchUp`: the sync that follows a set of several pages (nextWaitPlan), not a wait. */
export type WaitPlan = { delay: number; tries: number; waited: number; failed?: true; catchUp?: true };
/** The catch-up: one sync at once, then the budget and delays of a wait when it gets no answer. */
export const CATCH_UP: WaitPlan = { delay: 0, tries: 0, waited: 0, catchUp: true };
/** The catch-up after one that was itself several pages: at once the first time (a store-wide event during a download),
 *  then after 1, 2, 4, 8 and 10 s within the budget of a wait, so that events following one another never make a loop. */
const catchUpAgain = (prev: WaitPlan, random: () => number): WaitPlan | null => {
  if (prev.tries === 0) return { ...CATCH_UP, tries: 1 };
  const next = waitRetry(prev.tries, 1_000 * 2 ** Math.min(prev.tries - 1, 10), random, prev.waited);
  return next && { ...next, catchUp: true };
};
/** The wait plan after a catalogue sync's outcome (App). Any answer but a wait ends it, but for a set of several pages
 *  (the first download, a store-wide event): each page is read at its own moment and the cursor is the first page's, so
 *  a change made meanwhile to a page that had arrived is still to come. It is asked for at once, by one sync from that
 *  cursor (about 150 bytes when nothing changed). That sync is several pages too when a store-wide event came meanwhile,
 *  and the same holds for it, so it is followed by another (catchUpAgain) until one page answers: one page is read at one
 *  moment, and only another store-wide event makes several. `copied`: the copy of several pages was written after this
 *  sync started (workspaceLoad.ts createCopyFollowUp), one ask more. A wait continues the budget running; once it is spent (or none runs), only an event (opening the app, a return, the connection back, pull to
 *  refresh, a notification, an offer boundary's one fire, the 15-minute safety check) starts another, never a retry
 *  (`retry`: the outcome of a wait retry itself), so the waits never restart on their own. An event after tries that got
 *  no answer starts one too: minutes offline with the screen on must not leave the return without retries. */
export function nextWaitPlan(prev: WaitPlan | null, out: { mode: SyncOutcome["mode"]; retryMs?: number; stats?: Pick<SyncStats, "pages"> }, retry: boolean, random: () => number, copied = false): WaitPlan | null {
  if (out.mode === "full" || out.mode === "delta") {
    if ((out.stats?.pages ?? 0) > 1) return retry && prev?.catchUp ? catchUpAgain(prev, random) : CATCH_UP;
    return copied ? CATCH_UP : null;
  }
  if (out.mode !== "wait" || (retry && !prev)) return null;
  const running = prev?.failed && !retry ? null : prev;
  const next = waitRetry(running?.tries ?? 0, out.retryMs, random, running?.waited ?? 0);
  return next && running?.failed ? { ...next, failed: true } : next;
}
/** The wait plan after a wait retry that failed (App): a lost or late answer (ServerError `connection`) is asked again
 *  after twice the last delay, and a server still busy after the driver's own tries (BUSY) after the longest wait, both
 *  within the same budget, since nothing else would ask before the next event or the 15-minute safety check. A refusal (her session, her account, a request the server rejects) ends the waits. */
export function failedWaitPlan(prev: WaitPlan | null, problem: unknown, random: () => number): WaitPlan | null {
  const busy = BUSY.has(String(codeOf(problem)));
  if (!prev || (!busy && (problem as { connection?: unknown } | null | undefined)?.connection !== true)) return null;
  const next = waitRetry(prev.tries, busy ? WAIT.max : prev.delay * 2, random, prev.waited);
  return next && { ...next, failed: true, ...(prev.catchUp ? { catchUp: true as const } : {}) };
}
export type SyncIo = {
  call(rpc: string, args: { p_cursor: string | null; p_page: string | null }, signal?: AbortSignal): Promise<SyncAnswer>;
  /** The old full read (service.catalog), for a server without the sync. */
  fallback(signal: AbortSignal | undefined, supervisorSale: boolean): Promise<Catalog>;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  random(): number;
  /** The hex SHA-256 of a text, off the JS thread (expo-crypto: native on Android, WebCrypto on the web). Absent: the
   *  JS hash of merge.ts (tests). The order hash is checked only when the order could have moved (merge.ts orderCheck). */
  digest?(text: string): Promise<string>;
  /** The clock (Date.now when absent). */
  now?(): number;
};
export type SyncStats = { calls: number; pages: number; cards: number; patches: number; repairs: number; retries: number };
export type SyncOutcome = {
  state: CatalogueState;
  /** full: a complete set replaced her copy; delta: only changes; legacy: the old full read; wait: a wide event's page
   *  is not ready yet: its narrow parts are applied, her cursor is kept, and the same sync is asked again after
   *  `retryMs` (App, waitRetry). */
  mode: "full" | "delta" | "legacy" | "wait";
  /** With `wait`: the server's hint (retry_ms). */
  retryMs?: number;
  /** Whether her catalogue or labels changed (the copy on the phone is written only then). */
  changed: boolean;
  stats: SyncStats;
  /** The server's clock minus the phone's (ms), from the last answer's `server_time`; null when none came. The
   *  next_change_at timer plans on it, so a phone clock ahead of the server does not sync before the boundary. */
  clockOffset: number | null;
};

const codeOf = (problem: unknown) => (problem as { code?: unknown } | null)?.code;
/** PostgREST's answer for a function the server does not have (PGRST202, HTTP 404). */
const missingRpc = (problem: unknown) => codeOf(problem) === "PGRST202" || (problem as { status?: unknown } | null)?.status === 404;
const aborted = (signal?: AbortSignal) => {
  if (!signal?.aborted) return;
  const error = Error("Request cancelled");
  error.name = "AbortError";
  throw error;
};

export function createCatalogueSync(io: SyncIo) {
  /** RPCs this launch found missing on the server (PGRST202). */
  const missing = new Set<string>();
  /** Whether the server takes a token made by tokenFor; refused once (22023), the pages are asked in order. */
  let jumps = true;
  /** Whether the server takes a wait's `since` (narrowSuffix); refused once (22023), it is asked as before. */
  let narrows = true;
  /** Consecutive resets to a complete set, and the time before which none is tried again. */
  let heals = 0;
  let healAfter = 0;
  const now = () => (io.now ? io.now() : Date.now());
  return {
    /** `light`: an event or the safety cycle (workspaceSync.ts ReadPlan `sync`); on a server without the sync it keeps
     *  the catalogue on screen, as before (never a full read on a timer). */
    async run(state: CatalogueState, options: { supervisorSale: boolean; signal?: AbortSignal; light?: boolean }): Promise<SyncOutcome> {
      const { signal } = options;
      const rpc = options.supervisorSale ? "supervisor_catalogue_sync" : "catalogue_sync";
      const stats: SyncStats = { calls: 0, pages: 0, cards: 0, patches: 0, repairs: 0, retries: 0 };
      let clockOffset: number | null = null;
      const legacy = async (): Promise<SyncOutcome> => {
        const catalog = await io.fallback(signal, options.supervisorSale);
        return { state: stateFromCatalog(catalog, null, null), mode: "legacy", changed: true, stats, clockOffset: null };
      };
      if (missing.has(rpc)) {
        if (options.light && state.byKey.size) return { state, mode: "legacy", changed: false, stats, clockOffset: null };
        return legacy();
      }
      // The first download, with the cards and the order it may still ask at its end (LOST_TRIES); a complete set that heals
      // a broken copy has no cursor either.
      const first = state.cursor === null;
      const ask = async (cursor: string | null, page: string | null): Promise<SyncAnswer> => {
        for (let attempt = 0; ; attempt++) {
          aborted(signal);
          stats.calls++;
          try {
            const answer = await io.call(rpc, { p_cursor: cursor, p_page: page }, signal);
            const serverTime = typeof answer?.server_time === "string" ? Date.parse(answer.server_time) : Number.NaN;
            if (Number.isFinite(serverTime)) clockOffset = serverTime - now();
            return answer;
          } catch (problem) {
            const busy = BUSY.has(String(codeOf(problem)));
            const lost = !busy && (first || cursor === null) && (problem as { connection?: unknown } | null)?.connection === true;
            if (!busy && !(lost && attempt < LOST_TRIES)) throw problem;
            if (busy && attempt >= RETRY.tries) {
              // Still busy: an online error with its code (not the offline mode, not a definitive refusal).
              if (problem && typeof problem === "object") Object.assign(problem, { connection: false, definitive: false, message: BUSY_MESSAGE });
              throw problem;
            }
            stats.retries++;
            const spread = RETRY.base * 2 ** attempt * (0.5 + Math.min(1, Math.max(0, io.random())));
            await io.sleep(Math.min(RETRY.max, Math.round(spread)), signal);
          }
        }
      };
      // The order hash (§6.7) is checked here, not inside the merge: 4,800 keys are ~190 KB to hash, 50–130 ms in JS
      // with a JIT and several times that on Hermes, which has none; io.digest runs it natively.
      const verify = async (merged: MergeResult) => {
        if (!merged.orderCheck) return merged;
        const actual = io.digest ? await io.digest(merged.state.order.join(",")) : orderHash(merged.state.order);
        aborted(signal);
        return checkedOrder(merged, actual);
      };
      // Whether a `cards:` answer settled an id: its card (by key, id, option or family) came back, or its key is removed.
      const settled = (answer: SyncAnswer) => {
        const keys = new Set<string>(answer.removed ?? []);
        const ids = new Set<string>();
        for (const c of answer.cards ?? []) {
          keys.add(gkey(c));
          ids.add(c.id);
          if (c.family) ids.add(c.family.id);
          for (const o of c.options ?? []) ids.add(o.id);
        }
        return (id: string, key: string) => keys.has(key) || ids.has(id) || keys.has("s:" + id) || keys.has("f:" + id);
      };
      // The cards of a repair (`cards:`, CARDS_PER_CALL ids a call). An id the server neither returned nor removed (a
      // family past its 300, a lost answer) is asked once more on its own; still missing, the run is unrepaired: a stale
      // card is never kept while the cursor moves on. `onlyCards`: the order placed them already (after an order page).
      // Every chunk is applied together once all came back: a chunk applied alone would drop from the order the keys of
      // the chunks not asked yet (their cards come with no place), and their cards would then be lost.
      const repairCards = async (start: MergeResult, wanted: Map<string, string>, onlyCards: boolean): Promise<MergeResult> => {
        const cursor = start.state.cursor;
        const pages: SyncAnswer[] = [];
        let left = wanted;
        for (let pass = 0; pass < 2 && left.size; pass++) {
          const ids = [...left.keys()];
          const missed = new Map<string, string>();
          for (let i = 0; i < ids.length; i += CARDS_PER_CALL) {
            const chunk = ids.slice(i, i + CARDS_PER_CALL);
            const answer = await ask(cursor, "cards:" + chunk.join(","));
            // A repair page never moves the cursor.
            pages.push(onlyCards ? { cards: answer.cards ?? [], cursor } : { ...answer, cursor });
            const done = settled(answer);
            for (const id of chunk) if (!done(id, left.get(id) ?? "")) missed.set(id, left.get(id) ?? "");
          }
          left = missed;
        }
        if (left.size) throw Error("catalogue_sync_unrepaired");
        const merged = await verify(applyAnswers(start.state, pages, { checkHash: false }));
        let next: MergeResult = { ...merged, needCards: [...start.needCards, ...merged.needCards], needKeys: { ...start.needKeys, ...merged.needKeys },
          needsOrder: start.needsOrder || merged.needsOrder, changed: start.changed || merged.changed };
        if (onlyCards) next = { ...next, needsOrder: next.state.order.some((k) => !next.state.byKey.has(k)) };
        return next;
      };
      const attempt = async (state: CatalogueState): Promise<SyncOutcome> => {
        // Her copy at her cursor: the state on screen, but for what the waits since that cursor put there.
        const from = state.wait?.from ?? state;
        const answers: SyncAnswer[] = [];
        let page: string | null = null;
        let fetched = 0;
        // What is on screen: the waits' narrow parts, applied as they come; `shown`: how many of `answers` are in it.
        let screen = state;
        let shown = 0;
        let waited = null as SyncOutcome | null;
        let rounds = 0;
        const askPage = async (token: string | null) => {
          const suffix = narrows ? narrowSuffix(screen.wait) : "";
          if (!suffix) return ask(state.cursor, token);
          try {
            return await ask(state.cursor, (token ?? "") + suffix);
          } catch (problem) {
            if (codeOf(problem) !== "22023") throw problem;
            const plain = await ask(state.cursor, token);
            narrows = false;
            return plain;
          }
        };
        // After a wait on page k: the first page, then k to the last, then 1 to k-1 (`before`: the token of page 1,
        // `left`: how many of them), each put at its place (`at`). Whatever k is, the run holds every page once.
        let before: string | null = null;
        let left = 0;
        let at = 0;
        let jumped = false;
        try {
          for (let more = true; more;) {
            const answer = await askPage(page);
            // Not an answer of the sync at all (a proxy, a stub): treated as a server without it.
            if (!fetched && (!answer || typeof answer !== "object" || answer.schema !== 2)) throw Object.assign(Error("not_a_sync_answer"), { code: "PGRST202" });
            fetched++;
            stats.pages++;
            if (answer.mode === "wait") {
              // A wide event's page is not ready: what came so far is applied as narrow parts, her cursor stays, and
              // nothing is repaired (no order while the event is pending); App asks the same sync again after retry_ms.
              const narrow = applyNarrow(screen, [...answers.slice(shown), answer]);
              shown = answers.length;
              const asked = narrows ? namesOf(screen.wait).length : 0;
              const wait = waitAfter(screen, narrow, answer, pageNumber(page) || (state.wait?.page ?? 0), from);
              screen = { ...narrow.state, wait };
              stats.cards += answer.cards?.length ?? 0;
              for (const block of answer.patches ?? []) stats.patches += block.r.length;
              waited = { state: screen, mode: "wait", retryMs: typeof answer.retry_ms === "number" ? answer.retry_ms : WAIT.fallback,
                changed: narrow.changed || !!waited?.changed, stats, clockOffset };
              // The cards she lacks, of the same page, while their places can be read.
              if (!narrows || !answer.since || !namesOf(wait).length || (asked && !answer.place) || rounds++ >= NARROW.rounds) return waited;
              continue;
            }
            answers.splice(at++, 0, answer);
            stats.cards += answer.cards?.length ?? 0;
            for (const block of answer.patches ?? []) stats.patches += block.r.length;
            const next: string | null = answer.page || null;
            const waitedPage = state.wait?.page ?? 0;
            const jump: string | null = answers.length === 1 && jumps && !answer.complete ? tokenFor(next, waitedPage) : null;
            if (jump) { jumped = true; before = next; page = jump; }
            else if (before && !next) { page = before; before = null; at = 1; left = waitedPage - 1; }
            else { page = next; if (left && --left === 0) page = null; }
            more = !!page;
          }
        } catch (problem) {
          if (jumped && codeOf(problem) === "22023") jumps = false;
          // The answers a wait goes on with only bring its cards sooner: what came stays, and the next retry asks again.
          if (waited && !signal?.aborted && (problem as Error)?.name !== "AbortError") return waited;
          if (missingRpc(problem) && !fetched) {
            // A light sync with a catalogue held keeps it on screen: a 404 there may be a proxy's, never worth 8.5 MB.
            if (options.light && state.byKey.size) throw problem;
            missing.add(rpc);
            return legacy();
          }
          throw problem;
        }
        // One complete answer's pages, without the waits before it.
        stats.pages = answers.length;
        let result: MergeResult = await verify(applyAnswers(from, answers, { checkHash: false }));
        let changed = result.changed;
        for (let round = 0; round < 4 && (result.needCards.length || result.needsOrder); round++) {
          stats.repairs++;
          if (result.needCards.length) {
            result = await repairCards({ ...result, needCards: [], needKeys: {} }, new Map(result.needCards.map((id) => [id, result.needKeys[id] ?? ""])), false);
            changed ||= result.changed;
            continue;
          }
          const answer = await ask(result.state.cursor, "order");
          if (!Array.isArray(answer.order)) throw Error("catalogue_sync_order");
          const repaired = applyOrder(result.state, { order: answer.order });
          changed = true;
          result = { state: repaired.state, needCards: [], needKeys: {}, needsOrder: false, changed: true, orderCheck: null };
          // The cards the order lists that she lacks: placed already, so only the cards are applied.
          if (repaired.missing.length) {
            const keyOf = new Map(answer.order.map((k) => [k.slice(2), k]));
            result = await repairCards(result, new Map(repaired.missing.map((id) => [id, keyOf.get(id) ?? ""])), true);
          }
        }
        if (result.needCards.length || result.needsOrder) throw Error("catalogue_sync_unrepaired");
        // Against what is on screen, not only her copy at the cursor.
        changed ||= result.state.catalog !== state.catalog || result.state.labels !== state.labels;
        return { state: result.state, mode: answers[0]?.complete ? "full" : "delta", changed, stats, clockOffset };
      };
      try {
        const out = await attempt(state);
        heals = 0;
        return out;
      } catch (problem) {
        // No self-heal for a complete set that fails, a cancelled run or any other error.
        if (!UNREPAIRED.has((problem as Error)?.message) || state.cursor === null || now() < healAfter) throw problem;
        heals++;
        healAfter = now() + Math.min(HEAL.max, HEAL.base * 2 ** (heals - 1));
        await io.sleep(Math.round(RETRY.base * (0.5 + Math.min(1, Math.max(0, io.random())))), signal);
        return attempt({ ...state, cursor: null });
      }
    },
  };
}
