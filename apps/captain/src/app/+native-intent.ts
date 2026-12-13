// The account-aware listener owns exchange taps. Do not let the generic router
// replace a busy screen or reopen an already-consumed notification.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }) {
  if (/[?&]exchange=/.test(path)) return initial ? "/" : null;
  return path;
}
