# Animation plans

Plans written by the `improve-animations` audit of the shipping, preferences and orders surfaces (2 December 2026).
Each plan is self-contained: hand it to any agent, or run `improve-animations execute <plan>`.

| # | Plan | Severity | Status |
| --- | --- | --- | --- |
| 001 | [Move the FlashFrame highlight off the JS thread](001-flashframe-native-driver.md) | MEDIUM | DONE |
| 002 | [Use the kit's ease-out curve instead of the built-in cubic](002-kit-ease-out.md) | LOW | DONE |

**Order:** 001 first (it removes JS-thread work right after navigation), then 002. They do not depend on each other.
Both touch `apps/captain/src/ui/motion.tsx`, but different lines; if run in parallel, merge carefully.
