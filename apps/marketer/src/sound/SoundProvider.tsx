// The app's UI sounds behind the user's choice in «تفضيلات العرض ← التنقل والحركة»: the level (every sound, only the
// moments, none) and the personality («زمرّد» or «ذهب»). Mounted with FeedbackProvider in the workspace; anything outside
// it (sign-in) plays nothing. A sound never repeats faster than its gap (the kit's createSoundGate).
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { createSoundGate, soundAllowed, type SoundHandler, type SoundId, type SoundLevel, type SoundStyle } from "@naturecare/ui";
import { playSound, preloadSounds, releaseSounds } from "./player";

const silent: SoundHandler = () => {};
const Sound = createContext<SoundHandler>(silent);
const FIRST: SoundId[] = ["tap", "tab", "toggle_on", "toggle_off", "swipe_card", "swipe_photo", "step_next", "add"];

export function SoundProvider({ level, style, children }: { level: SoundLevel; style: SoundStyle; children: React.ReactNode }) {
  const gate = useRef(createSoundGate()).current;
  useEffect(() => {
    if (level === "off") { releaseSounds(); return; }
    // Wait for the screen to settle before loading anything.
    const timer = setTimeout(() => preloadSounds(style, level === "full" ? FIRST : []), 1500);
    return () => clearTimeout(timer);
  }, [level, style]);
  useEffect(() => () => releaseSounds(), [style]);
  const play = useCallback<SoundHandler>((id, options) => {
    if (!soundAllowed(level, id) || !gate.pass(id, Date.now())) return;
    playSound(style, id, options);
  }, [gate, level, style]);
  const value = useMemo(() => (level === "off" ? silent : play), [level, play]);
  return <Sound.Provider value={value}>{children}</Sound.Provider>;
}

/** Plays a UI sound when the user's level allows it: `sound("send")`, `sound("toss_hit", { intensity })`. */
export function useSoundEnabled() { return useContext(Sound) !== silent; }
export function useSound(): SoundHandler {
  return useContext(Sound);
}

/** Plays a preview of a personality from the settings, whatever level is saved (she is choosing it). */
export function previewSound(style: SoundStyle, id: SoundId = "send") {
  playSound(style, id);
}
