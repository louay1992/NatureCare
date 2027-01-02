// This public, read-only registry is independent of editable landing page data.
// Reject changed pins and downgrades. Nothing in this file chooses a user's APK.
const feedUrl = 'https://raw.githubusercontent.com/louay1992/NatureCare/approved-downloads/downloads.json';
const pinned = {
  "schema": 1,
  "apps": {
    "marketer": {
      "version": "1.9.3",
      "code": 10903,
      "bytes": 93211050,
      "sha256": "c41354e6659daeb5126c166ffd6d6565a2fb19ccbc823cabec77f175407434d6",
      "certificate": "f719c7c445aa07dd4845fc074eb197abb93e8bf527aebcc2b092ff41774f5b66",
      "assetId": 880069948,
      "package": "net.naturecare.marketer",
      "publishedAt": "2026-12-14T14:26:44Z"
    },
    "supervisor": {
      "version": "1.1.2",
      "code": 10102,
      "bytes": 92867050,
      "sha256": "feec04092758d6e77c476d28ef0800e61e41207b17b219a6a54f64141f6ae3cf",
      "certificate": "949e144dfc1db432e2a8658234bf8b3a1d2cd9be78f43ff23e76b53c9f6be1bd",
      "assetId": 880018436,
      "package": "net.naturecare.supervisor",
      "publishedAt": "2026-12-14T14:14:53Z"
    }
  }
}.apps;
let last = pinned;
function approved(role, item) {
  const floor = last[role];
  const match = /^([1-9]\d{0,4})\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(item?.version);
  if (!match || item.code !== Number(match[1])*10000 + Number(match[2])*100 + Number(match[3])
      || item.package !== pinned[role].package || item.certificate !== pinned[role].certificate
      || typeof item.sha256 !== 'string' || !/^[\da-f]{64}$/.test(item.sha256)
      || !Number.isSafeInteger(item.bytes) || item.bytes < 1000000 || item.bytes > 500000000
      || !Number.isSafeInteger(item.assetId) || item.assetId <= 0 || !Number.isFinite(Date.parse(item.publishedAt))
      || item.code < floor.code) return false;
  return item.code > floor.code || (item.sha256 === floor.sha256 && item.assetId === floor.assetId && item.bytes === floor.bytes);
}
export async function downloadReleases() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(feedUrl, { signal: controller.signal, cache:'no-store', redirect:'error', credentials:'omit', referrerPolicy:'no-referrer' });
    if (response.ok) {
      const doc = await response.json();
      if (doc?.schema === 1 && Object.keys(pinned).every(k => approved(k, doc.apps?.[k]))) {
        last = { marketer: doc.apps.marketer, supervisor: doc.apps.supervisor };
        return { fresh:true, apps:last };
      }
    }
  } catch { /* Continue displaying the previously checked build, marked as stale. */ }
  finally { clearTimeout(timeout); }
  return { fresh:false, apps:last };
}

let auth, request;
export function initDownloadClient(client, send = (...a) => fetch(...a)) { auth = client.auth; request = send; }
const endpoint = '/api/download-page';
async function send(input, query = '', signal) {
  const {data, error} = await auth.getSession();
  if (error || !data?.session?.access_token) throw Error('انتهت الجلسة، عاود تسجيل الدخول للمتابعة.');
  const binary = input instanceof Blob;
  const cancel = new AbortController();
  const abort = () => cancel.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, {once:true});
  const timeout = setTimeout(abort, binary ? 120000 : 25000);
  try {
    const response = await request(endpoint + query, {
      method:'POST', credentials:'omit', cache:'no-store', redirect:'error', signal:cancel.signal,
      headers: {authorization:'Bearer ' + data.session.access_token, 'content-type':binary ? 'application/octet-stream' : 'application/json'},
      body: binary ? input : JSON.stringify(input),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw Object.assign(Error(result?.error || 'تعذّر الاتصال بخدمة الصفحة. يمكن إعادة المحاولة.'), {status:response.status});
    return result;
  } catch (error) {
    if (signal?.aborted || error.status) throw error;
    throw Error('تأخّر رد الخادم. يلزم التحقق من الاتصال وتحديث البيانات قبل إعادة المحاولة.');
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}
export async function downloadManage(args) { return send(args); }
export async function downloadMediaURL(id) {
  const {link} = await send({media:id});
  return new URL(link, location.origin).href;
}
export async function downloadMediaURLs(ids, signal) {
  const {links} = await send({mediaIds:ids}, '', signal);
  return Object.fromEntries(ids.map(id => {
    const url = new URL(links?.[id], location.origin);
    if (url.origin !== location.origin || url.pathname !== endpoint || url.searchParams.get('media') !== id ||
        !url.searchParams.get('ticket') || !url.searchParams.get('until')) throw Error('invalid_preview_link');
    return [id,url.href];
  }));
}
export async function downloadUpload(id, file, onProgress = () => {}, signal) {
  const chunk = 3 * 1024 * 1024;
  for (let at = 0; at < file.size; at += chunk) {
    const end = Math.min(file.size, at + chunk);
    const query = new URLSearchParams({file:id, at:String(at), size:String(file.size)});
    const {complete} = await send(file.slice(at,end), '?' + query, signal);
    if (end === file.size && !complete) throw Error('لم يكتمل حفظ الملف. يمكن إعادة رفعه.');
    onProgress(Math.round(end * 100 / file.size));
  }
  return id;
}
