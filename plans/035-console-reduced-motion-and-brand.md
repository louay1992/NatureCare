# 035 — The console: its own «تقليل الحركة» reaches every rule, sign-in shows the NatureCare flower, and the first screen fades in instead of cutting

- **Status**: TODO
- **Commit**: —
- **Severity**: HIGH (accessibility) / MEDIUM (brand)
- **Category**: 6. Accessibility + 7. Cohesion + 3. Physicality
- **Estimated scope**: 5 files.
  - `console-presentation.js`: 4 lines.
  - `console-app.js`: 2 substrings.
  - `console-presentation.css`: about 8 lines.
  - New test `tests/console-brand-motion.test.cjs`: about 35 lines.
  - `tests/console-app-shell-browser.cjs`: 2 lines.
- **Tests first**: **yes, Probity** (`tests/**`). Write both test edits first and see them fail.
- **UI only**: yes. The console deploys from `main` on merge.

## Run order

- First in the console chain: 035 → 036 → 037. All three edit `console-app.js` and the two test files. Run them one after the other and re-find anchors by quoted text.
- 017 and 025 (DONE) touched `console.css` and `console-app.js` at other lines. Nothing here re-edits their lines.
- No app or kit plan touches these files.

## Problem

All verified at `d6d0f8e6`.

**1. The in-app «تقليل الحركة» never reaches about 25 CSS rules and five JS helpers.**

```js
// console-presentation.js:112-122 — current
export function applyStyle(p) {
  const v = readStyle(p)
  const root = document.documentElement.dataset
  root.ncStyle = v.style
  root.ncDensity = v.density
  root.ncMotion = v.motion
  root.accent = v.accent
  root.type = v.text
  document.querySelector('.workspace')?.classList.toggle('compact', v.density === 'compact')
  return v
}
```

- **What is set:** the setting writes `data-nc-motion="reduce"`.
- **What is read, but never set on `<html>`:** `:root[data-motion=reduced]`. Nothing writes that attribute there (`console-ambience.js:580` and `:612` set `data-motion` on studio elements only).
- **The CSS rules that read it:**
  - `console.css:10, 683, 727, 998-1065, 1724, 1820, 2055, 2132, 2247, 2707, 3018, 3096, 3593, 3654, 3777, 4188, 4827`
  - `console-leadership.css:113, 155-156`
  - `console-telecom.css:139`
  - `console-exchanges.css:131-135`
  - `console-overview.css:288-293`
- **The JS helpers that read it:**
  - `console-club-centre.js:17`
  - `console-invest.js:29`
  - `console-leadership.js:25`
  - `console-availability.js:303`
- **The effect:** with the setting on, these still add their classes and wait. Leadership waits 180 ms and availability 160 ms with nothing moving, and their JS smooth scrolls still run.
- **Why most CSS motion still stops:** the global `html[data-nc-motion='reduce'] *{animation:none!important;transition:none!important}` (`console-presentation.css:1058-1063`) catches it. The JS-driven motion (WAAPI, smooth scrolls, waits) does not stop.

**2. Sign-in shows a generic leaf, not the NatureCare flower.** The boot screen and the sidebar draw the traced flower (`.nc-bloom`, `console-presentation.css:782-851`, from `ads-flower.svg`). So the mark changes from boot to sign-in to shell:

```js
// console-app.js:222 — current (excerpt)
<a class="brand" href="/console"><span class="brand-mark">${icon('leaf')}</span><span dir="ltr">NatureCare<small>مركز الإدارة</small></span></a>
```

**3. Boot → sign-in and boot → shell are hard cuts.**
- `console-app.js:222` sets `root.innerHTML` to the login page, and `:312` sets it to `shell(state)`.
- The pulsing boot flower disappears and the next screen appears fully drawn in the same frame. Sign-in has no arrival at all (no animation rule for `.login-*`).

## Target

| What | Target | Source |
| --- | --- | --- |
| In-app reduced motion | `applyStyle` also sets `data-motion="reduced"` on `<html>` when the setting is on, and removes it when off | the rules' own selector |
| Sign-in mark | `bloom()` (the traced flower's petal bloom, `.nc-bloom` 38 px, about 810 ms once), in place of the leaf tile | motion map §6; rare tier |
| First screen after boot (shell or sign-in) | fades in from opacity 0.3 over 280 ms on `var(--ease-out)`, fill mode `backwards` (not `both`: after the fade, no animated opacity stays applied to `.workspace` for the session). Opacity only: a transform on `.workspace` would trap its fixed bars | kit `fade` (0.3 start), `duration.enter`, `ease.out` |
| Reduced motion | the fade is caught by the global kill rules (both attributes and the OS setting), so it is instant | `console-presentation.css:1049-1063` |

## Repo conventions to follow

- **`console-presentation.js` style:** no semicolons, two-space indent (prettier). **`console-app.js`:** minified one-liners; replace exact substrings only.
- **`console-presentation.css`:** expanded, one property per line.
- **Source-pinned node tests:** `tests/*.test.cjs` with `node:test` and `fs.readFileSync`. Browser journeys: `tests/*-browser.cjs` (Playwright, `BROWSER_BINARY=/opt/pw-browsers/chromium`).
- **The console's ease-out token:** `--ease-out:cubic-bezier(.16,1,.3,1)` (`console.css:2275`).

## Steps

### A. Tests first (Probity)

1. Create `tests/console-brand-motion.test.cjs`:

   ```js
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
   ```

2. `tests/console-app-shell-browser.cjs`: directly after line 393

   ```js
      for(const [key,value] of [['style','dark'],['density','compact'],['motion','reduce']])assert.equal(await attr(key),value);
   ```

   insert

   ```js
      assert.equal(await page.locator('html').getAttribute('data-motion'),'reduced','the rules that read data-motion=reduced follow the setting too');
   ```

3. Run `npm run build`, then:

   ```
   node --test tests/console-brand-motion.test.cjs
   BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-app-shell-browser.cjs
   ```

   The new assertions FAIL.

### B. `console-presentation.js`

4. In `applyStyle`, replace the line `  root.ncMotion = v.motion` with:

   ```js
     root.ncMotion = v.motion
     // The rules and helpers written for :root[data-motion=reduced] (console.css and the section modules) follow the same
     // setting; the attribute is removed again when motion is back on.
     if (v.motion === 'reduce') root.motion = 'reduced'
     else delete root.motion
   ```

### C. `console-app.js`

5. Line 1: replace `import { applyStyle, readStyle, presentationForm, setupRail, enterSection, searchDigits, orderShortcut } from './console-presentation.js';` with
   `import { applyStyle, readStyle, presentationForm, setupRail, enterSection, searchDigits, orderShortcut, bloom } from './console-presentation.js';`.
   - Check first that `bloom` is not already imported in `console-app.js` from another module: `grep -n "bloom" console-app.js`.
   - If it is, keep the existing import and skip this step.
6. Line 222: replace the substring `<a class="brand" href="/console"><span class="brand-mark">${icon('leaf')}</span><span dir="ltr">` with `<a class="brand" href="/console">${bloom()}<span dir="ltr">`. Leave the rest of the line, the `.login-plant` decoration included, unchanged.

### D. `console-presentation.css`

7. Directly after the block

   ```css
   .boot .nc-bloom {
     width: 62px;
     height: 62px;
   }
   ```

   (lines 790-793) insert:

   ```css
   /* The first screen after the boot (the shell, or sign-in) fades in over the boot instead of replacing it in one frame.
      Opacity only: a transform on .workspace would become the containing block of its fixed bars. `backwards`, not
      `both`: the 0.3 start holds before the first frame, and once the fade ends nothing of the animation stays applied
      to .workspace for the rest of the session. Reduced motion (the system's or the console's own) stops it with every
      other animation. */
   #root > .workspace,
   #root > .login-page {
     animation: nc-screen-in 0.28s var(--ease-out) backwards;
   }
   @keyframes nc-screen-in {
     from {
       opacity: 0.3;
     }
   }
   ```

   - **Check the parent first.** `shell(state)` returns `<div class="workspace …">` as the first child of `#root` (`console-views.js:37`), and `loginView` writes `<main class="login-page">` into `root` (`console-app.js:222`).
   - **If `root` is not `#root`:** check in `console-app.js` that `root` is `document.getElementById('root')`. If it is another element, use that element's selector instead of `#root` and report the change.

### E. Check

8. Run `npm run build`, then:

   ```
   npm run check
   node --test tests/console-brand-motion.test.cjs
   BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-app-shell-browser.cjs tests/console-leadership-browser.cjs tests/club-centre-browser.cjs
   ```

   They all pass. The reduced-motion helpers in leadership and club now take their reduced paths.

## Boundaries

- Do NOT remove `data-nc-motion` or change the global kill rules.
- Do NOT edit any rule that reads `data-motion=reduced`. They start working as written. If a test now fails because a reduced path runs, report it: that reduced path is now really exercised.
- Do NOT change the boot screen (`console.html`), the sidebar bloom or its timings (037 handles its replay), or the Plus lockup (`console-club-centre.js:47`, its own mark).
- Do NOT add the bloom to the phone top bar.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: the commands of step 8 exit 0.
  - `grep -c "data-motion" console-presentation.js` prints at least 1. It counts lines, and the new comment line contains `data-motion`.
- **Feel check** (console, Arabic, 390 and 1440):
  - Sign out: the sign-in page fades up and its flower blooms beside «NatureCare».
  - Sign in: the shell fades up over the boot in about a quarter second, with no flash of an empty page.
  - Settings → المظهر → «تقليل الحركة» on, then open leadership details and the club: no waits with nothing moving, and no smooth scroll. Turn it off: the motion is back.
  - Reduced motion (OS): sign-in and shell appear at once.
  - Large text: the sign-in flower keeps its size and does not push the wordmark onto two lines at 320 px.
- **Device checks not run here**: the installed console PWA launched from the home-screen icon on iPhone and Android. The boot to shell fade plays once, with no white flash at the safe areas.
- **Done when**: the console's own setting reaches every reduced rule and helper, sign-in shows the flower, and the first screen fades in.
