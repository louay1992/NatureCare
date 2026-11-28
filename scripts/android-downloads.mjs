import '../app-updates.js';

const roles = ['admin', 'captain'];
export const latestPath = '/downloads/latest.json';
const repository = 'https://github.com/louay1992/NatureCare/releases/download/';
const { feed, release, downloadOrigin } = globalThis.DeliveryAppUpdates;
export const origin = downloadOrigin;

export function apkPath(role, app) {
  return `/downloads/releases/${app.versionName}/${app.sha256}/delivery-${role}.apk`;
}

export function siteManifest(manifest) {
  return {
    ...manifest,
    apps: Object.fromEntries(Object.entries(manifest.apps).map(([role, app]) => [role, {
      ...app, url: origin + apkPath(role, app),
    }])),
  };
}

function releaseAssets(role, version) {
  const name = role === 'admin' ? 'Admin' : 'Captain';
  const tags = role === 'captain' ? ['captain-v', 'android-v'] : ['android-v'];
  return tags.map(prefix => `${repository}${prefix}${version}/Delivery-${name}-${version}.apk`);
}

export async function readRelease() {
  const response = await fetch(feed, { redirect: 'error', signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Android release manifest returned HTTP ${response.status}`);
  const raw = await response.text();
  if (raw.length > 65_536) throw new Error('Android release manifest is too large');
  const manifest = JSON.parse(raw);
  const apps = {};
  for (const role of roles.filter(role => Object.hasOwn(manifest?.apps ?? {}, role))) {
    const app = release(manifest, role);
    if (!app || (!releaseAssets(role, app.versionName).includes(app.url) && app.url !== origin + apkPath(role, app))) {
      throw new Error(`Invalid Android release for ${role}`);
    }
    apps[role] = app;
  }
  if (!Object.keys(apps).length) throw new Error('No Android releases in the manifest');
  const { admin, captain } = apps;
  if (admin && captain && captain.url === releaseAssets('captain', captain.versionName)[1]
      && (admin.versionName !== captain.versionName || admin.versionCode !== captain.versionCode)) {
    throw new Error('Expected matching versions for a paired Android release');
  }
  return { ...manifest, apps };
}

async function readApk(response, size) {
  if (!response.body) throw new Error('Missing APK body');
  const reader = response.body.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      if (offset + part.value.byteLength > size) throw new Error('APK exceeded its declared size');
      bytes.set(part.value, offset);
      offset += part.value.byteLength;
    }
    if (offset !== size) throw new Error('Incomplete APK body');
    return bytes;
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function downloadApk(role, app) {
  const signal = AbortSignal.timeout(32_000);
  const candidates = releaseAssets(role, app.versionName);
  const sources = candidates.includes(app.url) ? [app.url] : candidates;
  for (const asset of sources) {
    const bytes = await verifyApkResponse(role, app, asset, signal);
    if (bytes) return bytes;
  }
  throw new Error(`Android ${role} APK was not found`);
}

async function verifyApkResponse(role, app, asset, signal) {
  let response = await fetch(asset, { redirect: 'manual', signal });
  if (response.status === 404 || response.status === 410) {
    await response.body?.cancel();
    return null;
  }
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get('location');
    await response.body?.cancel();
    if (!location) throw new Error('Missing APK redirect');
    const target = new URL(location, asset);
    if (target.protocol !== 'https:' || target.username || target.password || target.port
        || !['release-assets.githubusercontent.com', 'objects.githubusercontent.com'].includes(target.hostname)) {
      throw new Error('Unexpected APK redirect destination');
    }
    response = await fetch(target, { redirect: 'error', signal });
  }
  const size = Number(response.headers.get('content-length'));
  if (!response.ok || !Number.isSafeInteger(size) || size < 1 || size > 100 * 1024 * 1024
      || (app.size !== undefined && size !== app.size)) {
    await response.body?.cancel();
    throw new Error(`Android ${role} release returned an invalid response or size`);
  }
  const bytes = await readApk(response, size);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  const hash = [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
  if (hash !== app.sha256) throw new Error(`Android ${role} release did not match SHA-256`);
  return bytes;
}
