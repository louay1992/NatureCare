# 041 — One message in one place, and «تراجع» stays seven seconds

- **Status**: DONE
- **Commit**: —
- **Severity**: MEDIUM
- **Category**: 3. Physicality + 7. Tokens
- **Estimated scope**: `console-feedback.js`, `console-feedback.css`, `tests/console-motion-browser.cjs`.
- **Approved**: by the owner on the preview page of the console review, December 2026.
- **UI only**: yes.

## Problem

A message came in 0.28 s and left another way, and one with «تراجع» was gone before it could be read and pressed.

## Target

| What | Value |
| --- | --- |
| In | 0.24 s from the edge of its place |
| A plain message, out | 0.2 s |
| A message with an action, out | 0.24 s by the same edge |
| A message with an action stays | 7 s; the time stands still under the pointer or the focus |
| Reduced motion | at once |

## How it is built

`data-asks` marks a message with an action. Every section speaks through `notify`, so there is one place for all of them.

## Edges

An error stays until it is closed, as before.

## Verification

`node tests/console-motion-browser.cjs` («تراجع» comes and goes by the same edge), `node --test tests/console-feedback*.test.cjs`.

## Not in this plan

Which steps can be undone belongs to the work on undo.
