// NatureCare Plus · the motion map (development plan §8). Built with the animate-expo and choreograph skills and checked
// with review-animations. Every row: element → trigger → what moves → duration / curve → interruption → reduced motion.
//
//  1. Plus mark («Plus» above the NatureCare logo, in the top bar) → the first Plus visit of the app session (never a
//     re-render, a refresh or a second visit) → the word «Plus» only, fading in (decoration fades, it does not travel);
//     the bag and the wordmark are the original logo and stay still → 300 ms EASE_OUT, starting 120 ms in so it lands as
//     the 190 ms screen slide settles; a layout entrance, painted from its first frame → leaving mid-way just ends it →
//     reduced motion: shown at once.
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
// 10. Celebration (#140) → a tier owed → «أهدافي», the level card scrolls into view (a single jump with reduced motion),
//     its plant blooms and the level card plays the upgrade, then the popup; it waits while the notification centre
//     covers Plus (which is no longer mounted again underneath), stays owed until the popup shows, and the membership card
//     keeps the tier last celebrated until then. Once per tier up (the phone's memory).
// 11. Intro pages («أهدافي» on top, «استثماري») → static artwork, no loop; «ماذا ستقدّم؟» opens with the shared accordion
//     (220 ms open / 160 ms close).
// Nothing decorative loops; the skeleton shimmer runs only while waiting for data.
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
