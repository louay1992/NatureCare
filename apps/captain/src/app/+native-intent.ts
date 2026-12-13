import { handledNotice } from "../domain/orderNotice.ts";

// The authenticated listeners read the original Linking URL. The generic router
// must never try to render /captain.html or replace a warm screen under the sheet.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (handledNotice(path) || /[?&]exchange=/.test(path)) return initial ? "/" : null;
  return path;
}
