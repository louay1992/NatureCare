// The kit has no audio library of its own, as with haptics: a component that wants a sound calls back with one of these
// ids, and each app plays it through its own player (which honours the user's sound level and personality). The sounds
// come from preview/marketer-sounds.html (owner's request, 9 December 2026); apps/marketer/scripts/sounds renders them.

export const soundIds = [
  // everyday touches
  "tap", "toggle_on", "toggle_off", "tab", "refresh_pull", "refresh_done", "otp_digit", "otp_ok",
  // the self-solving code field
  "otp_flip", "otp_slide", "otp_merge", "otp_fail",
  // cart and order
  "add", "remove", "share", "send",
  // money and achievement
  "commission", "goal", "rank", "customer",
  // the notifications bell
  "bell_new", "bell_remind", "bell_open",
  // manual swiping
  "swipe_photo", "swipe_card", "swipe_edge",
  // order statuses
  "st_new", "st_assigned", "st_in_delivery", "st_no_answer", "st_other", "delivered", "st_cancelled", "st_returned", "st_closed",
  // order creation steps
  "step_next", "step_back", "step_review",
  // input checks
  "inv_required", "inv_value", "inv_rejected", "inv_fixed",
  // the Plus mark's toss story
  "toss_throw", "toss_hit", "toss_word", "toss_fall", "toss_dizzy", "toss_rise", "toss_angry", "toss_walk", "toss_pickup", "toss_seat", "toss_home",
] as const;
export type SoundId = (typeof soundIds)[number];

/** «اللحظات المهمة» plays only moments; «كاملة» adds the light touches; «مطفأة» plays nothing. */
export type SoundLevel = "off" | "moments" | "full";
export type SoundStyle = "zumurrud" | "dhahab";
export type SoundTier = "touch" | "moment";
export const soundLevels: Record<SoundLevel, string> = { off: "مطفأة", moments: "اللحظات المهمة", full: "كاملة" };
export const soundStyles: Record<SoundStyle, string> = { zumurrud: "زمرّد · راقٍ", dhahab: "ذهب · حماسي" };

const touches: SoundId[] = ["tap", "toggle_on", "toggle_off", "tab", "refresh_pull", "refresh_done", "otp_digit", "otp_flip", "otp_slide", "otp_merge", "add", "remove", "share",
  "bell_open", "swipe_photo", "swipe_card", "swipe_edge", "step_next", "step_back", "step_review", "inv_fixed", "toss_walk"];
export const soundTiers = Object.fromEntries(soundIds.map((id) => [id, touches.includes(id) ? "touch" : "moment"])) as Record<SoundId, SoundTier>;

export function soundAllowed(level: SoundLevel, id: SoundId): boolean {
  return level === "full" || (level === "moments" && soundTiers[id] === "moment");
}

/** Where a sound is called with a strength rather than an index (the throw's speed, an impact's force), from 0 to 1. */
export const intensitySounds: ReadonlySet<SoundId> = new Set<SoundId>(["toss_throw", "toss_hit", "toss_word"]);
export type SoundOptions = { index?: number; intensity?: number };
export type SoundHandler = (id: SoundId, options?: SoundOptions) => void;

/** The shortest time between two plays of one sound: impacts match the toss's haptic spacing, swipe ticks can be quick. */
export function soundGap(id: SoundId): number {
  if (id === "toss_hit" || id === "toss_word") return 110;
  if (id === "swipe_photo" || id === "swipe_card" || id === "otp_digit" || id === "toss_walk") return 60;
  if (id === "otp_flip" || id === "otp_slide") return 50;
  return 80;
}
export function createSoundGate() {
  const last = new Map<SoundId, number>();
  return {
    pass(id: SoundId, now: number): boolean {
      const before = last.get(id);
      if (before !== undefined && now - before < soundGap(id)) return false;
      last.set(id, now);
      return true;
    },
  };
}

/** Picks the rendered file for a call: by index (wrapping) or, for a strength, the nearest louder file played softer. */
export function pickRendered<T extends { param: number }>(files: readonly T[], id: SoundId, options?: SoundOptions): { file: T; volume: number } | undefined {
  if (!files.length) return undefined;
  if (!intensitySounds.has(id) || files.length === 1) {
    const i = Math.max(0, Math.floor(options?.index ?? 0)) % files.length;
    return { file: files[i], volume: 1 };
  }
  const k = Math.max(0, Math.min(1, options?.intensity ?? .5));
  const file = files.find((f) => f.param >= k) ?? files[files.length - 1];
  return { file, volume: Math.max(.25, Math.min(1, k / file.param)) };
}
