// Calls to other companies' services: a time limit, and one more try when it is safe.

/** Sends once more when the service itself says it did not take the request (busy or failing: 429 and 5xx), after a short
 *  wait. A connection lost on the way is not sent again: the message may already have arrived. */
export async function sendTwice(send: () => Promise<Response>, wait = 700): Promise<Response> {
  const first = await send();
  if (first.status !== 429 && first.status < 500) return first;
  await first.body?.cancel();
  await new Promise((done) => setTimeout(done, wait * (1 + Math.random())));
  return send();
}

/** A fetch that gives up after `milliseconds`, for clients that set no limit of their own (auth e-mails, file downloads). */
export const timedFetch = (milliseconds: number, http: typeof fetch = fetch): typeof fetch =>
  (input, init) => http(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(milliseconds) });
