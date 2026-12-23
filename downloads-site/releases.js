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
      || !Number.isSafeInteger(item.bytes) || item.bytes < 1 || item.bytes > 256 * 1024 * 1024
      || !Number.isSafeInteger(item.assetId) || item.assetId <= 0 || typeof item.publishedAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(item.publishedAt) || !Number.isFinite(Date.parse(item.publishedAt))
      || item.code < floor.code) return false;
  return item.code > floor.code
    ? item.sha256 !== floor.sha256 && item.assetId !== floor.assetId && item.publishedAt >= floor.publishedAt
    : item.sha256 === floor.sha256 && item.assetId === floor.assetId && item.bytes === floor.bytes && item.publishedAt === floor.publishedAt;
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
