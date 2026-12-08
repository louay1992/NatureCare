# Animation plans

Plans written by the `improve-animations` audits: the shipping, preferences and orders surfaces (2 December 2026,
001–002) and the Plus logo throw in the marketer app (6 December 2026, 003–005, the owner's selection from the audit).
The product-details opportunities (7 December 2026, 006–012) come from the `find-animation-opportunities` sweep of
the redesigned product page; the owner asked for all seven. Each plan is self-contained: hand it to any agent, or run `improve-animations execute <plan>`.

| # | Plan | Severity | Status |
| --- | --- | --- | --- |
| 001 | [Move the FlashFrame highlight off the JS thread](001-flashframe-native-driver.md) | MEDIUM | DONE |
| 002 | [Use the kit's ease-out curve instead of the built-in cubic](002-kit-ease-out.md) | LOW | DONE |
| 003 | [Make the Plus throw leave the finger without a freeze or a jump back](003-plus-throw-release-handoff.md) | HIGH | DONE |
| 004 | [Give the Plus flower two shadows: one under her hand, one on the floor](004-plus-throw-two-shadows.md) | LOW | DONE |
| 005 | [Offer «أو ارميه» in the drag hint only when a throw can happen](005-plus-drag-hint-offers-throw-only-when-possible.md) | LOW | DONE |
| 006 | [Let her drag the full-screen viewer down to close it](006-viewer-drag-down-to-dismiss.md) | MEDIUM | DONE |
| 007 | [Make paging in the viewer follow the finger and slide](007-viewer-finger-tracked-paging.md) | MEDIUM | DONE |
| 008 | [Animate the viewer's zoom: double tap to the tapped point, rubber-band pinch](008-viewer-animated-zoom.md) | MEDIUM | DONE |
| 009 | [Bring «عرض السلة» into the action bar instead of popping it in](009-action-bar-view-cart-entrance.md) | LOW | DONE |
| 010 | [Reveal the profit's reason line and shake the field once when it becomes invalid](010-profit-reason-reveal-and-shake.md) | LOW | DONE |
| 011 | [Nudge the picture deck once on the first visit](011-deck-first-visit-swipe-hint.md) | LOW | DONE |
| 012 | [Roll «ربحك الكلي (تقدير)» like the prices above it](012-profit-total-pump-counter.md) | LOW | DONE |

**Order:** 001 first (it removes JS-thread work right after navigation), then 002. They do not depend on each other.
Both touch `apps/captain/src/ui/motion.tsx`, but different lines; if run in parallel, merge carefully.

**Plus throw order (003–005):** 003 first (it removes the release freeze, the biggest gain), then 004, then 005. All
three edit `apps/marketer/src/live/plus/portal/PlusPortal.tsx`. 003 and 004 both edit the frame callback `step` region
and `haltToss`, and 004's steps match on quoted text so they still apply after 003. Run them one after the other, not
in parallel. 005 is independent of both. None needs a migration or a server change; they reach the preview by OTA.

**Product details order (006–012):** 008 first (it replaces `Zoomable`'s PanResponder with Gesture Handler and owns the
picture's gesture), then 006 and 007, which plug into it (the dismiss drag and the paging read the same pan by axis).
All three edit `apps/marketer/src/live/storefront/Gallery.tsx`: run them one after the other. 009, 010, 011 and 012 are
independent of them and of each other. 006–008 need `react-native-gesture-handler` (installed 7 December 2026) and so a
new app build; 009–012 reach the preview by OTA.
