import { type Actor, CLOSED_POLICY, type Config } from "./policy.ts";
import { type Control, type Data, fail, keys, object, type Seat, type Snapshot } from "./laboratory.ts";

// The signed-in seller is resolved from current business membership, never a request-supplied plan.
const webMarker = "web-sellers-v1";
const units = { marketer: 20, supervisor: 600 };
const localSkills = ["sale.prepare", "knowledge.read"];

export function webSeat(actor: Actor): Seat | undefined {
  if (actor.role === "owner" || actor.platform !== "web" || actor.store !== actor.account) return;
  return {
    ...actor, plan: actor.role === "supervisor" ? "warda" : "zahra",
    units: units[actor.role], skills: localSkills,
  };
}

function launched(policy: Config) {
  return policy.accounts.length === 1 && policy.accounts[0] === webMarker;
}

export function sellerPolicy(policy: Config, actor: Actor): Config {
  if (!launched(policy) || !webSeat(actor)) return CLOSED_POLICY;
  return {
    ...policy,
    accounts: [actor.account],
    appVersions: [actor.appVersion],
    provider: "simulation",
    providerEnabled: false,
    imagesEnabled: false,
  };
}

// A production owner can select roles or stop the service. No simulator, billing or provider controls.
export function webAdmin(body: Data, state: Snapshot, config: Config, control: Control): Promise<Data> | Data {
  if (!launched(config)) return fail("disabled");
  if (body.action === "overview") {
    return {
      ok: true, webRelease: true, units, paused: state.paused, facts: [], metrics: [],
      config: { revision: state.revision, enabled: config.enabled, roles: config.roles },
    };
  }
  if (body.action === "stop") return control<Data>("stop", { config });
  if (body.action !== "configure") return fail("forbidden");
  if (body.revision !== state.revision) return fail("stale_revision");
  const patch = body.patch;
  if (!object(patch) || !keys(patch, ["roles"]) || !Array.isArray(patch.roles) ||
    patch.roles.length < 1 || patch.roles.length > 2 || new Set(patch.roles).size !== patch.roles.length ||
    !patch.roles.every((r) => r === "marketer" || r === "supervisor")) return fail("invalid_config");
  if (state.paused.length) return fail("rollback_required");
  return control<Data>("configure", {
    revision: state.revision,
    config: {
      ...CLOSED_POLICY, revision: state.revision + 1, enabled: true, accounts: [webMarker],
      roles: patch.roles, platforms: ["web"], skills: localSkills,
    },
  });
}
