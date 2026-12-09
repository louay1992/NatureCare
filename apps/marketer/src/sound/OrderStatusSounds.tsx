import { useEffect, useRef } from "react";
import { useSound } from "./SoundProvider";
import { orderStatusSound, statusSnapshot, type StatusSnapshot } from "./orderStatusSound";

/** Plays the sound of an order's new status when a fresh copy of her orders arrives (see orderStatusSound.ts). */
export function OrderStatusSounds({ orders }: { orders: readonly { id: string; status: string }[] | undefined }) {
  const sound = useSound();
  const last = useRef<StatusSnapshot | undefined>(undefined);
  useEffect(() => {
    if (!orders) return;
    const next = statusSnapshot(orders);
    const id = orderStatusSound(last.current, next);
    last.current = next;
    if (id) sound(id);
  }, [orders, sound]);
  return null;
}
