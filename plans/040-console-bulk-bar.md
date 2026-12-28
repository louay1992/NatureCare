# 040 — The bar of the ticked products floats, and no row moves

- **Status**: DONE
- **Commit**: —
- **Severity**: HIGH
- **Category**: 4. Purpose (layout shift)
- **Estimated scope**: `console-catalogue.js`, `console-app.js` (`moveBulk`), `console-shell.js` (`byHand`), `console.css`, `console-phone-lists.css`, `tests/console-motion-browser.cjs` (new).
- **Approved**: by the owner on the preview page of the console review, December 2026.
- **UI only**: yes.

## Problem

Ticking the first product put the bar above the table and pushed every row down by about 50 px, so the next press could land on another product.

## Target

| What | Value |
| --- | --- |
| Place | the bottom edge: sticky at the end of the list on the desktop, over the tab bar on the phone |
| In | 0.22 s, `translateY` and `opacity` on `--ease-out` |
| Out | 0.2 s by the same edge; its buttons take no press meanwhile |
| From the keyboard, and with reduced motion | at once |

## How it is built

- The slot stands after the list, so a reader reaches the bar after the rows. `moveBulk` fills it, and ticking again while it leaves
  turns it round from where it is (a transition, not a keyframe).
- At the end of a page the slot keeps its height after the bar has gone, so that the list does not jump under the pointer.

## Edges

The last row and the pager can be scrolled clear of the bar. A menu of the bar opens over the tab bar.

## Verification

`node tests/console-motion-browser.cjs` (rows measured before, during and after, on the desktop and the phone; keyboard; end of the page; reduced motion).

## Not in this plan

The bars of the orders and the price table were already floating.
