import { useEffect, useRef } from "react";
import type { SoundId } from "@naturecare/ui";
import { useSound } from "./SoundProvider";

/** Plays `id` when `value` grows while its screen is open (a commission landing in the balance), never for the first
 *  value read or a fall. */
export function useRiseSound(value: number | null | undefined, id: SoundId = "commission") {
  const sound = useSound();
  const last = useRef(value);
  useEffect(() => {
    const before = last.current;
    last.current = value;
    if (typeof value === "number" && typeof before === "number" && value > before) sound(id);
  }, [value, id, sound]);
}
