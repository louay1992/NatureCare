# 043 — The flower opens once when the last task is done

- **Status**: DONE
- **Commit**: —
- **Severity**: LOW
- **Category**: 5. Delight (rare)
- **Estimated scope**: `console-presentation.js` (`tasksLeft`, `queueMark`, `forgetQueues`), `console-presentation.css`, `console-views.js` (`emptyMark`) and the queues that use it; `tests/console-motion-browser.cjs`.
- **Approved**: by the owner on the preview page of the console review, December 2026.
- **UI only**: yes.

## Problem

Finishing the last task looked like any empty list: a grey icon and a line of text.

## Target

| What | Value |
| --- | --- |
| The petals | eight, 0.4 s each, 42 ms apart: open after about 0.7 s |
| Afterwards | the open flower stands in the place of the icon |
| How often | once for each ending; a visit to an empty list shows it standing |
| Reduced motion | the open flower at once |

## How it is built

- `tasksLeft(queue, n)` is told how many tasks a list holds each time it is read. Only a list that had some and now has none has
  ended. `queueMark(queue, symbol)` draws the flower then, and the icon of the list otherwise.
- The queues: the home page's «يحتاج تدخلك», the follow-ups, the decisions, the rounds, the captains' requests, the pickups, the held
  stock and the availability requests.
- An entrance that is redrawn midway goes on from where it was (`--past`).

## Edges

A filter that finds nothing is no ending. Another account forgets the queues (`forgetQueues` at sign-out).

## Verification

`node tests/console-motion-browser.cjs` (three tests of the flower).

## Not in this plan

Lists that have no end, such as the orders or the products, keep their icon.
