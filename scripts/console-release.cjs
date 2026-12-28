// Publishes the console's files in one folder per release: /console-release/<release>/console-app.js and all it loads.
// Their names never changed, so a browser could run a new file beside an old one it had kept. On 24 December 2026 one ran the
// day's console-app.js with an older console-data.js, and the console stayed on its waiting screen. A page now names one
// release and gets every file from it. The files also stay at their old addresses, for the site's other pages.
//
// Only the publication does this (plugins/netlify-plugin-console-release). `npm run build` leaves dist/ as it was, so the tests
// and the previews that replace a file by its name go on working.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');

const FOLDER = 'console-release';
const PAGES = ['console.html', 'console-training.html', 'console-financial-print.html'];
// Always at the same address: it is what notices that a release is missing.
const START = 'console-start.js';
const LIVE = 'console-release.json';
const TAG = /(<(?:script|link)\b[^>]*?\b(?:src|href)=")\/?([^":]+\.(?:js|css))(")/g;

/** What a script loads, at once or later (import, import(), importScripts, new URL('./x.js', import.meta.url)), as paths in the
 *  site. A path that ends with / is a folder whose files the script chooses by name while it runs. */
function importsOf(source, name) {
  // The libraries are whole files of their own.
  if (!name.endsWith('.js') || name.startsWith('vendor/')) return [];
  const folders = [...source.matchAll(/['"](\.\/[^'"\s]+\/)['"]/g)];
  const outside = [
    /['"`]\/[\w./-]+\.(?:js|css)\b/, // from the root of the site
    /\bnew Worker\(\s*['"`][^)]*\)?/, // from the page's address
    /\bnew URL\(\s*(['"`])[^'"`]+\.(?:js|css)\1(?!\s*,\s*import\.meta\.url)[^)]*\)?/,
    /\b(?:from\s*|import\s*\(?\s*|importScripts\(\s*|new URL\(\s*)(['"`])(?!\.{1,2}\/)[^'"`\s]+\.(?:js|css)\1/, // from neither
    ...folders.length ? [] : [/\bimport\s*\(\s*[^'"\s][^)]*\)/], // chosen while it runs
  ].map(shape => source.match(shape)).find(Boolean);
  if (outside) throw Error(`${name}: a console file names what it loads from its own address (./x.js, or new URL('./x.js', import.meta.url)), so it stays in its release: ${outside[0]}`);
  const files = source.matchAll(/\b(?:from\s*|import\s*\(?\s*|importScripts\(\s*|new URL\(\s*)['"](\.[^'"]+)['"]/g);
  return [...files, ...folders].map(match => path.posix.join(path.posix.dirname(name), match[1]));
}

/** These files and everything they load, in order. */
function filesOf(site, start) {
  const files = new Set(start);
  for (const name of files) for (const next of importsOf(fs.readFileSync(path.join(site, name), 'utf8'), name)) {
    if (!fs.existsSync(path.join(site, next))) throw Error(`${name} loads ${next}, which the site does not have`);
    if (!next.endsWith('/')) files.add(next);
    else for (const file of fs.readdirSync(path.join(site, next))) if (file.endsWith('.js')) files.add(next + file);
  }
  return [...files].sort();
}

/** The release these files are: the start of the digest of their names and contents. */
function releaseOf(dir, files) {
  const hash = createHash('sha256');
  for (const name of files) hash.update(name + '\0').update(fs.readFileSync(path.join(dir, name)));
  return hash.digest('hex').slice(0, 16);
}

/** Whether a folder kept from an earlier build still is the release it is named after, whole and unchanged. */
function intact(store, release) {
  const dir = path.join(store, String(release));
  if (!/^[0-9a-f]{16}$/.test(release) || !fs.existsSync(dir)) return false;
  const files = fs.readdirSync(dir, {recursive: true, withFileTypes: true}).filter(entry => entry.isFile())
    .map(entry => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'));
  return releaseOf(dir, files.sort()) === release;
}

/** A release never changes, so a browser keeps its files and never asks again. One rule for each release that is there: the host
 *  applies a rule to the address asked for, so a general one would make a browser keep a 404 for a year too. */
function writeHeaders(site) {
  const releases = fs.readdirSync(path.join(site, FOLDER)).sort();
  fs.writeFileSync(path.join(site, '_headers'),
    releases.map(release => {
      const prefix = `/${FOLDER}/${release}`;
      // Each of the two workers ships with this release and keeps one registration across upgrades, in a scope of its own: the
      // alerts of the telecom centre, and the notices of a phone on the console. Neither is that of the storefront.
      const scope = [['console-telecom-sw.js', '/telecom-alerts/'], ['console-push-sw.js', '/console']]
        .filter(([worker]) => fs.existsSync(path.join(site, FOLDER, release, worker)))
        .map(([worker, over]) => `${prefix}/${worker}\n  Service-Worker-Allowed: ${over}\n`).join('');
      return `${prefix}/*\n  Cache-Control: public, max-age=31536000, immutable\n${scope}`;
    }).join(''));
}

/** Puts the console's files of the built site in their release folder and points its pages there. Returns the release. */
function releaseConsole(site) {
  const pages = PAGES.map(name => path.join(site, name)).filter(file => fs.existsSync(file)).map(file => [file, fs.readFileSync(file, 'utf8')]);
  const files = filesOf(site, pages.flatMap(([, html]) => [...html.matchAll(TAG)].map(match => match[2])).filter(name => name !== START));
  const release = releaseOf(site, files);
  for (const name of files) {
    const target = path.join(site, FOLDER, release, name);
    fs.mkdirSync(path.dirname(target), {recursive: true});
    fs.copyFileSync(path.join(site, name), target);
  }
  for (const [file, html] of pages)
    fs.writeFileSync(file, html.replace(TAG, (tag, before, name, after) => name === START ? tag : `${before}/${FOLDER}/${release}/${name}${after}`));
  // What a console left open reads to learn that a newer release is live (console-version.js, no-store in netlify.toml).
  fs.writeFileSync(path.join(site, LIVE), JSON.stringify({release}));
  writeHeaders(site);
  return release;
}

/** Publishes beside this release the ones before it, from `store`, and leaves this one there for the next build. */
function keepReleases(site, store, release, limit = 20) {
  const index = path.join(store, 'releases.json');
  let before;
  try { before = JSON.parse(fs.readFileSync(index, 'utf8')); } catch { /* the first build, or a list that cannot be read */ }
  if (!Array.isArray(before)) before = [];
  const kept = [release, ...before.filter(name => name !== release && intact(store, name))].slice(0, limit);
  fs.cpSync(path.join(site, FOLDER, release), path.join(store, release), {recursive: true});
  for (const name of kept.slice(1)) fs.cpSync(path.join(store, name), path.join(site, FOLDER, name), {recursive: true});
  for (const name of fs.readdirSync(store)) if (!kept.includes(name)) fs.rmSync(path.join(store, name), {recursive: true, force: true});
  fs.writeFileSync(index, JSON.stringify(kept));
  writeHeaders(site);
}

/** This release alone, when the ones before it could not be read or were only copied in part. */
function onlyRelease(site, release) {
  for (const name of fs.readdirSync(path.join(site, FOLDER)))
    if (name !== release) fs.rmSync(path.join(site, FOLDER, name), {recursive: true, force: true});
  writeHeaders(site);
}

module.exports = {releaseConsole, keepReleases, onlyRelease};
