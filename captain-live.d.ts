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
export interface LaneContext { since: Partial<Record<"orders" | "payments" | "prices" | "notices", string | null>>; digest: Digest | null }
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
    lanes(list: Lane[], context: LaneContext): Promise<unknown>;
    full(): Promise<unknown>;
    revision?(kind: SignalKind, id: string): number | undefined;
    loadedAt?(): number;
  };
  onState?(state: LiveState): void;
}): Controller;
