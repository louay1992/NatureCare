// The last question before something that is not taken back with a touch: what will happen in one or two sentences, the act by its own name,
// and the way out by its own.
import React from "react";
import { L, LeafButton } from "@naturecare/ui";
import { Sheet } from "./Sheet";
import { Foot, useShut } from "./WindowParts";

export type Question = { title: string; detail?: string; message: string; label: string; /** The way out, by what it keeps. */ keep?: string; icon?: string; danger?: boolean };
export function ConfirmSheet({ ask, pending, error, onConfirm, onClose }: { ask: Question; pending: boolean; error?: string; onConfirm: () => void; onClose: () => void }) {
  const { ref, shut } = useShut();
  return (
    <Sheet title={ask.title} detail={ask.detail} onClose={onClose} closeRef={ref} closeDisabled={pending} footer={
      <Foot error={error}>
        <LeafButton testID="confirm-yes" kind={ask.danger ? "danger" : "main"} icon={ask.icon} label={ask.label} busy={pending} onPress={onConfirm} />
        <LeafButton testID="confirm-no" kind="text" label={ask.keep ?? "لا، ارجع"} disabled={pending} onPress={shut} />
      </Foot>
    }>
      {ask.message.split("\n").map((line) => <L key={line}>{line}</L>)}
    </Sheet>
  );
}
