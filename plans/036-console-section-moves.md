# 036 — The console's sections: tabs and sidebar links fade in place, a move in steps from the left, and Back/Forward follow the history

- **Status**: DONE
- **Commit**: —
- **Severity**: MEDIUM
- **Category**: 1. Frequency + 3. Physicality (direction) + 4. Interruptibility + 7. Tokens
- **Estimated scope**: 5 files.
  - `console-presentation.js`: about 30 lines.
  - `console-shell.js`: about 8 lines.
  - `console-app.js`: 8 substrings.
  - `tests/console-app-shell-browser.cjs`: about 12 lines.
  - `tests/console-brand-motion.test.cjs`: about 12 lines.
- **Tests first**: **yes, Probity** (`tests/**`).
- **UI only**: yes.

## Run order

- **After 035** (the console chain 035 → 036 → 037). 035 edits line 1 of `console-app.js` (adds `bloom` to the import) and creates `tests/console-brand-motion.test.cjs`. Re-find anchors by quoted text.

## Problem

All verified at `d6d0f8e6`.

**1. Every section change gets the same directional move, peers included, and it is half thrown away.**

```js
// console-presentation.js:212-228 — current
export function enterSection(back) {
  const target = document.getElementById('page')
  if (
    !target ||
    document.documentElement.dataset.ncMotion === 'reduce' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return
  if (typeof target.animate !== 'function') return
  for (const a of target.getAnimations()) if (a.id === 'nc-route') a.cancel()
  // A transform on #page would also move fixed toolbars. Animate only the title's position.
  const timing = { id: 'nc-route', duration: back ? 220 : 280, easing: 'cubic-bezier(.2,.8,.2,1)' }
  target.animate([{ opacity: 0.57 }, { opacity: 1 }], timing)
  target
    .querySelector('h1')
    ?.animate([{ transform: 'translateX(' + (back ? 12 : -12) + 'px)' }, { transform: 'none' }], timing)
}
```

- **Tabs and sidebar links get a push.** The bottom-bar tabs and the sidebar links are peers, used more than a hundred times a day, yet each one gets the forward title slide:

  ```js
  // console-app.js:2616 — current (excerpt)
  const link=e.target.closest('.nav-item,a.tab-item');if(link){if(!link.hash)return;e.preventDefault();navigate(link.hash.slice(1));return;}
  ```

- **The page flashes dim.** It starts at 0.57, a dim flash rather than a fade.
- **Back runs on literals.** It is 220 ms and the curve is `cubic-bezier(.2,.8,.2,1)`, not the console's `--ease-out`.
- **The title slide is cut short.** Each loader calls `render()`, which rewrites `#page.innerHTML` (`console-app.js:315`). The `h1` that was sliding is replaced by a new one already in place:

  ```js
  // console-app.js:315 — current (excerpt)
  if(state.isOwner&&state.route==='telecom')mountTelecom(page);else page.innerHTML=renderPage(state);}catch(e){
  ```

**2. Every history step counts as Back.** `enterSection(opts.fromHistory)` appears twice in `navigate` (`console-app.js:497` and `:500`):

```js
// console-app.js:497 — current (excerpt)
if(prev!==route)enterSection(opts.fromHistory);$('main')?.focus({preventScroll:true});
// console-app.js:500 — current (excerpt)
if(prev!==route)enterSection(opts.fromHistory);if(route==='settings')
```

- **History callers all pass `fromHistory`.**
  - `popstate` (`console-app.js:3143`, `:3144`) and `hashchange` (`:3124`) pass `fromHistory:true`.
  - So the browser's Forward plays the Back motion.
  - So does a typed or linked hash.
- **A typed or linked hash during a rewind plays the push.** While a record's own close button rewinds the history (`nav.rewind`), a hash navigation waits for the rewind to land, then calls `navigate(route)` with no options, which plays the `forward` step. There are two such paths, and both must keep calling `navigate` **without** `fromHistory`, because the rewind carried the address back and `nav.commit` has to push the new entry (`console-shell.js:67`, «A hash typed or linked while a rewind is landing waits for it, or the rewind would carry the page back»):

  ```js
  // console-app.js:3122 — current (the hashchange handler)
   if(nav.rewinding()){nav.settled(()=>{if(route!==state.route)navigate(route);});return;}
  // console-app.js:96 — current (excerpt: the navigator's resume, for a hash the browser committed before the rewind's popstate)
  const nav=createNavigator({resume:hash=>{const route=routeFromHash(hash);if(route!==state.route)navigate(route);}});
  ```
- **History entries carry no position.** They are `{nc:'route',route}` (`console-shell.js:45-48`), so the direction cannot be told:

```js
// console-shell.js:43-48 — current
   commit(route,{fromHistory=false,replace=false}={}){
    if(fromHistory)return;
    const st={nc:'route',route},url='#'+route;
    run(()=>replace||(history.state?.nc==='route'&&history.state.route===route)?history.replaceState(st,'',url):history.pushState(st,'',url));
   },
   stamp(route){history.replaceState({nc:'route',route},'','#'+route);},
```

## Target

| What | Target | Source |
| --- | --- | --- |
| Tab or sidebar link, typed or linked hash (also while a rewind is landing), a fresh entry | `fade`: `#page` opacity 0.3 → 1 over 180 ms on `--ease-out`; **the title does not move** | animate-expo: tabs never slide; `duration.feedback` |
| A move in (an indicator, a shortcut: `navigate` from code) | `forward`: 280 ms fade, title `translateX(-12px)` → none (from the left in right-to-left) | `duration.enter` |
| Back / Forward in the browser | by the entries' position `at`: an earlier entry is `back` (title from `+12px`), a later one `forward` (from `-12px`), 280 ms | — |
| Data arriving mid-move | the new title continues the same move from where it is (WAAPI with a negative delay) | — |
| Curve | `getComputedStyle(html).getPropertyValue('--ease-out')`, fallback `cubic-bezier(.16,1,.3,1)` | plan 025's `easeOut()` idiom |
| Reduced motion | unchanged: nothing (both settings) | — |

## Repo conventions to follow

- **The `--ease-out` read for WAAPI:** `console-catalogue.js` `easeOut()` (plan 025). Read lazily, with a fallback.
- **History:** `createNavigator` in `console-shell.js` owns `pushState`/`replaceState`. Record sheets push `{ncSheet:n}` entries through `nav.push`, without `at`.
- **Code style:** `console-presentation.js` is prettier style (no semicolons). `console-shell.js` and `console-app.js` are minified; replace substrings exactly.

## Steps

### A. Tests first (Probity)

1. `tests/console-app-shell-browser.cjs`: directly after line 153

   ```js
      await page.waitForFunction(()=>!document.querySelector('.workspace').classList.contains('menu-open'));
   ```

   (the only occurrence), insert:

   ```js

      // A tab is a peer: the page fades in place and its title never slides. Back and Forward slide the title the way the
      // history went (plan 036).
      const titleFrom=()=>page.evaluate(()=>{const a=document.querySelector('#page h1')?.getAnimations().find(x=>x.id==='nc-route-title');return a?a.effect.getKeyframes()[0].transform:'none';});
      await bar.locator('.tab-item[data-tab="orders"]').click();
      await page.waitForFunction(()=>location.hash==='#orders');
      assert.ok(await page.evaluate(()=>document.getElementById('page').getAnimations().some(a=>a.id==='nc-route')),'the page fades in');
      assert.equal(await titleFrom(),'none','a tab never slides');
      await page.goBack();await page.waitForFunction(()=>location.hash==='#home');
      assert.equal(await titleFrom(),'translateX(12px)','Back comes from the right');
      await page.goForward();await page.waitForFunction(()=>location.hash==='#orders');
      assert.equal(await titleFrom(),'translateX(-12px)','Forward comes from the left');
      await page.goBack();await page.waitForFunction(()=>location.hash==='#home');
   ```

2. Append to `tests/console-brand-motion.test.cjs`:

   ```js
   test('a section arrives by its move: a fade for a peer, a step for a move in or through the history', () => {
     const presentation = read('console-presentation.js');
     assert.match(presentation, /export function enterSection\(kind = 'fade'\)/);
     assert.match(presentation, /duration: kind === 'fade' \? 180 : 280/);
     assert.doesNotMatch(presentation, /cubic-bezier\(\.2,\.8,\.2,1\)|opacity: 0\.57/);
     const app = read('console-app.js');
     assert.match(app, /navigate\(link\.hash\.slice\(1\),\{\},\{motion:'fade'\}\)/);
     assert.match(app, /const way=nav\.step\(st\);if\(route!==state\.route\)navigate\(route,\{\},\{fromHistory:true,restore:true,motion:way\}\);/);
     // A typed or linked hash that waited for a rewind fades too, and still pushes its entry (no fromHistory).
     assert.match(app, /if\(nav\.rewinding\(\)\)\{nav\.settled\(\(\)=>\{if\(route!==state\.route\)navigate\(route,\{\},\{motion:'fade'\}\);\}\);return;\}/);
     assert.match(app, /createNavigator\(\{resume:hash=>\{const route=routeFromHash\(hash\);if\(route!==state\.route\)navigate\(route,\{\},\{motion:'fade'\}\);\}\}\)/);
     assert.match(read('console-shell.js'), /step\(state\)\{/);
   });
   ```

3. Run `npm run build`, then:

   ```
   node --test tests/console-brand-motion.test.cjs
   BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-app-shell-browser.cjs
   ```

   The new assertions FAIL.

### B. `console-presentation.js`

4. Replace the whole `enterSection` function (quoted in Problem 1) with:

   ```js
   // A section arriving (docs/motion-map.ar.md §6): a fade for a peer (a tab, a sidebar link, a typed address), a step for
   // a move in (an indicator, a shortcut: from the left in right-to-left) or through the history (Back from the right,
   // Forward from the left). Only the page fades and only its title moves: a transform on #page would also move the fixed
   // toolbars. The console's one ease-out, read from the page (console.css --ease-out), with its value as the fallback.
   const routeEase = () =>
     getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim() || 'cubic-bezier(.16,1,.3,1)'
   let arriving = null
   export function enterSection(kind = 'fade') {
     const target = document.getElementById('page')
     arriving = null
     if (
       !target ||
       document.documentElement.dataset.ncMotion === 'reduce' ||
       matchMedia('(prefers-reduced-motion: reduce)').matches
     )
       return
     if (typeof target.animate !== 'function') return
     for (const a of target.getAnimations()) if (a.id === 'nc-route') a.cancel()
     const timing = { id: 'nc-route', duration: kind === 'fade' ? 180 : 280, easing: routeEase() }
     target.animate([{ opacity: 0.3 }, { opacity: 1 }], timing)
     arriving = { x: kind === 'back' ? 12 : kind === 'forward' ? -12 : 0, timing, at: performance.now() }
     continueSection()
   }

   // The page was drawn again while it was arriving (its data landed): the new title continues the same move from where
   // the old one was, so the slide is never cut short.
   export function continueSection() {
     if (!arriving || !arriving.x) return
     const elapsed = performance.now() - arriving.at
     if (elapsed >= arriving.timing.duration) {
       arriving = null
       return
     }
     const title = document.getElementById('page')?.querySelector('h1')
     if (!title || typeof title.animate !== 'function') return
     title.animate([{ transform: 'translateX(' + arriving.x + 'px)' }, { transform: 'none' }], {
       ...arriving.timing,
       id: 'nc-route-title',
       delay: -elapsed,
     })
   }
   ```

### C. `console-shell.js`

5. Inside `createNavigator`, replace the line

   ```js
    const scrolls=new Map();let pending=null,ignore=0,waiters=null,overtook=null;
   ```

   with

   ```js
    // `at`: the position of the section entry on screen in this tab's history, so a step through it is Back or Forward.
    const scrolls=new Map();let pending=null,ignore=0,waiters=null,overtook=null,at=history.state?.at??0;
   ```

6. Replace the `commit` and `stamp` lines (quoted in Problem 2, lines 43-48) with:

   ```js
      commit(route,{fromHistory=false,replace=false}={}){
       if(fromHistory)return;
       const url='#'+route;
       run(()=>{const same=replace||(history.state?.nc==='route'&&history.state.route===route),base=history.state?.at??at;at=same?base:base+1;const st={nc:'route',route,at};same?history.replaceState(st,'',url):history.pushState(st,'',url);});
      },
      stamp(route){history.replaceState({nc:'route',route,at},'','#'+route);},
      /** Which way a step through the history went: to an earlier section entry is Back, to a later one Forward. */
      step(state){const to=state?.at;if(typeof to!=='number')return 'fade';const way=to<at?'back':to>at?'forward':'fade';at=to;return way;},
   ```

### D. `console-app.js`

7. Line 1 (after 035): in the import from `./console-presentation.js`, replace `enterSection,` with `enterSection, continueSection,`.
8. Line 315 (`render`): replace the substring `else page.innerHTML=renderPage(state);}catch(e){` with `else{page.innerHTML=renderPage(state);continueSection();}}catch(e){`.
9. Lines 497 and 500 hold the two occurrences of `if(prev!==route)enterSection(opts.fromHistory);`. Replace **both** with:

   ```js
   if(prev!==route)enterSection(opts.motion||(opts.fromHistory?'back':'forward'));
   ```

   A move from code (an indicator, `openOrders`, a `data-action="route"` shortcut) is `forward`. Links, tabs and history pass their own `motion` (the next steps).
10. Line 2616: replace `navigate(link.hash.slice(1));return;}` with `navigate(link.hash.slice(1),{},{motion:'fade'});return;}`.
11. Line 3124: replace `if(now!==state.route)navigate(now,{},{fromHistory:true});});` with `if(now!==state.route)navigate(now,{},{fromHistory:true,motion:'fade'});});`.
11a. Line 3122 (the same `hashchange` handler, quoted in Problem 2): replace `nav.settled(()=>{if(route!==state.route)navigate(route);});return;}` with `nav.settled(()=>{if(route!==state.route)navigate(route,{},{motion:'fade'});});return;}`.
11b. Line 96: replace `createNavigator({resume:hash=>{const route=routeFromHash(hash);if(route!==state.route)navigate(route);}})` with `createNavigator({resume:hash=>{const route=routeFromHash(hash);if(route!==state.route)navigate(route,{},{motion:'fade'});}})`.
    - In 11a and 11b, do **not** add `fromHistory:true`. The rewind carried the address back to the record's section, so `nav.commit` must push the typed or linked section as a new entry; with `fromHistory` it would return early and leave the address on the old section. Choice made against the review's literal suggestion (`{fromHistory:true,motion:'fade'}`), for that reason; the motion is the same.
12. Line 3143: replace `if(route!==state.route)navigate(route,{},{fromHistory:true});nav.stamp(state.route);return;}` with `if(route!==state.route)navigate(route,{},{fromHistory:true,motion:'fade'});nav.stamp(state.route);return;}`.
13. Line 3144: replace `  if(route!==state.route)navigate(route,{},{fromHistory:true,restore:true});` with `  const way=nav.step(st);if(route!==state.route)navigate(route,{},{fromHistory:true,restore:true,motion:way});`.

### E. Check

14. Run `npm run build`, then:

    ```
    npm run check
    node --test tests/console-brand-motion.test.cjs
    BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-app-shell-browser.cjs tests/console-leadership-browser.cjs tests/console-offers-browser.cjs
    ```

    They all pass. The offers and leadership suites exercise `render()` repaints and the history.

## Boundaries

- Do NOT change which section loads, the scroll restore (`nav.arrive`/`painted`), the record history (`nav.push`, `rewind`, `popped`) or the `{nc:'route',route}` shape apart from adding `at`.
- Do NOT turn tab switches into `replaceState`. Back through sections is the owner's design (`console-shell.js:34`).
- Do NOT animate `#page`'s transform.
- If a quote does not match, STOP and report.

## Verification

- **Mechanical**: step 14's commands exit 0.
  - `grep -n "cubic-bezier(.2,.8,.2,1)" console-presentation.js` prints nothing.
- **Feel check** (Arabic, 390 and 1440):
  - Phone bar: «الطلبات» ↔ «المؤجلة» ↔ «الرئيسية» ten times quickly. Each page fades in about a fifth of a second, the title never moves, and nothing stacks.
  - Desktop sidebar links: the same.
  - Home → the postponed indicator: the list fades and its title slides in 12 px from the left. With a slow network (`window.slow=1500` in the shell fixture), the title keeps sliding after the data lands.
  - The browser's Back: the title comes from the right. Forward: from the left. A typed `#orders` in the address bar: a fade.
  - Open a record on the phone, press its own close button, and at once type `#orders` in the address bar: once the rewind lands, «الطلبات» fades in with no title slide, and the address and the browser's Back still work (Back returns to the section before).
  - Reduced motion (OS and the console's own): nothing moves.
- **Device checks not run here**: the Android system Back gesture and the iPhone edge swipe in the installed console. Safari's own swipe animation should not be doubled by ours; report it if it is.
- **Done when**: tabs and links fade with no slide, moves in step from the left, Back and Forward follow the history, and the slide survives a data repaint.
