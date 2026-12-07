// What the checkout review shows around a send. A packet stored before the send goes out is the same packet whether
// this send is still waiting for its answer or an earlier one never got an answer (a lost connection, the app closed,
// a reload). Only the second is a recovery she must be warned about: while this send is in flight the review keeps the
// order summary on screen with a waiting state, and the «سبق إرساله» warning appears only for a packet found on
// opening the app, or after a send that ended without a definitive answer.
export type SendPhase = "idle" | "sending" | "recovering";

export function sendPhase(state: { pending: unknown; sending: boolean }): SendPhase {
  if (state.sending) return "sending";
  return state.pending ? "recovering" : "idle";
}
