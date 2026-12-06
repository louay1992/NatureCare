# Animation plans

Plans written by the `improve-animations` audits: the shipping, preferences and orders surfaces (2 December 2026,
001–002) and the Plus logo throw in the marketer app (6 December 2026, 003–005, the owner's selection from the audit).
Each plan is self-contained: hand it to any agent, or run `improve-animations execute <plan>`.

| # | Plan | Severity | Status |
| --- | --- | --- | --- |
| 001 | [Move the FlashFrame highlight off the JS thread](001-flashframe-native-driver.md) | MEDIUM | DONE |
| 002 | [Use the kit's ease-out curve instead of the built-in cubic](002-kit-ease-out.md) | LOW | DONE |
| 003 | [Make the Plus throw leave the finger without a freeze or a jump back](003-plus-throw-release-handoff.md) | HIGH | TODO |
| 004 | [Give the Plus flower two shadows: one under her hand, one on the floor](004-plus-throw-two-shadows.md) | LOW | TODO |
| 005 | [Offer «أو ارميه» in the drag hint only when a throw can happen](005-plus-drag-hint-offers-throw-only-when-possible.md) | LOW | TODO |

**Order:** 001 first (it removes JS-thread work right after navigation), then 002. They do not depend on each other.
Both touch `apps/captain/src/ui/motion.tsx`, but different lines; if run in parallel, merge carefully.

**Plus throw order (003–005):** 003 first (it removes the release freeze, the biggest gain), then 004, then 005. All
three edit `apps/marketer/src/live/plus/portal/PlusPortal.tsx`. 003 and 004 both edit the frame callback `step` region
and `haltToss`, and 004's steps match on quoted text so they still apply after 003. Run them one after the other, not
in parallel. 005 is independent of both. None needs a migration or a server change; they reach the preview by OTA.
