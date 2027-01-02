// Types of captain-live.js for the native captain app (apps/captain/src/services/useCaptain.ts).
export type LiveState = "off" | "joining" | "live" | "fallback" | "paused" | "legacy";
export type SignalKind = "order" | "payment" | "price" | "notice" | "stock" | "express" | "access";
export type Lane = "orders" | "payments" | "prices" | "notices" | "stock" | "express";
export interface Signal { kind: SignalKind; id: string | null; revision: number | null }
export interface Digest {
  v: number;
  allowed: boolean;
  at?: string;
  orders?: { open: number; rev: number; last: string | null };
  payments?: { n: number; last: string | null };
  prices?: { n: number; last: string | null };
  notices?: { n: number; last: string | null };
  stock?: { n: number; h: string };
  express?: { shift_until: string | null; reply_s: number | null; jobs: number; rev: number; offered_until: string | null; h: string };
}
type Dated = "orders" | "payments" | "prices" | "notices";
/** since: the cursor of the last applied digest; from: where the reads start (two minutes earlier, for late commits). */
export interface LaneContext { since: Partial<Record<Dated, string | null>>; from: Partial<Record<Dated, string | null>>; digest: Digest | null }
/** What a lane read may return: the lanes that could not be read (read again within one fallback period). */
export interface LaneResult { failed?: Lane[] }
export interface OrdersDelta { rows: { id: string; revision: number; at?: string }[]; open: { id: string; revision: number }[]; more: boolean }
export function ordersPlan<T extends { id: string; tracking_revision?: number | null }>(list: T[], delta: OrdersDelta): { full: boolean; stale: string[] };
export function ordersMerge<T extends { id: string; status: string }>(
  list: T[], stale: string[], rows: (T | null | undefined)[], open: { id: string }[] | null,
  options: { closed(status: string): boolean; history?: number },
): T[];
export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  random(): number;
}
export interface Transport<H = unknown> {
  join(topic: string, handlers: { status(state: string, error?: unknown): void; signal(payload: Signal): void }): H;
  leave(handle: H): void;
}
/** The part of a supabase-js client the captain transport uses. */
export interface RealtimeClientLike {
  channel(topic: string, options: { config: Record<string, unknown> }): {
    on(type: string, filter: Record<string, unknown>, callback: (message: { payload?: unknown }) => void): unknown;
    subscribe(callback: (status: string, error?: Error) => void): unknown;
  };
  removeChannel(channel: never): unknown;
  getChannels(): unknown[];
  realtime: { setAuth(token?: string | null): unknown; disconnect(): unknown };
}
/** The captain's private Broadcast channel over a supabase-js client, for createController. */
export function createTransport(client: RealtimeClientLike, options?: { event?: string }): Transport<object>;
export interface Controller {
  start(captainId: string): void;
  stop(): void;
  foreground(on: boolean): void;
  online(on: boolean): void;
  check(): Promise<void> | undefined;
  expect(kind: SignalKind, id: string | null): boolean;
  loaded(at: number): void;
  revisions(fn: ((kind: SignalKind, id: string) => number | undefined) | null): void;
  status(): { state: LiveState; period: number | null; digest: Digest | null };
}
export const SAFETY_MS: number;
export function expressSafetyMs(windowSeconds: number | null | undefined): number;
export function fallbackMs(windowSeconds: number | null | undefined): number;
export function createController(deps: {
  clock: Clock;
  transport: Transport<any>;
  reads: { digest(): Promise<Digest> };
  apply: {
    signal(kind: SignalKind, id: string, revision: number | null): Promise<unknown>;
    signals?(kind: SignalKind, ids: string[]): Promise<unknown>;
    lanes(list: Lane[], context: LaneContext): Promise<LaneResult | void>;
    full(): Promise<unknown>;
    revision?(kind: SignalKind, id: string): number | undefined;
    loadedAt?(): number;
  };
  onState?(state: LiveState): void;
}): Controller;
