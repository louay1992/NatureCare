# 017 — Animate the console's offer preview only on its first paint, and gate the catalogue image zoom to real hover

- **Status**: TODO
- **Commit**: dc48f0a8
- **Severity**: MEDIUM
- **Category**: 1. Purpose & frequency + 6. Accessibility
- **Estimated scope**: 3 files (`console.css`, `console-app.js`, `tests/console-offers-browser.cjs`), about 25 changed lines

## Problem

Two findings in the console (web, plain CSS and JS, built into `dist/` by `npm run build`).

**(a) INT-3: every preview answer re-animates every row and redraws every strike.** In the offer editor
(العروض ← عرض جديد or an opened offer), the live preview «أثر العرض» lists up to 40 products (`PREVIEW_LIMIT`), each
with its regular price struck. Each row slides up and fades in, and each strike line draws itself, through two animations
that are not tied to any "entering" state:

```css
/* console.css:4064 — current */
.opr{display:grid;gap:2px;padding:10px 12px;border:1px solid #eef0e9;border-radius:10px;background:var(--surface);animation:offer-swap .22s var(--ease-out) both}
```

```css
/* console.css:4070 — current */
.opr-price s::after{content:'';position:absolute;inset-inline:-1px;inset-block-start:52%;height:1.5px;background:currentColor;transform-origin:right;animation:offer-strike .28s var(--ease-out) .1s both}
```

(`@keyframes offer-swap{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}` is at `console.css:3961`;
`@keyframes offer-strike{from{transform:scaleX(0)}to{transform:none}}` at `console.css:4071`.)

The editor asks the server for a new preview 350ms after every change (`offerPreview`, `console-app.js:944-966`) and
writes the whole answer back with `innerHTML`:

```js
// console-app.js:944-951 — current
function offerPreview(form,now=false){
 clearTimeout(offerTimer);
 const v=offerValues(form),hint=form.dataset.foreign?'معاينة هذا النوع من العروض غير متاحة هنا بعد.':offerPending(v),problem=!hint&&offerProblem(v,{preview:true});
 const paint=p=>{
  const view=offerPreviewView(p,v),box=form.querySelector('[data-offer-preview]'),out=form.querySelector('[data-offer-impact]');
  if(box&&box.innerHTML!==view.html)box.innerHTML=view.html;
  if(out){out.classList.remove('is-loading');if(out.innerHTML!==view.impact)out.innerHTML=view.impact;}
 };
```

Every list template carries `data-tick="${p.tick||0}"` (`console-catalogue.js:1173`, `:1202`, `:1224`, `:1240`, `:1251`),
and `offerTick` grows on every answer (`console-app.js:961`: `offerLast=result;paint({kind:'loaded',result,tick:++offerTick});`),
so the HTML always differs and the box is always rewritten. Result: each pause while typing a discount, picking a
product, choosing a date or flipping a switch makes all rows jump 4px and all strike lines redraw from nothing. The
editor already dims the old list while it waits (`console-app.js:953-954` adds `is-loading`, and
`.offer-preview-list{...;transition:opacity .2s}` / `.offer-preview-list.is-loading{opacity:.5}` at `console.css:4062-4063`),
which is the right "updating" cue; the row and strike motion on top of it is noise at this frequency
(Purpose & frequency: "Tens of times/day … Remove or drastically reduce"). The strike explains the offer once, when the
list first appears; after that it should just be there.

**(b) A11Y-2: the catalogue image zoom is an ungated hover that sticks on touch.** In `console.css:10` (one long
minified line), the product picture grows on hover with no hover-capability gate and no guard for the console's own
reduce-motion attribute:

```css
/* console.css:10 — current (an excerpt of the line; the exact substring to replace) */
.product-image>img{width:100%;height:100%;object-fit:contain;mix-blend-mode:multiply;transition:transform .5s var(--curve)}.product-image:hover>img{transform:scale(1.06)}
```

`.product-image` is the button that opens a product in the catalogue's cards view
(`console-catalogue.js:212` for a family card, `console-catalogue.js:228` for a product card:
`<button type="button" class="product-image" data-action="edit" …>`). On a phone or tablet a tap fires `:hover`, so the
picture zooms on the tap and stays zoomed after the sheet closes until another element is tapped. The OS setting is
already covered by the global rule at `console.css:22`
(`@media(prefers-reduced-motion:reduce){….product-image:hover>img{transform:none}…}`), but the console's own
`:root[data-motion=reduced]` attribute, which every other motion block in this file mirrors, is not.

## Target

**(a)** The preview's rows and strikes move only on the list's first paint: when the editor opens and its first answer
arrives, or when the list comes back after a hint, an error or the waiting skeleton. Values unchanged:

| When | What moves | Values (all existing) |
| --- | --- | --- |
| First paint of the list | Each row fades in and rises 4px | `offer-swap`, 220ms, `var(--ease-out)` = `cubic-bezier(.16,1,.3,1)`, `both` |
| First paint of the list | Each strike line draws from the right edge (the reading start in Arabic) | `offer-strike` (scaleX 0→1, `transform-origin:right`), 280ms after a 100ms delay, `var(--ease-out)`, `both` |
| Every later answer | Rows and strikes are replaced in place, already drawn; the list fades back from its 0.5 dim to 1 | the existing `.offer-preview-list{transition:opacity .2s}` (CSS default `ease`, the right curve for an opacity change) |

```css
/* target — console.css:4064 */
.opr{display:grid;gap:2px;padding:10px 12px;border:1px solid #eef0e9;border-radius:10px;background:var(--surface)}
.offer-preview-list.entering .opr{animation:offer-swap .22s var(--ease-out) both}
```

```css
/* target — console.css:4070 (now 4071) */
.opr-price s::after{content:'';position:absolute;inset-inline:-1px;inset-block-start:52%;height:1.5px;background:currentColor;transform-origin:right}
.offer-preview-list.entering .opr-price s::after{animation:offer-strike .28s var(--ease-out) .1s both}
```

```js
// target — console-app.js:949, replacing the single line `  if(box&&box.innerHTML!==view.html)box.innerHTML=view.html;`
  if(box&&box.innerHTML!==view.html){
   // The rows and their struck prices arrive with a movement only when the list first appears (the editor opened, or the
   // list back after a hint, an error or the wait); a later answer replaces them in place and the list fades back from
   // its dim, so typing never makes forty rows jump.
   const before=box.querySelector('.offer-preview-list'),dimmed=before?.classList.contains('is-loading');
   box.innerHTML=view.html;
   const list=box.querySelector('.offer-preview-list');
   if(list&&!before)list.classList.add('entering');
   else if(list&&dimmed&&!list.classList.contains('is-loading')){list.classList.add('is-loading');void list.offsetWidth;list.classList.remove('is-loading');}
  }
```

- `entering` lives only on the list element that was just created; the next answer writes a fresh list without it, so
  nothing has to clear it (the same "class only on the paint that enters" idea as `.offer-list.entering`).
- Reduced motion (OS `prefers-reduced-motion: reduce`, or `:root[data-motion=reduced]`): no row or strike movement and no
  fade-back (the existing reduced-motion rules at `console.css:4176-4182` already set `animation:none!important` on `.opr`
  and `.opr-price s::after`, and `transition:none!important` on `.offer-preview-list`; they keep matching the same
  elements, so they stay as they are). The 0.5 dim while waiting stays as a still opacity cue.

**(b)** The zoom only on devices that really hover with a fine pointer, and never under the console's own
reduce-motion attribute:

```css
/* target — the same substring of console.css:10, replaced in place */
.product-image>img{width:100%;height:100%;object-fit:contain;mix-blend-mode:multiply;transition:transform .5s var(--curve)}@media(hover:hover) and (pointer:fine){.product-image:hover>img{transform:scale(1.06)}}:root[data-motion=reduced] .product-image:hover>img{transform:none}
```

The `.5s var(--curve)` transition and the 1.06 scale are unchanged (retuning them is out of scope).

## Repo conventions to follow

- Console motion tokens are CSS custom properties: `--ease-out:cubic-bezier(.16,1,.3,1)` and
  `--ease-pop:cubic-bezier(.34,1.56,.64,1)` (`console.css:2272`), `--curve:cubic-bezier(.22,1,.36,1)` (`console.css:3`).
  They match the kit (`packages/naturecare-ui/src/motion.ts`: `ease.out` `bezier(0.16,1,0.3,1)`, `ease.pop`
  `bezier(0.34,1.56,0.64,1)`). Use no new values.
- The exemplar for "animate the list once, never on a repaint" is the offers list itself:
  `console.css:3917-3918`

  ```css
  .offer-list.entering .offer-row{animation:offer-row-in .3s var(--ease-out) backwards;animation-delay:calc(var(--index,0) * 28ms)}
  .offer-list.entering .offer-card{animation:offer-card-in .32s var(--ease-out) backwards;animation-delay:calc(var(--index,0) * 32ms)}
  ```

  with the class written only on the paint that enters (`console-catalogue.js:524`: `` `<div class="offer-list${o.enter?' entering':''}">` ``)
  and the comment at `console-catalogue.js:24-25`: "`enter` lets the list arrive with a short movement once (opening the
  tab, or the first answer after loading), never on every repaint."
- The exemplar for restarting a CSS transition with a forced reflow is `console-club-centre.js:339`
  (`body.classList.remove("is-entering"); … void body.offsetWidth; body.classList.add("is-entering");`).
- Hover motion in this file is always gated: `@media(hover:hover) and (pointer:fine){…}` (e.g. `console.css:400`,
  `:2601`, `:2629`). Every reduced-motion rule is mirrored for the console's own attribute with
  `:root[data-motion=reduced] …` (e.g. `console.css:679-680`, `:4176-4182`).
- RTL: the strike's `transform-origin:right` (the reading start in Arabic) stays as it is.
- Comments explain the decision in full sentences; keep every existing comment.

## Steps

1. **Red first (Probity guards `tests/**`).** In `tests/console-offers-browser.cjs`, inside the test
   `'desktop editor: new offer with picker chips, quick %, Arabic digits, quick end, live preview, validation, server error, waiting, success'`
   (it starts at line 292), make two insertions. Do the lower one (1b) first so that the line numbers of the upper one
   (1a) stay valid.

   **1b.** Directly after line 330:

   ```js
     await page.waitForFunction(()=>!document.querySelector('.offer-preview-list.is-loading')&&document.querySelectorAll('.opr').length===2);
   ```

   insert:

   ```js
     // A later answer replaces the rows in place: only the list's first paint moves its rows and draws their strikes.
     await form.locator('[name=discount_value]').dispatchEvent('input');
     await page.waitForFunction(()=>!document.querySelector('.offer-preview-list.is-loading'));
     assert.equal(await preview.locator('.offer-preview-list').evaluate(l=>l.classList.contains('entering')),false,'a later answer is not an arrival');
     assert.equal(await preview.locator('.opr').first().evaluate(e=>getComputedStyle(e).animationName),'none','a repaint does not slide the rows again');
     assert.equal(await preview.locator('.opr s').first().evaluate(e=>getComputedStyle(e,'::after').animationName),'none','a repaint does not redraw the strike');
   ```

   Why the `input` event: just before line 330 the test empties the discount (line 322, the hint replaces the list) and
   then types `١٥` and clicks «أسبوع» and «فعّال» within a few milliseconds, so the list found at line 330 can be the
   list's first paint after the hint (which must move) or a later answer, depending on timing. Dispatching `input` on the
   unchanged discount field (value still `15`) runs the editor's input handler (`console-app.js:2909`,
   `offerPreview(offer)`), which dims the existing list synchronously (`is-loading`) and paints a later answer 350ms
   later; the `waitForFunction` waits for that answer. It changes no value, so line 334's checks
   (`discount_value` 15, `active` true) still hold.

   **1a.** Directly after line 313 (inside this test, the line right before `const preview=…` at line 314):

   ```js
     await sheet.locator('.opr').first().waitFor();
   ```

   insert:

   ```js
     // The list's first paint (after the hint, through the waiting skeleton) moves its rows and draws their strikes.
     assert.equal(await sheet.locator('.offer-preview-list').evaluate(l=>l.classList.contains('entering')),true,'the list arrives with its movement');
   ```

   (This list is always a first paint: before «25%» the discount is empty and the preview shows its hint, line 300.)

   (`preview` is the `const preview=sheet.locator('[data-offer-preview]');` declared at line 314 of the same test, and
   `form` the `#offer-form` locator declared at line 297.) Run `npm run build` and then
   `BROWSER_BINARY=/opt/pw-browsers/chromium node --test tests/console-offers-browser.cjs` from the repo root and confirm
   this test FAILS on the 1a assertion (`false !== true`, "the list arrives with its movement"). Do not change any other
   line of the test file.
2. `console.css:4064`: replace the `.opr{…}` line with the two lines of the **Target** (the same declarations without
   `animation:…`, then the new `.offer-preview-list.entering .opr{animation:offer-swap .22s var(--ease-out) both}` line).
3. `console.css:4070` (now 4071 after step 2): replace the `.opr-price s::after{…}` line with the two lines of the
   **Target** (the same declarations without `animation:…`, then
   `.offer-preview-list.entering .opr-price s::after{animation:offer-strike .28s var(--ease-out) .1s both}`). Leave
   `@keyframes offer-strike` (next line) and `@keyframes offer-swap` (`console.css:3961`) unchanged; `offer-swap` is also
   used by other rules (`.offer-scope.swap`, `.offer-more[open]`, `.offer-section[data-kind-panel].swap`, the basket
   ladder's `.obt` at `console.css:4307`, `.offer-perk [data-bk-field].swap`, `.fam-notice`, `.fam-row-error`).
4. `console-app.js:949`: replace the single line
   `  if(box&&box.innerHTML!==view.html)box.innerHTML=view.html;` with the block in **Target**, keeping the one-space
   indentation steps of the surrounding function (two spaces for `if`, three inside). Line 950 (`if(out){…}`) and
   everything else in `offerPreview` stay as they are.
5. `console.css:10`: replace the exact substring
   `.product-image>img{width:100%;height:100%;object-fit:contain;mix-blend-mode:multiply;transition:transform .5s var(--curve)}.product-image:hover>img{transform:scale(1.06)}`
   with the **Target** substring. Use an exact string replacement on that substring only; the rest of the 5,021-character
   line must stay byte for byte. Do not reformat or split the line.
6. Run `npm run build` and the console offers browser test again; the test from step 1 now passes along with all others.

## Boundaries

- Do NOT edit `console-catalogue.js`: the five preview templates, `data-tick` and `PREVIEW_LIMIT` stay as they are.
- Do NOT change `offerTick`, the 350ms wait, `offerLast`, the `is-loading`/`aria-busy` handling at `console-app.js:953-954`,
  or the impact line (`[data-offer-impact]`) code.
- Do NOT change any duration, delay, curve, keyframe, the strike's `transform-origin:right`, the 0.5 dim, or the image
  zoom's `.5s var(--curve)` and `scale(1.06)`.
- Do NOT edit the reduced-motion blocks at `console.css:22` and `console.css:4176-4182`; they already cover `.opr`,
  `.opr-price s::after` and `.offer-preview-list`.
- Do NOT add a stagger, new keyframes or new tokens, and do NOT touch `.offer-list.entering`, `.offer-scope.swap`,
  `.offer-more`, the basket ladder's `.obt` (`console.css:4307`, which also uses `offer-swap`; out of scope here), the
  skeletons or the chips.
- Do NOT change markup, class names used by tests (`.opr`, `.opr-name`, `.offer-preview-list`, `[data-offer-preview]`),
  or accessibility attributes.
- Do NOT add dependencies. Do NOT touch the apps or `packages/naturecare-ui`.
- If any quoted "current" code does not match what you find (drift since `dc48f0a8`), STOP and report instead of
  improvising.

## Verification

- **Mechanical** (from the repo root):
  - `npm run build` exits 0.
  - `BROWSER_BINARY=/opt/pw-browsers/chromium node --test tests/console-offers-browser.cjs` exits 0 — every test passes,
    including the new assertions (step 1) and `'reduced motion: no list, sheet or preview movement'`, which still finds
    `animationName` `none` on `.opr` under `prefers-reduced-motion: reduce`.
  - `BROWSER_BINARY=/opt/pw-browsers/chromium node --test tests/console-free-offers-browser.cjs tests/console-deal-offers-browser.cjs tests/console-catalogue-browser.cjs`
    exits 0 (they draw the same preview list and the catalogue cards).
  - `grep -c '@media(hover:hover) and (pointer:fine){.product-image:hover>img{transform:scale(1.06)}}' console.css` prints
    `1`, and `grep -c '}.product-image:hover>img{transform:scale(1.06)}' console.css` prints `0` (no ungated copy is left;
    grep exits 1 when it counts 0, which is the expected result here).
  - `grep -n 'animation:offer-swap .22s var(--ease-out) both\|animation:offer-strike' console.css` prints exactly three
    lines: `.offer-preview-list.entering .opr{…}`, `.offer-preview-list.entering .opr-price s::after{…}`, and the
    untouched basket-ladder `.obt{…}` line (about line 4309 after the edits). No line starting `.opr{` or
    `.opr-price s::after{` is among them.
- **Feel check**: in a console signed in as an admin with products (the pull request's console deploy preview, or any
  console you can reach), Arabic, desktop width 1280 and phone width 375:
  - Open العروض ← عرض جديد, pick two products and tap «25%». When the preview list first appears, the rows rise and fade
    in once and each strike draws across the regular price starting at its right edge.
  - Now select the discount's text and type `30` over it digit by digit (never leave the field empty), change the end
    date and flip «فعّال»: each time the list dims, then the new figures appear in place with the list fading back to
    full; no row moves and every strike line is already drawn.
  - Rapid changes (with `25` in the discount field, delete and retype its last digit 5 times in two seconds, so the
    field never empties): the list only dims and brightens; it never flickers, jumps or redraws its strikes.
  - Clear the discount (the preview shows its hint), then type it again: the list arrives with its movement once more
    (it is a new arrival).
  - Slow motion: in DevTools, Animations panel at 10%, reopen the editor: the strike starts 100ms after its row and runs
    280ms; on a later answer the panel records no `offer-swap` or `offer-strike` animation, only the 200ms opacity
    transition on `.offer-preview-list`.
  - Reduced motion: in DevTools Rendering, set `prefers-reduced-motion: reduce` (and separately set `data-motion="reduced"`
    on `<html>` in the Elements panel): the list appears with rows and strikes in place, it still dims to 0.5 while waiting
    and snaps back; nothing moves.
  - Catalogue cards: in the catalogue's cards view with a mouse, hovering a product picture zooms it to 1.06 smoothly. With
    DevTools device emulation (touch, e.g. a 390px phone) tap a picture, close the sheet: the picture is not zoomed. With
    `data-motion="reduced"` on `<html>`, hovering with the mouse leaves the picture still.
  - RTL: the strike grows from the right and the cards' layout is unchanged.
  - If a real phone is at hand, repeat the tap check on it; otherwise report that it was checked only in emulation.
- **Done when**: the preview's rows and strikes animate only when the list first appears, later answers update in place
  under the dim with a fade back, the catalogue zoom never happens on touch or under `data-motion=reduced`, and the
  build and the console offers browser test pass.
