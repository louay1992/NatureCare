import { unavailable, type Ticket, type TicketAction, type TicketDestination, type TicketSettings } from "./ticket.ts";

// The WebView contains only the bundled, frame-free about:blank document.
// Android WebMessageListener reports the serialized opaque origin ("null"),
// whereas the older JavaScript interface and WKWebView send the document URL.
// This is a message check, never a navigation allowlist.
export function ticketDocumentOrigin(source: string | null | undefined) {
  return source == null || source === "" || source === "about:blank" || source === "null";
}

type Options = {
  initial: Ticket;
  settings: TicketSettings;
  send: (text: string) => void;
  apply: (ticket: Ticket, action: TicketAction, signal: AbortSignal) => Promise<Ticket>;
  close: (ticket: Ticket, destination?: TicketDestination) => void;
  ready: () => void;
};

// Both platforms use the same narrow protocol. The document never gets the session,
// chooses a UID, names an RPC, or authorizes an amount or an "all" deposit.
export function createTicketBridge(options: Options) {
  let current = options.initial;
  let settings = options.settings;
  let ready = false;
  let closed = false;
  let serial = 0;
  let busy: AbortController | undefined;

  function stop() {
    closed = true;
    busy?.abort();
  }

  function receive(raw: string) {
    if (closed || typeof raw !== "string" || raw.length > 512) return;
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (!data || typeof data !== "object") return;
    const { kind, n, action, destination } = data;
    if (kind === "ready" && !ready) {
      ready = true;
      options.send(JSON.stringify({ kind: "open", ticket: current, ...settings }));
      options.ready();
      return;
    }
    if (!ready) return;
    if (kind === "close") {
      stop();
      options.close(current, destination === "draw" || destination === "inbox" || destination === "tickets" ? destination : undefined);
      return;
    }
    if (kind !== "request" || !Number.isSafeInteger(n) || n <= serial || (action !== "tear" && action !== "deposit")) return;
    serial = n;
    if (busy || (action === "deposit" && current.status === "attached")) {
      options.send(JSON.stringify({ kind: "answer", n, error: busy ? "انتظري تأكيد العملية." : "افصلي الكوبون أولاً." }));
      return;
    }
    const controller = new AbortController();
    busy = controller;
    void options.apply(current, action, controller.signal).then(value => {
      if (closed) return;
      busy = undefined;
      current = value;
      options.send(JSON.stringify({ kind: "answer", n, value }));
    }, problem => {
      if (closed) return;
      busy = undefined;
      const error = problem instanceof Error && problem.message === unavailable
        ? unavailable : "تعذّر تأكيد العملية. تحقّقي من الاتصال وحاولي مجدداً.";
      options.send(JSON.stringify({ kind: "answer", n, error }));
    });
  }

  return {
    receive,
    stop,
    update(next: TicketSettings) {
      settings = next;
      if (!closed && ready) options.send(JSON.stringify({ kind: "settings", ...next }));
    },
  };
}

export type TicketSurfaceProps = Pick<Options, "initial" | "settings" | "close" | "ready"> & {
  failed: () => void;
};
