// The phone's own Back reaches the app by itself: see back.web.ts for the browser's.
/** Whether the browser has already shown the way back that is being handled. Never on the phone. */
export const alreadyShown = () => false;
/** The address of the page he is on: only the browser has one. */
export const standsAt = (_path: string) => {};
