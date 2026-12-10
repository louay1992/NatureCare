import { rpc } from "../api";

export type WheelCondition = "orders" | "product" | "sales" | "goal";
export type WheelPrize = { id: string; kind: "cash" | "points"; label: string; value: number; remaining: number };
export type WheelDraw = Pick<WheelPrize, "kind" | "label" | "value"> & { id: string; prize_id: string; created_at?: string };
export type WheelState = {
  campaign: string | null;
  title?: string;
  starts_at?: string;
  ends_at?: string;
  condition?: WheelCondition;
  target_label?: string | null;
  threshold?: number;
  progress?: number;
  spins: number;
  prizes: WheelPrize[];
  last_draw: WheelDraw | null;
  draw?: WheelDraw | null;
  message?: string;
};

export type WheelAttempt = { campaign: string; request: string };
export const wheelAttemptKey = (owner: string) => `plus.wheel.attempt.${owner}`;
export const wheelState = () => rpc<WheelState>("marketer_reward_wheel");
export const spinWheel = ({ campaign, request }: WheelAttempt) =>
  rpc<WheelState>("marketer_spin_reward_wheel", { p_campaign: campaign, p_request: request });
