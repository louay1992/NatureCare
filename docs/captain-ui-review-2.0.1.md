# Captain UI review — 2.0.1

Reviewed on 28 November 2026. Scope: native Captain app, original production package, version code 20001. No backend migrations, account resets or storage migrations.

## Reference application

Read the current saved `NatureCare-App-Design-References.ar.md`, the reviewed NatureCare direction/catalog and the original Elaya repository. Inspected Dqnamo's tactile-button, dynamic-button and scroll-fade-list source examples. These supplied interaction and typography patterns; their React DOM/CSS implementations were adapted to the existing React Native primitives.

| Reference principle | Application |
| --- | --- |
| Typography hierarchy | 20/28 headings, 18/28 customer names, 14/20 support text, distinct amount hierarchy; at most weight 700 |
| Status badges | Status text and icon in a tinted pill; color is not the only signal |
| Tactile controls | Existing spring press feedback, stable button content, 44–48 px touch targets, reduced-motion preference retained |
| Flat branded surfaces | NatureCare green, ivory background, gold notes; whole-card borders and consistent spacing/radii |
| Responsive content | Primary action stacks on narrow screens or large text; long labels shrink/wrap; large balances stay intact |
| Operational context | Customer, contact, address, administration note, collectible amount and next action take priority |

Sources: https://github.com/elayadesign/ai-design-skills ; https://www.dqnamo.com/lab/tactile-button ; https://www.dqnamo.com/lab/dynamic-button ; https://www.dqnamo.com/lab/scroll-fade-list .

## Corrections

- Detailed card preference is now an initial display choice: an individual card can still be collapsed. Changing the preference refreshes defaults.
- Preferences return to the actual entry screen (orders, more or settings), including Android Back.
- Popups use available viewport and keyboard height plus safe-area insets; contents scroll while the close control stays reachable.
- Long account balances use the full card width and single-line fitting. Account summary labels and amounts no longer compete in one horizontal row.
- Price fields are below their product label so long product names do not squeeze editable amounts.
- Global search clarifies that it crosses status filters, includes a reachable clear action, and has a useful empty result state.
- Order filters expose selected state; header uses the actual Captain logo; fixed bottom tabs and existing animations remain.
- Marketer order actions match the current commerce foundation merged from main: no captain reopening or price edits; delivery requires fulfillment allocation. Operations orders keep their controls. Server authorization remains authoritative.

## Verification

Local ESLint and TypeScript passed. All 13 domain tests passed. Isolated browser fixtures cover login/Arabic digits, status changes and delivery confirmation, both permitted price workflows, order history, notifications, picking, full statements, preferences, encrypted offline view, logout/restart, cross-account isolation and subscription lock. Added assertions cover marketer controls, detailed-card collapse, preferences return route, navigation/button geometry, large balances, 320/360/430 px and 844×390 landscape, long names/addresses, large app text, and popup viewport heights 360/480/640 px. Reduced login viewport checks model keyboard space; they do not emulate Android IME animation.

Native lint, binding tests and APK build results are recorded against the exact source commit in GitHub Actions. Release signing must use the permanent 2.0.0 key, with unchanged package/storage identifiers and increased version code. Private key material is never included in this repository or public source ZIP.

A physical device was not attached for this review. Real IME behavior, native frame pacing, phone/WhatsApp/maps handoff and an actual on-device 2.0.0-to-2.0.1 installation remain device checks. Background delivery was confirmed working by the user before this UI task; its implementation and server configuration were not changed here.
