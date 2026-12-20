// The marketer web's update check (spec C1.8, D3): the build stamp is a 300-byte file on the CDN, read when the app opens,
// on each return to it (at most every ten minutes), when the connection comes back, when the browser finds a new worker,
// and on a 6-hour cycle of the shared sync scheduler while she stays (it was every 30 minutes). No database read and no
// Realtime socket: a deploy-time broadcast would need a service key.
export const WEB_CHECK = {
  gapMs: 10 * 60_000,
  cycle: { base: 6 * 3_600_000, max: 6 * 3_600_000, jitter: 0.1, onlineDelay: 5_000 },
} as const;
