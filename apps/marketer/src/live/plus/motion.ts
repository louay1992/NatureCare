// NatureCare Plus · the motion map (development plan §8). Built with the animate-expo and choreograph skills and checked
// with review-animations. Every row: element → trigger → what moves → duration / curve → interruption → reduced motion.
//
//  1. Plus mark (the company flower and «PLUS» beside it, in the top bar) → the first Plus visit of the app session
//     (never a re-render, a refresh or a second visit) → the word «PLUS» only, fading in (decoration fades, it does not
//     travel); the flower is the logo and stays still → 300 ms EASE_OUT, starting 120 ms in so it lands as the 190 ms
//     screen slide settles; a layout entrance, painted from its first frame → leaving mid-way just ends it → reduced
//     motion: shown at once. Arriving from the portal (row 12) it is the flight's landing instead: veiled until the flower
//     lands, then the word fades in (140 ms EASE_OUT).
//  2. Living rank badge in the membership card → the first appearance of the «plus» place in the session
//     (rank/memory.ts scenePlays; remounting Plus is not a new session) → its own rank scene (0.66–1.15 s) → the rank
//     stage owns it; it is the one full scene of the place → reduced motion: the motif fades in once.
//  3. Main tabs indicator → a tab tapped, a link, a celebration → translateX of an absolute, childless pill → 200 ms
//     EASE_IN_OUT, retargets from the current frame on rapid taps; placed at once on the first layout (no slide on
//     mount) → reduced motion: jumps. The selection (label colour, aria-selected) changes at once; the pill follows.
//  4. Tab content → a tab change → a soft fade (tabs are peers: nothing slides): the arriving tab starts at 40% opacity
//     and settles in 160 ms, so no frame is ever empty and no leaving copy lingers to take a tap → keyed, a new tap
//     restarts it → reduced motion: none.
//  5. «مكافآتي» sections underline → a section tapped → translateX of an absolute, childless bar, 180 ms EASE_IN_OUT;
//     the section content settles from 40% in 140 ms (not again inside a tab that is itself arriving) → reduced motion:
//     jumps, no fade.
//  6. Points → a confirmed change from the server (redeem, voucher, refresh) → the kit PumpCounter digit wheels (280 ms
//     per digit) and the star pops once (140 + 180 ms); the first render only settles → never loops → reduced: instant.
//  7. Cards and rows → press in → surface tint and scale 0.98 in 100 ms (transition, EASE_OUT); release reverts →
//     reduced motion: the tint alone.
//  8. Sheets (reward, claim journey, voucher) → open / close → the app Sheet: 260 ms rise + fade, the frame follows the
//     keyboard, Back and the scrim close it.
//  9. Success → only after the server answered: a redeem lands on «استبدالاتي» with its journey open, a voucher shows the
//     toast; one success or error haptic with the visible message. Nothing is confirmed before the reply.
// 10. Celebration (#140) → a tier owed → «مكافآتي» › «مستواي», the level card scrolls into view (a single jump with reduced motion),
//     its plant blooms and the level card plays the upgrade, then the popup; it waits while the notification centre
//     covers Plus (which is no longer mounted again underneath), stays owed until the popup shows, and the membership card
//     keeps the tier last celebrated until then. Once per tier up (the phone's memory).
// 11. Intro pages («أهدافي», «استثماري») → static artwork, no loop, nothing to open: they arrive with the tab's own fade.
// 12. The portal («نبض Plus», portal/PlusPortal.tsx; the engine is packages/naturecare-ui/src/portal.ts) over the four
//     main tabs:
//     - shows and hides → opacity and a 0.92 → 1 scale, 200 ms EASE_OUT in / 120 ms out; a flight masks it at once;
//     - presence → «PLUS» breathes (1.8 s sine, 3.5% scale), scenes between 8–16 s («حيوية») or 14–24 s («هادئة») and
//       every other scene the flower turns by one leaf (45°, 900 ms EASE_IN_OUT, so it lands on the same picture);
//       quiet for 2.5 s after any touch on the content; none of it while hidden, in the background or with «ثابتة»;
//     - press → 3% squeeze; a 350 ms hold lifts it (scale, a light haptic, a ground shadow appears: it only exists while
//       lifted or in a scene, 120 ms in / 160–200 ms out) and it follows the
//       finger 1:1 on the UI thread while «PLUS» trails by a spring (420 ms, damping 0.58); the drop settles with the
//       same spring, a cancelled drag goes back;
//     - open → the flight (portal/PortalFlight.tsx): the surface grows from the flower over the content (first 62% of
//       420 ms EASE_IN_OUT), Plus mounts under it and its content arrives in turn while the surface melts; the flower
//       flies on a short arc into the header and «PLUS» trails a beat behind. Close: 360 ms, the reverse, landing on her
//       kept place. Back mid-flight reverses from the current frame.
//     Reduced motion: no scene, no breathing, no turn; the drag still moves it and the drop is final at once; Plus opens
//     and closes without the flight.
// Nothing decorative loops except the portal's breathing word, and that only while it is shown and still; the skeleton
// shimmer runs only while waiting for data.
export const PLUS_MOTION = {
  /** The «Plus» word: delay and duration of its one entrance per session. */
  markDelay: 120,
  mark: 300,
  /** Main tabs indicator. */
  tab: 200,
  /** Tab content: the arriving tab settles from 40% opacity. */
  content: 160,
  /** «مكافآتي» sections underline and content. */
  section: 180,
  sectionContent: 140,
  /** Press feedback. */
  press: 100,
} as const;
