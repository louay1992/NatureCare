import { rpc, ServerError } from "../../api";

type DrawAction = "view" | "deposit" | "claim" | "replay";
type Phase = "scheduled" | "open" | "grace" | "locked" | "held" | "away" | "paused";
export type DrawState = {
  now?: string;
  /** Local launch hint from an authenticated coupon link. Never sent to the RPC. */
  ticketFocus?: { uid: string; history: boolean };
  activities?: {
    nextStart?: string | null;
    wheelEndsAt?: string | null;
    monthEndsAt?: string | null;
    wheelVisible?: boolean;
    monthVisible?: boolean;
    wheel: string | null;
    month: string | null;
    monthTitle: string | null;
    monthDone: number | null;
    monthTotal: number | null;
  };
  id: string | null;
  phase: Phase | null;
  active: boolean;
  waiting: number;
  count: number;
  cfg: null | {
    name: string;
    start: string;
    end: string;
    close: string;
    draw: string;
    show: string;
    prizes: { name: string; count: number; type: string }[];
  };
  tickets: { uid: string; code: string; deposited: boolean }[];
  result: { index: number; mine: boolean; fullName: string; code: string }[];
  rounds: { id: string; name: string; phase: Phase }[];
  played: boolean;
  watchAt: number;
};

const empty: DrawState = {
  id: null,
  phase: null,
  active: false,
  waiting: 0,
  count: 0,
  cfg: null,
  tickets: [],
  result: [],
  rounds: [],
  played: false,
  watchAt: 0,
};

const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

// The embedded document has no access to the Supabase session. Restrict its
// requests to the user's own coupons, replay cursor and prize delivery details.
export async function drawRequest(
  action: DrawAction,
  payload: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<DrawState> {
  const id = payload.id ?? null;
  const invalid = () => Error("تعذّر تحديد القرعة. أعيدي فتحها من مكافآتي.");
  if (id !== null && (typeof id !== "string" || !idPattern.test(id))) throw invalid();
  if (action !== "view" && !id) throw invalid();
  let data: Record<string, unknown>;
  switch (action) {
    case "view":
      data = {};
      break;
    case "deposit":
      if (payload.all === true) {
        // Only deposit what was visible when the user tapped, including on a retry.
        const { uids } = payload;
        if (!Array.isArray(uids) || !uids.length || uids.some((uid) => typeof uid !== "string" || !idPattern.test(uid)))
          throw invalid();
        data = { all: true, uids };
      } else if (typeof payload.uid === "string" && idPattern.test(payload.uid)) data = { uid: payload.uid };
      else throw invalid();
      break;
    case "claim":
      data = {};
      for (const key of ["name", "phone", "address"]) {
        const value = payload[key];
        if (typeof value === "string") data[key] = value.trim();
      }
      break;
    case "replay":
      if (!Number.isSafeInteger(payload.watchAt) || Number(payload.watchAt) < 0) throw invalid();
      data = { played: payload.played === true, watchAt: payload.watchAt };
      break;
    default:
      throw invalid();
  }
  let state: DrawState;
  try {
    state = await rpc<DrawState>("marketer_plus_draw", { p_action: action, p_campaign: id, p_data: data }, signal);
  } catch (error) {
    if (action === "view" && !id && error instanceof ServerError && error.code === "PGRST202") return empty;
    throw error;
  }
  if (
    !state ||
    (id && state.id !== id) ||
    !Array.isArray(state.rounds) ||
    !Array.isArray(state.tickets) ||
    !Array.isArray(state.result) ||
    (state.id && !Array.isArray(state.cfg?.prizes)) ||
    (state.phase !== "away" && state.result.length > 0) ||
    state.result.some((item) => !state.cfg?.prizes[item.index])
  )
    throw invalid();
  return state;
}
