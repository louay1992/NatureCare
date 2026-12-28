# 039 — The filter sheet leaves by the way it came and blocks nothing

- **Status**: DONE
- **Commit**: —
- **Severity**: MEDIUM
- **Category**: 3. Physicality (exit)
- **Estimated scope**: `console.css`, `console-phone-lists.js`, `console-orders.js`, `console-catalogue.js`, `tests/console-sheets-browser.cjs`.
- **Approved**: by the owner on the preview page of the console review, December 2026.
- **UI only**: yes.

## Problem

The filters rose in 0.3 s and then vanished in one frame, because a closed `<details>` draws nothing.

## Target

| What | Value |
| --- | --- |
| Leaving | `translateY(100%)` in 0.2 s on `--ease-out`; the shade fades with it |
| Meanwhile | neither the sheet nor its shade takes a press |
| Desktop popovers | unchanged: at once, both ways |
| Reduced motion | at once |

## How it is built

- `::details-content` keeps the folded content on the screen for 0.2 s (`content-visibility` with `allow-discrete`), only on the way
  out: opening, the content is there in the same moment for whoever focuses or reads it.
- A sheet that is drawn anew while open gets `data-kept` (`openAgain`), so a chosen filter does not make it rise again.

## Edges

A browser without `::details-content` closes the sheet at once, as before.

## Verification

`node tests/console-sheets-browser.cjs`, and `node tests/console-phone-lists-browser.cjs` for every filter sheet at 390 and 320 px.

## Not in this plan

A filter form whose button redraws the whole list at once may cut its own exit short.
