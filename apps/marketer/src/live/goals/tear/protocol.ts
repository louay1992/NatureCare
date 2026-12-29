export type PrizeCopy = {
  title: string;
  progress: string;
  label: string;
  value: string;
  validity: string;
  received: boolean;
  actionLabel: string;
  kind?: "credit" | "gift" | "discount";
};
export type PrizeHandlers = {
  onReceive: () => Promise<boolean>;
  onUse: () => Promise<boolean>;
  onSave: () => void;
  onClose: () => void;
  onReceipt: () => void;
  busy: boolean;
  result?: string;
  error: string;
};
export type Init = PrizeCopy & { type: "init"; theme: "original" | "jasmine"; sound: boolean; reduce: boolean };
export type PrizeMessage = Init | { type: "result"; ok: boolean; result?: string; error?: string };
export type SurfaceProps = {
  initial: Init;
  ready: () => void;
  failed: () => void;
  current: () => PrizeHandlers;
};

// The isolated surface requests an action, never an id, a value or a recipient.
// Use the original account-bound callbacks. Server receipts remain authoritative.
export function connectPrize(props: SurfaceProps, send: (msg: PrizeMessage) => void) {
  let phase: "boot" | "paper" | "received" | "used" | "closed" = "boot";
  let busy = false;
  const stopped = () => phase === "closed";
  const stop = () => {
    phase = "closed";
  };
  async function handle(action: string) {
    if (stopped() || busy) return;
    if (action === "failed") {
      stop();
      props.failed();
      return;
    }
    if (action === "ready" && phase === "boot") {
      phase = props.initial.received ? "received" : "paper";
      props.ready();
      return;
    }
    const p = props.current();
    if (phase === "boot" || p.busy) return;
    if (action === "close") {
      stop();
      p.onClose();
      return;
    }
    if (action === "receipt" && phase === "used") {
      stop();
      p.onReceipt();
      return;
    }
    if (action === "save" && phase === "received") {
      stop();
      p.onSave();
      return;
    }
    if (!((action === "receive" && phase === "paper") || (action === "use" && phase === "received"))) return;
    busy = true;
    let ok = false;
    try {
      ok = await (action === "receive" ? p.onReceive() : p.onUse());
    } catch {
      /* The host displays an error and re-reads ambiguous writes. */
    }
    if (stopped()) return;
    if (ok) phase = action === "receive" ? "received" : "used";
    busy = false;
    const latest = props.current();
    send({ type: "result", ok, error: ok ? undefined : latest.error, result: latest.result });
  }
  return { handle, stop };
}

// Android's WebMessageListener returns the serialized opaque origin. The
// native navigation policy remains restricted to the bundled blank document.
export function isPrizeDocument(url: string | null | undefined) {
  return url == null || url === "" || url === "about:blank" || url === "null";
}
