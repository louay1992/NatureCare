// The console's history navigator (console-shell.js createNavigator), driven against a fake history: a record closed with
// a rewind, then another record opened at once, must push its own step as soon as the rewind lands, even when the
// section's entry was made by a plain hash change and carries no state of ours. Otherwise the record's Back goes one
// section too far (seen in tests/console-payments-browser.cjs once the console's motion got quicker).
const assert = require('node:assert/strict');
const { test } = require('node:test');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

function fakeBrowser(first) {
  const entries = [first];
  let at = 0;
  const listeners = [];
  globalThis.window = globalThis;
  globalThis.document = { documentElement: { dataset: {} }, querySelector: () => null, querySelectorAll: () => [] };
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { get hash() { return entries[at].hash; } } });
  globalThis.history = {
    get state() { return entries[at].state; },
    pushState(state, _title, url) { entries.splice(at + 1); entries.push({ state, hash: url || entries[at].hash }); at++; },
    replaceState(state, _title, url) { entries[at] = { state, hash: url || entries[at].hash }; },
    go(n) { setTimeout(() => { at += n; for (const f of listeners) f({ state: entries[at].state }); }, 5); },
  };
  globalThis.addEventListener = (type, f) => { if (type === 'popstate') listeners.push(f); };
  globalThis.scrollTo = () => {};
  globalThis.matchMedia = () => ({ matches: false });
  return { entries, index: () => at };
}

const settle = () => new Promise((r) => setTimeout(r, 30));

test('a record opened right after another closed pushes its step once the rewind lands on a plain hash entry', async () => {
  const browser = fakeBrowser({ state: null, hash: '#finance' });
  const { createNavigator } = await import(pathToFileURL(path.join(__dirname, '..', 'console-shell.js')).href);
  const nav = createNavigator();
  addEventListener('popstate', (e) => nav.popped(e.state));
  nav.push({ ncSheet: 1 });
  nav.rewind(1);
  await settle();
  nav.push({ ncSheet: 1 });
  assert.equal(browser.index(), 1, 'the new record has its own history step');
  assert.deepEqual(browser.entries[1].state, { ncSheet: 1 });
});
