import { readWatch } from '../scripts/health/watch-reader.mjs';

const headers = {
  'Cache-Control': 'private, no-store',
  'Netlify-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  Vary: 'Authorization',
};
const deny = status => new Response(null, { status, headers });

// Parse only aggregate numeric counters from the project's Prometheus export.
// No sample labels, statement text, URLs or provider errors are sent to the client.
export function counters(body, ref) {
  const memory = {}, mounts = new Map();
  let idle = null, total = null, transmitted = null;
  for (const line of body.split('\n')) {
    const row = /^(node_(?:cpu_seconds_total|network_transmit_bytes_total|memory_Mem(?:Available|Total)_bytes|filesystem_(?:avail|size)_bytes))\{([^}]*)\}\s+([0-9.eE+-]+)(?:\s|$)/.exec(line);
    if (!row) continue;
    const [, key, raw, reading] = row;
    const value = Number(reading);
    if (!Number.isFinite(value) || value < 0) continue;
    const labels = Object.fromEntries(Array.from(raw.matchAll(/(\w+)="([^"]*)"/g), m => [m[1], m[2]]));
    if (labels.supabase_project_ref && labels.supabase_project_ref !== ref) continue;
    if (labels.service_type && labels.service_type !== 'db') continue;
    if (key === 'node_cpu_seconds_total' && labels.mode && !labels.mode.startsWith('guest')) {
      if (labels.mode === 'idle') idle = (idle ?? 0) + value;
      total = (total ?? 0) + value;
    } else if (key === 'node_network_transmit_bytes_total' && labels.device && labels.device !== 'lo') {
      transmitted = (transmitted ?? 0) + value;
    } else if (key.startsWith('node_memory_')) {
      memory[key] = value;
    } else if (key.startsWith('node_filesystem_')) {
      const mount = mounts.get(labels.mountpoint) || {};
      mount[key] = value;
      mounts.set(labels.mountpoint, mount);
    }
  }
  const pair = (size, available) => size > 0 && available >= 0 && available <= size ? { size, available } : null;
  const disk = ['/var/lib/postgresql/data','/var/lib/postgresql','/data','/']
    .map(path => mounts.get(path)).map(d => pair(d?.node_filesystem_size_bytes, d?.node_filesystem_avail_bytes)).find(Boolean) || null;
  const ram = pair(memory.node_memory_MemTotal_bytes, memory.node_memory_MemAvailable_bytes);
  const cpu = total > 0 && idle !== null ? { idle, total } : null;
  return { cpu, ram, disk, transmitted };
}

// Best-effort per-instance coalescing, only after a fresh owner check. The
// client keeps the previous sample in memory so cold starts do not skew rates.
const cache = new Map();
async function platform(project, token, fetch) {
  if (!token) return { state: 'disabled' };
  const ref = /^https:\/\/([a-z0-9]{20})\.supabase\.co$/.exec(project.supabaseUrl)?.[1];
  if (!ref) return { state: 'unavailable' };
  const hit = cache.get(ref);
  if (hit?.until > Date.now()) return hit.result;
  const result = (async () => {
    try {
      const response = await fetch('https://api.supabase.com/v1/projects/' + ref + '/analytics/metrics', {
        headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(4000), redirect: 'error',
      });
      if (!response.ok) throw Error();
      const sample = counters(await response.text(), ref);
      if (Object.values(sample).every(x => x === null)) throw Error();
      return { state: 'ready', checkedAt: new Date().toISOString(), ...sample };
    } catch {
      return { state: 'unavailable' };
    }
  })();
  cache.set(ref, { until: Date.now() + 60000, result });
  return result;
}

export async function ownerHealth(request, { project, env, fetch = globalThis.fetch }) {
  if (request.method !== 'GET') return deny(405);
  const authorization = request.headers.get('authorization');
  if (!/^Bearer [\w.-]+$/i.test(authorization || '')) return deny(401);
  try {
    const verified = await fetch(project.supabaseUrl + '/rest/v1/rpc/owner_has_strong_session', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(4000),
      headers: { apikey: project.supabaseAnonKey, authorization, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (verified.status === 401 || verified.status === 403) return deny(verified.status);
    if (!verified.ok) return deny(503);
    if (await verified.json() !== true) return deny(403);
  } catch {
    return deny(503);
  }
  const [metrics, watch] = await Promise.all([
    platform(project, env.NC_HEALTH_METRICS_TOKEN, fetch),
    readWatch({ env, fetch }),
  ]);
  return Response.json({ metrics, watch }, { headers });
}
