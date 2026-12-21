// The change-only catalogue sync, the driver (catalogue-delta spec §10.1). One sync asks the RPC that mirrors her
// catalogue (`catalogue_sync` for a marketer, `supervisor_catalogue_sync` for the supervisor's shared storefront, the
// same choice service.catalog makes) with her cursor, page after page, keeps the pages in memory and applies them once
// the last one arrived (merge.ts). A run that fails half-way applies nothing: her catalogue and cursor stay as they were,
// and the next sync starts again from the same cursor.
// - A patch that does not fit her copy fetches those cards (`p_page: 'cards:<ids>'`, 300 a call); a card without a
//   place or an order hash that differs fetches the order (`p_page: 'order'`), then any card it lists that she lacks.
// - A busy server (55P03: another member is computing the team's wide patch, or the labels are being rebuilt; 57014: a
//   statement timeout) is asked again after a random spread that doubles, so the phones of a team do not come back in
//   the same second. Every other error is thrown as it came (a gate refusal reaches App's definitive-denial path).
// - A server without the sync (PGRST202 or a 404: the migration is not there yet) is read the old way (service.catalog) for the
//   rest of this launch, with no cursor. That read runs only on the same events as the sync, never on a timer.
// Pure, erasable TypeScript: the server is passed in (`io`), so the tests drive it with a stub.
import type { Catalog } from "../model.ts";
import { applyAnswers, applyOrder, checkedOrder, orderHash, stateFromCatalog, type CatalogueState, type MergeResult, type SyncAnswer } from "./merge.ts";

/** A busy server is asked again after base·2^n ms, times a random 0.5–1.5, never above max; at most `tries` times. */
export const RETRY = { base: 1_000, max: 8_000, tries: 3 };
/** The server answers at most this many families per `cards:` call. */
export const CARDS_PER_CALL = 300;
const BUSY = new Set(["55P03", "57014"]);

export type SyncIo = {
  call(rpc: string, args: { p_cursor: string | null; p_page: string | null }, signal?: AbortSignal): Promise<SyncAnswer>;
  /** The old full read (service.catalog), for a server without the sync. */
  fallback(signal: AbortSignal | undefined, supervisorSale: boolean): Promise<Catalog>;
  sleep(ms: number, signal?: AbortSignal): Promise<void>;
  random(): number;
  /** The hex SHA-256 of a text, off the JS thread (expo-crypto: native on Android, WebCrypto on the web). Absent: the
   *  JS hash of merge.ts (tests). The order hash is checked only when the order could have moved (merge.ts orderCheck). */
  digest?(text: string): Promise<string>;
};
export type SyncStats = { calls: number; pages: number; cards: number; patches: number; repairs: number; retries: number };
export type SyncOutcome = {
  state: CatalogueState;
  /** full: a complete set replaced her copy; delta: only changes; legacy: the old full read. */
  mode: "full" | "delta" | "legacy";
  /** Whether her catalogue or labels changed (the copy on the phone is written only then). */
  changed: boolean;
  stats: SyncStats;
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
  return {
    /** `light`: an event or the safety cycle (workspaceSync.ts ReadPlan `sync`); on a server without the sync it keeps
     *  the catalogue on screen, as before (never a full read on a timer). */
    async run(state: CatalogueState, options: { supervisorSale: boolean; signal?: AbortSignal; light?: boolean }): Promise<SyncOutcome> {
      const { signal } = options;
      const rpc = options.supervisorSale ? "supervisor_catalogue_sync" : "catalogue_sync";
      const stats: SyncStats = { calls: 0, pages: 0, cards: 0, patches: 0, repairs: 0, retries: 0 };
      const legacy = async (): Promise<SyncOutcome> => {
        const catalog = await io.fallback(signal, options.supervisorSale);
        return { state: stateFromCatalog(catalog, null, null), mode: "legacy", changed: true, stats };
      };
      if (missing.has(rpc)) {
        if (options.light && state.byKey.size) return { state, mode: "legacy", changed: false, stats };
        return legacy();
      }
      const ask = async (cursor: string | null, page: string | null): Promise<SyncAnswer> => {
        for (let attempt = 0; ; attempt++) {
          aborted(signal);
          stats.calls++;
          try {
            return await io.call(rpc, { p_cursor: cursor, p_page: page }, signal);
          } catch (problem) {
            if (!BUSY.has(String(codeOf(problem))) || attempt >= RETRY.tries) throw problem;
            stats.retries++;
            const spread = RETRY.base * 2 ** attempt * (0.5 + Math.min(1, Math.max(0, io.random())));
            await io.sleep(Math.min(RETRY.max, Math.round(spread)), signal);
          }
        }
      };
      const answers: SyncAnswer[] = [];
      let page: string | null = null;
      try {
        do {
          const answer = await ask(state.cursor, page);
          // Not an answer of the sync at all (a proxy, a stub): treated as a server without it.
          if (!answers.length && (!answer || typeof answer !== "object" || answer.schema !== 2)) throw Object.assign(Error("not_a_sync_answer"), { code: "PGRST202" });
          answers.push(answer);
          stats.pages++;
          stats.cards += answer.cards?.length ?? 0;
          for (const block of answer.patches ?? []) stats.patches += block.r.length;
          page = answer.page || null;
        } while (page);
      } catch (problem) {
        if (missingRpc(problem) && !answers.length) {
          missing.add(rpc);
          return legacy();
        }
        throw problem;
      }
      // The order hash (§6.7) is checked here, not inside the merge: 4,800 keys are ~190 KB to hash, 50–130 ms in JS
      // with a JIT and several times that on Hermes, which has none; io.digest runs it natively.
      const verify = async (merged: MergeResult) => {
        if (!merged.orderCheck) return merged;
        const actual = io.digest ? await io.digest(merged.state.order.join(",")) : orderHash(merged.state.order);
        aborted(signal);
        return checkedOrder(merged, actual);
      };
      let result: MergeResult = await verify(applyAnswers(state, answers, { checkHash: false }));
      let changed = result.changed;
      for (let round = 0; round < 4 && (result.needCards.length || result.needsOrder); round++) {
        stats.repairs++;
        if (result.needCards.length) {
          let next: MergeResult = { ...result, needCards: [] };
          for (let i = 0; i < result.needCards.length; i += CARDS_PER_CALL) {
            const answer = await ask(next.state.cursor, "cards:" + result.needCards.slice(i, i + CARDS_PER_CALL).join(","));
            // A repair page never moves the cursor.
            const merged = await verify(applyAnswers(next.state, [{ ...answer, cursor: next.state.cursor }], { checkHash: false }));
            next = { ...merged, needCards: [...next.needCards, ...merged.needCards], needsOrder: next.needsOrder || merged.needsOrder,
              changed: next.changed || merged.changed };
          }
          changed ||= next.changed;
          result = next;
          continue;
        }
        const answer = await ask(result.state.cursor, "order");
        if (!Array.isArray(answer.order)) throw Error("catalogue_sync_order");
        const repaired = applyOrder(result.state, { order: answer.order });
        changed = true;
        result = { state: repaired.state, needCards: repaired.missing, needsOrder: false, changed: true, orderCheck: null };
        if (repaired.missing.length) {
          // The cards the order lists that she lacks: placed already, so only the cards are applied.
          let next = result.state;
          for (let i = 0; i < repaired.missing.length; i += CARDS_PER_CALL) {
            const page = await ask(next.cursor, "cards:" + repaired.missing.slice(i, i + CARDS_PER_CALL).join(","));
            next = applyAnswers(next, [{ cards: page.cards ?? [], cursor: next.cursor }]).state;
          }
          result = { state: next, needCards: [], needsOrder: next.order.some((k) => !next.byKey.has(k)), changed: true, orderCheck: null };
        }
      }
      if (result.needCards.length || result.needsOrder) throw Error("catalogue_sync_unrepaired");
      return { state: result.state, mode: answers[0]?.complete ? "full" : "delta", changed, stats };
    },
  };
}
