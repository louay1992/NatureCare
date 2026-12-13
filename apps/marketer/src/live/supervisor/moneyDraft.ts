// What a reward or voucher form on a marketer's file is bound to (review of PR #355 at b6e33266, NC355-94/95/93).
// A form keeps the file she opened it on (her team and the revision of her membership). Once her file on screen is
// another one, the unsent draft closes and is not carried over: amount, message, code and validity are typed again on the
// new file. A form whose answer was lost stays open on its receipt check, whatever her file became, so a reward or
// voucher that went through is never asked again. Its balance preview is asked on her file and on the money this screen
// has moved: the other card's reward or voucher makes it stale, and the slide waits for the new one.

export type FileSeen = { team: string; revision: number | null };

/** The file a form is on: the member, her team and the revision of her membership. */
export const fileKey = (member: string, seen: FileSeen) => `${member}@${seen.team}#${seen.revision ?? ""}`;

/** What a balance preview is asked on: her file and the count of rewards and vouchers this screen has sent (NC355-95). */
export const quoteBasis = (file: string, funds: number) => `${file}~${funds}`;

/** A form opened on another file than the one on screen now. */
export const drifted = (openedOn: string | undefined, file: string) => !!openedOn && openedOn !== file;

/**
 * Whether an open form closes now (NC355-94): it was opened on another file, and nothing is in flight. A form waiting on
 * a lost answer (`unsure`) keeps its receipt check; one being sent closes once its answer is in, if it still must.
 */
export function draftDropped(phase: string, busy: boolean, openedOn: string | undefined, file: string): boolean {
  return phase === "open" && !busy && drifted(openedOn, file);
}

export function droppedNotice(kind: "reward" | "voucher"): string {
  return kind === "reward"
    ? "تغيّر ملفها منذ فتحتِ المكافأة، فأُغلقت دون صرف شيء. راجعي ملفها ثم ابدئي من جديد."
    : "تغيّر ملفها منذ فتحتِ القسيمة، فأُغلقت دون حجز شيء. راجعي ملفها ثم ابدئي من جديد.";
}

/**
 * What stops the slide besides the form's own rules: her file being read again (`ready` false), a quote on another file
 * (`elsewhere`), a refusal on this file, or a form opened on another file.
 */
export function slideHeld(state: { ready: boolean; elsewhere: boolean; refusedOn?: string; openedOn?: string; file: string }): boolean {
  return !state.ready || state.elsewhere || state.refusedOn === state.file || drifted(state.openedOn, state.file);
}

/**
 * The outcome of a move, said against her file as read after it (NC355-93). A move answered from the server's record (a
 * lost answer sent again) can be older than a later change of team: the notice then says both, never that she is in the
 * team she was moved to. Until a read after the move succeeds, only the confirmed destination is said: a file kept from
 * before the move (a failed read) never names her current team.
 */
export function moveNotice(moved: { team: string; teamName: string; name: string },
  now: { team_id: string; team: string; loading: boolean; error?: string }): { tone: "success" | "warning"; message: string } {
  const to = moved.teamName ? ` «${moved.teamName}»` : "";
  if (now.error) return { tone: "success", message: `سُجّل نقل ${moved.name} إلى${to || " فريق آخر"}. لم يُقرأ ملفها بعد النقل، فيظهر فريقها الحالي بعد تحديثه.` };
  if (now.loading || now.team_id === moved.team) return { tone: "success", message: `انتقلت ${moved.name} إلى فريقها الجديد${to}.` };
  return {
    tone: "warning",
    message: `سُجّل نقل ${moved.name} إلى${to || " فريق آخر"} بهذه العملية، ثم تغيّر فريقها بعدها: هي الآن في «${now.team}».`,
  };
}

/** The two money cards on her file. */
export type MoneyCard = "reward" | "voucher";
export type Sending = Record<MoneyCard, boolean>;

/** A card's send as the other card sees it: in flight, or its answer lost and its receipt not yet found (NC355-95). */
export const sendOpen = (phase: string, busy: boolean) => busy || phase === "unsure";

/**
 * A card's send opened or closed. While one is open the other card waits; once it closes (a receipt, a refusal, or a
 * receipt found after a lost answer) every balance preview is asked again (`ended`), whatever the outcome.
 */
export function sendingChanged(cur: Sending, card: MoneyCard, open: boolean): { next: Sending; ended: boolean } {
  if (cur[card] === open) return { next: cur, ended: false };
  return { next: { ...cur, [card]: open }, ended: !open };
}

/**
 * Why a card waits, in her words; empty when it can be sent. Her file being read again or not read, or the other
 * card's send still open: its outcome moves the balance this card would spend.
 */
export function moneyWait(card: MoneyCard, state: { loading: boolean; error: string; sending: Sending }): string {
  if (state.error) return "تعذّر تحديث ملفها؛ الإرسال ينتظر قراءته من جديد.";
  if (state.loading) return "جارٍ قراءة ملفها من جديد؛ الإرسال ينتظرها.";
  const other: MoneyCard = card === "reward" ? "voucher" : "reward";
  if (state.sending[other]) return card === "reward"
    ? "القسيمة قيد الإرسال أو التحقق؛ المكافأة تنتظر نتيجتها ثم رصيداً جديداً."
    : "المكافأة قيد الإرسال أو التحقق؛ القسيمة تنتظر نتيجتها ثم رصيداً جديداً.";
  return "";
}

// NC355-99: a reward or voucher whose answer is not confirmed outlives its card. Opening another form on her file, going
// back to the team or closing the app unmounts the card; its operation id and draft stay here and on this phone, so the
// card comes back on its receipt check with the same id. The server replays an id it already has, so asking again never
// moves money twice. An entry leaves only with the receipt; a server answer that nothing was made keeps the id for the
// next send (a late arrival of the first one still replays).
// The store belongs to one signed-in supervisor (NC355-100). Every card binds its calls to the session it mounted in: a
// call from a session that has since closed is refused or does nothing, so it never sends, and never writes into another
// session's store. Writes for one supervisor are queued across her sessions, and a new session reads only after the
// writes still on their way, so an id written as the app closed is read back when it opens again. The cards wait until
// the store is read (a failed read keeps what the phone has, writes nothing and offers a retry), and a send leaves only
// once its id is written on the phone, by a session that is still the current one.
export type MoneyDraftValues = Record<string, string | number>;
/** What a send asked for under its id: a receipt is hers only if it matches (NC355-103). */
export type MoneySent = { amount: number; note: string; days?: number; code?: string; team?: string };
export type PendingMoney = { key: string; draft: MoneyDraftValues; sent?: MoneySent; openedOn?: string; unsure: boolean };
export type PendingStore = Record<string, PendingMoney>;
/** How a send under one id ended, for the card that shows it: its receipt, or the server's refusal (NC355-105/107). */
export type Landing = { key: string; receipt: unknown; other: boolean } | { key: string; refused: string };
/** Her place on the phone: the operations not yet ended, and the outcomes no card has shown yet (NC355-105). */
export type MoneyStore = { pending: PendingStore; unseen: Record<string, Landing> };
/** Read takes the earlier shape too, which held the operations alone. */
export type PendingPersist = { read: () => Promise<MoneyStore | PendingStore | null | undefined>; write: (all: MoneyStore) => Promise<void> };
export type PendingStatus = "none" | "reading" | "ready" | "failed";

export const pendingSlot = (card: MoneyCard, member: string) => `${card}:${member}`;

type Session = { id: number; owner: string; persist: PendingPersist; status: PendingStatus };
const pending = new Map<string, PendingMoney>();
let session: Session | undefined;
let opened = 0;
// Per supervisor, the last write queued on her place on the phone, whichever session queued it.
const queued = new Map<string, Promise<unknown>>();
// NC355-103: a request belongs to its slot, not to the card that sent it. While it is on its way, a card mounted again on
// that slot shows it on its way and asks nothing: a lookup then can find nothing yet and leave the form open on its id.
// Its receipt is kept here, for the card on screen.
// An outcome is kept until a card shows it: one that came while no card was on screen (the transfer form open, or her file
// closed) is shown once by the next card on that slot, before anything else is sent from it (NC355-105), and a refusal
// with the id kept for her next send (NC355-107). It is kept on her place on the phone with her operations, so a restart
// before she returns still shows it, once, and only to her.
const flights = new Map<string, { key: string }>();
const landings = new Map<string, Landing & { seen: boolean }>();
const listeners = new Set<() => void>();
const changed = () => { for (const listener of listeners) listener(); };

// What her place holds, in either shape; anything unreadable in it is left out.
function heldOn(saved: MoneyStore | PendingStore | null | undefined): MoneyStore {
  if (!saved || typeof saved !== "object") return { pending: {}, unseen: {} };
  const store = saved as Partial<MoneyStore>;
  if (store.pending && typeof store.pending === "object")
    return { pending: store.pending, unseen: store.unseen && typeof store.unseen === "object" ? store.unseen : {} };
  return { pending: saved as PendingStore, unseen: {} };
}
const isLanding = (out: Landing | undefined): out is Landing => !!out && typeof out === "object" && typeof out.key === "string"
  && ("refused" in out ? typeof out.refused === "string" : "receipt" in out && !!out.receipt && typeof out.other === "boolean");

function readSession(s: Session) {
  s.status = "reading"; changed();
  // After every write already queued for her, so nothing on its way is missed.
  const before = queued.get(s.owner) ?? Promise.resolve();
  before.then(() => s.persist.read()).then((saved) => {
    if (session !== s) return;
    const held = heldOn(saved);
    for (const [slot, op] of Object.entries(held.pending))
      if (!pending.has(slot) && op && typeof op.key === "string" && op.draft && typeof op.draft === "object")
        pending.set(slot, { ...op, unsure: op.unsure !== false });
    for (const [slot, out] of Object.entries(held.unseen))
      if (!landings.has(slot) && isLanding(out)) landings.set(slot, { ...out, seen: false });
    s.status = "ready"; changed();
  }, () => {
    if (session !== s) return;
    s.status = "failed"; changed();
  });
}
// The current session's store, written after every write queued for her; resolves once the phone has it.
function writeSession(s: Session): Promise<void> {
  const unseen: Record<string, Landing> = {};
  for (const [slot, { seen, ...out }] of landings) if (!seen) unseen[slot] = out;
  const all: MoneyStore = { pending: Object.fromEntries(pending), unseen };
  const done = (queued.get(s.owner) ?? Promise.resolve()).then(() => s.persist.write(all));
  queued.set(s.owner, done.catch(() => {}));
  return done;
}
const live = (id: number) => !!session && session.id === id;

export const pendingMoney = {
  status: (): PendingStatus => session?.status ?? "none",
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  /** The session a card mounts in; its calls carry it. */
  current: (): number => session?.id ?? 0,
  /** Whether that session is still the current one. */
  live,
  /** At sign-in: this supervisor's store, read from her place on the phone. Another session's late answers are ignored. */
  open(owner: string, persist: PendingPersist) {
    pending.clear(); flights.clear(); landings.clear();
    session = { id: ++opened, owner, persist, status: "reading" };
    readSession(session);
  },
  /** After a failed read: read her place on the phone again. Nothing was written meanwhile. */
  retry() { if (session?.status === "failed") readSession(session); },
  /** Signed out or closed: nothing is carried to the next session. */
  close(owner: string) {
    if (session?.owner !== owner) return;
    session = undefined; pending.clear(); flights.clear(); landings.clear(); changed();
  },
  get: (slot: string): PendingMoney | undefined => pending.get(slot),
  /** Its request on its way, sent from this or an earlier mount of the card. */
  flying: (slot: string): { key: string } | undefined => flights.get(slot),
  /** How the last send of this slot ended, if no card has shown it yet. A refusal counts only while its id is the one
   *  kept for her next send. */
  unseen: (slot: string): Landing | undefined => {
    const kept = landings.get(slot);
    if (!kept || kept.seen) return undefined;
    if ("refused" in kept && (pending.get(slot)?.key !== kept.key || pending.get(slot)?.unsure)) return undefined;
    return kept;
  },
  /** A card showed it: it is not shown again, nor kept on the phone. */
  ack(slot: string, key: string) {
    const kept = landings.get(slot);
    if (kept?.key !== key || kept.seen) return;
    kept.seen = true; changed();
    if (session) void writeSession(session).catch(() => {});
  },
  /** A request leaves: it is on its way until it answers, whichever card is on screen meanwhile. */
  fly(id: number, slot: string, key: string, request: Promise<unknown>) {
    if (!live(id)) return;
    const flight = { key };
    flights.set(slot, flight); changed();
    const landed = () => { if (flights.get(slot) === flight) { flights.delete(slot); changed(); } };
    request.then(landed, landed);
  },
  /** Resolves once the phone has it and its session is still the current one; a send waits for this and does not leave
   *  otherwise. */
  async hold(id: number, slot: string, op: PendingMoney) {
    const s = session;
    if (!s || s.id !== id || s.status !== "ready") throw Error("pending_store_not_ready");
    const before = pending.get(slot);
    pending.set(slot, op);
    try { await writeSession(s); }
    catch (problem) {
      if (session === s && pending.get(slot) === op) { if (before) pending.set(slot, before); else pending.delete(slot); }
      throw problem;
    }
    // Closed while it was written: the next session reads it back on its receipt check; this one sends nothing.
    if (session !== s) throw Error("pending_session_closed");
  },
  /** Nothing was made with this id: kept for her next send, off its receipt check, but only while the operation is the
   *  very one the lookup asked about. A later send on it, a newer operation or its receipt wins over a late answer, and an
   *  entry its receipt ended is never brought back (NC355-102). */
  async notMade(id: number, slot: string, asked: PendingMoney | undefined, op: PendingMoney, refused?: string) {
    if (!asked || asked.key !== op.key || pending.get(slot) !== asked) return;
    // Nor while a request under it is on its way: nothing found then is not nothing made (NC355-103).
    if (flights.get(slot)?.key === op.key) return;
    await pendingMoney.hold(id, slot, op);
    // Why, kept with it for the card on screen, or the next one on this slot if none is (NC355-107).
    const s = session;
    if (refused === undefined || !s || s.id !== id || pending.get(slot) !== op) return;
    landings.set(slot, { key: op.key, refused, seen: false }); changed();
    await writeSession(s).catch(() => {});
  },
  /** Only the receipt of this very id ends it, in the session that sent it. A later session finds it on its check. The
   *  receipt is kept for the card on screen, with whether it is of another payload than the one last sent. */
  async settle(id: number, slot: string, key: string, landed?: { receipt: unknown; other: boolean }) {
    const s = session;
    if (!s || s.id !== id || s.status !== "ready" || pending.get(slot)?.key !== key) return;
    pending.delete(slot);
    if (landed) { landings.set(slot, { key, ...landed, seen: false }); changed(); }
    await writeSession(s).catch(() => {});
  },
};

/** Why the money cards are not shown yet: the store is read, or could not be (NC355-99). Empty once ready. */
export function pendingWait(status: PendingStatus): string {
  if (status === "failed") return "تعذّر قراءة المكافآت والقسائم المعلّقة على هذا الهاتف؛ لا يُرسل شيء قبل قراءتها.";
  if (status === "ready") return "";
  return "جارٍ قراءة المكافآت والقسائم المعلّقة على هذا الهاتف…";
}

/** Whether a receipt answers the send it is checked against: the same amount and message, and for a voucher the same
 *  validity and code, all on the same team. Under one id the server keeps one operation, the first it made: a receipt of another payload is
 *  that earlier one, never an acknowledgement of a changed amount (NC355-103). Unknown: taken as hers. */
export function receiptMatches(receipt: { amount: number; message: string | null; valid_days?: number; code?: string | null; team_id?: string },
  sent: MoneySent | undefined): boolean {
  if (!sent) return true;
  const cents = (value: number) => Math.round(Number(value) * 100);
  if (cents(receipt.amount) !== cents(sent.amount)) return false;
  if ((receipt.message ?? "").trim() !== sent.note.trim()) return false;
  if (sent.days !== undefined && Number(receipt.valid_days) !== sent.days) return false;
  if (sent.code !== undefined && (receipt.code ?? "") !== sent.code.trim()) return false;
  // Made on another team than the one this send was on: an earlier send, even with the same amount and message (NC355-104).
  if (sent.team !== undefined && (receipt.team_id ?? "") !== sent.team) return false;
  return true;
}

/** A request from an earlier mount is still on its way: the card waits for its answer (NC355-103). */
export function awayNotice(card: MoneyCard): string {
  return card === "reward"
    ? "المكافأة التي أرسلتِها في طريقها؛ ننتظر ردّها قبل أي خطوة."
    : "القسيمة التي أرسلتِها في طريقها؛ ننتظر ردّها قبل أي خطوة.";
}

/** The receipt found under this id is of an earlier send with another payload: the new one was not sent (NC355-103). */
export function earlierNotice(card: MoneyCard): string {
  return card === "reward"
    ? "هذا إيصال مكافأة سابقة بالرقم نفسه، ولم تُرسل المكافأة الجديدة. أرسليها مكافأةً جديدة إن أردتِ."
    : "هذا إيصال قسيمة سابقة بالرقم نفسه، ولم تُرسل القسيمة الجديدة. أرسليها قسيمةً جديدة إن أردتِ.";
}

/** Her own check found nothing made under this id: nothing was spent, and the id stays for her send (NC355-107). */
export function notMadeNotice(card: MoneyCard): string {
  return card === "reward"
    ? "لم تُصرف المكافأة: لا عملية بهذا الرقم على النظام. أرسليها حين تريدين؛ لن تُصرف مرتين."
    : "لم تُحجز القسيمة: لا عملية بهذا الرقم على النظام. أرسليها حين تريدين؛ لن تُحجز مرتين.";
}

export function unsureNotice(card: MoneyCard): string {
  return card === "reward"
    ? "لم نتأكد من وصول المكافأة. تحقّقي قبل أي إرسال جديد؛ لن تُصرف مرتين."
    : "لم نتأكد من وصول القسيمة. تحقّقي قبل أي إرسال جديد؛ لن تُحجز مرتين.";
}
