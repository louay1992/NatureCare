import { unavailable, type Ticket, type TicketRef } from "./ticket.ts";

type Options = {
  read: (target: TicketRef | undefined, signal: AbortSignal) => Promise<Ticket | null>;
  present: (value: Ticket | null) => void;
  problem: (message: string, retry?: () => void) => void;
  saved: (ticket: TicketRef) => void;
};

const same = (a?: TicketRef, b?: TicketRef) => !!(a && b && a.id === b.id && a.uid === b.uid);

// One queue per signed-in workspace. The launch hint comes from the already loaded inbox.
// Give a cold-start push priority. Never interrupt checkout to present an unsolicited popup.
export function createTicketQueue({ read, present, problem, saved }: Options) {
  let alive = true;
  let ready = false;
  let idle = false;
  let pending = false;
  let current: Ticket | undefined;
  let requested: TicketRef | undefined;
  let active: { abort: AbortController; target?: TicketRef } | undefined;
  let delay: ReturnType<typeof setTimeout> | undefined;
  let held: Ticket | undefined;

  const schedule = () => {
    clearTimeout(delay);
    if (!alive || !ready || current || active) return;
    if (requested) {
      const target = requested;
      requested = undefined;
      void lookup(target);
    } else if (idle && held) {
      const ticket = held;
      held = undefined;
      present(current = ticket);
    } else if (idle && pending) {
      delay = setTimeout(() => {
        pending = false;
        void lookup();
      }, 420);
    }
  };

  async function lookup(target?: TicketRef) {
    const abort = new AbortController();
    active = { abort, target };
    try {
      const ticket = await read(target, abort.signal);
      if (!alive || abort.signal.aborted) return;
      if (!ticket) {
        if (target) problem(unavailable);
        return;
      }
      if (same(requested, ticket)) requested = undefined;
      if (same(held, ticket)) held = undefined;
      pending = ticket.unseen > 0;
      // "next" has consumed this opportunity. If the user navigated while the server
      // responded, keep the card in memory until the surface is free again.
      if (!target && (!idle || requested)) {
        held = ticket;
        return;
      }
      if (ticket.status === "saved") saved(ticket);
      else present(current = ticket);
    } catch {
      if (alive && !abort.signal.aborted) problem("تعذّر فتح كوبون القرعة. تحقّقي من الاتصال وأعيدي المحاولة.", () => {
        if (!alive) return;
        if (target) open(target);
        else { pending = true; schedule(); }
      });
    } finally {
      if (active?.abort === abort) active = undefined;
      schedule();
    }
  }

  function open(target: TicketRef) {
    if (!alive || same(current, target) || same(active?.target, target)) return;
    requested = target;
    schedule();
  }

  return {
    open,
    wake(canOpen: boolean, canOffer: boolean, hasNew?: boolean) {
      ready = canOpen;
      idle = canOffer;
      if (hasNew !== undefined) pending = hasNew;
      schedule();
    },
    close(ticket: Ticket) {
      if (!alive || !same(ticket, current)) return;
      current = undefined;
      present(null);
      schedule();
    },
    stop() {
      alive = false;
      clearTimeout(delay);
      active?.abort.abort();
      requested = current = held = undefined;
    },
  };
}
