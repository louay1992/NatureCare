// Optional, in-memory only. A session owns a small delayed batch, never a queue on disk.
// Nothing is read from the work's arguments, value or error message. The server identifies
// a marketer or supervisor from her live session.
const now = () => globalThis.performance?.now?.() ?? Date.now();
export function createAppTiming(surface, platform, version) {
  const customer = surface === 'customer';
  const info = {
    p_platform: platform,
    p_version: typeof version === 'string' && /^\d{1,3}\.\d{1,3}\.\d{1,4}$/.test(version) ? version : 'unknown',
    ...(customer ? {} : { p_surface: surface }),
  };
  let client, active;
  function sessionChanged(_event, session) {
    const user = session?.user?.id;
    if (user && user === active?.user) return;
    const previous = active;
    active = user ? { user, samples: [], controller: new AbortController(), next: 0 } : null;
    if (previous) {
      previous.samples = [];
      clearTimeout(previous.timer);
      previous.controller.abort();
    }
  }
  function bind(connection) {
    if (client || !connection?.auth?.onAuthStateChange || typeof AbortController !== 'function' ||
        !['ios', 'android', 'web'].includes(platform) || !['customer', 'console', 'captain', 'sales'].includes(surface)) return;
    client = connection;
    try { client.auth.onAuthStateChange(sessionChanged); } catch { active = null; }
  }

  async function flush(batch) {
    batch.timer = null;
    const samples = batch.samples;
    batch.samples = [];
    batch.next = Date.now() + 65000;
    if (active !== batch || batch.disabled || batch.sending || globalThis.navigator?.onLine === false) return;
    batch.sending = true;
    try {
      const { data, error } = await client.auth.getSession();
      if (error || active !== batch || batch.user !== data.session?.user?.id) return;
      const response = await client.rpc(customer ? 'customer_record_app_timings' : 'record_app_timings',
        { ...info, p_samples: samples }).abortSignal(batch.controller.signal);
      if (response?.error?.code === 'PGRST202') batch.disabled = true; // Older server.
    } catch {
      // A lost batch must neither block a sale nor create a retry.
    } finally {
      batch.sending = false;
    }
  }

  function record(batch, operation, start, failed) {
    if (batch.samples.length >= 12) return;
    const ms = Math.max(0, Math.min(120000, Math.round(now() - start)));
    batch.samples.push({ operation, ms, failed });
    if (!batch.timer) {
      // Spread simultaneous starts. Schedule only when there is a sample, never poll.
      const wait = Math.max(batch.next - Date.now(), 15000 + Math.random() * 30000);
      batch.timer = setTimeout(() => void flush(batch), wait);
    }
  }

  async function measure(operation, work, signal) {
    const batch = active;
    if (!batch || batch.disabled || !['open', 'catalogue', 'submit'].includes(operation) ||
        (operation === 'open' && batch.opened) || batch.samples.length >= 12) return work();
    let start;
    try { start = now(); } catch { return work(); }
    if (operation === 'open') batch.opened = true;
    let failed = false, cancelled = false;
    try {
      return await work();
    } catch (error) {
      cancelled = error?.name === 'AbortError';
      failed = true;
      throw error;
    } finally {
      if (active === batch) {
        if (cancelled || signal?.aborted) {
          if (operation === 'open') batch.opened = false;
        } else {
          // Failure of a timer or clock must never change the result or repeat the work.
          try { record(batch, operation, start, failed); } catch { batch.disabled = true; }
        }
      }
    }
  }
  return { bind, measure };
}
