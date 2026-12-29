// Only the isolated scheduler commits observations. The GitHub job is an external freshness check.
import { createHash } from 'node:crypto';
import { b2Json, b2Url, cleanPart, file, iso, loadObject, requireValue, snapshot } from './watch-reader.mjs';
import { failureInfo, label, makeBatch, renderBatch, restoreBatch } from './notifications.mjs';
import { probe } from './probe.mjs';

const needsAttention = state => ['down', 'high', 'late'].includes(state);

function observe(raw, components, checkedAt, startedAt) {
  const prior = raw ? snapshot(raw) : { incidents: [] };
  requireValue(iso(startedAt) <= iso(checkedAt));
  if (raw) requireValue(prior.checkedAt < startedAt);
  const incidents = prior.incidents.map((item, i) => ({ ...item, ...failureInfo(raw.incidents[i]) }));
  const pending = raw ? raw.pending.map(restoreBatch) : [];
  const opened = [], recovered = [];
  for (const part of components) {
    const { name, state } = cleanPart(part);
    const open = incidents.find(i => i.component === name && i.state === 'open');
    if (needsAttention(state)) {
      if (open) open.observations++;
      else {
        const incident = { id: name + '-' + Date.parse(startedAt), component: name,
          state: 'open', startedAt, endedAt: null, observations: 1,
          ...failureInfo({ component: name, reason: part.reason, target: part.target }) };
        incidents.unshift(incident);
        opened.push(incident);
      }
    } else if (open && state === 'ok') {
      open.state = 'resolved';
      open.endedAt = checkedAt;
      recovered.push(open);
    }
    // Unknown is neither an outage nor recovery.
  }
  if (opened.length || recovered.length) pending.push(makeBatch(checkedAt, opened, recovered));
  incidents.sort((a, b) => (b.endedAt || b.startedAt).localeCompare(a.endedAt || a.startedAt));
  let closed = 0;
  const next = { version: 1, checkedAt, components: components.map(cleanPart),
    incidents: incidents.filter(i => i.state === 'open' || ++closed <= 100), pending };
  snapshot(next);
  return next;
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

async function send(env, fetch, key, subject, text) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
    headers: { Authorization: 'Bearer ' + env.NC_HEALTH_RESEND_KEY,
      'Idempotency-Key': 'naturecare-health/' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.NC_HEALTH_FROM, to: [env.NC_HEALTH_OWNER_EMAIL], subject, text }),
  });
  requireValue(response.ok && (await response.json()).id);
}

async function notify(env, fetch, batch) {
  const { subject, text } = renderBatch(batch);
  await send(env, fetch, String(Date.parse(batch.at)), subject, text);
}

export function settings(env) {
  const { NC_HEALTH_B2_BUCKET: bucket, NC_HEALTH_B2_WRITE_ID: id, NC_HEALTH_B2_WRITE_KEY: key } = env;
  const address = /^[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
  if (!bucket || !id || !key || !env.NC_HEALTH_RESEND_KEY ||
      !address.test(env.NC_HEALTH_FROM) || !address.test(env.NC_HEALTH_OWNER_EMAIL)) throw Error('configuration');
  // Backblaze application credentials contain no surrounding whitespace.
  return { bucket: bucket.trim(), id: id.trim(), key: key.trim() };
}

export async function runWatch({ env, fetch, now = Date.now, sleep, observation }) {
  const credentials = settings(env);
  const components = observation?.components ?? await probe(fetch, { now, sleep });
  const checkedAt = new Date(now()).toISOString();
  const startedAt = observation?.startedAt ?? checkedAt;
  let store, state, stage = 'configuration', status = 0;
  // Keep only the operation and numeric status. Do not record the URL, payload, headers or raw exception.
  const storageFetch = async (url, init) => {
    const path = new URL(url).pathname;
    stage = path.endsWith('/b2_authorize_account') ? 'authorization'
      : path.endsWith('/b2_get_upload_url') ? 'upload-authorization'
      : init.method === 'POST' ? 'upload' : 'download';
    status = 0;
    const response = await fetch(url, init);
    status = response.status;
    return response;
  };
  try {
    store = await loadObject({ ...credentials, writer: true, fetch: storageFetch, signal: AbortSignal.timeout(5500) });
    // The production handoff must read the existing, validated history, even on the very first run.
    stage = store.raw ? 'history-validation' : 'history-missing';
    if (observation) requireValue(store.raw);
    state = observe(store.raw, components, checkedAt, startedAt);
    // Persist transitions before delivery. Never acknowledge a batch until Resend accepts it.
    await save(store, state, storageFetch);
  } catch {
    if (observation) console.error('Health storage', stage, Number.isInteger(status) ? status : 0);
    const day = checkedAt.slice(0, 10);
    const affected = components.filter(p => needsAttention(p.state)).map(p => p.name);
    await send(env, fetch, 'storage-' + day + '-' + affected.join('-'), 'NatureCare | تعذّر حفظ فحص الصحة',
      [day, 'تعذّر تحديث سجل المراقبة الخارجي.', affected.length && 'تحتاج متابعة — ' + label(affected)]
        .filter(Boolean).join('\n')).catch(() => {});
    throw Error('storage');
  }
  for (let i = 0; i < 5 && state.pending.length; i++) {
    try { await notify(env, fetch, state.pending[0]); }
    catch { throw Error('notification'); }
    state.pending.shift();
    try { await save(store, state, storageFetch); }
    catch {
      if (observation) console.error('Health storage acknowledgement', stage, Number.isInteger(status) ? status : 0);
      throw Error('storage');
    }
  }
  if (state.pending.length) throw Error('notification backlog');
  return checkedAt;
}

const pause = {
  clock: 'لم تصل قراءة مكتملة من المراقب في موعدها. راجع توقيت آخر فحص قبل الحكم على الخدمات.',
  confirm: 'تأخّر فحص تأكيد التنبيهات. قد يتأخر اكتشاف عطل جديد.',
  storage: 'تعذّرت قراءة سجل المراقبة. لا يمكن التأكد من انتظام الفحص.',
  delivery: 'بقيت تنبيهات بانتظار التسليم. راجع قناة إرسال البريد.',
};

export async function alertMonitor({ env, fetch, kind, last }) {
  settings(env);
  requireValue(Object.hasOwn(pause, kind));
  const stamp = last ? iso(last) : null;
  const local = stamp && new Date(stamp).toLocaleString('ar-SY', { timeZone: 'Asia/Damascus' });
  // Exactly the same request and key on either platform, even if the checker itself is delayed.
  await send(env, fetch, 'watch-' + kind + '-' + (stamp ? Date.parse(stamp) : 'missing'),
    'NatureCare | خلل في المراقبة', [pause[kind], local && 'آخر وقت مسجّل بتوقيت دمشق ' + local,
      'هذا التنبيه يخصّ المراقبة ولا يثبت انقطاع الخدمة.'].filter(Boolean).join('\n'));
}

export async function watchdog({ env, fetch, now = Date.now }) {
  const credentials = settings(env);
  let checkedAt, queued;
  try {
    const { raw } = await loadObject({ ...credentials, writer: true, fetch, signal: AbortSignal.timeout(8000) });
    checkedAt = snapshot(raw).checkedAt;
    requireValue(Date.parse(checkedAt) <= now() + 30000);
    queued = raw.pending.map(restoreBatch)[0]?.at;
  } catch {
    await alertMonitor({ env, fetch, kind: 'storage' });
    throw Error('storage');
  }
  // A failed sample may take 5m + 2m + 70s scheduling drift + 30s execution to commit.
  if (now() - Date.parse(checkedAt) >= 9 * 60000) {
    await alertMonitor({ env, fetch, kind: 'clock', last: checkedAt });
  } else if (queued && now() - Date.parse(queued) >= 10 * 60000) {
    await alertMonitor({ env, fetch, kind: 'delivery', last: queued });
  }
}

if (import.meta.main) {
  const env = process.env;
  if (env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === 'louay1992/NatureCare' &&
      env.GITHUB_REF === 'refs/heads/main' && ['schedule', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME) &&
      env.NC_HEALTH_WATCH_ENABLED === 'true') {
    try { await watchdog({ env, fetch: globalThis.fetch }); }
    catch {
      console.error('Owner monitor incomplete. Check protected configuration and provider status.');
      process.exitCode = 1;
    }
  } else process.exitCode = 1;
}
