import type { WalletFilter, WalletStatement } from "../../storefront/walletRecords";

// What the money screens keep while she steps away, in memory only (never on disk: a draft holds a recipient's name and
// phone). Kept pure so the node tests read it.
//
// - The wallet's place: a linked receipt (an internal transfer with the investment wallet) opens over the wallet and
//   Back remounts it. Without this, she came back to an empty search, the first filter, the top of the list and a
//   skeleton. It is written when she leaves for the receipt, read once on the way back and then forgotten.
// - The pickup composer's draft: closing the composer before sending no longer loses what she wrote; reopening it
//   offers it again, on the furthest step it can honestly show. Sent, or reset with «بدء طلب جديد», it is forgotten.

export type WalletPlace = {
  query: string;
  period: "all" | "week" | "month";
  filter: WalletFilter;
  pickupFilter: string;
  /** The record whose details were open (`family:id`, the list's key), reopened on the way back. */
  reopen: string | null;
  /** The two lists' resting scroll offsets. */
  offset: { statement: number; pickups: number };
  /** The statement as it was, shown at once while a quiet refresh reads it again. */
  statement: WalletStatement | null;
  at: number;
};

/** How long a kept place counts as «the way back»; later, the wallet opens as a new visit. */
export const WALLET_RETURN_MS = 30 * 60_000;

const places = new Map<string, WalletPlace>();

export function writeWallet(owner: string, place: Omit<WalletPlace, "at">, at: number = Date.now()) {
  places.set(owner, { ...place, offset: { ...place.offset }, at });
}

export function readWallet(owner: string): WalletPlace | undefined {
  return places.get(owner);
}

export function forgetWallet(owner: string) {
  places.delete(owner);
}

/** The kept place when it is still the way back, otherwise null. */
export function walletReturn(place: WalletPlace | undefined, now: number): WalletPlace | null {
  return place && now - place.at <= WALLET_RETURN_MS ? place : null;
}

// ---- The pickup composer --------------------------------------------------------------------------------------------

export type ComposerStep = "delivery" | "amount" | "confirm";
type ComposerShape = { needsArea: boolean; retry: boolean };

/** The composer's steps: a request being verified has only its confirmation; without a delivery fee there is no
 *  delivery step. */
export function composerSteps({ needsArea, retry }: ComposerShape): ComposerStep[] {
  return retry ? ["confirm"] : needsArea ? ["delivery", "amount", "confirm"] : ["amount", "confirm"];
}

/** The step Back returns to, or null on the first step (Back then closes the composer). */
export function composerBack(step: ComposerStep, shape: ComposerShape): ComposerStep | null {
  const steps = composerSteps(shape);
  const at = steps.indexOf(step);
  return at > 0 ? steps[at - 1] : null;
}

/** Where a kept draft reopens: the step it was on, unless an earlier step is no longer complete (the balance moved under
 *  her amount, an area was removed), then that step. A step that no longer exists falls to the first step. */
export function resumeStep(step: ComposerStep, { needsArea, retry, deliveryReady, amountReady }: ComposerShape & { deliveryReady: boolean; amountReady: boolean }): ComposerStep {
  const steps = composerSteps({ needsArea, retry });
  const target = steps.includes(step) ? step : steps[0];
  for (const each of steps) {
    if (each === target) return each;
    if (each === "delivery" && !deliveryReady) return each;
    if (each === "amount" && !amountReady) return each;
  }
  return target;
}

export type PickupDraft = {
  /** The amount as a plain figure. */
  value: string;
  area: string;
  province: string;
  name: string;
  phone: string;
  alternatePhone: boolean;
  note: string;
  step: ComposerStep;
};

const drafts = new Map<string, PickupDraft>();

/** One draft per account (the wallet's storage key carries the owner) and per request: a new request, or the edit of
 *  one request. */
export function draftKeyFor(storageKey: string, editingId?: string) {
  return editingId ? `${storageKey}#edit:${editingId}` : `${storageKey}#new`;
}

export function readDraft(key: string): PickupDraft | undefined {
  return drafts.get(key);
}

export function writeDraft(key: string, draft: PickupDraft) {
  drafts.set(key, { ...draft });
}

export function forgetDraft(key: string) {
  drafts.delete(key);
}

/** Worth keeping only when she wrote or chose something: the form as it opened, or merely moved through, is not a draft. */
export function draftWorthKeeping(draft: PickupDraft, opened: PickupDraft) {
  return draft.value !== opened.value || draft.area !== opened.area || draft.province !== opened.province
    || draft.name.trim() !== opened.name.trim() || draft.phone !== opened.phone || draft.note.trim() !== opened.note.trim();
}
