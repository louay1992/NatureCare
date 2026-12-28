# Animation plans

Plans written by the `improve-animations` audits: the shipping, preferences and orders surfaces (2 December 2026,
001–002) and the Plus logo throw in the marketer app (6 December 2026, 003–005, the owner's selection from the audit).
The product-details opportunities (7 December 2026, 006–012) come from the `find-animation-opportunities` sweep of
the redesigned product page; the owner asked for all seven. The offer-presentation plans (18 December 2026, 013–018) come
from the `improve-animations` audit of the offers' motion across the four apps and the `find-animation-opportunities`
sweep that ran beside it (the six highest by leverage, each checked by a separate reviewer against commit dc48f0a8). Each plan is self-contained: hand it to any agent, or run `improve-animations execute <plan>`.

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
| 013 | [Play the store's arrival once per session](013-store-arrival-once-per-session.md) | HIGH | DONE |
| 014 | [Draw the product page's offer strike once and shine its tag once per session](014-product-page-offer-strike-once.md) | MEDIUM | DONE |
| 015 | [Keep the offer nudge still when only its sentence changes](015-nudge-quiet-on-text-change.md) | MEDIUM | DONE |
| 016 | [Give the checkout invoice a shaped wait, a soft dim while re-quoting, and a total that settles](016-checkout-quote-waiting-and-total-settle.md) | MEDIUM | DONE |
| 017 | [Animate the console's offer preview only on its first paint, and gate the image zoom to real hover](017-console-offer-preview-repaint-and-hover.md) | MEDIUM | DONE |
| 018 | [Time the captain's add-to-cart flight on the kit clock, make its pulse interruptible, keep press feedback under reduced motion](018-captain-private-sale-motion.md) | MEDIUM | DONE |
| 019 | [Light the seller's half-price and balance-tier sentences when she reaches them](019-marketer-half-price-and-tier-nudges.md) | MEDIUM | DONE |
| 020 | [Let the captain's free-piece line leave softly, and give his +/- stepper the kit's press and figure tick](020-captain-gift-exit-and-stepper-press.md) | MEDIUM | DONE |
| 021 | [Draw the order-placed check, roll its saving in, and pop the customer's cart count](021-customer-order-placed-and-cart-count.md) | LOW | DONE |
| 022 | [One set of motion tokens for the kit](022-kit-motion-tokens.md) | LOW | DONE |
| 023 | [Consistent presses and gentler reduced motion in the kit and the customer app](023-kit-press-and-reduced-motion.md) | LOW | DONE |
| 024 | [Ease the seller's offer parts and pop a completed bundle](024-marketer-offer-parts-easing.md) | LOW | DONE |
| 025 | [One ease-out for the console, and its offers' and thresholds' small motion fixes](025-console-motion-tokens-and-thresholds.md) | LOW | DONE |
| 026 | [The kit's logo: assemble once per place per session, start in place after a splash, keep its wait visible](026-kit-logo-once-and-visible-wait.md) | HIGH | DONE |
| 027 | [Animate the real logo: assemble the traced flower's 24 pieces](027-kit-logo-from-the-traced-flower.md) | HIGH | DONE |
| 028 | [Screen transitions in the kit: ScreenSwap with exits, no replay on a kind change, one curve, a Back lean](028-kit-screen-swap-with-exits.md) | HIGH | DONE |
| 029 | [Customer navigation: direction from the history, exits, a cross-fade for data, Back to the same place](029-customer-navigation-with-exits.md) | HIGH | DONE |
| 030 | [Customer front door logo once, a slow line that shifts nothing, the cart closing into the checkout, moving sign-in steps](030-customer-brand-and-sheet-moments.md) | MEDIUM | DONE |
| 031 | [Marketer launch carries one logo from the splash; the logo stops replaying on frequent screens](031-marketer-launch-and-logo-replays.md) | HIGH | DONE |
| 032 | [Marketer: Back always comes from the right (tabs, team space, a member's file)](032-marketer-back-mirrors-forward.md) | MEDIUM | DONE |
| 033 | [Captain launch carries the bike from the splash; the logo loops only for real waits](033-captain-launch-and-logo.md) | HIGH | DONE |
| 034 | [Captain screens: tabs never slide, every Back from the right, Back on the kit's clock](034-captain-screen-kinds.md) | MEDIUM | DONE |
| 035 | [Console: its own «تقليل الحركة» reaches every rule, sign-in shows the flower, the first screen fades in](035-console-reduced-motion-and-brand.md) | HIGH | DONE |
| 036 | [Console sections: peers fade, moves step from the left, Back/Forward follow the history](036-console-section-moves.md) | MEDIUM | DONE |
| 037 | [Console sheets and «المزيد»: rise on the drawer curve, leave instead of vanishing, no logo replay](037-console-sheets-and-more-menu.md) | MEDIUM | DONE |
| 038 | [Console: the phone sheets follow the finger from their handle, with a spring and a shade that goes with them](038-console-sheets-under-the-finger.md) | HIGH | DONE |
| 039 | [Console: the filter sheet leaves by the way it came and blocks nothing](039-console-filters-leave-as-they-came.md) | MEDIUM | DONE |
| 040 | [Console: the bar of the ticked products floats, and no row moves](040-console-bulk-bar.md) | HIGH | DONE |
| 041 | [Console: one message in one place, and «تراجع» stays seven seconds](041-console-messages.md) | MEDIUM | DONE |
| 042 | [Console: folded details open with their height](042-console-folds.md) | LOW | DONE |
| 043 | [Console: the flower opens once when the last task is done](043-console-last-task-flower.md) | LOW | DONE |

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

**Offer presentation order (013–018):** 013, 014 and 015 all edit `packages/naturecare-ui/src/OfferPitch.tsx`
(OfferBadge and the motion map at the top of the file): run them one after the other in that order, re-reading line
numbers after each. 016 (customer checkout), 017 (console CSS/JS) and 018 (captain private sale) are independent of
them and of each other. None needs a migration; the customer and captain changes reach the preview by a web deploy or
OTA, the console change by merging to main.

**Remaining offer-motion plans (019–025, the owner asked for all of them, 18 December 2026):** they run after 013–018.
Kit and customer and marketer chain, one after the other: 013, 014, 015, 019, 016, 021, 022, 023, 024 (they share
`OfferPitch.tsx`, `ProductScreen.tsx`, `CheckoutScreen.tsx`, the kit motion tokens and the marketer `Cart.tsx`). Captain
chain: 018 then 020 (`PrivateSale.tsx`). Console chain: 017 then 025 (`console.css`, `console-app.js`). The three chains
touch disjoint files and can run side by side.

**Brand motion: the logo and screen transitions (18 December 2026, 026–037).** These plans come from the four-surface
survey behind `docs/motion-map.ar.md`. Each plan lists the tests it writes first; Probity guards only `tests/**` (035–037 and
the boot assertions in 031). Four chains touch disjoint files and can run side by side once the kit chain has landed:

- **Kit** (`packages/naturecare-ui`, first): 026 → 028, then 027 (owner decision 1, 18 December 2026: the traced flower; it rewrites
  `AnimatedLogo.tsx`). 026 and 028 append to `apps/marketer/tests/kit-brand-motion.test.ts`, so run them in that order.
- **Customer** (`apps/customer`, after 026 and 028): 029 → 030 (`App.tsx`, `HomeScreen.tsx`, `StateScreens.tsx`, `SignInSheet.tsx`,
  `StoreScreen.tsx`, `history.ts`, `route.ts`, `tests/screen-motion.test.ts`).
- **Marketer** (`apps/marketer`, `scripts/build-marketer-web.cjs`, `tests/marketer-web-domain.test.cjs`; after 026 and 028):
  031 → 032.
- **Captain** (`apps/captain`, after 026): 033 → 034 (both edit `CaptainApp.tsx` at different lines).
- **Console** (root `console*.{js,css}`, `tests/console-*`; needs no kit plan): 035 → 036 → 037 (all edit `console-app.js`
  and append to `tests/console-brand-motion.test.cjs`).

- **Console, the approved motion of December 2026** (038–043, after 037): all built together; the nine corrections beside them are
  in the motion map (section 6).

Not planned yet (motion map §8): the supervisor records' exit, keeping the marketer `Shell`'s lower layers mounted,
`FollowOrder`'s modal, the console-set logo in the marketer loader, the console's j/k swap, the exits of the console's
dialogs other than `#sheet` (`#confirm`, `#command`, `#admin-ai`, `#owner-mfa-dialog`; 037 changes only their arrival), and aligning the marketer's own
`EASE_OUT (0.23,1,0.32,1)` with the kit. The public `index.html` has no brand to animate (owner decision 3).
