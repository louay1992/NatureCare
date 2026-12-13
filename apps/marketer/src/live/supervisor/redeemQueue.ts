// Her redemption requests whose answer never came (review NC355-120). Each request is kept on the phone, by its own id,
// before it leaves, and stays there until the server has answered for it: done (the server keeps one claim per id, so a
// replay never charges twice) or refused for good. A refusal of one request never drops another, a lost answer is asked
// again with the same id before any new request leaves, and the list survives a restart. Pure, no React: the store and
// the call are given, so the tests drive it with a fake phone and a fake server.

export type PendingClaim = { id: string; reward: string; cost: number; recipient: Record<string, unknown> };
export type ClaimStore = { read(): Promise<PendingClaim[]>; write(list: PendingClaim[]): Promise<void> };
export type Send<T> = (claim: PendingClaim) => Promise<T>;
/** A refusal the server gave for good (the same id will never be accepted); anything else may have reached it. */
export type Final = (error: unknown) => boolean;

/** What the phone holds, whatever an older version saved: one claim, a list, or nothing. */
export function pendingList(saved: unknown): PendingClaim[] {
  const list = Array.isArray(saved) ? saved : saved ? [saved] : [];
  return list.filter((c): c is PendingClaim => !!c && typeof c === "object" && typeof (c as PendingClaim).id === "string" && typeof (c as PendingClaim).reward === "string");
}

async function drop(store: ClaimStore, id: string) {
  await store.write((await store.read()).filter((c) => c.id !== id));
}

/** Asks again for every request still waiting, except `skip` (the one about to be sent). `blocked` when one of them
 * still has no answer: no new request should leave before it has one. `settled` counts those answered either way. */
export async function reconcile<T>(store: ClaimStore, send: Send<T>, final: Final, skip?: string): Promise<{ blocked: boolean; settled: number }> {
  let blocked = false, settled = 0;
  for (const claim of await store.read()) {
    if (claim.id === skip) continue;
    try {
      await send(claim);
      await drop(store, claim.id);
      settled++;
    } catch (e) {
      if (final(e)) { await drop(store, claim.id); settled++; } else blocked = true;
    }
  }
  return { blocked, settled };
}

/** Sends one request: kept on the phone first, dropped once the server answered for it. */
export async function submit<T>(store: ClaimStore, send: Send<T>, final: Final, claim: PendingClaim): Promise<T> {
  const list = await store.read();
  if (!list.some((c) => c.id === claim.id)) await store.write([...list, claim]);
  try {
    const answer = await send(claim);
    await drop(store, claim.id);
    return answer;
  } catch (e) {
    if (final(e)) await drop(store, claim.id);
    throw e;
  }
}

/** The request to send for a reward: the one still waiting for it, if any, so a lost answer is never charged twice. */
export function claimFor(list: readonly PendingClaim[], reward: string, fresh: () => PendingClaim): PendingClaim {
  return list.find((c) => c.reward === reward) ?? fresh();
}
