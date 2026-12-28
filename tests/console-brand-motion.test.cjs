// The console's logo and screen motion (plans 035-037, docs/motion-map.ar.md §6), pinned by source: its own «تقليل الحركة»
// reaches the rules that read :root[data-motion=reduced], sign-in shows the traced flower, and the first screen after
// boot fades in.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the in-app reduced motion also sets the attribute the rules read', () => {
  const presentation = read('console-presentation.js');
  assert.match(presentation, /if \(v\.motion === 'reduce'\) root\.motion = 'reduced'\n\s*else delete root\.motion/);
});

test('sign-in shows the NatureCare flower, not a leaf', () => {
  const app = read('console-app.js');
  assert.match(app, /<a class="brand" href="\/console">\$\{bloom\(\)\}<span dir="ltr">NatureCare/);
  assert.doesNotMatch(app, /<span class="brand-mark">\$\{icon\('leaf'\)\}<\/span><span dir="ltr">NatureCare<small>مركز الإدارة/);
});

test('the first screen after boot fades in, opacity only', () => {
  const css = read('console-presentation.css');
  assert.match(css, /#root > \.workspace,\n#root > \.login-page \{\n  animation: nc-screen-in 0\.28s var\(--ease-out\) backwards;\n\}/);
  assert.match(css, /@keyframes nc-screen-in \{\n  from \{\n    opacity: 0\.3;\n  \}\n\}/);
});

test('a section arrives by its move: a fade for a peer, a step for a move in or through the history', () => {
  const presentation = read('console-presentation.js');
  assert.match(presentation, /export function enterSection\(kind = 'fade'\)/);
  assert.match(presentation, /duration: kind === 'fade' \? 180 : 280/);
  assert.doesNotMatch(presentation, /cubic-bezier\(\.2,\.8,\.2,1\)|opacity: 0\.57/);
  const app = read('console-app.js');
  assert.match(app, /press\(link\.hash\.slice\(1\),\{motion:'fade'\}\)/);
  assert.match(app, /const way=nav\.step\(st\);if\(route!==state\.route\)navigate\(route,\{\},\{fromHistory:true,restore:true,motion:way\}\);/);
  // A typed or linked hash that waited for a rewind fades too, and still pushes its entry (no fromHistory).
  assert.match(app, /if\(nav\.rewinding\(\)\)\{nav\.settled\(\(\)=>\{if\(route!==state\.route\)navigate\(route,\{\},\{motion:'fade'\}\);\}\);return;\}/);
  assert.match(app, /createNavigator\(\{resume:hash=>\{const route=routeFromHash\(hash\);if\(route!==state\.route\)navigate\(route,\{\},\{motion:'fade'\}\);\}\}\)/);
  assert.match(read('console-shell.js'), /step\(state\)\{/);
});

test('sheets rise on the drawer curve and leave on the exit token, and «المزيد» slides', () => {
  const css = read('console.css');
  assert.match(css, /--ease-drawer:cubic-bezier\(\.32,\.72,0,1\);/);
  assert.match(css, /dialog\[open\]\{animation:dialog-arrive \.28s var\(--ease-out\) both\}/);
  assert.match(css, /#sheet\[open\]\{animation:sheet-arrive \.32s var\(--ease-out\) both\}/);
  assert.match(css, /#sheet\[open\]\{animation:sheet-rise \.32s var\(--ease-drawer\)\}/);
  assert.doesNotMatch(css, /\.sidebar\{display:none;transform:none\}/);
  assert.match(css, /#sheet\.docked\[data-motion=leave-dock\]\{animation:record-undock \.2s var\(--ease-out\) both\}/);
  const app = read('console-app.js');
  // A modal sheet (showModal) closes at once: while it played an exit the page behind stayed inert and lost a click or a
  // keystroke. The docked record and the phone record are closed at once too, and the closed window is seen to go in 200ms.
  assert.match(app, /const leave=calm\(\)\|\|!byHand\(\)\?'':phone\(\)\?\(sheet\.classList\.contains\('record'\)\?'leave':''\):sheet\.classList\.contains\('docked'\)\?'leave-dock':'';/);
  assert.doesNotMatch(css, /data-motion=leave-side|data-motion=leave-sheet/);
  // «المزيد» stays laid out on the phone so it can slide away; while it slides (closing, or right after the window turns
  // phone-sized) it must not take a click meant for the page under it.
  assert.match(css, / \.sidebar\{inset-block:auto 0;inset-inline:0;[^}]*pointer-events:none;/);
  assert.match(css, / \.workspace\.menu-open \.sidebar\{transform:none;visibility:visible;pointer-events:auto;/);
});
