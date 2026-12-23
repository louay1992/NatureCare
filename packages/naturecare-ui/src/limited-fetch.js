// One time limit for the requests of the captain app, the customer store and the console (the marketer app has its own in
// live/api.ts). It ends as a lost connection does, so every screen that handles «no internet» handles this too, and a
// write keeps the rule it already has for a connection lost after sending. It covers the answer to its last byte. An upload
// is not stuck while it moves: it gets 5 minutes and what its size takes at 16 kB a second, or no limit when its size is
// not known.
const sizeOf = (body) => (body instanceof FormData && body.values ? [...body.values()].reduce((sum, part) => sum + (part.size ?? 0), 0) : body?.size ?? body?.byteLength);
function limitOf(url, init) {
  if (!url.includes('/storage/v1/')) return url.includes('/functions/v1/') ? 90_000 : 30_000;
  return url.includes('/storage/v1/object/') && init?.body && typeof init.body !== 'string' ? 300_000 + (sizeOf(init.body) || Infinity) / 16 : 300_000;
}

export function limitedFetch(send, milliseconds) {
  return async (input, init) => {
    const control = new AbortController(), outer = init?.signal, url = String(input?.url ?? input);
    let late = false;
    const stop = () => control.abort(), limit = milliseconds ?? limitOf(url, init);
    if (outer?.aborted) stop(); else outer?.addEventListener('abort', stop, { once: true });
    const timer = limit < 2 ** 31 ? setTimeout(() => { late = true; stop(); }, limit) : 0;
    const lost = (error) => { throw late ? new TypeError('Network request failed') : error; };
    let answer;
    try { answer = await send(input, { ...init, signal: control.signal }); }
    catch (error) { clearTimeout(timer); lost(error); }
    // A file is read as it arrives, for as long as it takes.
    if (url.includes('/storage/v1/')) clearTimeout(timer);
    else for (const read of ['text', 'json', 'blob', 'arrayBuffer']) {
      const own = answer[read];
      if (own) answer[read] = () => own.call(answer).catch(lost).finally(() => clearTimeout(timer));
    }
    return answer;
  };
}
