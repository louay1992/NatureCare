# 038 — The phone sheets follow the finger from their handle

- **Status**: DONE
- **Commit**: —
- **Severity**: HIGH
- **Category**: 2. Interruptibility + 3. Physicality
- **Estimated scope**: `console-sheets.js` (new), `console-shell.js` (`backCloses`), `console.css`, `scripts/build-web.cjs`, `tests/console-sheets-browser.cjs` (new).
- **Approved**: by the owner on the preview page of the console review, December 2026.
- **UI only**: yes.

## Problem

A phone sheet shows a small bar at its head, the sign of something that can be pulled, and pulling it did nothing. It could
only be closed by a button or by the shade.

## Target

| What | Value |
| --- | --- |
| Under the finger | one to one, by `transform`, after 8 px |
| Upwards, or while it may not go | gives way less and less (`resist`) |
| Let go | a spring of 0.35 s (`springStep`), from the place and the speed it had |
| Out or home | where it would come to rest: past 45 % of its height it closes (`leaves`) |
| Opening | `--sheet-in`: the same spring written as `linear()`, 0.36 s; `--ease-drawer` 0.32 s where `linear()` is missing |
| The shade | follows the sheet through `--sheet-shade` |
| Reduced motion | the sheet still follows the finger, because the finger moves it; let go, it stands or closes at once |

## How it is built

- `SHEETS` lists each sheet with its grip and its shade. Only the grip pulls; what is under the head scrolls and never closes.
- A sheet closes by pressing its own way out, so the leave guard, the focus and the history are those of the button. `held(sheet)`
  tells that the press would first ask, or that a save is on its way: the sheet resists, comes home and the question is asked.
- A finger on a moving sheet takes it from where it is; a second finger changes nothing.

## Edges

- Typed text: the guard asks and the sheet stays.
- Back and a screen reader's own gesture close it as before (`backCloses`).
- A full-screen record has no grip and is no part of this.
- A pull that is taken over by the system (`pointercancel`) sends the sheet home.

## Verification

`node tests/console-sheets-browser.cjs` (10 tests: following, resisting, speed, catching, the guard, Back, scrolling, reduced motion).
On a real phone, still to do: the feel of the spring on iPhone and Android, and the pull beside the browser's own edges.

## Not in this plan

The exit of a modal `#sheet` pressed closed stays instant (037): it belongs to the work on opening the next window while one leaves.
