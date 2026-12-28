# 042 — Folded details open with their height

- **Status**: DONE
- **Commit**: —
- **Severity**: LOW
- **Category**: 1. Orientation
- **Estimated scope**: `console.css`, `console-shell.js` (`watchFolds`), and the rules it replaces in `console-tsa.css` and `console-express.css`; `tests/console-motion-browser.cjs`.
- **Approved**: by the owner on the preview page of the console review, December 2026.
- **UI only**: yes.

## Problem

Folded details opened in one frame: the table of figures on the home page went from 45 to 840 px. Four sections had their own fade for it.

## Target

| What | Value |
| --- | --- |
| Open and close | `block-size` and `opacity`, 0.2 s on `--ease-out`, by `::details-content` and `interpolate-size` |
| From the keyboard, with reduced motion, or in a browser without the feature | at once |

## How it is built

One rule for every `<details>` that is a fold. What floats over the page (`.popover`, `.info-tip`, the club's menus) is left out.
This is the one place where a height moves: the content below has to make room, the press is rare, and the browser does it in one
pass without a script.

## Edges

Opened, the content no longer clips, so a menu inside it can float out.

## Verification

`node tests/console-motion-browser.cjs` (folded details).

## Not in this plan

Rows of a table that open in place are no `<details>` and stay instant.
