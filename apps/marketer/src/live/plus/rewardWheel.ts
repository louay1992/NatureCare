import type { RewardVoucher, RewardVoucherKind, RewardTerms } from "./rewardVoucherModel";
import { useCallback, useEffect, useRef, useState } from "react";
import { rpc, ServerError } from "../api";
import { vault } from "../vault";

export type WheelCondition = "orders" | "product" | "sales" | "goal";
export type Season = "classic" | "ramadan" | "eid" | "winter";
export type WheelRole = "regular" | "grand" | "choice";
export type WheelPrize = { role?: WheelRole; weight?: number; id: string; kind: "cash" | "points" | RewardVoucherKind; terms?: RewardTerms & {wheel_stock?:boolean; sale_profit?:number}; points_days?:number; label: string; value: number; remaining: number };
export type WheelDraw = Pick<WheelPrize, "kind" | "label" | "value"> & { id: string; prize_id: string; created_at?: string; ordinal?: number; role?: WheelRole; choice_pending?: boolean; voucher?:RewardVoucher|null };
export type WheelState = {
  campaign: string | null;
  share_first_name?: boolean;
  eligible_from?: string;
  bloom?: {
    season: Season; max_spins: number; grace_days: number;
    guarantee_at: number; special_role?: WheelRole | null; turn_odds?: {grand:number;choice:number}[]; early_from: number; early_percent: number;
  } | null;
  pending_choice?: {draw_id: string; options: Omit<WheelPrize, "remaining">[]} | null;
  expires_at?: string;
  granted?: number;
  used?: number;
  sold_out?: boolean;
  guarantee_reserved?: boolean;
  history?: WheelDraw[];
  draw_prizes?: WheelPrize[];
  title?: string;
  starts_at?: string;
  ends_at?: string;
  condition?: WheelCondition;
  target_label?: string | null;
  threshold?: number;
  progress?: number;
  spins: number;
  next_request?: string | null;
  prizes: WheelPrize[];
  last_draw: WheelDraw | null;
  draw?: WheelDraw | null;
  message?: string;
};

export type WheelAttempt = { campaign: string; request: string };
export const wheelAttemptKey = (owner: string) => `plus.wheel.attempt.${owner}`;

const localLocks = new Map<string, Promise<unknown>>();
function withAttemptLock<T>(key: string, operation: () => Promise<T>): Promise<T> {
  // The vault is shared across web tabs. The server's turn ID is shared even where Web Locks are unavailable.
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request(key, operation);
  const previous = localLocks.get(key) ?? Promise.resolve();
  const running = previous.catch(() => {}).then(operation);
  localLocks.set(key, running);
  return running.finally(() => { if (localLocks.get(key) === running) localLocks.delete(key); });
}

export const takeWheelAttempt = (key: string, next?: WheelAttempt) => withAttemptLock(key, async () => {
  const saved = await vault.get<WheelAttempt>(key);
  if (saved || !next) return saved;
  await vault.set(key, next);
  return next;
});

export const closeWheelAttempt = (key: string, attempt: WheelAttempt) => withAttemptLock(key, async () => {
  const saved = await vault.get<WheelAttempt>(key);
  if (saved?.request === attempt.request && saved.campaign === attempt.campaign) await vault.remove(key);
});

export const wheelState = () => rpc<WheelState>("marketer_reward_wheel");
// Loading Plus must never take a place ahead of someone who actually opened the wheel.
async function wheelSummary() {
  try { return await rpc<WheelState>("marketer_wheel_summary"); }
  catch (error) {
    if (error instanceof ServerError && error.code === "PGRST202") return wheelState();
    throw error;
  }
}
export const chooseWheelGift = (p_draw: string, p_prize: string) =>
  rpc<WheelState>("marketer_wheel_choose", { p_draw, p_prize });
export const spinWheel = ({ campaign, request }: WheelAttempt) =>
  rpc<WheelState>("marketer_spin_reward_wheel", { p_campaign: campaign, p_request: request });

export function useWheelState(enabled: boolean, owner: string, revision?: number, turn?: number) {
  const [snapshot, setSnapshot] = useState<{ owner: string; wheel: WheelState }>();
  const generation = useRef(0);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    const request = ++generation.current;
    void wheelSummary().then((wheel) => {
      if (current && request === generation.current) setSnapshot({ owner, wheel });
    }).catch(() => {
      if (current && request === generation.current) setSnapshot(undefined);
    });
    return () => { current = false; };
  }, [enabled, owner, revision, turn]);
  const update = useCallback((wheel: WheelState) => {
    generation.current++;
    setSnapshot({ owner, wheel });
  }, [owner]);
  return { snapshot: snapshot?.owner === owner ? snapshot.wheel : undefined, update };
}
