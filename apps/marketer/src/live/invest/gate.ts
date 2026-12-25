// The feature gate of «استثماري». Pure, no React (tests/invest-gate.test.ts).
//
// - `invest_home()` missing on the server (PGRST202 / 42883 / 404), switched off (`enabled: false`) or refused with
//   NC403: the product behaves exactly as before the section existed (the «قيد الإعداد» introduction, no entry for a
//   supervisor). Production does not change until the owner switches the section on.
// - Switched off AFTER people put money in it: the server answers `stopped: true` with the wallet for a person who
//   still has a balance, a participation or an open deposit request. She keeps a limited hub (her figures, statement,
//   participations, deposit requests to cancel, the transfer back to her financial balance); nothing new is offered.
// - Whether the section was open the last time this account read it is remembered on the phone, so a later visit starts
//   with the hub's own skeleton instead of flashing the introduction; an account that never saw it open keeps the
//   introduction while the first answer is on its way, and when that answer cannot be read at all.
import type { InvestHome, OpenHome } from "./types.ts";

export type Failure = { code?: string; status?: number; message?: string; connection?: boolean };
export type Gate =
  | { k: "off" }
  | { k: "ineligible"; reason: string }
  | { k: "open"; home: OpenHome }
  | { k: "error"; message: string; connection: boolean };

export const investGateKey = (owner: string) => "invest.gate." + owner;
export const investHideKey = (owner: string) => "invest.hide." + owner;

/** The server is older than the app: the function is not there. */
export const missingFunction = (failure: Failure) => failure.code === "PGRST202" || failure.code === "42883" || failure.status === 404;
export const switchedOff = (failure: Failure) => failure.code === "NC403";

const isOpen = (home: InvestHome): home is OpenHome =>
  !!home.wallet && !!home.features && !!home.financial && Number.isFinite(Number(home.wallet.available));

/** Money or funded principal still sits in the wallet (an account that was eligible and no longer is). */
const holdsWallet = (home: InvestHome) =>
  !!home.wallet && [home.wallet.available, home.wallet.held, home.wallet.active_principal, home.wallet.pending_deposits].some((n) => Number(n) > 0);
export const financialDeposit = (home: Pick<InvestHome, "role" | "financial_deposit">) =>
  home.role === "marketer" || (home.role === "supervisor" && home.financial_deposit === true);

/**
 * The account is no longer eligible but still holds a wallet: the server keeps `to_wallet` transfers and every read
 * open to it, so the section opens for following what is hers and moving the available money out, and nothing else
 * (no deposit, no new participation).
 */
export const limitedHome = (home: Pick<InvestHome, "eligible" | "enabled" | "stopped">) => home.eligible !== true || stoppedHome(home);
/** The section is switched off and the server says this person still has money in it. */
export const stoppedHome = (home: Pick<InvestHome, "enabled" | "stopped">) => home.enabled !== true && home.stopped === true;
const ineligibleReason = (home: InvestHome) => (typeof home.reason === "string" && home.reason.trim()) || "هذا القسم غير متاح لحسابكِ حالياً.";

/** What an answer of `invest_home()` means. Anything unreadable counts as off: nothing new is shown on a guess. */
export function readGate(data: unknown): Gate {
  if (!data || typeof data !== "object") return { k: "off" };
  const home = data as InvestHome;
  if (home.enabled !== true) return stoppedHome(home) && isOpen(home) ? { k: "open", home } : { k: "off" };
  if (home.eligible !== true) return isOpen(home) && holdsWallet(home) ? { k: "open", home } : { k: "ineligible", reason: ineligibleReason(home) };
  return isOpen(home) ? { k: "open", home } : { k: "off" };
}

/** What a failed read means: missing or switched off is «off»; anything else is unknown (an error to retry). */
export function failedGate(failure: Failure): Gate {
  if (missingFunction(failure) || switchedOff(failure)) return { k: "off" };
  return { k: "error", connection: !!failure.connection || !failure.status || failure.status >= 500,
    message: failure.connection || !failure.status || failure.status >= 500 ? "تعذّر الاتصال بالنظام. تحققي من الإنترنت وأعيدي المحاولة." : failure.message || "تعذّر فتح القسم الآن." };
}

export type GateView = "intro" | "skeleton" | "hub" | "ineligible" | "error";

/**
 * What the «استثماري» tab draws.
 * `gate`: the latest answer (undefined while the first one is on its way). `remembered`: the section was open the last
 * time this account read it on this phone. `cached`: a home read earlier in this session.
 */
export function gateView(gate: Gate | undefined, remembered: boolean, cached: boolean): GateView {
  if (!gate) return cached ? "hub" : remembered ? "skeleton" : "intro";
  if (gate.k === "open") return "hub";
  if (gate.k === "off") return "intro";
  if (gate.k === "ineligible") return "ineligible";
  // The read failed: keep what she had (marked as not current); never invent the section for an account that has not seen it.
  return cached ? "hub" : remembered ? "error" : "intro";
}

/** Whether a supervisor's surface offers the entry at all: only once the server says the section is open for her. */
export const leaderEntry = (gate: Gate | undefined, cached: boolean) => gate?.k === "open" || (gate?.k === "error" && cached);
