// Web build only (Metro picks .web.ts): see flush.ts.
const { flushSync } = require("react-dom") as { flushSync: (change: () => void) => void };
export const commitNow = (change: () => void) => flushSync(change);
