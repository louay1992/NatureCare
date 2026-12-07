// The sign-in/registration page turn (AuthPages.tsx), kept free of native imports for tests.
/** Right to left like the rest of the app (development plan §8): going forward (to registration) the page leaves to
 *  the right (positive phase: translateX > 0) and the next one comes in from the left, the way the Shell's forward
 *  transition (SlideInLeft) and the register panel of AuthFrame move; going back is the mirror. */
export function turnPhases(forward: boolean) {
  return { leave: forward ? 1 : -1, enter: forward ? -1 : 1 };
}
