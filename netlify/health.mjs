// The server's health in one answer (/api/health and health.html). Read-only, with the public key only: it says whether a
// part answers and how fast, never what is in it.
/** 503 when the service does not work, so an uptime service needs no rule of its own. The site keeps one copy for 15 seconds,
 *  shared by its edge servers (durable) and by every address that differs only after the «?» (query=none). */
export const healthResponse = (answer) => Response.json(answer, { status: answer.ok ? 200 : 503,
  headers: { 'cache-control': 'no-store', 'netlify-cdn-cache-control': 'public, durable, max-age=15', 'netlify-vary': 'query=none' } });

export async function checkHealth({ config, fetch = globalThis.fetch, now = Date.now, timeout = 3000 }) {
  const headers = { apikey: config.supabaseAnonKey, 'content-type': 'application/json' };
  // Asked a second time before it is called down: the first question after a quiet time can take over 3 seconds.
  const part = async (...asked) => {
    const first = await ask(...asked);
    return first.state === 'down' && first.body?.code !== 'PGRST202' ? ask(...asked) : first;
  };
  const ask = async (name, path, init) => {
    const started = now();
    try {
      const answer = await fetch(config.supabaseUrl + path, { ...init, headers, signal: AbortSignal.timeout(timeout) });
      return { name, state: answer.ok ? 'ok' : 'down', ms: now() - started, body: await answer.json().catch(() => null) };
    } catch {
      return { name, state: 'down', ms: now() - started, body: null };
    }
  };
  const [database, ...others] = await Promise.all([
    part('database', '/rest/v1/rpc/service_health', { method: 'POST', body: '{}' }),
    part('accounts', '/auth/v1/health'), part('files', '/storage/v1/status'), part('functions', '/functions/v1/_internal/health'),
  ]);
  const figures = database.body;
  // The database answered that service_health() is not there yet (the site deploys before its migration): it is up, and
  // its jobs stay unknown.
  if (figures?.code === 'PGRST202') database.state = 'ok';
  if (figures?.connections === 'high') database.state = 'high';
  const jobs = { name: 'jobs', state: figures?.scheduler ?? 'unknown', ms: database.ms };
  const parts = [database, ...others, jobs].map(({ name, state, ms }) => ({ name, state, ms }));
  // The apps work without images, background functions or late jobs; without the database or the accounts, they do not.
  const ok = !parts.some((p) => p.state === 'down' && ['database', 'accounts'].includes(p.name));
  return { ok, maintenance: figures?.maintenance === true, parts };
}
