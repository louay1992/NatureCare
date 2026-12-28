// The only writer. Serialize runs in the protected GitHub workflow, never in a site function.
import { createHash } from 'node:crypto';
import { b2Json, b2Url, cleanPart, componentName, file, iso, loadObject, pages, requireValue, services, snapshot } from './watch-reader.mjs';

const names = {
  site: 'لوحة الإدارة وفحص الخدمات', owner: 'لوحة المالك', web: 'تطبيق المسوّقة', shop: 'المتجر', downloads: 'التحميل',
  database: 'قاعدة البيانات', accounts: 'الحسابات', files: 'الملفات', functions: 'الدوال', jobs: 'المهام المجدولة',
};
const needsAttention = state => ['down', 'high', 'late'].includes(state);

async function probe(fetch) {
  async function page([name, url]) {
    const start = Date.now();
    let state = 'down';
    try {
      const result = await fetch(url, { method: 'HEAD', redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (result.ok) state = 'ok';
    } catch { /* report the observation, never the exception or request */ }
    return { name, state, ms: Math.max(0, Date.now() - start) };
  }
  async function health() {
    try {
      const response = await fetch('https://dashboard.nature-care.net/api/health',
        { redirect: 'error', signal: AbortSignal.timeout(10000) });
      const data = await response.json();
      // A 503 with a valid body is an explicit answer about the services, not a missing monitor.
      requireValue(typeof data.ok === 'boolean' && response.status === (data.ok ? 200 : 503));
      const parts = services.map(name => cleanPart(data.parts.find(p => p.name === name)));
      requireValue(data.ok === !parts.some(p => ['database','accounts'].includes(p.name) && p.state === 'down'));
      return parts;
    } catch {
      return null;
    }
  }
  const [parts, ...results] = await Promise.all([health(), ...Object.entries(pages).map(page)]);
  if (!parts) results.find(p => p.name === 'site').state = 'down';
  return [...results, ...(parts ?? services.map(name => ({ name, state: 'unknown', ms: 0 })))];
}

function restoreBatch({ at, opened, recovered }) {
  requireValue(opened.length + recovered.length > 0 && opened.length + recovered.length <= Object.keys(names).length);
  return { at: iso(at), opened: opened.map(componentName), recovered: recovered.map(componentName) };
}

function observe(raw, components, checkedAt) {
  const prior = raw ? snapshot(raw) : { incidents: [] };
  if (raw) requireValue(prior.checkedAt < checkedAt);
  const incidents = prior.incidents;
  const pending = raw ? raw.pending.map(restoreBatch) : [];
  const batch = { at: checkedAt, opened: [], recovered: [] };
  for (const { name, state } of components) {
    const open = incidents.find(i => i.component === name && i.state === 'open');
    if (needsAttention(state)) {
      if (open) open.observations++;
      else {
        incidents.unshift({ id: name + '-' + Date.parse(checkedAt), component: name,
          state: 'open', startedAt: checkedAt, endedAt: null, observations: 1 });
        batch.opened.push(name);
      }
    } else if (open && state === 'ok') {
      open.state = 'resolved';
      open.endedAt = checkedAt;
      batch.recovered.push(name);
    }
    // An unknown observation cannot close an incident, even when the site itself recovers.
  }
  if (batch.opened.length || batch.recovered.length) pending.push(batch);
  incidents.sort((a, b) => (b.endedAt || b.startedAt).localeCompare(a.endedAt || a.startedAt));
  let closed = 0;
  return { version: 1, checkedAt, components,
    incidents: incidents.filter(i => i.state === 'open' || ++closed <= 100), pending };
}

async function save(store, state, fetch) {
  const { apiUrl, bucketId, headers } = store;
  const url = b2Url(apiUrl + '/b2api/v4/b2_get_upload_url?bucketId=' + encodeURIComponent(bucketId));
  const upload = await b2Json(await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(5000) }));
  requireValue(upload.authorizationToken);
  const body = Buffer.from(JSON.stringify(state));
  const sha1 = createHash('sha1').update(body).digest('hex'); // Required transfer checksum for the native B2 API.
  const result = await b2Json(await fetch(b2Url(upload.uploadUrl), {
    method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: { Authorization: upload.authorizationToken, 'X-Bz-File-Name': file, 'X-Bz-Content-Sha1': sha1,
      'Content-Type': 'application/json', 'Content-Length': String(body.length) },
  }));
  requireValue(result.fileName === file && result.contentSha1 === sha1);
}

const label = values => values.map(name => names[name]).join('، ');
async function send(env, fetch, key, subject, text) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + env.NC_HEALTH_RESEND_KEY,
      'Idempotency-Key': 'naturecare-health/' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.NC_HEALTH_FROM, to: [env.NC_HEALTH_OWNER_EMAIL], subject, text }),
  });
  requireValue(response.ok && (await response.json()).id);
}

function notify(env, fetch, { at, opened, recovered }) {
  const subject = opened.length ? 'NatureCare | خلل في الخدمة' : 'NatureCare | تعافي الخدمة';
  const text = [at, opened.length && 'تحتاج متابعة — ' + label(opened),
    recovered.length && 'تعافت — ' + label(recovered)].filter(Boolean).join('\n');
  return send(env, fetch, String(Date.parse(at)), subject, text);
}

export async function runWatch({ env, fetch, now = Date.now }) {
  const { NC_HEALTH_B2_BUCKET: bucket, NC_HEALTH_B2_WRITE_ID: id, NC_HEALTH_B2_WRITE_KEY: key } = env;
  const address = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
  if (!bucket || !id || !key || !env.NC_HEALTH_RESEND_KEY ||
      !address.test(env.NC_HEALTH_FROM) || !address.test(env.NC_HEALTH_OWNER_EMAIL)) throw Error('configuration');
  const components = await probe(fetch);
  const checkedAt = new Date(now()).toISOString();
  let store, state;
  try {
    store = await loadObject({ bucket, id, key, writer: true, fetch, signal: AbortSignal.timeout(8000) });
    state = observe(store.raw, components, checkedAt);
    // Record the observations and any undelivered transitions before attempting delivery.
    await save(store, state, fetch);
  } catch {
    // B2 failure must not silence the owner channel. Use a stable per-day message for each observed combination.
    const day = checkedAt.slice(0, 10);
    const affected = components.filter(p => needsAttention(p.state)).map(p => p.name);
    await send(env, fetch, 'storage-' + day + '-' + affected.join('-'), 'NatureCare | تعذّر حفظ فحص الصحة',
      [day, 'تعذّر تحديث سجل المراقبة الخارجي.', affected.length && 'تحتاج متابعة — ' + label(affected)]
        .filter(Boolean).join('\n')).catch(() => {});
    throw Error('storage');
  }

  // FIFO, one acknowledgement checkpoint per successful delivery. Bound work per scheduled run.
  for (let i = 0; i < 5 && state.pending.length; i++) {
    try { await notify(env, fetch, state.pending[0]); }
    catch { throw Error('notification'); }
    state.pending.shift();
    try { await save(store, state, fetch); }
    catch { throw Error('storage'); }
  }
  if (state.pending.length) throw Error('notification backlog');
}

if (import.meta.main) {
  const env = process.env;
  if (env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === 'louay1992/NatureCare' &&
      env.GITHUB_REF === 'refs/heads/main' && ['schedule', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) &&
      env.NC_HEALTH_WATCH_ENABLED === 'true') {
    try { await runWatch({ env, fetch: globalThis.fetch }); }
    catch {
      console.error('Owner monitor incomplete. Check protected configuration and provider status.');
      process.exitCode = 1;
    }
  } else process.exitCode = 1;
}
