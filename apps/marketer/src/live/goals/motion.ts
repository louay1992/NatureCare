// «أهدافي» and «تحدّي الفريق» · the motion map (development plan §8, design-quality standard §3). Written before the
// screens; every screen in this folder builds from these rows and nothing moves that is not listed here.
// Each row: element → real trigger → start → end → what moves → duration / curve → interruption and rapid navigation →
// reduced motion → once or replayable → the id that prevents a duplicate.
//
// Rules above all rows:
// - Nothing celebrates before the server confirmed it. A press shows press feedback and a waiting state, never success.
// - Nothing replays because a component mounted again: every one-time motion has an id kept for the session (and, for
//   an arrival, on the server as `seen`).
// - Nothing loops. The only repeating motion is the skeleton shimmer while data is awaited.
// - No sound. Haptics go through the app's Feedback hooks, which follow her preference.
// - With reduced motion (system or app) every row shows its end state at once; a fade of ≤120 ms is the most allowed.
//
//  1. Section entry («أهدافي» content inside the Plus tab) → the tab becomes visible → the Plus tab's own soft fade
//     (plus/motion.ts row 4) carries it; the section adds nothing of its own, so two entrances never stack.
//  2. First load → no session copy yet → a skeleton shaped like the goal card and the next-step card (kit Skeleton,
//     shimmer right to left, static when reduced); it is replaced in place, with no layout jump: the skeleton has the
//     card's height. A refresh keeps the last content and shows only the screen's own refresh indicator.
//  3. Goal bar, confirmed fill → `confirmed` changed in a server reply → width from the previous confirmed fraction to
//     the new one, 360 ms ease-out (the Plus Progress timing); starts from the current frame if a new value arrives
//     mid-way; first paint of a session copy is drawn in place (no growth from zero on every visit: the id is
//     goal id + confirmed value, kept per session). Reduced: in place.
//  4. Goal bar, expected part → `expected` changed → the hatched segment after the fill resizes with the same 360 ms;
//     it never takes the fill's colour, in motion or at rest.
//  5. Expected → confirmed (an order was delivered) → both figures changed in one reply → the fill grows over where the
//     hatched part stood (rows 3 and 4 run together, one motion), then the confirmed number rolls (row 6). No sparkle,
//     no badge: the celebration, if a milestone was crossed, is row 8 and comes from the server's event.
//  6. Confirmed number → value changed after a server reply → kit PumpCounter digit wheels (280 ms per digit); the
//     first render settles without rolling. Reduced: the new number at once.
//  7. Milestone marks on the bar (25 / 50 / 75 / 100) → the fill passes a mark in row 3 → the mark's ring fills
//     (opacity and scale 0.8→1, 180 ms ease-out) as the fill reaches it; a mark already passed at first paint is
//     simply drawn filled.
//  8. Arrival (one or more unseen milestone events, or the goal reached) → the goals page was read fresh from the
//     server and `arrival()` is not null → kit Celebration (scrim 280 ms, card spring, exit 200 ms) with the goal's
//     icon; ONE scene for everything unseen. Waits while a tier celebration or the notification centre is on screen
//     (the rank scene has priority; this one follows after it closed, never over it). Skippable at once. Shown once:
//     id = arrival.key in session memory, and the events are marked seen on the server when it is shown. Never from a
//     stale copy. Reduced: the card appears without the spring. Haptic: one success notification with the card.
//  9. Next-step card → the step changed after a refresh → content cross-fade 160 ms; pressing it gives the card press
//     feedback (scale 0.98, 100 ms) and navigates; no success motion here: opening an order is not an achievement.
// 10. Card expand / collapse (how it is counted, control balance, other goals, history) → tap → the app Collapsible
//     (220 ms open, 160 ms close) with the chevron turning; interruptible, retargets from the current height.
// 11. Sheets (editor, details, plans, rhythm, support, challenge, join confirmation, supervisor's check) → open/close →
//     the app Sheet (260 ms rise + fade, 180 ms close), follows the keyboard, Back and the scrim close it; while a
//     write is in flight the sheet is `busy` and does not close under her finger.
// 12. Choices inside sheets (icon, metric, period, path, weekdays, reason) → tap → the kit choice's own selection
//     motion (tint + check, ≤140 ms); the fit indicator under the target cross-fades 140 ms when its level changes and
//     is debounced 250 ms after typing so it does not flicker per keystroke.
// 13. Save / pause / archive / plan toggle / support request → the server answered → the sheet closes and the card
//     shows the new state; a toast drops from the top with the result. A failure keeps the sheet and every input, shows
//     the server's sentence in place and gives one error haptic. Retry sends the same id.
// 14. Stale / offline → the page could not be read now but a session copy exists → the copy stays, a calm banner says
//     it may not be current and offers retry; nothing animates in or out except the banner's own 220 ms reveal.
//     Arrivals (row 8) are never played from a stale copy.
// 15. History / contributions list in the details sheet → opened → rows are simply there (no stagger: it is a record
//     to read). A row added by a refresh while the sheet is open fades in 160 ms at its place.
// 16. Team challenge card, countdown → a minute passed → the text changes in place, no animation and no live-region
//     announcement; the absolute time is always written under it.
// 17. Joining («أنا مع الفريق») → the server confirmed the join → the confirmation sheet closes first (row 11), then
//     her initials chip enters at the head of the row of who joined (scale 0.6→1 + fade, 260 ms EASE_OUT) while the
//     chips after it glide one step aside in the same 260 ms (transform only, one move: kit PeopleRow), and the line
//     «صار إلكِ مكان معنا» fades in 160 ms; once per challenge per session (the screen clears the arriving id when the
//     chip has landed, so a remount or a refresh draws the row at rest). Before the reply the button only shows its
//     busy state. A change mid-way lands on the end state. Reduced: the chip is there. Haptic: one success with the
//     server's answer.
// 18. Team track → `total` changed in a server reply → the same bar motion as row 3. Her own part is text.
// 19. Result: settled with her share paid → the page was read fresh and her share_state is `paid` and this challenge's
//     payout was not shown before on this phone (vault id = "challenge.paid." + id) → kit Celebration once, with the
//     amount as written in the ledger; it waits while another scene owns the screen (`quiet`) and never plays from
//     a stale copy. Its hero (goals/ChallengeArt: a gold medallion with the leaf, the team as four petals) lands once
//     when the window has opened (rise 10→0, scale 0.92→1 + fade, 420 ms EASE_OUT) and then rests; reduced: at rest.
//     A failed or cancelled challenge, and a share the administration holds, have no scene: a calm result card only.
// 20. Supervisor: announce (slide to confirm) → the server announced and held the prize → the kit SlideToConfirm
//     completes and the check sheet's content is replaced by «الجائزة محجوزة من رصيدكِ» (fade 160 ms); «تمام» closes
//     the sheet (row 11) and the challenge card is among the live ones with the same line. A refusal returns the
//     slider and shows the blocker in place; a lost reply replaces the slider with «التحقق من الإعلان» (no motion).
//     Announcing twice is one hold on the server.
// 21. Supervisor's home («تحدّي الفريق — أهدافي — مشترياتي») → a destination is chosen → the Plus tabs' pill slides
//     (plus/motion.ts row 3); the panes themselves swap at once (tabs are peers: nothing slides or fades between
//     them), and a pane opened once stays alive behind the others.
// 22. Supervisor's studio: the empty state rises in once (kit StatePanel); past challenges fold with row 10; a draft's
//     delete question and the follow sheet's way back swap in place with no motion of their own (the sheet's frame
//     carries the change of height, row 11). The split bar of where the prize is (kit PartsBar) and the three moments
//     (kit Timeline) are statements to read: they do not animate.
export const GOALS_MOTION = {
  /** Bars (goal, expected part, team track). */
  bar: 360,
  /** A milestone mark filling as the bar reaches it. */
  mark: 180,
  /** Content that changes in place (next step, fit, an added history row). */
  swap: 160,
  /** The fit indicator waits this long after typing. */
  fitDebounce: 250,
  /** Her chip entering the row of who joined, and the line under it. */
  joinChip: 260,
  joinLine: 160,
  /** Press feedback. */
  press: 100,
} as const;
