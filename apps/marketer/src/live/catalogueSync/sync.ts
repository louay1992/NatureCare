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
// - A wide event's page not ready yet (`mode: 'wait'`) on a page after the first: the pages that came are kept with the
//   page token of the one that waits (WAIT.resume), and the next run from the same cursor asks that page alone.
// Pure, erasable TypeScript: the server is passed in (`io`), so the tests drive it with a stub.
import type { Catalog } from "../model.ts";
import { applyAnswers, applyNarrow, applyOrder, checkedOrder, gkey, orderHash, stateFromCatalog, type CatalogueState, type MergeResult, type SyncAnswer } from "./merge.ts";

/** A busy server is asked again after base·2^n ms, times a random 0.5–1.5, never above max; at most `tries` times. */
export const RETRY = { base: 1_000, max: 8_000, tries: 3 };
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
export const WAIT = { min: 700, max: 10_000, fallback: 2_000, budget: 300_000, resume: 30_000 };
/** `resume`: a wait on page k>0 keeps pages 0..k−1 and the token of page k, and the next run from the same cursor and
 *  storefront asks page k alone (review of the app, acceptance round 5: every retry downloaded the earlier pages again, up
 *  to 60 calls and 4.0 MB instead of 16 and 1.14 MB at 5,200 SKUs). Only for `resume` ms after the first page was
 *  asked: the pages carry that page's snapshot, so older ones are asked again from the first page and a hide made
 *  meanwhile still reaches her within that bound. A run that ends a resumed wait asks once more from its new cursor
 *  (what changed during the wait). */
/** The next try after a wait: `tries` waits so far in a row and `waited` ms planned for them; null once the budget is
 *  spent. */
export function waitRetry(tries: number, retryMs: unknown, random: () => number, waited = 0): { delay: number; tries: number; waited: number } | null {
  if (waited >= WAIT.budget) return null;
  const hint = typeof retryMs === "number" && Number.isFinite(retryMs) ? retryMs : WAIT.fallback;
  const spread = Math.round(hint * (0.75 + 0.5 * Math.min(0.99999, Math.max(0, random()))));
  const delay = Math.min(WAIT.max, Math.max(WAIT.min, spread));
  return { delay, tries: tries + 1, waited: waited + delay };
}
export type WaitPlan = { delay: number; tries: number; waited: number };
/** The wait plan after a catalogue sync's outcome (App). Any answer but a wait ends it. A wait continues the budget
 *  running; once it is spent (or none runs), only an event (opening the app, a return, the connection back, pull to
 *  refresh, a notification, an offer boundary's one fire, the 15-minute safety check) starts another, never a retry
 *  (`retry`: the outcome of a wait retry itself), so the waits never restart on their own. */
export function nextWaitPlan(prev: WaitPlan | null, out: { mode: SyncOutcome["mode"]; retryMs?: number }, retry: boolean, random: () => number): WaitPlan | null {
  if (out.mode !== "wait" || (retry && !prev)) return null;
  return waitRetry(prev?.tries ?? 0, out.retryMs, random, prev?.waited ?? 0);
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
  /** The pages of a wait on a later page, for the next run from the same cursor (WAIT.resume). */
  let resume: { rpc: string; cursor: string | null; page: string; answers: SyncAnswer[]; at: number } | null = null;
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
            if (!BUSY.has(String(codeOf(problem)))) throw problem;
            if (attempt >= RETRY.tries) {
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
        // The pages kept from a wait on a later page, when they still fit: the same storefront, cursor and snapshot age.
        const kept = resume && resume.rpc === rpc && resume.cursor === state.cursor && now() - resume.at <= WAIT.resume ? resume : null;
        resume = null;
        const answers: SyncAnswer[] = kept ? [...kept.answers] : [];
        let page: string | null = kept ? kept.page : null;
        const asked = kept ? kept.at : now();
        let fetched = 0;
        try {
          do {
            const answer = await ask(state.cursor, page);
            // Not an answer of the sync at all (a proxy, a stub): treated as a server without it.
            if (!fetched && (!answer || typeof answer !== "object" || answer.schema !== 2)) throw Object.assign(Error("not_a_sync_answer"), { code: "PGRST202" });
            fetched++;
            if (answer.mode === "wait") {
              // A wide event's page is not ready: what came so far is applied as narrow parts, her cursor stays, and
              // nothing is repaired (no order while the event is pending); App asks the same sync again after retry_ms,
              // from this very page when it is not the first.
              if (page !== null && answers.length) resume = { rpc, cursor: state.cursor, page, answers: [...answers], at: asked };
              answers.push(answer);
              stats.pages++;
              const narrow = applyNarrow(state, answers);
              return { state: narrow.state, mode: "wait", retryMs: typeof answer.retry_ms === "number" ? answer.retry_ms : WAIT.fallback, changed: narrow.changed, stats, clockOffset };
            }
            answers.push(answer);
            stats.pages++;
            stats.cards += answer.cards?.length ?? 0;
            for (const block of answer.patches ?? []) stats.patches += block.r.length;
            page = answer.page || null;
          } while (page);
        } catch (problem) {
          if (missingRpc(problem) && !fetched && !kept) {
            // A light sync with a catalogue held keeps it on screen: a 404 there may be a proxy's, never worth 8.5 MB.
            if (options.light && state.byKey.size) throw problem;
            missing.add(rpc);
            return legacy();
          }
          throw problem;
        }
        let result: MergeResult = await verify(applyAnswers(state, answers, { checkHash: false }));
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
        const out: SyncOutcome = { state: result.state, mode: answers[0]?.complete ? "full" : "delta", changed, stats, clockOffset };
        if (!kept) return out;
        // A resumed wait ended on the snapshot of its first page: what changed since comes with one more call from the
        // new cursor (usually "nothing changed"); a failure there leaves the result as it is, for the next event.
        try {
          const after = await attempt(out.state);
          return { ...after, changed: changed || after.changed, stats, clockOffset: after.clockOffset ?? clockOffset };
        } catch (problem) {
          if ((problem as Error)?.name === "AbortError") throw problem;
          return out;
        }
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

