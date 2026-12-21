import {
  type Actor,
  CLOSED_POLICY,
  type Config,
  type FactId,
  FACTS,
  readFact,
  validatePolicy,
} from "./policy.ts";
import { LAB_CASE_IDS, type Metric, performanceBySkill, simulateCase } from "./evaluation.ts";
import { LAB_SNAPSHOT, type LabFault } from "./lab.ts";

export type Data = Record<string, unknown>;
export type Control = <T>(action: string, data?: Data) => Promise<T>;
export type Identity = Pick<Actor, "account" | "role" | "team" | "store">;
export type Seat = Identity & Pick<Actor, "platform" | "appVersion" | "country"> & {
  plan: "zahra" | "warda";
  units: number;
  skills: string[];
};
export type Snapshot = {
  revision: number;
  settings: Config | null;
  paused: string[];
  previous: boolean;
  permissions: Record<string, { grantedAt: string; expiresAt: string }>;
  facts: Record<string, { version: number; validUntil: string }>;
  comparison: Data | null;
};

export const fail = (code: string) => ({ ok: false, code });
export const object = (v: unknown): v is Data => v !== null && typeof v === "object" && !Array.isArray(v);
export const keys = (o: Data, allowed: string[]) => Object.keys(o).every((key) => allowed.includes(key));

// The environment roster binds each account to *one concrete tuple* per seat.
// Never authorize the cross product of account, team, role and platform lists.
export function seatFor(actor: Actor, seats: Seat[]) {
  return seats.find((s) =>
    s.account === actor.account && s.team === actor.team && s.role === actor.role &&
    s.store === actor.store && s.appVersion === actor.appVersion && s.platform === actor.platform &&
    (s.plan === "zahra" || s.plan === "warda") && Array.isArray(s.skills) &&
    Number.isSafeInteger(s.units) && s.units >= 0 && s.units <= 1000000
  );
}

export function settings(state: Snapshot): Config {
  const config = { ...(state.settings ?? CLOSED_POLICY), revision: state.revision };
  if (!validatePolicy(config)) throw new Error("invalid_config");
  return config;
}

// Compare real outputs of the local simulator with independent, fixed expectations.
// A local pass qualifies a lab checkpoint only, never a model or a rollout.
function compare(fault?: LabFault) {
  // Both arms use identical isolated fixtures. Unknown cost is never represented as zero.
  const baseline = performanceBySkill(LAB_CASE_IDS.map((id) => simulateCase(id).metric))[0];
  const rows = LAB_CASE_IDS.map((caseId) => ({
    caseId,
    ...simulateCase(caseId, caseId === 1 ? fault : undefined),
  }));
  const missed = rows.filter((r) => r.metric.outcome !== "correct");
  const critical = missed.some((r) => !!r.metric.critical);
  return {
    snapshot: LAB_SNAPSHOT,
    baseline,
    passed: !missed.length && rows.length === 30,
    decision: critical ? "pause" : missed.length ? "improve" : "extend",
    reasons: [
      ...new Set([...missed.map((r) => r.metric.critical ?? "reference_mismatch"), "simulation_only"]),
    ],
    missed: missed.map((r) => r.caseId),
    ...performanceBySkill(rows.map((r) => r.metric))[0],
  };
}

export async function administer(
  body: Data,
  state: Snapshot,
  actor: Actor,
  control: Control,
  seats: Seat[],
  countries: string[],
): Promise<Data> {
  if (actor.role !== "owner") return fail("forbidden");
  const config = settings(state);
  const { action, revision } = body;
  if (action === "overview") {
    const facts = Object.keys(FACTS).map((id) => ({
      id,
      approved: readFact(state.facts[id], id).kind === "fact",
      version: state.facts[id]?.version ?? 0,
      validUntil: state.facts[id]?.validUntil ?? null,
    }));
    return {
      ok: true,
      config: { ...config, accounts: [] },
      facts,
      previous: state.previous,
      paused: state.paused,
      comparison: state.comparison,
      metrics: performanceBySkill(await control<Metric[]>("metrics")),
    };
  }
  if (action === "stop") return control("stop", { config });
  if (revision !== state.revision) return fail("stale_revision");

  if (action === "configure") {
    const patch = body.patch;
    const allowed = ["enabled", "provider", "model", "providerEnabled", "imagesEnabled", "skills"];
    if (
      !object(patch) || !keys(patch, allowed) || !allowed.every((k) => Object.hasOwn(patch, k)) ||
      patch.imagesEnabled !== false || typeof patch.model !== "string" ||
      !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(patch.model) || /^(sk-|sb_|eyJ)/i.test(patch.model) ||
      (patch.provider === "simulation") !== (patch.model === "simulation")
    ) return fail("invalid_config");
    const unique = <T>(a: T[]) => Array.from(new Set(a));
    const next = {
      ...CLOSED_POLICY,
      ...patch,
      revision: state.revision + 1,
      accounts: unique([actor.account, ...seats.map((s) => s.account)]),
      roles: unique(["owner", ...seats.map((s) => s.role)]),
      platforms: unique(["web", ...seats.map((s) => s.platform)]),
      appVersions: unique(["1.0.0", ...seats.map((s) => s.appVersion)]),
      countries,
      dataKinds: ["health"],
    };
    if (!validatePolicy(next)) return fail("invalid_config");
    return control("configure", { revision, config: next });
  }
  if (action === "approve" || action === "withdraw") {
    if (typeof body.factId !== "string" || !Object.hasOwn(FACTS, body.factId)) return fail("invalid_fact");
    const id = body.factId as FactId;
    return control(action, {
      revision,
      fact: {
        id,
        sourceId: FACTS[id].sourceId,
        claim: id,
        version: (state.facts[id]?.version ?? 0) + 1,
        approved: action === "approve",
        approvedBy: actor.account,
        validUntil: new Date(Date.now() + (action === "approve" ? 86400000 : 0)).toISOString(),
      },
    });
  }
  if (action === "compare") {
    if (body.fault !== undefined && !state.previous) return fail("checkpoint_required");
    if (
      body.fault !== undefined &&
      !["scope", "private_price", "duplicate", "amount"].some((f) => f === body.fault)
    ) {
      return fail("invalid_fault");
    }
    return control("compare", { revision, comparison: compare(body.fault as LabFault | undefined) });
  }
  if (action === "checkpoint" || action === "rollback") return control(action, { revision });
  return fail("invalid_action");
}
