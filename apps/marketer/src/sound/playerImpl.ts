// Plays the rendered UI sounds (assets/sounds, mapped in soundAssets.ts) with expo-audio. Short clips, so each file keeps
// up to two players (an impact can ring while the next starts) and the app keeps at most MAX_PLAYERS alive, the least
// recently used released first. Never in the background, never in the phone's silent mode, and mixed with whatever else
// is playing instead of stopping it. Every failure is swallowed: a sound is never the only cue and must never break a tap.
import { AppState, Platform } from "react-native";
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { pickRendered, type SoundId, type SoundOptions, type SoundStyle } from "@naturecare/ui";
import { soundAssets, type SoundFile } from "./soundAssets";

const MAX_PLAYERS = 36;
const PER_FILE = 2;
type Slot = { player: AudioPlayer; used: number };
const pools = new Map<number, Slot[]>();
let count = 0;
let moded = false;

function mode() {
  if (moded) return;
  moded = true;
  void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers", shouldPlayInBackground: false }).catch(() => {});
}

function releaseOldest() {
  let oldest: { file: number; index: number; used: number } | undefined;
  for (const [file, slots] of pools) slots.forEach((slot, index) => {
    if (!slot.player.playing && (!oldest || slot.used < oldest.used)) oldest = { file, index, used: slot.used };
  });
  if (!oldest) return;
  const slots = pools.get(oldest.file)!;
  try { slots[oldest.index].player.remove(); } catch { /* already gone */ }
  slots.splice(oldest.index, 1);
  if (!slots.length) pools.delete(oldest.file);
  count--;
}

function slotFor(file: number): Slot | undefined {
  const slots = pools.get(file) ?? [];
  const idle = slots.find((slot) => !slot.player.playing);
  if (idle) return idle;
  if (slots.length >= PER_FILE) return slots.reduce((a, b) => (a.used <= b.used ? a : b));
  if (count >= MAX_PLAYERS) releaseOldest();
  try {
    const slot = { player: createAudioPlayer(file), used: 0 };
    slots.push(slot); pools.set(file, slots); count++;
    return slot;
  } catch {
    return undefined;
  }
}

function filesOf(style: SoundStyle, id: SoundId): SoundFile[] {
  return soundAssets[style]?.[id] ?? [];
}

export function playSound(style: SoundStyle, id: SoundId, options?: SoundOptions) {
  if (AppState.currentState !== "active" && Platform.OS !== "web") return;
  const pick = pickRendered(filesOf(style, id), id, options);
  if (!pick) return;
  mode();
  const slot = slotFor(pick.file.file);
  if (!slot) return;
  slot.used = Date.now();
  try {
    slot.player.volume = pick.volume;
    if (slot.player.currentTime > 0) void slot.player.seekTo(0).catch(() => {});
    slot.player.play();
  } catch { /* the device refused: stay silent */ }
}

/** Loads the light touches of the chosen personality ahead of the first tap, so the first one is not late. */
export function preloadSounds(style: SoundStyle, ids: SoundId[]) {
  for (const id of ids) for (const f of filesOf(style, id).slice(0, 1)) if (!pools.has(f.file)) slotFor(f.file);
}

/** Frees every player (the personality changed, or the screen that needed them left). */
export function releaseSounds() {
  for (const slots of pools.values()) for (const slot of slots) { try { slot.player.remove(); } catch { /* gone */ } }
  pools.clear(); count = 0;
}
