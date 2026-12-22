// The publisher runs separately. This job reads public GitHub releases, never executes
// their contents, and never sees a write credential or either private signing key.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

const repo = 'louay1992/NatureCare';
const apps = {
  // .github/workflows/marketer-release.yml and docs/supervisor-signing-2026.md
  marketer: { label: 'Marketer', minimum: 10903, initialId: 880069948,
    initialSha: 'c41354e6659daeb5126c166ffd6d6565a2fb19ccbc823cabec77f175407434d6',
    signer: 'f719c7c445aa07dd4845fc074eb197abb93e8bf527aebcc2b092ff41774f5b66' },
  supervisor: { label: 'Supervisor', minimum: 10102, initialId: 880018436,
    initialSha: 'feec04092758d6e77c476d28ef0800e61e41207b17b219a6a54f64141f6ae3cf',
    signer: '949e144dfc1db432e2a8658234bf8b3a1d2cd9be78f43ff23e76b53c9f6be1bd' },
};
const maximumBytes = 256 * 1024 * 1024;
const requireThat = (ok, reason) => { if (!ok) throw Error(reason); };
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function codeOf(version) {
  const match = /^([1-9]\d{0,4})\.(0|[1-9]\d?)\.(0|[1-9]\d?)$/.exec(version);
  return match ? Number(match[1]) * 10000 + Number(match[2]) * 100 + Number(match[3]) : 0;
}

function asset(release, name, limit) {
  const matches = release.assets.filter(a => a.name === name);
  const a = matches[0];
  requireThat(matches.length === 1 && a.state === 'uploaded' && Number.isSafeInteger(a.id) && a.id > 0 &&
    Number.isSafeInteger(a.size) && a.size > 0 && a.size <= limit && /^sha256:[0-9a-f]{64}$/.test(a.digest), 'Missing or invalid ' + name);
  return a;
}

function metadata(role, release) {
  const app = apps[role];
  const version = release.tag_name.slice(role.length + 2);
  const code = codeOf(version);
  requireThat(code >= app.minimum && release.tag_name === role + '-v' + version &&
    release.draft === false && release.prerelease === false &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(release.published_at) &&
    Number.isFinite(Date.parse(release.published_at)), 'Not a stable public release');
  const apk = asset(release, 'NatureCare-' + app.label + '-' + version + '.apk', maximumBytes);
  requireThat(code > app.minimum || (apk.id === app.initialId && apk.digest === 'sha256:' + app.initialSha),
    'Replaced baseline APK');
  return { version, code, bytes: apk.size, sha256: apk.digest.slice(7), certificate: app.signer,
    assetId: apk.id, package: 'net.naturecare.' + role, publishedAt: release.published_at };
}

export function validateApk(info, signature, badging, manifest, bundle) {
  const certificates = [...signature.matchAll(/certificate SHA-256 digest: ([a-f0-9]{64})$/gm)];
  requireThat(/^Number of signers: 1$/m.test(signature) && certificates.length > 0 &&
    certificates.every(match => match[1] === info.certificate) &&
    /^Verified using v2 scheme .*: true$/m.test(signature), 'Wrong release certificate or signing scheme');
  requireThat(badging.startsWith("package: name='" + info.package + "' versionCode='" + info.code +
    "' versionName='" + info.version + "' ") && !/application-debuggable/.test(badging) &&
    !/android:(debuggable|testOnly)\b|supervisor-preview/.test(manifest), 'Wrong package, version or build variant');
  requireThat((info.package !== 'net.naturecare.supervisor' || manifest.includes('"supervisor-production"')) &&
    bundle.includes('kppfaheorfkpifihjcpw.supabase.co') && !bundle.includes('hhlxiiflagorbnodmhed.supabase.co') &&
    !bundle.includes('acceptance-only-fcm-token-never-sent-to-google'), 'Not a production bundle');
}

async function api(path, missingAllowed = false) {
  const headers = { Accept: 'application/vnd.github+json' };
  if (process.env.GH_TOKEN) headers.Authorization = 'Bearer ' + process.env.GH_TOKEN;
  const response = await fetch('https://api.github.com/repos/' + repo + '/' + path,
    { headers, redirect: 'error', signal: AbortSignal.timeout(60000) });
  if (missingAllowed && response.status === 404) return null;
  requireThat(response.ok, 'GitHub API ' + response.status);
  return response.json();
}

async function bytesOf(release, name, limit) {
  const expected = asset(release, name, limit);
  const url = 'https://github.com/' + repo + '/releases/download/' + release.tag_name + '/' + name;
  const bytes = execFileSync('curl', ['--fail', '--silent', '--show-error', '--location', '--proto', '=https',
    '--max-filesize', String(limit), '--retry', '2', '--max-time', '120', url], { maxBuffer: limit, env: withoutToken() });
  requireThat(expected.size === bytes.length && expected.digest === 'sha256:' + hash(bytes), 'GitHub digest mismatch');
  return bytes;
}

function withoutToken() {
  const { GH_TOKEN, GITHUB_TOKEN, GITHUB_OUTPUT, GITHUB_ENV, GITHUB_PATH, ...env } = process.env;
  return env;
}

export async function verifyRelease(role, release, info) {
  const name = 'NatureCare-' + apps[role].label + '-' + info.version + '.apk';
  const sums = (await bytesOf(release, 'SHA256SUMS', 65536)).toString().split(/\r?\n/);
  const source = (await bytesOf(release, 'SOURCE_COMMIT.txt', 128)).toString().trim();
  requireThat(sums.filter(line => line.endsWith(' ' + name)).length === 1 &&
    sums.includes(info.sha256 + '  ' + name), 'SHA256SUMS mismatch');
  const ancestry = await api('compare/' + release.tag_name + '...main?per_page=1');
  requireThat(/^[0-9a-f]{40}$/.test(source) && ancestry.base_commit?.sha === source &&
    ancestry.merge_base_commit?.sha === source, 'Release source is not the tag on main');
  const apk = await bytesOf(release, name, maximumBytes);
  const dir = mkdtempSync(join(tmpdir(), 'nc-release-'));
  try {
    const file = join(dir, name);
    writeFileSync(file, apk, { mode: 0o600 });
    const tools = join(process.env.ANDROID_HOME, 'build-tools', '37.0.0');
    const run = (cmd, args) => execFileSync(cmd, args, { env: withoutToken(), timeout: 60000, maxBuffer: 64 * 1024 * 1024 });
    const signature = run(join(tools, 'apksigner'), ['verify', '--verbose', '--print-certs', file]).toString();
    const badging = run(join(tools, 'aapt2'), ['dump', 'badging', file]).toString();
    const xml = run(join(tools, 'aapt2'), ['dump', 'xmltree', file, '--file', 'AndroidManifest.xml']).toString();
    validateApk(info, signature, badging, xml, run('unzip', ['-p', file, 'assets/index.android.bundle']));
    // A release can be edited while it is being inspected.
    const latest = await api('releases/tags/' + release.tag_name);
    requireThat(isDeepStrictEqual(metadata(role, latest), info), 'Release changed during verification');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

export async function sync(releases, previous, verify = verifyRelease, recheck = false) {
  const next = { schema: 1, apps: {} };
  const failures = [];
  for (const role of Object.keys(apps)) {
    const current = previous?.apps?.[role];
    if (previous) {
      requireThat(previous.schema === 1 && current && codeOf(current.version) === current.code &&
        current.code >= apps[role].minimum && current.package === 'net.naturecare.' + role &&
        current.certificate === apps[role].signer, 'Invalid approval history');
      next.apps[role] = current;
    }
    try {
      const prefix = role + '-v';
      const code = r => codeOf(r.tag_name.slice(prefix.length));
      const newest = releases.filter(r => r.draft === false && r.prerelease === false &&
        r.tag_name.startsWith(prefix) && code(r) >= (current?.code || apps[role].minimum))
        .sort((a, b) => code(b) - code(a))[0];
      requireThat(newest, 'Current public release missing, refusing rollback');
      const info = metadata(role, newest);
      if (info.code === current?.code) {
        requireThat(isDeepStrictEqual(current, info), 'Approved APK replaced without a version bump');
        // Routine runs compare the immutable release identity. A manual audit also
        // downloads both existing artifacts and repeats the entire signing check.
        if (!recheck) continue;
      } else if (current) {
        requireThat(info.publishedAt >= current.publishedAt && info.assetId !== current.assetId &&
          info.sha256 !== current.sha256, 'Release would be refused by the account client');
      }
      await verify(role, newest, info);
      next.apps[role] = info;
    } catch (err) {
      failures.push(role + ': ' + err.message.split('\n')[0].slice(0, 160));
    }
  }
  // Do not create an incomplete first edition. Once bootstrapped, an invalid candidate
  // leaves its role untouched without blocking a valid approval for the other role.
  requireThat(Object.keys(next.apps).length === 2, failures.join('; '));
  return { next, failures, changed: !isDeepStrictEqual(previous, next) };
}

async function main() {
  const output = process.env.GITHUB_OUTPUT;
  if (output) requireThat(process.env.GITHUB_REPOSITORY === repo, 'Wrong repository');
  const prior = output && await api('contents/downloads.json?ref=approved-downloads', true);
  if (output && !prior) requireThat(!await api('git/ref/heads/approved-downloads', true), 'Missing feed on existing branch');
  const previous = prior ? JSON.parse(Buffer.from(prior.content, 'base64').toString()) : null;
  const releases = [];
  for (let page = 1; ; page++) {
    const batch = await api('releases?per_page=100&page=' + page);
    releases.push(...batch);
    if (batch.length < 100) break;
  }
  const full = process.env.GITHUB_EVENT_NAME === 'workflow_dispatch';
  const { next, failures, changed } = await sync(releases, previous, verifyRelease, full);
  const summary = process.env.GITHUB_STEP_SUMMARY;
  if (summary) {
    const rows = Object.entries(next.apps).map(([role, item]) => {
      const held = failures.some(message => message.startsWith(role + ':'));
      const status = held ? 'Held · prior approval retained' : item.code !== previous?.apps[role]?.code
        ? 'Verified for publication' : full ? 'Reverified · no change' : 'Unchanged';
      return '| ' + role + ' | ' + item.version + ' | ' + status + ' |';
    });
    appendFileSync(summary, ['### Android account downloads', '', '| App | Version | Inspection |',
      '| --- | --- | --- |', ...rows, ''].join('\n'));
  }
  const json = JSON.stringify(next, null, 2) + '\n';
  process.stdout.write(json);
  for (const reason of failures) console.error('Approval withheld for ' + reason);
  if (output) {
    const content = changed ? Buffer.from(json).toString('base64') : '';
    appendFileSync(output, 'content=' + content + '\nsha=' + (prior?.sha || '') + '\nrejected=' + Boolean(failures.length) + '\n');
  } else if (failures.length) process.exitCode = 1;
}

if (import.meta.main) await main();
