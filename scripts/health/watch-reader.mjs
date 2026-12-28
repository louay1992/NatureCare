// Server-side only. This module has no entry point, mailer or upload logic.
export const pages = {
  site: 'https://dashboard.nature-care.net/console',
  owner: 'https://control.nature-care.net/owner',
  web: 'https://web.nature-care.net/',
  shop: 'https://shop.nature-care.net/',
  downloads: 'https://downloads.nature-care.net/',
};
export const services = ['database', 'accounts', 'files', 'functions', 'jobs'];
const components = [...Object.keys(pages), ...services];
const prefix = 'naturecare-health/';
export const file = prefix + 'watch.json';

export function requireValue(ok) {
  if (!ok) throw Error('invalid watch data');
}

export function iso(value) {
  requireValue(typeof value === 'string' && value.length === 24 && new Date(value).toISOString() === value);
  return value;
}

export function componentName(name) {
  requireValue(components.includes(name));
  return name;
}

export function cleanPart({ name, state, ms }) {
  requireValue(['ok', 'down', 'unknown'].includes(state) || (name === 'database' && state === 'high') ||
    (name === 'jobs' && state === 'late'));
  requireValue(Number.isSafeInteger(ms) && ms >= 0);
  return { name: componentName(name), state, ms };
}

export function snapshot(raw) {
  requireValue(raw?.version === 1);
  const checkedAt = iso(raw.checkedAt);
  const readings = raw.components.map(cleanPart);
  requireValue(readings.length === components.length && new Set(readings.map(r => r.name)).size === components.length);
  const open = new Set();
  const incidents = raw.incidents.map(({ id, component, state, startedAt, endedAt, observations }) => {
    componentName(component);
    requireValue(id === component + '-' + Date.parse(iso(startedAt)) && startedAt <= checkedAt);
    requireValue(Number.isSafeInteger(observations) && observations > 0);
    if (state === 'open') {
      requireValue(!open.has(component) && endedAt === null);
      open.add(component);
    } else {
      requireValue(state === 'resolved' && iso(endedAt) >= startedAt && endedAt <= checkedAt);
    }
    return { id, component, state, startedAt, endedAt, observations };
  });
  requireValue(incidents.length <= 100 + components.length);
  return { checkedAt, components: readings, incidents };
}

export function b2Url(value) {
  const u = new URL(value);
  requireValue(u.protocol === 'https:' && !u.username && !u.password && !u.port &&
    (u.hostname.endsWith('.backblazeb2.com') || u.hostname.endsWith('.backblaze.com')));
  return u.href;
}

export async function b2Json(response) {
  requireValue(response.ok);
  return response.json();
}

// Only the scheduled writer can initialise an absent object. A rejected or malformed read must never be saved as empty.
export async function loadObject({ bucket, id, key, writer = false, fetch, signal }) {
  requireValue(/^[a-zA-Z0-9-]{6,50}$/.test(bucket) && id && key);
  const basic = Buffer.from(id + ':' + key).toString('base64');
  const auth = await b2Json(await fetch('https://api.backblazeb2.com/b2api/v4/b2_authorize_account',
    { headers: { Authorization: 'Basic ' + basic }, redirect: 'error', signal }));
  const { apiUrl, downloadUrl, allowed } = auth.apiInfo.storageApi;
  const { buckets, namePrefix, capabilities } = allowed;
  const needed = writer ? ['readFiles', 'writeFiles'] : ['readFiles'];
  requireValue(auth.authorizationToken && buckets?.length === 1 && buckets[0].name === bucket && buckets[0].id &&
    namePrefix === prefix && capabilities.length === needed.length && needed.every(scope => capabilities.includes(scope)));
  const headers = { Authorization: auth.authorizationToken };
  const response = await fetch(b2Url(downloadUrl + '/file/' + bucket + '/' + file),
    { headers, redirect: 'error', cache: 'no-store', signal });
  if (writer && response.status === 404) {
    requireValue(['not_found', 'file_not_present'].includes((await response.json()).code));
    return { raw: null, apiUrl, bucketId: buckets[0].id, headers };
  }
  const raw = await b2Json(response);
  requireValue(raw?.version === 1);
  return { raw, apiUrl, bucketId: buckets[0].id, headers };
}

/** Call only after the owner has passed both checks. Neither credentials nor queued emails belong in the response. */
export async function readWatch({ env = process.env, fetch = globalThis.fetch } = {}) {
  const { NC_HEALTH_B2_BUCKET: bucket, NC_HEALTH_B2_READ_ID: id, NC_HEALTH_B2_READ_KEY: key } = env;
  const empty = { checkedAt: null, incidents: [], components: [] };
  if (!bucket && !id && !key) return { state: 'disabled', ...empty };
  try {
    requireValue(bucket && id && key);
    const { raw } = await loadObject({ bucket, id, key, fetch, signal: AbortSignal.timeout(3000) });
    return { state: 'ready', ...snapshot(raw) };
  } catch {
    return { state: 'unavailable', ...empty };
  }
}
