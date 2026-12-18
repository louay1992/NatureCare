# 037 — The console's sheets and «المزيد»: rise on the drawer curve, leave instead of vanishing, and stop replaying the logo

- **Status**: DONE
- **Commit**: —
- **Severity**: MEDIUM
- **Category**: 3. Physicality (enter and exit) + 1. Frequency + 7. Tokens
- **Estimated scope**: 4 files.
  - `console.css`: about 14 substrings or lines.
  - `console-app.js`: 1 substring (`closeSheet`).
  - `tests/console-app-shell-browser.cjs`: about 5 lines.
  - `tests/console-brand-motion.test.cjs`: about 14 lines.
- **Tests first**: **yes, Probity** (`tests/**`).
- **UI only**: yes.

## Run order

- **Last in the console chain** (035 → 036 → 037). It edits `console-app.js` (`closeSheet`, line 1679, untouched by 035 and 036) and appends to the two test files.

## Problem

All verified at `d6d0f8e6`. The measurements come from headless Chrome at 390 and 1280 px against the real CSS.

**1. «المزيد» on the phone never slides.**

```css
/* console.css:33 — current */
@media(max-width:760px){.sidebar{display:none;transform:none}.workspace.menu-open .sidebar{display:flex;animation:card-arrive .5s var(--curve) both}}
```

The intended sheet (`console.css:2343-2344`, `transform:translateY(105%)` and a `.32s` transition) cannot transition out of `display:none`. Measured:
- **Opening** runs only `card-arrive` for 0.5 s (a 16 px nudge).
- **Closing** cuts to `display:none` at once.
- **The logo replays every time.** Each opening restarts the sidebar's CSS animations: the about 810 ms logo bloom (`.nc-bloom`, `console-presentation.css:801-806`) and the selected icon's `nc-pick`. Measured: the petal's `currentTime` was 33 ms right after the first open and back at 50 ms after reopening.

**2. The scrim of «المزيد» vanishes on close.** It is `display:block` only while open (`console.css:20`), and it fades in with an animation:

```css
/* console.css:2352 — current */
 .workspace.menu-open .mobile-shade{background:var(--scrim);backdrop-filter:none;z-index:30;animation:scrim-in .24s var(--ease-out)}
```

**3. Sheets and dialogs arrive over 500 ms and leave with a cut.**

```css
/* console.css:13 — current (excerpts) */
dialog[open]{animation:dialog-arrive .5s var(--curve) both}
#sheet[open]{animation:sheet-arrive .5s var(--curve) both}
/* console.css:20 — current (excerpt, inside @media(max-width:760px)) */
#sheet[open]{animation:dialog-arrive .5s var(--curve)}
```

- **The phone sheet does not rise from the edge.** It is docked to the bottom (94 dvh) but only moves up 16 px while fading.
- **The filter sheets move differently.** They rise the full 100% (`sheet-rise .3s`).
- **Only the phone record leaves.** `closeSheet` animates the full-screen phone record and nothing else:

```js
// console-app.js:1679 — current (excerpt)
if(phone()&&sheet.classList.contains('record')&&!calm()){sheet.dataset.motion='leave';await new Promise(r=>setTimeout(r,200));delete sheet.dataset.motion;}sheet.close();}
```

- **On desktop the docked record vanishes.** The panel goes in one frame, then the list reflows.
- **The record's backdrop appears and disappears without a fade** (`#sheet.record::backdrop{background:#10291f40}`, `console.css:2358`).

## Target

| What | Target | Source |
| --- | --- | --- |
| Drawer curve token | `--ease-drawer:cubic-bezier(.32,.72,0,1)` beside `--ease-out` (`console.css:2275`) | kit `curve.drawer` |
| «المزيد» open | stays `display:flex` (hidden by `visibility` and `translateY(105%)`); rises over 320 ms on `--ease-drawer` | `duration.screen`, `ease.drawer` |
| «المزيد» close | slides down over 200 ms on `--ease-out`, `visibility` after 200 ms | `duration.exit` |
| Sidebar logo | blooms once when the shell mounts (hidden on phones), never again on opening | Emil: frequent → no replay |
| Scrim | fades in 240 ms and out 200 ms (`opacity` and `visibility`), no `display` switch | — |
| Desktop side sheet | `sheet-arrive` 320 ms `--ease-out`; leaves 200 ms (`opacity` 0, `translateX(-24px)`) | `duration.screen`, `duration.exit` |
| Dialogs (`#confirm`, `#command`, `#admin-ai`, `#owner-mfa-dialog`: every `<dialog>` in `console.html` but `#sheet`) | arrive: `dialog-arrive` 280 ms `--ease-out`. **Close: unchanged, still a cut.** Their exits are not in this plan (motion map §6 and §8, later): each closes from several places (`confirmAction`/`promptAction`'s `done` at `console-app.js:1472` and `:1476`, `command.close()` at `:204`, `:2743`, `:2897`, `:2900`, the browser's own Escape on `#command`, `console-admin-ai.js:164`, `:169`), and an exit there needs its own plan for chained dialogs (a second `showModal` while the first still leaves) | `duration.enter` |
| Phone bottom sheet (not a record) | `sheet-rise` (100% → 0) 320 ms `--ease-drawer`; leaves by sinking 100% over 200 ms | — |
| Docked record (desktop) | leaves 200 ms (`opacity` 0, `translateX(-16px)`, the reverse of `record-dock`); the list reflows once, after | motion map §6 |
| Record backdrop | fades in with the record (`scrim-in` 280 ms) and out with it (200 ms) | — |
| Reduced motion | nothing moves: `closeSheet` skips the wait (`calm()`), and the global kill rules stop every animation and transition | — |

## Repo conventions to follow

- **`console.css`** is minified, one rule set per line in places. Replace exact substrings only and never reformat a line. New rules go on their own lines with full-sentence comments.
- **Every reduced-motion list** is mirrored for `:root[data-motion=reduced]` where one exists. 035 made that attribute live.
- **Record motion** uses `#sheet[data-motion=…]`, set by `console-app.js` and removed after 200 ms.

## Steps

### A. Tests first (Probity)

1. `tests/console-app-shell-browser.cjs`:
   - Directly before line 144 (`   await bar.locator('[data-action="menu"]').click();`), insert:

     ```js
        // The sidebar's logo bloomed once when the shell mounted (hidden on the phone); opening «المزيد» does not replay it.
        const bloomStart=()=>page.evaluate(()=>document.querySelector('#sidebar .nc-bloom > i')?.getAnimations()[0]?.startTime??null);
        const bloomedAt=await bloomStart();
     ```

   - Directly after line 149 (`   assert.ok(await sidebar.locator('.nav-item[href$="#investments"]').count(),'every section is reachable from «المزيد»');`), insert:

     ```js
        assert.ok(bloomedAt!==null&&await bloomStart()===bloomedAt,'opening «المزيد» does not replay the logo');
     ```

   - Directly after the line `   await page.waitForFunction(()=>!document.querySelector('.workspace').classList.contains('menu-open'));` (line 153, before 036's insertion), insert:

     ```js
        assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('sidebar')).display),'flex','«المزيد» slides away instead of vanishing');
     ```

2. Append to `tests/console-brand-motion.test.cjs`:

   ```js
   test('sheets rise on the drawer curve and leave on the exit token, and «المزيد» slides', () => {
     const css = read('console.css');
     assert.match(css, /--ease-drawer:cubic-bezier\(\.32,\.72,0,1\);/);
     assert.match(css, /dialog\[open\]\{animation:dialog-arrive \.28s var\(--ease-out\) both\}/);
     assert.match(css, /#sheet\[open\]\{animation:sheet-arrive \.32s var\(--ease-out\) both\}/);
     assert.match(css, /#sheet\[open\]\{animation:sheet-rise \.32s var\(--ease-drawer\)\}/);
     assert.doesNotMatch(css, /\.sidebar\{display:none;transform:none\}/);
     assert.match(css, /#sheet\.docked\[open\]\[data-motion=leave-dock\]\{animation:record-undock \.2s var\(--ease-out\) both\}/);
     const app = read('console-app.js');
     assert.match(app, /const leave=calm\(\)\?'':phone\(\)\?\(sheet\.classList\.contains\('record'\)\?'leave':'leave-sheet'\):sheet\.classList\.contains\('docked'\)\?'leave-dock':'leave-side';/);
   });
   ```

3. Run `npm run build`, then:

   ```
   node --test tests/console-brand-motion.test.cjs
   BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-app-shell-browser.cjs
   ```

   The new assertions FAIL.

### B. `console.css` (bottom first, so line numbers above stay true)

4. Line 2446 (inside `@media(prefers-reduced-motion:reduce){`): replace the substring `.tabbar,.tab-icon,.tab-icon::before,.sidebar,` with `.tabbar,.tab-icon,.tab-icon::before,.sidebar,.mobile-shade,`. It is unique.
5. Line 2358: replace ` #sheet.record::backdrop{background:#10291f40}` with ` #sheet.record::backdrop{background:#10291f40;animation:scrim-in .28s var(--ease-out)}`.
6. Line 2352: replace

   ```css
    .workspace.menu-open .mobile-shade{background:var(--scrim);backdrop-filter:none;z-index:30;animation:scrim-in .24s var(--ease-out)}
   ```

   with these two lines:

   ```css
    .mobile-shade{display:block;position:fixed;inset:0;border:0;background:var(--scrim);backdrop-filter:none;z-index:30;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .2s var(--ease-out),visibility 0s .2s}
    .workspace.menu-open .mobile-shade{opacity:1;visibility:visible;pointer-events:auto;transition:opacity .24s var(--ease-out),visibility 0s}
   ```

7. Line 2343: in the rule beginning ` .sidebar{inset-block:auto 0;inset-inline:0;`, replace `transition:transform .32s var(--ease-out),visibility 0s .32s;` with `transition:transform .2s var(--ease-out),visibility 0s .2s;`. This is the close: it leaves on the exit token.
8. Line 2344: replace ` .workspace.menu-open .sidebar{transform:none;visibility:visible;transition:transform .32s var(--ease-out),visibility 0s}` with ` .workspace.menu-open .sidebar{transform:none;visibility:visible;transition:transform .32s var(--ease-drawer),visibility 0s}`.
9. After line 2292 (`@keyframes scrim-in{from{opacity:0}to{opacity:1}}`), insert:

   ```css
   /* Leaving (console-app.js closeSheet): each sheet goes the way it came, on the exit token; the docked record first, then
      the list takes its width back once. The [open] in each selector beats the arrival rules wherever they sit. */
   #sheet[open][data-motion=leave-side]{animation:sheet-leave .2s var(--ease-out) both}
   #sheet[open][data-motion=leave-sheet]{animation:sheet-sink .2s var(--ease-out) both}
   #sheet.docked[open][data-motion=leave-dock]{animation:record-undock .2s var(--ease-out) both}
   #sheet.record[data-motion=leave]::backdrop{animation:scrim-out .2s var(--ease-out) both}
   @keyframes sheet-leave{to{opacity:0;transform:translateX(-24px)}}
   @keyframes sheet-sink{to{transform:translateY(100%)}}
   @keyframes record-undock{to{opacity:0;transform:translateX(-16px)}}
   @keyframes scrim-out{to{opacity:0}}
   ```

10. Line 2275: replace the substring `--ease-pop:cubic-bezier(.34,1.56,.64,1);` (unique) with `--ease-pop:cubic-bezier(.34,1.56,.64,1);--ease-drawer:cubic-bezier(.32,.72,0,1);`.
11. Line 33: replace the whole line (quoted in Problem 1) with:

    ```css
    /* «المزيد» on the phone is a sheet that stays laid out (hidden by visibility and translateY at the phone shell's rules
       below), so it can slide, and the sidebar's logo blooms once when the shell mounts instead of on every opening. */
    @media(max-width:760px){.workspace.menu-open .sidebar{display:flex}}
    ```

12. Line 20 (inside `@media(max-width:760px)`): replace the substring `#sheet[open]{animation:dialog-arrive .5s var(--curve)}` with `#sheet[open]{animation:sheet-rise .32s var(--ease-drawer)}`.
13. Line 13: replace `dialog[open]{animation:dialog-arrive .5s var(--curve) both}` with `dialog[open]{animation:dialog-arrive .28s var(--ease-out) both}`, and `#sheet[open]{animation:sheet-arrive .5s var(--curve) both}` with `#sheet[open]{animation:sheet-arrive .32s var(--ease-out) both}`.

### C. `console-app.js`

14. In `closeSheet` (line 1679), replace the substring quoted in Problem 3 with:

    ```js
    const leave=calm()?'':phone()?(sheet.classList.contains('record')?'leave':'leave-sheet'):sheet.classList.contains('docked')?'leave-dock':'leave-side';if(leave){sheet.dataset.motion=leave;await new Promise(r=>setTimeout(r,200));delete sheet.dataset.motion;}sheet.close();}
    ```

    - **What this covers:** the phone record keeps `leave` (its existing rule), and every other sheet now leaves its own way.
    - **What it leaves alone:** the `close` callers that call `sheet.close()` directly (`console-app.js:494`, `:500`, while navigating) stay instant on purpose, because the section is changing under them.

### D. Check

15. Run `npm run build`, then:

    ```
    npm run check
    node --test tests/console-brand-motion.test.cjs
    BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-app-shell-browser.cjs tests/console-offers-browser.cjs tests/console-order-create-browser.cjs tests/console-catalogue-browser.cjs tests/console-leadership-browser.cjs tests/console-options-browser.cjs
    ```

    They all pass. Those suites open and close sheets: a test that asserted `!sheet.open` synchronously right after a close button would now need its `waitForFunction`. If one fails that way, report it rather than shortening the exit.

### Executed, then narrowed after CI (18 December 2026)

- A modal sheet (`showModal`: the desktop side sheet and the phone bottom sheet) now closes at once. Its 200 ms exit kept the dialog open, so the page behind stayed inert and lost a keystroke typed right after closing (`tests/console-peer-transfers-browser.cjs`, the search after «إغلاق»). The exit stays for the non-modal docked record (`show()`) and the phone record, which had it before; the `leave-side`/`leave-sheet` rules and their keyframes are removed.
- `openSheet` clears a leave state, and `closeSheet` does not close a sheet that was opened again during its 200 ms exit (`modalGeneration`): `tests/console-captain-requests-browser.cjs` reopened a sheet in that window and saw it close under it.

### Executed with one addition

- `::backdrop` is not reached by the global reduced-motion rules (`*`, `::before`, `::after`), so the record's new backdrop fade still ran under reduced motion and `tests/console-app-shell-browser.cjs` («reduced motion opens the record without movement») failed. Added after the `scrim-out` keyframes: `@media(prefers-reduced-motion:reduce){#sheet::backdrop{animation:none!important}}` and the same rule for `html[data-nc-motion='reduce']` and `:root[data-motion=reduced]`.
- `grep -c "\.5s var(--curve)" console.css` still prints 9, all outside this plan (the phone sidebar's base transition on line 20 and `1.5s` pulses); left as they are.

## Boundaries

- Do NOT change the record's phone motion (`record-in`, `record-out`, `record-forward`, `record-back`, `record-swap`), the popovers (`sheet-rise .3s` for filters), `card-arrive` for product cards, or the leadership and ambience push/pop (listed in the motion map, later).
- Do NOT move the console to JS-driven sheet motion. Keep CSS.
- Do NOT stop the j/k record swap fade here (motion map §8, later).
- Do NOT add exits to the dialogs other than `#sheet` (`#confirm`, `#command`, `#admin-ai`, `#owner-mfa-dialog`). Only their arrival changes here; their exits are listed as later in the motion map §8.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: step 15 exits 0.
  - `grep -c "\.5s var(--curve)" console.css` prints `0` (grep exits 1) unless another rule outside this plan still uses it. Report those lines if so, and do not change them.
- **Feel check** (Arabic):
  - **Phone 390:** «المزيد» rises from the bottom in about a third of a second, settling softly. Close it (scrim tap, Escape, a link): it sinks in a fifth of a second and the scrim fades with it. Open it five times: the flower beside «NatureCare» stays still.
  - **Phone 390:** edit a product (a non-record sheet): it rises from the bottom edge. Close: it sinks.
  - **Desktop 1440:** open an order beside the list (`#sheet.docked`): it slides in from the left edge of the panel. Close: it fades and steps 16 px back, then the table takes its width back in one step.
  - **Desktop 1440:** open «دعوة» or the profile sheet: it arrives in a third of a second and leaves in a fifth. Open «تأكيد» dialogs: they arrive in about a quarter second, and still close at once (their exits are later, motion map §8).
  - **Phone record:** the dim backdrop fades in and out with the record.
  - **Reduced motion** (OS, then the console's own setting after 035): everything opens and closes at once.
- **Device checks not run here:** iPhone Safari and the Android installed console with the on-screen keyboard open in a bottom sheet. The sheet's 100% rise must not fight the keyboard's resize (`interactive-widget=resizes-content`).
- **Done when**: «المزيد» and every sheet rise and leave on the kit's clock, the logo no longer replays, and the docked record leaves before the list reflows.
