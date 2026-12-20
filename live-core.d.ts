// Types of live-core.js for the apps and the kit (packages/naturecare-ui/src/live/core.ts). The script is a UMD that
// always sets the NatureCareLive global: import it for its side effect, then read globalThis.NatureCareLive (the root
// package is an ES module package for node, where the script exports nothing).
export type LiveState = "off" | "joining" | "live" | "fallback" | "paused" | "legacy";
export type ReadReason =
  | "open" | "subscribed" | "resume" | "reconnect" | "signal" | "gap" | "access" | "safety" | "fallback" | "retry" | "legacy";
export interface LiveSignal { kind: string; id: string | null; revision: number | null }
/** What a read learnt: the room sequence it applied, the topic the room lives on now, the family switch, or legacy. */
export interface ReadResult { seq?: number | null; topic?: string | null; live?: boolean; legacy?: boolean }
export interface ReadContext { after: number | null; topic: string | null }
export interface PresenceMeta { v: 1; online: true; typing: boolean }
export interface Peer { key: string; online: boolean; typing: boolean }
export interface LiveClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  random(): number;
}
export interface LiveHandlers {
  status(state: string, error?: unknown): void;
  signal(payload: LiveSignal): void;
  presence(state: Record<string, unknown[]>): void;
}
export interface LiveTransport<H = unknown> {
  join(topic: string, handlers: LiveHandlers, options?: { presence?: { key: string } }): H;
  leave(handle: H): void;
  track?(handle: H, meta: PresenceMeta): void;
  disconnect?(): void;
}
export interface LiveNetwork { subscribe(fn: (online: boolean) => void): () => void }
export interface RoomOptions {
  clock: LiveClock;
  transport: LiveTransport<any>;
  network?: LiveNetwork | null;
  catchUp(reason: ReadReason, context: ReadContext): Promise<ReadResult | void> | ReadResult | void;
  onSignal?(payload: LiveSignal): boolean | void;
  onState?(state: LiveState): void;
  onPresence?(peers: Peer[]): void;
  onTopic?(topic: string): void;
  /** The signal revision is the room sequence (team chat); false for a family without one (the seller topic). */
  ordered?: boolean;
  fallbackMs?: number;
  safetyMs?: number;
  graceMs?: number;
  coalesceMs?: number;
  legacyMs?: number;
  typingIdleMs?: number;
  typingSafetyMs?: number;
  /** A role label (marketer, supervisor), never an account id. */
  presence?: { key: string } | null;
}
export interface RoomStatus { state: LiveState; topic: string | null; seq: number | null; peers: Peer[]; disabled: boolean; legacy: boolean }
export interface Room {
  start(topic: string | null): void;
  stop(): void;
  dispose(): void;
  foreground(on: boolean): void;
  online(on: boolean): void;
  seen(seq: number): void;
  expect(seq: number): void;
  /** His own write is in flight: signal reads wait until the returned release is called (15 s at most). */
  hold(): () => void;
  refresh(): void;
  typing(on: boolean): void;
  peerSpoke(key: string): void;
  status(): RoomStatus;
}
export interface LiveCore {
  SECOND: number;
  MINUTE: number;
  DEBOUNCE_MS: number;
  MAX_WAIT_MS: number;
  REFUSED_BACKOFF_MS: number;
  READ_TIMEOUT_MS: number;
  isRefused(error: unknown): boolean;
  isSocketRefused(error: unknown): boolean;
  isMissing(error: unknown, name?: string): boolean;
  backoff(attempts: number, options: { base: number; max?: number }, random: () => number): number;
  debounceDelay(firstQueued: number, now: number): number;
  reconnectAfterMs(tries: number, random: () => number): number;
  createRoom(options: RoomOptions): Room;
}
declare global {
  // eslint-disable-next-line no-var
  var NatureCareLive: LiveCore;
}
