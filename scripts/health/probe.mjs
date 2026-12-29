// Public reads only. The two observations can be made by different invocations.
import { cleanPart, pages, requireValue, services } from './watch-reader.mjs';

const pageNames = Object.keys(pages);
const healthUrl = 'https://dashboard.nature-care.net/api/health';
const failing = state => ['down', 'high', 'late'].includes(state);

function serviceParts(parts) {
  requireValue(Array.isArray(parts) && parts.length === services.length);
  return services.map(name => cleanPart(parts.find(p => p.name === name)));
}

// Never store request data, a response body or exception text in a pending observation.
export async function sample(fetch, { now = Date.now } = {}) {
  async function read(url, health) {
    const start = now();
    const elapsed = () => Math.max(0, now() - start);
    const signal = AbortSignal.timeout(8000);
    let reason = 'network';
    try {
      const response = await fetch(url, {
        method: health ? 'GET' : 'HEAD', redirect: 'error', cache: 'no-store', signal,
      });
      if (!health && response.ok) return { ms: elapsed() };
      if (health && [200, 503].includes(response.status)) {
        reason = 'invalid';
        const data = await response.json();
        const parts = serviceParts(data.parts);
        // A well-formed 503 means a service failed, not that the health endpoint is absent.
        const ok = !parts.some(p => ['database', 'accounts'].includes(p.name) && p.state === 'down');
        requireValue(data.ok === ok && response.status === (ok ? 200 : 503));
        return { ms: elapsed(), parts };
      }
      reason = /^[1-5]\d{2}$/.test(String(response.status)) ? 'http-' + response.status : 'invalid';
    } catch (error) {
      if (signal.aborted || error?.name === 'TimeoutError') reason = 'timeout';
    }
    return { ms: elapsed(), reason };
  }

  const [health, ...results] = await Promise.all([
    read(healthUrl, true),
    ...pageNames.map(async name => {
      const result = await read(pages[name], false);
      return { name, state: result.reason ? 'down' : 'ok', ...result };
    }),
  ]);
  return { pages: results, health: { parts: null, ...health } };
}

function validFailure(reason) {
  return typeof reason === 'string' && /^(?:timeout|network|invalid|http-[1-5]\d{2})$/.test(reason);
}

// A missing or malformed first sample must not be interpreted as a healthy check.
function validate({ pages: results, health }) {
  requireValue(Array.isArray(results) && results.length === pageNames.length);
  results.forEach((p, i) => {
    requireValue(cleanPart(p).name === pageNames[i]);
    requireValue(p.state === 'down' ? validFailure(p.reason) : p.state === 'ok' && p.reason === undefined);
  });
  requireValue(Number.isSafeInteger(health.ms) && health.ms >= 0);
  if (health.parts === null) requireValue(validFailure(health.reason));
  else {
    requireValue(health.reason === undefined);
    serviceParts(health.parts);
  }
}

export function needsRetry(first) {
  validate(first);
  return first.pages.some(p => p.state === 'down') || !first.health.parts || first.health.parts.some(p => failing(p.state));
}

export function confirm(first, second) {
  validate(first);
  validate(second);
  const results = second.pages.map((p, i) => {
    const part = cleanPart(p);
    if (p.state === 'down' && first.pages[i].state === 'down') {
      return { ...part, reason: p.reason, ...(p.name === 'site' ? { target: 'page' } : {}) };
    }
    if (p.name === 'site' && !first.health.parts && !second.health.parts) {
      return { name: 'site', ms: second.health.ms, state: 'down', reason: second.health.reason, target: 'health' };
    }
    // A new failure on the second pass alone neither opens nor clears an incident.
    if (p.state === 'down' || (p.name === 'site' && !second.health.parts)) part.state = 'unknown';
    return part;
  });
  for (const name of services) {
    const previous = first.health.parts?.find(p => p.name === name);
    const latest = second.health.parts?.find(p => p.name === name);
    if (!latest || (failing(latest.state) && !failing(previous?.state))) {
      results.push({ name, state: 'unknown', ms: latest?.ms ?? 0 });
    } else {
      const part = cleanPart(latest);
      if (failing(part.state)) part.reason = part.state;
      results.push(part);
    }
  }
  return results;
}

export function readings(first) {
  requireValue(!needsRetry(first));
  return confirm(first, first);
}

// Single-process caller. The scheduler instead persists sample one and confirms in a later slot.
export async function probe(fetch, { sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), now } = {}) {
  const first = await sample(fetch, { now });
  if (!needsRetry(first)) return readings(first);
  // /api/health caches all query variants together for 15 seconds.
  await sleep(16000);
  return confirm(first, await sample(fetch, { now }));
}
