// Only the server assembles an actor, from a fresh session and the selected membership.
// Every tool in v1 is read-only. No text, customer data, media or tool names from a model.
const roles = ["marketer", "supervisor", "owner"] as const;
const platforms = ["android", "ios", "web"] as const;

export type Actor = {
  account: string;
  role: typeof roles[number];
  team: string;
  store: string;
  environment: "lab";
  platform: typeof platforms[number];
  appVersion: string;
  country: string;
};

// Keep the purpose list in sync with nature_ai_permissions. Granting assistant access
// does not grant reminders. Neither purpose permits a raw transcript or recipient data.
export const PURPOSES = {
  assistant: ["caseId", "factId", "draftId"],
  reminder: ["reminderId", "dueAt"],
} as const;
export type Purpose = keyof typeof PURPOSES;

export const FACTS = {
  "sale.review": { sourceId: "sales.order-review.v1", claim: "راجعي بنود السلة وأكّدي الطلب من شاشة الطلب الأصلية." },
  "delivery.quote": { sourceId: "sales.delivery.v1", claim: "حدّدي وجهة التوصيل حتى تطلبي الأجرة من شاشة الطلب." },
  "stock.confirm": { sourceId: "sales.availability.v1", claim: "تأكّدي من توفّر الخيار والكمية عند مراجعة الطلب." },
} as const;
export type FactId = keyof typeof FACTS;

export type Task =
  | { skill: "sale.prepare"; version: 1; input: { draftId: string } }
  | { skill: "lab.simulate"; version: 1; input: { caseId: number } }
  | { skill: "knowledge.read"; version: 1; input: { factId: FactId } }
  | { skill: "provider.check"; version: 1; input: Record<string, never> };
export type Skill = Task["skill"];

// Units are synthetic lab counters only. Monetary cost cannot be incurred by these tools.
const readOnly = {
  version: 1, roles, scope: "current_membership", consent: "assistant",
  rollback: "manual", units: 0, maxCost: 0,
} as const;
export const SKILLS = {
  // Synthetic units pay for a single prepared draft. Corrections, repricing and copying stay local.
  "sale.prepare": { ...readOnly, roles: ["marketer", "supervisor"], input: ["draftId"], output: "draft_receipt", source: "seller_quote", units: 2 },
  "lab.simulate": { ...readOnly, input: ["caseId"], output: "simulation", source: "fixtures", units: 1 },
  "knowledge.read": { ...readOnly, input: ["factId"], output: "fact_or_missing", source: "approved_knowledge" },
  "provider.check": {
    ...readOnly, roles: ["owner"], scope: "management", consent: "owner_check",
    input: [], output: "health", source: "connector",
  },
} as const satisfies Record<Skill, unknown>;

export type Config = {
  revision: number;
  enabled: boolean;
  accounts: string[];
  roles: string[];
  platforms: string[];
  appVersions: string[];
  skills: string[];
  provider: "simulation" | "openai";
  model: string;
  providerEnabled: boolean;
  imagesEnabled: boolean;
  countries: string[];
  dataKinds: string[];
};

export const CLOSED_POLICY: Config = {
  revision: 0, enabled: false, accounts: [], roles: [], platforms: [], appVersions: ["1.0.0"], skills: [],
  provider: "simulation", model: "simulation", providerEnabled: false, imagesEnabled: false,
  countries: [], dataKinds: [],
};

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

// Read only the current scope's database projection, never a grant provided by a client.
export function hasConsent(permissions: unknown, purpose: Purpose, nowMs = Date.now()): boolean {
  if (!object(permissions) || !Object.hasOwn(PURPOSES, purpose) || !Object.hasOwn(permissions, purpose)) return false;
  const record = permissions[purpose];
  if (!object(record) || typeof record.grantedAt !== "string" || typeof record.expiresAt !== "string") return false;
  return Date.parse(record.grantedAt) <= nowMs && nowMs < Date.parse(record.expiresAt);
}

function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return object(value) && Reflect.ownKeys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}

function member<T extends readonly string[]>(values: T, key: unknown): key is T[number] {
  return typeof key === "string" && values.includes(key);
}

function list(value: unknown, test: (key: string) => boolean): value is string[] {
  return Array.isArray(value) && value.length <= 100 && new Set(value).size === value.length &&
    value.every((key) => typeof key === "string" && test(key));
}

const identifier = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,127}$/.test(s);
const country = (s: unknown): s is string => typeof s === "string" && /^[A-Z]{2}$/.test(s);
const appVersion = (s: unknown): s is string =>
  typeof s === "string" && /^v?\d{1,8}(?:\.\d{1,8}){0,2}(?:-[A-Za-z0-9.-]{1,24})?$/.test(s);

export function validatePolicy(raw: unknown): raw is Config {
  return exact(raw, Object.keys(CLOSED_POLICY)) &&
    typeof raw.revision === "number" && Number.isSafeInteger(raw.revision) && raw.revision >= 0 &&
    typeof raw.enabled === "boolean" && typeof raw.providerEnabled === "boolean" && typeof raw.imagesEnabled === "boolean" &&
    list(raw.accounts, identifier) && list(raw.roles, (x) => member(roles, x)) &&
    list(raw.platforms, (x) => member(platforms, x)) && list(raw.appVersions, appVersion) &&
    list(raw.skills, (x) => Object.hasOwn(SKILLS, x)) && list(raw.countries, country) &&
    list(raw.dataKinds, (x) => x === "health") && member(["simulation", "openai"], raw.provider) &&
    typeof raw.model === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/.test(raw.model);
}

export function parseTask(raw: unknown): Task {
  if (exact(raw, ["skill", "version", "input"]) && raw.version === 1) {
    const { skill, version, input } = raw;
    if (skill === "sale.prepare" && exact(input, SKILLS[skill].input) &&
        typeof input.draftId === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(input.draftId)) {
      return {skill, version, input: {draftId:input.draftId}};
    }
    if (skill === "lab.simulate" && exact(input, SKILLS[skill].input)) {
      const caseId = input.caseId;
      if (typeof caseId === "number" && Number.isInteger(caseId) && caseId >= 1 && caseId <= 30) {
        return { skill, version, input: { caseId } };
      }
    }
    if (skill === "knowledge.read" && exact(input, SKILLS[skill].input)) {
      const factId = input.factId;
      if (typeof factId === "string" && Object.hasOwn(FACTS, factId)) {
        return { skill, version, input: { factId: factId as FactId } };
      }
    }
    if (skill === "provider.check" && exact(input, SKILLS[skill].input)) return { skill, version, input: {} };
  }
  // Keep both errors and telemetry independent of the failed input.
  throw new Error("invalid_task");
}

function validActor(a: Actor): boolean {
  return a?.environment === "lab" && member(roles, a.role) && member(platforms, a.platform) &&
    identifier(a.account) && identifier(a.team) && identifier(a.store) && country(a.country) && appVersion(a.appVersion);
}

// A control-plane allowlist can narrow this server boundary, never expand it.
// The only external payload in v1 is a model availability check with no user data.
function allowExternal(policy: Config, actor: Actor, kind: string): boolean {
  return kind === "health" && policy.provider === "openai" && policy.providerEnabled === true &&
    actor.role === "owner" && actor.country !== "SY" && actor.country !== "XX" &&
    policy.countries.includes(actor.country) && policy.dataKinds.includes(kind);
}

export function authorizeTask(task: Task, actor: Actor, config: Config):
  { ok: true; units: number } | { ok: false; reason: string } {
  if (!validatePolicy(config) || !config.enabled) return { ok: false, reason: "disabled" };
  if (!validActor(actor) || !config.accounts.includes(actor.account) || !config.roles.includes(actor.role) ||
    !config.platforms.includes(actor.platform) || !config.appVersions.includes(actor.appVersion)) {
    return { ok: false, reason: "outside_sample" };
  }
  try {
    parseTask(task);
  } catch {
    return { ok: false, reason: "invalid_task" };
  }
  const rule = SKILLS[task.skill];
  if (!config.skills.includes(task.skill) || !member(rule.roles, actor.role)) {
    return { ok: false, reason: "skill_disabled" };
  }
  if (task.skill === "provider.check" && config.provider !== "simulation" && !allowExternal(config, actor, "health")) {
    return { ok: false, reason: "provider_unavailable" };
  }
  return { ok: true, units: rule.units };
}

// A human approval is bound to a particular source revision. Template changes must rotate sourceId.
// This result is the complete public projection; never spread a database record into a response.
export function readFact(raw: unknown, factId: string, nowMs = Date.now()) {
  const known = Object.hasOwn(FACTS, factId);
  const missing = { kind: "missing", open: "knowledge", factId: known ? factId : null } as const;
  if (!known || !object(raw) || raw.id !== factId || raw.claim !== factId ||
    raw.approved !== true || !identifier(raw.approvedBy) ||
    typeof raw.version !== "number" || !Number.isSafeInteger(raw.version) || raw.version < 1 ||
    typeof raw.validUntil !== "string" || !Number.isFinite(new Date(nowMs).getTime())) return missing;
  const template = FACTS[factId as FactId];
  const expires = Date.parse(raw.validUntil);
  if (template.sourceId !== raw.sourceId || !Number.isFinite(expires) || expires <= nowMs) return missing;
  return {
    kind: "fact", claim: template.claim,
    source: {
      id: template.sourceId, version: raw.version, readAt: new Date(nowMs).toISOString(),
      validUntil: new Date(expires).toISOString(), currency: null,
    },
  } as const;
}
