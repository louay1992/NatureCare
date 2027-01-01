// The kit as the captain app sees it: "@naturecare/ui" there means this file (its tsconfig.json and metro.config.js). It adds the parts of
// the leaf design, which only that app draws with. The marketer and customer apps take index.ts, so none of it is in what they download.
export * from "./leaf";
export * from "./index";
// Both have one of this name; the kit's own is the one every app has always taken.
export { groundOf } from "./index";
