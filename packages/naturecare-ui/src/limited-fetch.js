// One time limit for the requests of the apps, the customer store and the console. It ends as a lost connection does, so
// every screen that handles «no internet» handles this too, and a write keeps the rule it already has for a connection lost
// after sending. The limit is on silence: up to the first byte, and again from each byte to the next, so a slow line that
// still moves is left to finish. An upload shows nothing while it moves: it gets 5 minutes and what its size takes at 16 kB a
// second, or no limit when its size is not known.
const sizeOf = (body) => (body instanceof FormData && body.values ? [...body.values()].reduce((sum, part) => sum + (part.size ?? 0), 0) : body?.size ?? body?.byteLength);
function limitOf(url, init) {
  if (!url.includes('/storage/v1/')) return url.includes('/functions/v1/') ? 90_000 : 30_000;
  return url.includes('/storage/v1/object/') && init?.body && typeof init.body !== 'string' ? 300_000 + (sizeOf(init.body) || Infinity) / 16 : 300_000;
}

export function limitedFetch(send, milliseconds) {
  return async (input, init) => {
    const control = new AbortController(), outer = init?.signal, limit = milliseconds ?? limitOf(String(input?.url ?? input), init);
    const stop = () => control.abort();
    if (outer?.aborted) stop(); else outer?.addEventListener('abort', stop, { once: true });
    const within = async (step, most = limit) => {
      let timer;
      const over = new Promise((_, fail) => {
        // The code tells supabase-js that this was a limit: it would otherwise send a read three times more, to a slow server.
        if (most < 2 ** 31) timer = setTimeout(() => { fail(Object.assign(new TypeError('Network request failed'), { code: 'ABORT_ERR' })); stop(); }, most);
      });
      try { return await Promise.race([step(), over]); } finally { clearTimeout(timer); }
    };
    const answer = await within(() => send(input, { ...init, signal: control.signal }));
    // React Native's Response takes no stream for a body: it reads as the text «[object ReadableStream]». A phone keeps the
    // answer it was given and reads it with its own code, which does not say how far it is, so the whole reading has one
    // limit. json, blob and formData go through these two.
    if (!('body' in Response.prototype)) {
      for (const name of ['text', 'arrayBuffer']) {
        const read = answer[name];
        if (read) answer[name] = () => within(() => read.call(answer), limit * 4);
      }
      return answer;
    }
    // A function that returns nothing answers 204. Chromium gives that an empty stream, yet builds no Response around one.
    if (!answer.body || [204, 205, 304].includes(answer.status)) return answer;
    const reader = answer.body.getReader();
    return new Response(new ReadableStream({
      async pull(out) {
        const { done, value } = await within(() => reader.read());
        if (done) out.close(); else out.enqueue(value);
      },
      cancel: (reason) => reader.cancel(reason),
    }), answer);
  };
}
