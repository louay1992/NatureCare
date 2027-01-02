// The scheduled functions share a single private, site-scoped checkpoint across deploys.
// A bounded slot, a conditional claim and the 30s function limit fence a delayed or duplicate invocation.
import { sample, needsRetry, confirm, readings } from './probe.mjs';
import { alertMonitor, settings, runWatch } from './watch.mjs';
import { iso, requireValue } from './watch-reader.mjs';

const minute = 60000;
const period = 5 * minute;
const offset = role => role === 'tick' ? 0 : 2 * minute;
// A schedule specifies a minute, not a second. Even a start 70s after the minute plus
// Netlify's 30s hard limit leaves 20s before confirmation, beyond the 15s health cache.
const windowMs = 70000;

export function scheduledSlot(role, next) {
  requireValue(['tick', 'confirm'].includes(role) && typeof next === 'string');
  const nextMinute = Math.floor(Date.parse(next) / minute) * minute;
  const slot = nextMinute - period - offset(role);
  requireValue(Number.isSafeInteger(slot) && slot % period === 0);
  return slot;
}
const time = ms => new Date(ms).toISOString();
const key = 'checkpoint-v1';

async function update(store, record, data) {
  if (record) requireValue(record.etag);
  const options = record ? { onlyIfMatch: record.etag } : { onlyIfNew: true };
  const result = await store.setJSON(key, data, options);
  if (!result.modified) return null;
  requireValue(result.etag);
  return { data, etag: result.etag };
}

export async function cycle({ role, slot, store, env, fetch, now = Date.now }) {
  settings(env);
  requireValue(['tick', 'confirm'].includes(role) && Number.isSafeInteger(slot) && slot % period === 0);
  const due = slot + offset(role);
  const validWindow = () => now() >= due && now() < due + windowMs;
  if (!validWindow()) return 'late';
  const record = await store.getWithMetadata(key, { type: 'json' });
  const prev = record?.data;
  if (record) requireValue(Number.isSafeInteger(prev?.slot) && prev.slot % period === 0);
  if (!validWindow() || prev?.slot > slot) return 'late';
  const last = prev?.last ?? null;
  const verified = prev?.verified ?? null;
  const alarm = (kind, when) => alertMonitor({ env, fetch, kind, last: when });
  let claim, components, startedAt;
  if (role === 'tick') {
    if (prev?.slot === slot) return 'duplicate';
    claim = await update(store, record, { slot, last, verified, phase: 'sampling' });
    if (!claim) return 'duplicate';
    // A missed confirmation job must be visible even if all pages are healthy.
    if (prev && prev.slot < slot - period) {
      await alarm('clock', last).catch(() => {});
    } else if (prev && prev.phase !== 'verified' && prev.phase !== 'missed') {
      await alarm('confirm', verified).catch(() => {});
    }
    const first = await sample(fetch, { now });
    startedAt = time(now());
    if (needsRetry(first)) {
      requireValue(await update(store, claim, { slot, last, verified, phase: 'pending', first, startedAt }));
      return 'pending';
    }
    components = readings(first);
  } else {
    if (prev?.slot === slot && ['verified', 'checking', 'missed'].includes(prev.phase)) return 'duplicate';
    if (!prev || prev.slot < slot || prev.phase === 'sampling') {
      // A deployment can start between the two schedules. Allow the initial partial window.
      if (prev) await alarm('clock', last);
      const missed = await update(store, record, { slot, last, verified: time(now()), phase: 'missed' });
      return missed ? 'missed' : 'duplicate';
    }
    if (prev.phase === 'complete') {
      const done = await update(store, record, { slot, last, verified: time(now()), phase: 'verified' });
      return done ? 'verified' : 'duplicate';
    }
    requireValue(prev.phase === 'pending' && needsRetry(prev.first));
    startedAt = iso(prev.startedAt);
    requireValue(Date.parse(startedAt) >= slot && now() - Date.parse(startedAt) >= 16000);
    claim = await update(store, record, { slot, last, verified, phase: 'checking' });
    if (!claim) return 'duplicate';
    components = confirm(prev.first, await sample(fetch, { now }));
  }
  const checkedAt = await runWatch({ env, fetch, now, observation: { components, startedAt } });
  const primary = role === 'tick';
  const phase = primary ? 'complete' : 'verified';
  requireValue(await update(store, claim, { slot, last: checkedAt, verified: primary ? verified : time(now()), phase }));
  return primary ? 'complete' : 'confirmed';
}

export async function scheduled(role, request, context, getStore, env = process.env) {
  if (context?.deploy?.context !== 'production' || !context?.site?.id ||
      context.site.id !== env.NC_HEALTH_SITE_ID || env.NC_HEALTH_WATCH_ENABLED !== 'true') return;
  try {
    const { next_run: next } = await request.json();
    const slot = scheduledSlot(role, next);
    const store = getStore({ name: 'health-clock', consistency: 'strong' });
    const deadline = AbortSignal.timeout(26500);
    const limited = (url, init) => fetch(url, { ...init, signal: AbortSignal.any([init.signal, deadline]) });
    const result = await cycle({ role, slot, store, env, fetch: limited });
    console.log('Health clock', role, time(slot), result);
    // A default 204 can also mean disabled. Only return 200 once the checkpoint is committed.
    const code = { complete: 200, verified: 200, confirmed: 200, pending: 202, duplicate: 208, late: 409, missed: 424 };
    return new Response(null, { status: code[result] });
  } catch {
    // No provider response, raw error, component state, URL, credential or recipient in logs.
    throw Error('Health clock incomplete');
  }
}
