# 025 — Give the console one ease-out curve, let still cues through reduced motion, and finish the offers' and thresholds' small motions

- **Status**: TODO
- **Commit**: 690ad267
- **Severity**: LOW
- **Category**: 7. Cohesion & tokens + 6. Accessibility + 5. Performance + 8. Missed opportunities
- **Estimated scope**: 8 files, about 95 changed lines. Source: `console.css` (~30), `console-app.js` (~20),
  `console-catalogue.js` (~10), `console-customer-thresholds.js` (~6). Tests (written first): `tests/console-offers-browser.cjs`
  (~25), `tests/console-offer-report-browser.cjs` (3), `tests/console-customer-thresholds-browser.cjs` (~30),
  `tests/console-order-create-browser.cjs` (~12).

## Runs after plans 013–018

This plan runs AFTER plans 013–018. Only **017** edits the same files:

- `console.css`: 017 rewrites a substring of line 10 (`.product-image` zoom) and splits line 4064 (`.opr{…}`) and line 4070
  (`.opr-price s::after{…}`) into two lines each. After 017, every `console.css` line **above 4064 keeps its number** and every
  line **below 4070 moves down by 2**. This plan never touches 017's lines (line 10, `.opr`, `.opr-price s::after`,
  `.offer-preview-list.entering …`).
- `console-app.js`: 017 replaces the single line 949 inside `offerPreview` with a 10-line block. Lines above 949 keep their
  numbers; lines below move down by 9. This plan never touches `offerPreview`.
- `tests/console-offers-browser.cjs`: 017 inserts 2 lines after line 313 and 6 lines after line 330 (inside the desktop
  editor test). Lines up to 313 keep their numbers; lines after 330 move down by 8.

Plans 013–016 and 018 edit the apps and `packages/naturecare-ui` only. Plans 019–024 do not edit any file of this plan
(019–021 and 024 edit app files, 022–023 the kit; 022 states that `console-app.js:707-708`, the offers list replaying on
tab entry, is not touched; neither is it here).

**Every edit below is located by its quoted text.** Line numbers are given as at 690ad267, with the number after plan 017 in
brackets where it differs. If a quoted text is not found exactly, STOP and report.

## Problem

The console (plain CSS and JS at the repo root, built into `dist/` by `npm run build`) has eight small motion faults. Each
was checked against the code at 690ad267.

**CT-2 — five ease-out curves where one exists.** The console already has the kit's curve as a token
(`console.css:2272`, `--ease-out:cubic-bezier(.16,1,.3,1)`, the same as `packages/naturecare-ui/src/motion.ts`
`ease.out = bezier(0.16,1,0.3,1)`), yet four more near-identical ease-outs are declared:

```css
/* console.css:3 — current (excerpt of the :root line) */
--curve:cubic-bezier(.22,1,.36,1)
/* console.css:347 — current (whole line) */
:root{--ease-move:cubic-bezier(.77,0,.175,1);--ease-enter:cubic-bezier(.23,1,.32,1);--rail:76px}
/* console.css:693 — current (excerpt; declared on `.club,.club-overlays`, not :root) */
--club-in:cubic-bezier(.22,1,.36,1);--club-out:cubic-bezier(.22,1,.36,1)
/* console.css:2272 — current (excerpt; the one to keep) */
:root{--ease-out:cubic-bezier(.16,1,.3,1);--ease-pop:cubic-bezier(.34,1.56,.64,1);…
```

(`--club-out`, a fifth copy with the same value, was not in the audit's list; it is the same finding and is included.)
Their use: `var(--curve)` 95 times in `console.css` plus `console-admin-ai.css`, `console-exchanges.css`,
`console-profitability.css`, `console-telecom.css`; `var(--club-in)` 75 times and `var(--club-out)` 6 times; `var(--ease-enter)`
9 times plus 13 in `console-leadership.css`. All those sheets load on `console.html` together with `console.css`.
Four rules hand-type curves too:

```css
/* console.css:617 — current (excerpt) */
animation:ship-band-in .2s cubic-bezier(.23,1,.32,1) both
/* console.css:627-629 — current */
 .ship-body{animation:ship-tab .22s cubic-bezier(.2,.8,.2,1) both}
 .ship-journey li.is-done::before{transform-origin:right;animation:ship-fill .45s cubic-bezier(.2,.8,.2,1) both}
 .ship-journey li.is-current i{animation:ship-pop .32s cubic-bezier(.2,.8,.2,1) both}}
```

and `console-catalogue.js` hand-types them in five WAAPI calls (the option-family rows in the product studio):

```js
// console-catalogue.js:1589 — current (excerpt)
{duration:200,easing:'cubic-bezier(.23,1,.32,1)'}
// console-catalogue.js:1590 — current (excerpt)
{duration:220,easing:'cubic-bezier(.23,1,.32,1)'}
// console-catalogue.js:1681 — current (excerpt)
{duration:150,easing:'cubic-bezier(.16,1,.3,1)',fill:'forwards'}
// console-catalogue.js:1708 — current (excerpt)
{duration:160,easing:'cubic-bezier(.23,1,.32,1)'}
// console-catalogue.js:1720 — current (excerpt)
{duration:180,easing:'cubic-bezier(.23,1,.32,1)'}
```

Five curves that almost match make the console feel slightly different from screen to screen and from the apps.

**A11Y-1 — the global reduced-motion rule cuts the one fade meant to survive it.**

```css
/* console.css:22 — current */
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.product-image:hover>img{transform:none}button:active:not(:disabled),a.button:active{transform:none}}
```

`animation:none!important` on `*` beats every non-important rule, so the deliberate fallback for the offers' view switch
never plays:

```css
/* console.css:4809-4810 [4811-4812] — current */
@media(prefers-reduced-motion:reduce){
 .offer-view[data-swap]{animation-name:ofr-fade;animation-duration:.18s}
```

(`@keyframes ofr-fade{from{opacity:0}}` at `console.css:4621`.) The test already shrugs at it:
`tests/console-offer-report-browser.cjs:462` accepts `['ofr-fade','none']`. Switching القائمة ↔ التكلفة under Reduce
Motion is a hard cut. The rule also removes the press (`button:active… {transform:none}`), so buttons give no physical
answer at all under Reduce Motion. A scan of every `prefers-reduced-motion:reduce` block in `console*.css` found this single
explicit non-`none` fallback. Narrowing the `transition:none!important` part globally was considered and **dropped**:
a colour or opacity change still happens instantly when its transition is off (the cue survives), and letting colour
tweens run under Reduce Motion would make hover transitions run in tests that require nothing to run
(`tests/console-options-browser.cjs:511`, `tests/console-app-shell-browser.cjs:283`, `tests/console-leadership-browser.cjs:428`).
The fix is a contract: the global rule stays the floor, a still cue (no movement) restates itself with `!important` in its own
reduced-motion rule, and the press is no longer removed.

**A11Y-8 — the saved offer card loses its only cue under reduced motion.**

```css
/* console.css:3921-3925 — current */
.offer-row[data-saved]>td{animation:offer-saved 1.8s var(--ease-out) var(--since,0ms) both}
.offer-row[data-saved]>td:first-child{box-shadow:inset -3px 0 0 var(--gold)}
.offer-card[data-saved]{animation:offer-saved-card 1.8s var(--ease-out) var(--since,0ms) both}
@keyframes offer-saved{0%,35%{background:#faf2dc}100%{background:transparent}}
@keyframes offer-saved-card{0%,35%{background:#fbf5e3;border-color:var(--gold)}100%{background:var(--surface);border-color:var(--line)}}
```

Both fades are colour only, but the reduced-motion lists at `console.css:4177` [4179] and `:4180` [4182] set them to
`animation:none!important` (and line 22 kills them anyway). The table row keeps its static gold edge; the phone card keeps
nothing, so after saving on a phone with Reduce Motion nothing says which card changed.

**EO-6 — the picker's check mark appears from nothing.**

```css
/* console.css:3988 — current */
.offer-pick-mark .icon{width:14px;height:14px;transform:scale(0);transition:transform .18s var(--ease-pop)}
/* console.css:3990 — current */
:is(.offer-pick,.offer-gift-pick,.offer-part):has(input:checked) .offer-pick-mark .icon{transform:none}
```

`scale(0)` (nothing in the world appears from nothing), and unchecking runs the overshooting `--ease-pop` backwards.

**EO-17 — the usage meter fills for 600ms after a 120ms wait.**

```css
/* console.css:3862 — current */
.offer-list.entering .offer-meter i{animation:offer-fill .6s var(--ease-out) .12s backwards}
```

Its row arrives in 300ms (`console.css:3917`, opacity, staggered by `--index` × 28ms; cards 320ms × 32ms at `:3918`); the
meter is still crawling 420ms after the row settled, and its fixed .12s ignores the row's stagger.

**PERF-5 — the phone «عرض جديد» button animates layout while the page scrolls.**

```css
/* console.css:4138-4142 [4140-4144] — current (inside @media(max-width:760px)) */
 .orders-bar [data-action=offer-new]{position:fixed;inset-inline-end:16px;inset-block-end:calc(var(--tabbar-h) + var(--safe-b) + 16px);z-index:21;min-height:56px;padding:0 20px;border-radius:18px;font-size:15px;gap:8px;box-shadow:0 12px 24px -10px #183c3299,0 2px 0 #102c24;transition:padding .22s var(--ease-out),transform .12s var(--ease-out)}
 .orders-bar [data-action=offer-new] .icon{width:22px;height:22px}
 .orders-bar [data-action=offer-new] span{display:inline-block;max-width:9em;overflow:hidden;white-space:nowrap;transition:max-width .22s var(--ease-out),opacity .16s}
 .scrolling-down .orders-bar [data-action=offer-new]{padding:0 17px}
 .scrolling-down .orders-bar [data-action=offer-new] span{max-width:0;opacity:0}
```

`scrolling-down` is toggled on `<html>` by `console-shell.js:99` during scroll. `padding` and `max-width` tween for 220ms:
layout on every frame, exactly while the main thread is busy with the scroll.

**Thresholds view and order summary (runners-up, all confirmed).**

- *T-1, the saved ring replays on every repaint.* `console-app.js:881` sets `t.saved=saved.id;` and `:894` sets
  `t.saved=action==='delete'?null:id;`; nothing clears it, so `console-customer-thresholds.js:34`
  (`<li class="cth-row${saved===t.id?' saved':''}" …>`) keeps the class and
  `console.css:5615` [5617] `.cth-row.saved{animation:cth-saved 1.2s var(--curve) 1}` replays whenever the tab repaints
  (switching views, pausing another row). `console.css:5617` [5619] guards only the OS setting, not
  `:root[data-motion=reduced]`. The ring is a colour/shadow fade with no movement; under the contract above it stays under
  both, so no guard is needed once it plays only once.
- *T-2, the threshold save never spins.* `console-app.js:876` swaps in `icon('arrows-clockwise')` + «جارٍ الحفظ…» but adds
  no `is-busy`, and the spin rule is scoped to the offer form:
  `console.css:3949` `#offer-form .button.is-busy>.icon{animation:rank-spin .9s linear infinite}`.
- *T-3, the «عتبات الزبون» view pops in.* `console-catalogue.js:503` returns the thresholds body before the `panel` helper at
  `:505` adds `data-swap`, and `console-customer-thresholds.js:52` writes
  `<div class="offer-view" id="offer-view-panel" data-view="customer">` without it, so القائمة and التكلفة slide in
  (`console.css:4617`) but «عتبات الزبون» cuts in.
- *O-1 and O-2 are in the administrator's order-creation sheet, not the thresholds view* (the audit grouped them there).
  O-1: «احتساب الملخص» (`console-order-create.js:148`, `button('احتساب الملخص','order-quote','','secondary','check')`) shows
  nothing while `quoteOrder` (`console-app.js:1606-1630` [1615-1639]) waits. O-2: picking a basket gift in the summary calls
  `orderInvalidate()` (`console-app.js:2760` [2769]), which empties `#order-quote` (`:1599` [1608]): the button she just
  pressed and the whole summary vanish, the sheet collapses, then everything comes back.

## Target

| What | Target value | Source |
| --- | --- | --- |
| Every ease-out | `--ease-out` = `cubic-bezier(.16,1,.3,1)`; `--curve`, `--ease-enter`, `--club-in`, `--club-out` become `var(--ease-out)` at their own declaration scope | kit `ease.out`; owner: exits also use ease-out (15 Dec 2026) |
| WAAPI curves | `easeOut()` reads `--ease-out` from `<html>`, fallback `'cubic-bezier(.16,1,.3,1)'` | same |
| Reduced motion | global rule unchanged except the press is no longer removed; still cues restate with `!important` | audit §6: gentler, not zero |
| `ofr-fade` under Reduce Motion | `animation:ofr-fade .18s var(--ease-out) var(--since,0ms) backwards!important` | existing values |
| Saved row/card under Reduce Motion | their existing colour fades, `1.8s var(--ease-out) var(--since,0ms) both!important` | existing values |
| Check mark | from `scale(.9)` + `opacity:0`; in: `transform .18s var(--ease-pop)`, `opacity .18s var(--ease-out)`; out: both `.18s var(--ease-out)` | audit §3 (0.9–0.97); `duration.feedback` 180 |
| Usage meter | `offer-fill .28s var(--ease-out) backwards`, delay = its row's or card's stagger: `calc(var(--index,0) * 28ms)` in the table, `calc(var(--index,0) * 32ms)` in a card | `duration.enter` 280; staggers `console.css:3917-3918` |
| «عرض جديد» on scroll | label: `opacity` + `clip-path` over 180ms `var(--ease-out)`; `padding`/`max-width` snap (0s, after 180ms on the way down, at once on the way up) | audit §5; `duration.feedback` 180 |
| Threshold ring | once, timestamped like the offers (`data-saved` + `--since`), `1.2s var(--ease-out)` | `console-catalogue.js:472` |
| Busy saves/quotes | `:is(#offer-form,#cth-form,#order-create) .button.is-busy>.icon{animation:rank-spin .9s linear infinite}` | existing rule |
| «عتبات الزبون» arrival | the same `data-swap` + `--since` as the other two views | `console-catalogue.js:505` |
| Order summary while re-quoting a gift | stays, `opacity:.5` with `transition:opacity .2s var(--ease-out)`, no pointer events, `aria-busy` | `.offer-preview-list` (`console.css:4062-4063`: .5 and .2s); `duration.exit` 200; kit `ease.out` (one curve, CT-2) |

Kept on purpose (decisions in code): the check pop's `--ease-pop` overshoot (now from .9, so it reads as a small settle; the
kit's own celebration check that pops from 0.6 in `OfferPitch.tsx` is untouched), `--ease-move` (ease-in-out for moving on
screen) and `console-ui.js:6` `MOVE`, the 1.8s saved fades and 1.2s ring, the 200ms opacity dims, the .9s linear spin.

## Repo conventions to follow

- Tokens are CSS custom properties; the shell's set is `console.css:2272`. Kit equivalence: `ease.out` ↔ `--ease-out`,
  `ease.pop` ↔ `--ease-pop`, `duration.press` 120 / `feedback` 180 / `enter` 280 / `exit` 200.
- "Mark once, continue on repaint": `console-catalogue.js:472`
  ``const savedMark=(st,o,clock)=>{const s=st.offers?.saved,ago=s&&s.id===o.id?clock-s.at:Infinity;return ago<1800?` data-saved style="--since:-${Math.round(ago)}ms"`:'';};``
  with `o.saved={id:offer.id,at:performance.now()}` at `console-app.js:973`.
- View swap: `console-catalogue.js:505` (`data-swap="${swap.dir}" style="--since:-…ms"` while `since<SWAP_MS`, `SWAP_MS=360`
  at `:540`).
- Busy button: `console-app.js:988-990` (offer save: `submit.classList.add('is-busy')`, arrows icon + «جارٍ الحفظ…»,
  removed in `restore`).
- Dim while updating: `console.css:4062-4063` `.offer-preview-list{…;transition:opacity .2s}` / `.offer-preview-list.is-loading{opacity:.5}`.
  The new `#order-quote` dim copies its .5 and .2s and names the console's one curve (`var(--ease-out)`); the preview
  list's own rule is left as it is (plan 017's area).
- Every reduced-motion rule is mirrored for `:root[data-motion=reduced]` (e.g. `console.css:4180-4182` [4182-4184]); LTR mirrors
  are written `:root[dir=ltr] …` (`console.css:4504` [4506]). RTL: the reading start is the right edge.
- Minified one-line CSS: replace exact substrings only; never reformat a line. Comments are full sentences; keep every
  existing comment.

## Steps

### A. Tests first (Probity guards `tests/**`)

1. `tests/console-offers-browser.cjs` — four insertions (do them bottom-up so the numbers hold):
   - **1d.** In `test('reduced motion: no list, sheet or preview movement'…`, directly after line 656 [664]
     ```js
       assert.equal(await page.locator('#offer-form .offer-chip').first().evaluate(e=>getComputedStyle(e).animationName),'none');
     ```
     insert
     ```js
       // The saved mark is colour only, so it stays under reduced motion: the card lights gold and settles, nothing moves.
       await page.locator('#offer-form [name=title]').fill('عرض هادئ');
       await page.locator('#sheet [type=submit]').click();
       await page.waitForFunction(()=>!document.querySelector('#sheet').open);
       assert.equal(await page.locator('#page .offer-card[data-saved]').evaluate(c=>getComputedStyle(c).animationName),'offer-saved-card','the saved card keeps its colour fade');
     ```
   - **1c.** In the phone test (`for(const viewport of …)`), directly after line 510 [518]
     ```js
        assert.ok(box&&box.y+box.height<=viewport.height-64,'the new-offer button floats above the tab bar');
     ```
     insert
     ```js
        // Scrolling down shortens it to its icon with opacity and a clip only; padding and width change in one step.
        const tweened=q=>page.evaluate(sel=>{const s=getComputedStyle(document.querySelector(sel)),p=s.transitionProperty.split(', '),d=s.transitionDuration.split(', ');return p.filter((x,i)=>parseFloat(d[i%d.length])>0);},q);
        for(const on of [true,false]){
         await page.evaluate(v=>document.documentElement.classList.toggle('scrolling-down',v),on);
         for(const q of ['#page .orders-bar [data-action="offer-new"]','#page .orders-bar [data-action="offer-new"] span'])
          assert.ok((await tweened(q)).every(p=>['transform','opacity','clip-path'].includes(p)),q+' tweens only transform, opacity and clip-path');
        }
     ```
   - **1b.** In the desktop editor test, directly after line 309
     ```js
       await form.locator('.offer-pick',{hasText:'ماء الورد الدمشقي'}).click();
     ```
     insert
     ```js
       const waiting=await form.locator('.offer-pick:not(:has(input:checked)) .offer-pick-mark .icon').first().evaluate(i=>{const s=getComputedStyle(i);return [s.opacity,s.transform];});
       assert.deepEqual(waiting,['0','matrix(0.9, 0, 0, 0.9, 0, 0)'],'an unchecked mark waits at 0.9 and transparent, never at scale 0');
     ```
   - **1a.** In `test('desktop: loading skeleton while the list is read, then the table with every column'…`, directly after line 197
     ```js
       await page.locator('#page .offer-table tbody tr').first().waitFor();
     ```
     (the line right after `await page.evaluate(()=>window.releaseOffers());`) insert
     ```js
       // One ease-out for the whole console, and the usage meter fills with its row.
       assert.deepEqual(await page.evaluate(()=>{const s=getComputedStyle(document.documentElement);return ['--curve','--ease-enter','--ease-out'].map(k=>s.getPropertyValue(k).trim());}),['cubic-bezier(.16,1,.3,1)','cubic-bezier(.16,1,.3,1)','cubic-bezier(.16,1,.3,1)']);
       assert.deepEqual(await page.locator('#page .offer-table .offer-meter i').first().evaluate(i=>{const s=getComputedStyle(i);return [s.animationName,s.animationDuration];}),['offer-fill','0.28s']);
     ```
2. `tests/console-offer-report-browser.cjs`, scenario `'reduced motion: a fade for the view, no movement for numbers and bars'`:
   directly after line 462
   ```js
      assert.equal(a.value,'none');assert.equal(a.bar,'none');assert.ok(['ofr-fade','none'].includes(a.view),a.view);
   ```
   insert
   ```js
      // The swap is opacity only under reduced motion, so its fade gets through the global rule.
      await page.locator('#page [name="offer-view"][value="list"]').check();
      assert.equal(await page.locator('#page .offer-view[data-swap="back"]').evaluate(e=>getComputedStyle(e).animationName),'ofr-fade','the list comes back with a fade, not a cut');
   ```
3. `tests/console-customer-thresholds-browser.cjs`:
   - In the fixture string, replace lines 27-30
     ```js
       if(name==='admin_save_customer_threshold'){
        const p=args.p;if(!p.discount_type&&!p.free_delivery)return failure('THRESHOLD: العتبة تحتاج فائدة');
        const t={id:'t'+(++n),starts_at:'2026-12-17T00:00:00Z',...p};window.thresholds=[...window.thresholds.filter(x=>x.id!==args.p_id),t];return answer(json(t));
       }
     ```
     with (no backticks and no `${` here: this is inside a template string)
     ```js
       if(name==='admin_save_customer_threshold'){
        const save=()=>{const p=args.p;if(!p.discount_type&&!p.free_delivery)return failure('THRESHOLD: العتبة تحتاج فائدة');
         const t={id:'t'+(++n),starts_at:'2026-12-17T00:00:00Z',...p};window.thresholds=[...window.thresholds.filter(x=>x.id!==args.p_id),t];return answer(json(t));};
        // A test can hold the save (window.holdSave) to see the busy button.
        return window.holdSave?window.holdSave.then(save):save();
       }
     ```
   - Directly before line 90 (`test('customer thresholds | on a 320 phone …`), add this test followed by a blank line:
     ```js
     test('customer thresholds | the view slides in like the other two, a save spins, and its row lights once',async()=>{
      const {page,context,errors}=await open({width:1280,height:900});
      try{
       await page.locator('#page .offer-view[data-view="customer"][data-swap="fwd"]').waitFor({state:'attached',timeout:2000});
       await page.locator('#page .offer-view[data-view="customer"] .offer-empty').waitFor();
       await page.evaluate(()=>{window.holdSave=new Promise(r=>{window.releaseSave=r;});});
       await page.locator('#page [data-action="cth-new"]').first().click();
       const form=page.locator('#cth-form');await form.waitFor();
       await form.locator('[name=title]').fill('خصم الزبائن');
       await form.locator('[name=min_total]').fill('200');
       await form.locator('[name=discount_value]').fill('10');
       const submit=form.locator('[type=submit]');
       await submit.click();
       assert.equal(await submit.evaluate(b=>b.classList.contains('is-busy')),true,'the save button is busy');
       assert.equal(await submit.locator('.icon').evaluate(i=>getComputedStyle(i).animationName),'rank-spin','its arrows turn');
       await page.evaluate(()=>window.releaseSave());
       const row=page.locator('#page .cth-row').first();await row.waitFor();
       assert.equal(await row.getAttribute('data-saved'),'','the saved row is marked');
       assert.equal(await row.evaluate(r=>getComputedStyle(r).animationName),'cth-saved');
       await page.waitForTimeout(1300);
       await page.locator('#page input[name="offer-view"][value="list"]').check();
       await page.locator('#page input[name="offer-view"][value="customer"]').check();
       await page.locator('#page .cth-row').first().waitFor();
       assert.equal(await page.locator('#page .cth-row[data-saved]').count(),0,'a later repaint does not light the row again');
       assert.deepEqual(errors,[]);
      }finally{await context.close();}
     });
     ```
4. `tests/console-order-create-browser.cjs`:
   - In the fixture string, replace line 38
     ```js
       if(name==='commerce_admin_quote_direct_order')return answer(quote(args,'direct'));
     ```
     with
     ```js
       if(name==='commerce_admin_quote_direct_order'){const go=()=>answer(quote(args,'direct'));return window.holdQuote?window.holdQuote.then(go):go();}
     ```
   - Replace lines 158-159
     ```js
       await sheet.locator('.quote-gift',{hasText:'مرطّب الشفاه'}).click();
       await sheet.locator('.quote-free').waitFor();
     ```
     (the pair right after `const plainTotal=await totalText();`) with
     ```js
       // While the pick is priced again the summary stays where it was, dimmed, and «احتساب الملخص» says it is working.
       await page.evaluate(()=>{window.holdQuote=new Promise(r=>{window.releaseQuote=r;});});
       await sheet.locator('.quote-gift',{hasText:'مرطّب الشفاه'}).click();
       await page.locator('#order-quote.is-loading[aria-busy="true"]').waitFor();
       assert.equal(await sheet.locator('#order-quote .quote-box').count(),1,'the old summary stays in place');
       const quoting=form.locator('[data-action="order-quote"]');
       assert.equal(await quoting.evaluate(b=>b.classList.contains('is-busy')&&b.disabled),true,'the quote button is busy');
       assert.match(await quoting.innerText(),/جارٍ الاحتساب/);
       await page.evaluate(()=>{window.holdQuote=null;window.releaseQuote();});
       await sheet.locator('.quote-free').waitFor();
       assert.equal(await sheet.locator('#order-quote.is-loading').count(),0,'the summary is bright again');
       assert.match(await quoting.innerText(),/احتساب الملخص/);
     ```
5. Run from the repo root: `npm run build`, then
   `BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-offers-browser.cjs tests/console-customer-thresholds-browser.cjs tests/console-offer-report-browser.cjs tests/console-order-create-browser.cjs`.
   Confirm each new assertion FAILS: 1a (`--curve` is `cubic-bezier(.22,1,.36,1)`), 1b (`['1','matrix(0, 0, 0, 0, 0, 0)']`),
   1c (`padding` is tweened), 1d (`none`), 2 (`none`), 3 (no `data-swap` on the customer view: timeout), 4 (no
   `#order-quote.is-loading`). Change nothing else in the test files.

### B. `console.css` — bottom of the file first, so the numbers above stay true

6. Lines 5615-5617 [5617-5619]: replace
   ```css
   .cth-row.saved{animation:cth-saved 1.2s var(--curve) 1}
   ```
   with
   ```css
   .cth-row[data-saved]{animation:cth-saved 1.2s var(--ease-out) var(--since,0ms) both}
   ```
   and replace
   ```css
   @media (prefers-reduced-motion:reduce){.cth-row.saved{animation:none}}
   ```
   with
   ```css
   /* The ring is colour only, so it stays under reduced motion (the !important lets it through the rule at the top). */
   @media (prefers-reduced-motion:reduce){.cth-row[data-saved]{animation:cth-saved 1.2s var(--ease-out) var(--since,0ms) both!important}}
   ```
   Leave `@keyframes cth-saved{…}` between them unchanged.
7. Lines 4809-4810 [4811-4812]: replace the two-line text
   ```css
   @media(prefers-reduced-motion:reduce){
    .offer-view[data-swap]{animation-name:ofr-fade;animation-duration:.18s}
   ```
   with
   ```css
   @media(prefers-reduced-motion:reduce){
    .offer-view[data-swap]{animation:ofr-fade .18s var(--ease-out) var(--since,0ms) backwards!important}
   ```
   (Anchor on both lines: the second line alone also matches inside the `:root[data-motion=reduced]` copy at 4814 [4816],
   which stays unchanged.)
8. After the line `:root[data-motion=reduced] .quote-gift{transition:none}` (4300 [4302]) insert:
   ```css
   /* The order summary while a gift picked from it is priced again (console-app.js orderInvalidate): it stays in place,
      dimmed like the offer preview, and takes no press until the answer. */
   #order-quote{transition:opacity .2s var(--ease-out)}
   #order-quote.is-loading{opacity:.5;pointer-events:none}
   ```
9. Reduced-motion lists at 4176-4182 [4178-4184]:
   - Replace the substring `.offer-list.entering .offer-card,.offer-row[data-saved]>td,.offer-card[data-saved],.offer-scope.swap`
     with `.offer-list.entering .offer-card,.offer-scope.swap` — **both occurrences** (lines 4177 and 4180; it occurs exactly twice).
   - Replace `.opr-price s::after,#offer-form .button.is-busy>.icon{animation:none!important}` (line 4177, unique) with
     `.opr-price s::after,#offer-form .button.is-busy>.icon,#cth-form .button.is-busy>.icon,#order-create .button.is-busy>.icon{animation:none!important}`.
   - Replace `.opr,#offer-form .button.is-busy>.icon){animation:none!important}` (line 4180, unique) with
     `.opr,#offer-form .button.is-busy>.icon,#cth-form .button.is-busy>.icon,#order-create .button.is-busy>.icon){animation:none!important}`.
   - Inside the media block, directly after line 4178 [4180] (the line starting ` .offer-card,.offer-seg-opt,` and ending
     `{transition:none!important}`), insert this line (one leading space):
     ```css
      .offer-row[data-saved]>td{animation:offer-saved 1.8s var(--ease-out) var(--since,0ms) both!important}.offer-card[data-saved]{animation:offer-saved-card 1.8s var(--ease-out) var(--since,0ms) both!important}
     ```
     The `:root[data-motion=reduced]` copy needs nothing: with the two selectors gone from its list, the base rules at 3921/3923
     play.
10. Lines 4138-4142 [4140-4144] (the «عرض جديد» button, inside `@media(max-width:760px)`, one leading space each):
    - In the first line (the one starting ` .orders-bar [data-action=offer-new]{position:fixed;`) replace
      `transition:padding .22s var(--ease-out),transform .12s var(--ease-out)}` with
      `transition:transform .12s var(--ease-out)}`. This substring occurs **twice** in the file: the other copy is the
      orders' `[data-action=order-new]` line at 2403, which stays unchanged. Edit only the `offer-new` line.
    - Replace the line
      ` .orders-bar [data-action=offer-new] span{display:inline-block;max-width:9em;overflow:hidden;white-space:nowrap;transition:max-width .22s var(--ease-out),opacity .16s}`
      with
      ` .orders-bar [data-action=offer-new] span{display:inline-block;max-width:9em;overflow:hidden;white-space:nowrap;clip-path:inset(0);transition:opacity .18s var(--ease-out),clip-path .18s var(--ease-out)}`
    - Replace ` .scrolling-down .orders-bar [data-action=offer-new]{padding:0 17px}` with
      ` .scrolling-down .orders-bar [data-action=offer-new]{padding:0 17px;transition:padding 0s .18s,transform .12s var(--ease-out)}`
    - Replace ` .scrolling-down .orders-bar [data-action=offer-new] span{max-width:0;opacity:0}` with these two lines:
      ```css
       .scrolling-down .orders-bar [data-action=offer-new] span{max-width:0;opacity:0;clip-path:inset(0 0 0 100%);transition:opacity .18s var(--ease-out),clip-path .18s var(--ease-out),max-width 0s .18s}
       :root[dir=ltr] .scrolling-down .orders-bar [data-action=offer-new] span{clip-path:inset(0 100% 0 0)}
      ```
    The label (left of the icon in RTL) is clipped from its far end toward the icon while it fades; once it is gone the width
    and padding snap in one frame. On the way up the width snaps open first and the label is uncovered from the icon outward.
    Leave `.kb-open …{display:none}` and the `[data-action=order-new]` copy at 2403-2407 untouched.
11. Lines 3988 and 3990: replace
    ```css
    .offer-pick-mark .icon{width:14px;height:14px;transform:scale(0);transition:transform .18s var(--ease-pop)}
    ```
    with
    ```css
    .offer-pick-mark .icon{width:14px;height:14px;opacity:0;transform:scale(.9);transition:transform .18s var(--ease-out),opacity .18s var(--ease-out)}
    ```
    and
    ```css
    :is(.offer-pick,.offer-gift-pick,.offer-part):has(input:checked) .offer-pick-mark .icon{transform:none}
    ```
    with
    ```css
    :is(.offer-pick,.offer-gift-pick,.offer-part):has(input:checked) .offer-pick-mark .icon{opacity:1;transform:none;transition:transform .18s var(--ease-pop),opacity .18s var(--ease-out)}
    ```
    (A transition takes the target state's curve: checking pops, unchecking eases out. Opacity never uses `--ease-pop`, which
    would overshoot past 1.)
12. Line 3949: replace `#offer-form .button.is-busy>.icon{animation:rank-spin .9s linear infinite}` with
    `:is(#offer-form,#cth-form,#order-create) .button.is-busy>.icon{animation:rank-spin .9s linear infinite}`.
13. Line 3862: replace
    `.offer-list.entering .offer-meter i{animation:offer-fill .6s var(--ease-out) .12s backwards}` with
    these two lines:
    ```css
    .offer-list.entering .offer-meter i{animation:offer-fill .28s var(--ease-out) backwards;animation-delay:calc(var(--index,0) * 28ms)}
    .offer-list.entering .offer-card .offer-meter i{animation-delay:calc(var(--index,0) * 32ms)}
    ```
    (`--index` is inherited from the row or card, `console-catalogue.js:475` and `:485`; each meter starts with its own row
    (28ms steps, `console.css:3917`) or card (32ms steps, `:3918`). The first selector stays the same so the reduced-motion
    lists keep matching it; the second only sets a delay, so it needs no reduced-motion entry.)
14. Line 693: replace the substring `--club-in:cubic-bezier(.22,1,.36,1);--club-out:cubic-bezier(.22,1,.36,1)` with
    `--club-in:var(--ease-out);--club-out:var(--ease-out)`. Keep it on `.club,.club-overlays` (do not move it to `:root`).
15. Lines 627-629: in each of the three lines replace `cubic-bezier(.2,.8,.2,1)` with `var(--ease-out)`. Line 617: replace
    `animation:ship-band-in .2s cubic-bezier(.23,1,.32,1) both` with `animation:ship-band-in .2s var(--ease-out) both`.
16. Line 347: replace `--ease-enter:cubic-bezier(.23,1,.32,1)` with `--ease-enter:var(--ease-out)`. Update the comment two
    lines above: replace `--ease-enter the strong ease-out` with `--ease-enter the console's ease-out (an alias of --ease-out)`.
17. Line 22: replace the whole line with these four lines:
    ```css
    /* Reduced motion: by default nothing moves and nothing tweens. A cue with no movement in it (a fade, a colour) may stay:
       its own reduced-motion rule restates the animation with !important, which wins here because any selector is more
       specific than *. A press still shows, at once, since the transitions are off. */
    @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.product-image:hover>img{transform:none}}
    ```
    (Only `button:active:not(:disabled),a.button:active{transform:none}` is removed; the press is `translateY(1px) scale(.985)`
    from line 7.)
18. Line 3: replace the substring `--curve:cubic-bezier(.22,1,.36,1)` with `--curve:var(--ease-out)`. Leave line 2272 as it is.

### C. JavaScript

19. `console-catalogue.js`: directly after line 14
    (`import {availabilityBadge,availabilityMatches,AVAIL_FILTERS,availabilityStudioEntry,inquiriesWorkspace,inquiryGroups,blankInquiries} from './console-availability.js';`)
    insert a blank line and:
    ```js
    // The console's one ease-out curve (console.css :root --ease-out), read from the page so the rows that move here keep the
    // CSS's clock; the literal is the fallback while no style sheet is there. Read lazily: this module also loads in Node tests.
    let easeOutCurve='';
    const easeOut=()=>easeOutCurve||(easeOutCurve=getComputedStyle(document.documentElement).getPropertyValue('--ease-out').trim())||'cubic-bezier(.16,1,.3,1)';
    ```
    Then replace each of these five unique substrings (lines 1589, 1590, 1681, 1708, 1720):
    `{duration:200,easing:'cubic-bezier(.23,1,.32,1)'}` → `{duration:200,easing:easeOut()}`;
    `{duration:220,easing:'cubic-bezier(.23,1,.32,1)'}` → `{duration:220,easing:easeOut()}`;
    `{duration:150,easing:'cubic-bezier(.16,1,.3,1)',fill:'forwards'}` → `{duration:150,easing:easeOut(),fill:'forwards'}`;
    `{duration:160,easing:'cubic-bezier(.23,1,.32,1)'}` → `{duration:160,easing:easeOut()}`;
    `{duration:180,easing:'cubic-bezier(.23,1,.32,1)'}` → `{duration:180,easing:easeOut()}`.
20. `console-catalogue.js:502-503` (inside `offersWorkspace`, right after the `const view=…` line 501): replace
    ```js
     // «عتبات الزبون» (20261217130000): the customer app's own thresholds, a list of their own beside the offers.
     if(view==='customer'){const w=thresholdsWorkspace(st.thresholds||blankThresholds(),write);return {body:w.body,tools:offerViewSwitch(view),action:w.action,bar:''};}
    ```
    with
    ```js
     // The view arriving after the switch (the list, the report or the customer's thresholds); a repaint continues it (--since).
     const swapping=since<SWAP_MS?` data-swap="${swap.dir}" style="--since:-${Math.round(since)}ms"`:'';
     // «عتبات الزبون» (20261217130000): the customer app's own thresholds, a list of their own beside the offers, arriving
     // with the same swap as the other two views.
     if(view==='customer'){const w=thresholdsWorkspace(st.thresholds||blankThresholds(),write,Date.now(),swapping);return {body:w.body,tools:offerViewSwitch(view),action:w.action,bar:''};}
    ```
    and in the `panel` line (505 before this edit, `const panel=html=>…`) replace
    ``${since<SWAP_MS?` data-swap="${swap.dir}" style="--since:-${Math.round(since)}ms"`:''}>${html}</div>`;`` with
    ``${swapping}>${html}</div>`;``.
21. `console-customer-thresholds.js`:
    - Replace line 31 `function row(t,write,now,saved){` with:
      ```js
      // The row just saved or changed lights once (console.css .cth-row[data-saved]): `saved` is {id,at} on performance.now(),
      // so a repaint within its 1.2s continues the ring (--since) and a later one draws the row plain, as the offers list does.
      const savedMark=(s,id,clock)=>{const ago=s&&s.id===id?clock-s.at:Infinity;return ago<1200?` data-saved style="--since:-${Math.round(ago)}ms"`:'';};
      function row(t,write,now,saved){
      ```
    - Line 34: replace `<li class="cth-row${saved===t.id?' saved':''}" data-threshold="${E(t.id)}">` with
      `<li class="cth-row" data-threshold="${E(t.id)}"${saved}>`.
    - Replace `export function thresholdsWorkspace(st,write,now=Date.now()){` with
      `export function thresholdsWorkspace(st,write,now=Date.now(),swap=''){`.
    - Replace `${st.list.map(t=>row(t,write,now,st.saved)).join('')}` with
      `${st.list.map(t=>row(t,write,now,savedMark(st.saved,t.id,clock))).join('')}`, and directly after the line
      ` let body;` insert ` const clock=performance.now();`.
    - Replace `<div class="offer-view" id="offer-view-panel" data-view="customer">${body}</div>` with
      `<div class="offer-view" id="offer-view-panel" data-view="customer"${swap}>${body}</div>`.
22. `console-app.js` (thresholds, lines 876-894, unchanged by 017):
    - Line 876: replace `submit.disabled=true;submit.innerHTML=icon('arrows-clockwise')+'<span>جارٍ الحفظ…</span>';fields.disabled=true;`
      with `submit.disabled=true;submit.classList.add('is-busy');submit.innerHTML=icon('arrows-clockwise')+'<span>جارٍ الحفظ…</span>';fields.disabled=true;`.
      (Search for it together with `fields.disabled=true;`: the offer save at 988 ends with `fields.inert=true;`.)
    - Line 877: replace `submit.disabled=false;submit.innerHTML=original;fields.disabled=false;};` with
      `submit.disabled=false;submit.classList.remove('is-busy');submit.innerHTML=original;fields.disabled=false;};`.
    - Line 881: replace `const t=state.catalogue.thresholds;t.saved=saved.id;` with
      `const t=state.catalogue.thresholds;t.saved={id:saved.id,at:performance.now()};`.
    - Line 894: replace `t.saved=action==='delete'?null:id;` with `t.saved=action==='delete'?null:{id,at:performance.now()};`.
23. `console-app.js` (order creation, 1595-1630 [1604-1639]):
    - Replace
      ```js
      // Any change after a quote makes it stale. A new request id keeps a changed order from reusing an old one.
      function orderInvalidate(){
        if(!orderDraft?.quote)return;
        orderDraft={...orderDraft,quote:null,quoted:'',request:crypto.randomUUID()};
        const box=$('order-quote');if(box)box.innerHTML='';
      ```
      with
      ```js
      // Any change after a quote makes it stale. A new request id keeps a changed order from reusing an old one.
      // A gift picked from the summary keeps the summary in place, dimmed, until the new price arrives (orderQuoteSettle), so
      // what she is pressing does not vanish under her finger; any other change empties it as before.
      function orderInvalidate({keep=false}={}){
        if(!orderDraft?.quote)return;
        orderDraft={...orderDraft,quote:null,quoted:'',request:crypto.randomUUID()};
        const box=$('order-quote');if(box){if(keep){box.classList.add('is-loading');box.setAttribute('aria-busy','true');}else box.innerHTML='';}
      ```
      and directly after that function's closing `}` (the line after
      `  const submit=orderForm()?.querySelector('[type="submit"]');if(submit)submit.disabled=true;`) insert:
      ```js
      function orderQuoteSettle(){const box=$('order-quote');if(!box?.classList.contains('is-loading'))return;box.classList.remove('is-loading');box.removeAttribute('aria-busy');if(!orderDraft?.quote)box.innerHTML='';}
      ```
    - In `quoteOrder` replace the two-line text (unique as a pair; `submitOrder` has the same first line)
      ```js
        if(payload.error){if(payload.field==='phone'){syncOrderPhone(orderForm(),{force:true});orderForm()?.elements.phone.focus();}orderError(payload.error);return;}
        const snapshot=generation,modalSnapshot=modalGeneration;busy=true;orderError('');
      ```
      with
      ```js
        if(payload.error){if(payload.field==='phone'){syncOrderPhone(orderForm(),{force:true});orderForm()?.elements.phone.focus();}orderQuoteSettle();orderError(payload.error);return;}
        const snapshot=generation,modalSnapshot=modalGeneration;busy=true;orderError('');
        // «احتساب الملخص» says it is working, as the offer save does: its arrows turn (console.css) and it takes no second press.
        const trigger=orderForm()?.querySelector('[data-action="order-quote"]'),label=trigger?.innerHTML;
        if(trigger){trigger.disabled=true;trigger.classList.add('is-busy');trigger.innerHTML=icon('arrows-clockwise')+'<span>جارٍ الاحتساب…</span>';}
      ```
    - Replace the two-line text
      ```js
        }catch(e){if(snapshot===generation&&modalSnapshot===modalGeneration)orderError(e.message||'تعذر احتساب الملخص.');}
        finally{busy=false;}
      ```
      with
      ```js
        }catch(e){if(snapshot===generation&&modalSnapshot===modalGeneration)orderError(e.message||'تعذر احتساب الملخص.');}
        finally{
          busy=false;orderQuoteSettle();
          if(trigger?.isConnected){trigger.disabled=false;trigger.classList.remove('is-busy');trigger.innerHTML=label;}
        }
      ```
    - Line 2760 [2769]: replace `  orderInvalidate();orderDraft={...orderDraft,gift:v};dirty=true;await quoteOrder();` with
      `  orderInvalidate({keep:true});orderDraft={...orderDraft,gift:v};dirty=true;await quoteOrder();`.
      The other callers (`orderInvalidate();` at 3048, 3049, 3066) stay as they are.
24. `npm run build` and the test command of step 5: every test passes, the new assertions included.

## Boundaries

- Do NOT touch plan 017's edits: `console.css:10` (`.product-image`), the `.opr` / `.opr-price s::after` /
  `.offer-preview-list.entering` lines, `offerPreview` in `console-app.js`, or 017's insertions in `tests/console-offers-browser.cjs`.
- Do NOT change `--ease-out`, `--ease-pop`, `--ease-move`, `console-ui.js` `MOVE`, any keyframe, or any duration not named
  in a step (the 1.8s saved fades, the 1.2s ring, `.offer-row-in`/`.offer-card-in` and their staggers stay).
- Do NOT narrow `transition:none!important` in the global rule (see Problem, A11Y-1), and do NOT add colour/opacity transitions
  under reduced motion beyond the three restatements (ofr-fade, the saved row/card, the threshold ring).
- Do NOT touch the orders' `[data-action=order-new]` button (`console.css:2403-2407`, the same layout tween; a follow-up),
  `console-leadership.css:111` (`cubic-bezier(.2,.8,.2,1)`), or `notification-center.js:131` (its closing curve
  `cubic-bezier(.4, 0, .8, .55)` is an ease-in exit: report it as a separate finding, do not fix it here).
- Do NOT edit `.quote-gift`'s own reduced-motion rules, `console-app.js:707-708`, the apps, or `packages/naturecare-ui`.
- Do NOT change markup beyond the steps, class names used by tests, or accessibility attributes other than the added
  `aria-busy` on `#order-quote`. No new dependencies, no new files.
- If any quoted "current" text does not match (drift since 690ad267 plus plan 017), STOP and report instead of improvising.

## Verification

- **Mechanical** (repo root):
  - `npm run check` exits 0; `npm run build` exits 0.
  - `BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-offers-browser.cjs tests/console-customer-thresholds-browser.cjs tests/console-offer-report-browser.cjs tests/console-order-create-browser.cjs`
    exits 0.
  - The token and reduced-rule consumers still pass:
    `BROWSER_BINARY=/opt/pw-browsers/chromium node --test --test-concurrency=1 tests/console-free-offers-browser.cjs tests/console-deal-offers-browser.cjs tests/console-options-browser.cjs tests/console-catalogue-browser.cjs tests/console-shipping-browser.cjs tests/console-leadership-browser.cjs tests/console-app-shell-browser.cjs tests/goals-admin-browser.cjs tests/club-centre-browser.cjs tests/console-order-gifts-browser.cjs`
    exits 0.
  - `node --test tests/console-supervisor-pricing.test.cjs` exits 0 (it imports `console-catalogue.js` in Node; `easeOut`
    must not run at import).
  - `grep -c "cubic-bezier(" console-catalogue.js` prints `1` (only the fallback inside `easeOut`).
  - `grep -o "cubic-bezier([^)]*)" console.css | sort | uniq -c` lists only `cubic-bezier(.16,1,.3,1)` (2: the token and the
    pager fallback at ~4867), `cubic-bezier(.34,1.56,.64,1)` (1) and `cubic-bezier(.77,0,.175,1)` (1).
  - `grep -c "button:active:not(:disabled),a.button:active{transform:none}" console.css` prints `0` (grep exits 1; expected).
- **Feel check** (console with products and offers, Arabic, at 320, 375 and 1280 wide):
  - Offers tab, phone 375: scroll the cards down slowly, then up. Going down, «عرض جديد» loses its label from the left edge
    toward the plus icon while it fades, then the green pill shortens in one step; going up, the pill widens in one step and
    the label is uncovered from the icon outward. In DevTools Performance, a scroll shows no Layout entries from the button
    during the 180ms.
  - Rapid: flick the list up and down five times in two seconds: the button never shows half a word spilling out of a
    half-width pill, and never stutters the scroll.
  - Offer editor: tick and untick a product six times quickly. The check grows from 0.9 with a barely visible settle and fades
    in; unticking fades it out with no bounce; rapid taps retarget mid-way, never restarting from nothing.
  - Open the offers tab fresh (desktop 1280): each usage meter fills from the right edge (the reading start) in about a quarter
    second as its row appears, later rows a little later; nothing is still moving half a second after the list settles.
  - Save an offer: its row or card lights gold and settles over 1.8s, as before.
  - «عتبات الزبون»: switching to it slides in from the left like التكلفة (14px, 280ms); save a threshold: the save button's
    arrows turn while it waits, then the new row rings once. Pause another row, switch views and back: no ring replays except
    on the row just changed.
  - New order (الطلبات ← طلب جديد) with a basket over the gift tier: «احتساب الملخص» turns its arrows and reads «جارٍ الاحتساب…»
    while it waits. Tap a gift: the summary stays put and dims to half; a second tap on another gift during the wait does
    nothing; the new summary replaces it in place, at full strength, and the focus lands on the picked gift.
  - Slow motion: DevTools Animations panel at 10%: the check's pop starts at 0.9, not 0; the meter takes 280ms; the
    thresholds view uses `ofr-swap-fwd`; the ring uses the `--ease-out` curve.
  - Reduced motion (DevTools Rendering → `prefers-reduced-motion: reduce`): switching القائمة / التكلفة / عتبات الزبون fades
    over 180ms with no slide; a saved card (phone) and row still light gold and settle; the threshold ring still plays once;
    buttons still dip on press, at once; the busy arrows stand still but the label still says «جارٍ…»; the FAB and the check
    change at once; the order summary still dims. Then turn the OS setting off and set `data-motion="reduced"` on `<html>`:
    the same results (the view switch fades through the existing mirror rule at `console.css:4814` [4816]).
  - RTL: the label clips toward the icon on its right, the meter fills from the right, the swap directions are unchanged.
    With `dir="ltr"` on `<html>` the label clips from the right instead.
  - Report honestly that a real iPhone or Android was not used if none was at hand (emulation only).
- **Done when**: every console ease-out reads `cubic-bezier(.16,1,.3,1)`, the JS moves read it from the token, the reduced-motion
  fade and saved cues play while movement stays off and the press still shows, the check never scales from 0, the meter
  fills in 280ms with its row, the FAB tweens only opacity/clip-path/transform, the threshold view swaps in, its ring plays
  once and its save spins, the order summary stays dimmed while a gift is re-priced, and all the commands above pass.
