// One time limit for the requests of the captain app, the customer store and the console (the marketer app has its own in
// live/api.ts). It ends as a lost connection does, so every screen that handles «no internet» handles this too, and a
// write keeps the rule it already has for a connection lost after sending. An upload gets longer: a photo or a video on
// a slow line is not stuck.
const limitOf = (url) => (url.includes('/storage/v1/') ? 300_000 : url.includes('/functions/v1/') ? 90_000 : 30_000);

export function limitedFetch(send, milliseconds) {
  return async (input, init) => {
    const control = new AbortController(), outer = init?.signal;
    let late = false;
    const stop = () => control.abort();
    if (outer?.aborted) stop(); else outer?.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(() => { late = true; stop(); }, milliseconds ?? limitOf(String(input?.url ?? input)));
    try { return await send(input, { ...init, signal: control.signal }); }
    catch (error) { throw late ? new TypeError('Network request failed') : error; }
    finally { clearTimeout(timer); }
  };
}
