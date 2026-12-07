// The marketer APK is published only as a GitHub release asset (marketer-v*, .github/workflows/marketer-release.yml).
// Invitations link to one stable alias that follows the newest published release, chosen with the same rules as the
// in-app updater (apps/marketer/src/live/updates/releases.ts): published, uploaded, hashed by GitHub, and hosted on
// this repository's own release download path.
export const marketerAliasPath = '/downloads/naturecare-marketer.apk';
const releasesPath = 'louay1992/NatureCare/releases';
export const marketerReleaseFeed = `https://api.github.com/repos/${releasesPath}?per_page=30`;
// When GitHub cannot answer, the marketer still lands on the marketer releases rather than an error.
export const marketerReleaseList = `https://github.com/${releasesPath}?q=marketer-v&expanded=true`;
const maxSize = 220 * 1024 * 1024;

export function newestMarketerApk(value) {
  let best = null;
  for (const release of Array.isArray(value) ? value : []) {
    if (release?.draft !== false || release.prerelease !== false || typeof release.tag_name !== 'string') continue;
    const match = /^marketer-v([1-9]\d{0,4})\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(release.tag_name);
    if (!match || !Array.isArray(release.assets)) continue;
    const code = Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]);
    if (best && code <= best.code) continue;
    const version = `${match[1]}.${match[2]}.${match[3]}`;
    const filename = `NatureCare-Marketer-${version}.apk`;
    const url = `https://github.com/${releasesPath}/download/${release.tag_name}/${filename}`;
    const assets = release.assets.filter(asset => asset?.name === filename);
    const asset = assets.length === 1 ? assets[0] : null;
    if (!asset || asset.state !== 'uploaded' || asset.browser_download_url !== url || !Number.isSafeInteger(asset.size)
      || asset.size < 1 || asset.size > maxSize || typeof asset.digest !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)) continue;
    best = { code, version, url, sha256: asset.digest.slice(7) };
  }
  return best;
}

const redirect = (location, cache) => new Response(null, {
  status: 302, headers: { Location: location, 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' },
});

export async function marketerApkRedirect(request) {
  if (request && request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  try {
    const response = await fetch(marketerReleaseFeed, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'naturecare-downloads' },
      redirect: 'error', signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error(`GitHub releases returned HTTP ${response.status}`);
    const raw = await response.text();
    if (raw.length > 2_000_000) throw new Error('GitHub releases answer is too large');
    const apk = newestMarketerApk(JSON.parse(raw));
    if (!apk) throw new Error('No published marketer release');
    // Cached at the edge for five minutes so invitations never exhaust GitHub's anonymous rate limit.
    return redirect(apk.url, 'public, max-age=0, s-maxage=300, must-revalidate');
  } catch {
    return redirect(marketerReleaseList, 'no-store');
  }
}
