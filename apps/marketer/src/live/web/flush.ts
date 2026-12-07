/** Runs a state change and commits it before returning, on the web (react-dom's flushSync); on the phone it just runs
 *  it. The shell uses it so a leaving screen re-renders with the exit that matches the move (forward or back) before it
 *  is removed: Reanimated reads `exiting` from the last props a view had. */
export const commitNow = (change: () => void) => change();
