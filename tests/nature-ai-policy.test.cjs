const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  authorizeTask, CLOSED_POLICY, FACTS, hasConsent, parseTask, PURPOSES, readFact, SKILLS, validatePolicy,
} = require("../supabase/functions/nature-ai/policy.ts");

const actor = {
  account: "operator", role: "owner", environment: "lab", country: "XX", team: "cedar", store: "studio",
  platform: "web", appVersion: "1.0.0",
};
const enabled = {
  ...CLOSED_POLICY, enabled: true, accounts: [actor.account], roles: ["marketer", "supervisor", "owner"],
  skills: Object.keys(SKILLS), platforms: ["web", "android"],
};
const simulation = { skill: "lab.simulate", version: 1, input: { caseId: 4 } };
const fact = { skill: "knowledge.read", version: 1, input: { factId: "sale.review" } };
const probe = { skill: "provider.check", version: 1, input: {} };

test("NatureCare AI v1 accepts only registered skills and projections, including older supported clients", () => {
  for (const task of [simulation, fact, probe]) {
    assert.deepEqual(parseTask(task), task);
    assert.equal(SKILLS[task.skill].version, task.version);
    assert.equal(SKILLS[task.skill].maxCost, 0);
    assert.equal(SKILLS[task.skill].rollback, "manual");
    assert.equal(authorizeTask(task, actor, { ...enabled, appVersions: ["1.0.0", "1.0.1"] }).ok, true);
    assert.equal(authorizeTask(task, actor, { ...enabled, appVersions: ["1.0.1"] }).ok, false);
  }
  for (const caseId of [1, 30]) assert.equal(parseTask({ ...simulation, input: { caseId } }).input.caseId, caseId);
  const bad = [
    null, [], {}, { ...simulation, price: 0 }, { ...simulation, version: "1" }, { ...simulation, version: 2 },
    ...["constructor", "__proto__", "order.create"].map((skill) => ({ ...simulation, skill })),
    { ...fact, input: { factId: "toString" } }, { ...probe, input: { model: "unreviewed" } },
    { ...fact, input: { ...fact.input, claim: "extra" } }, { ...simulation, account: actor.account },
    ...[{}, [], null, { caseId: 4, history: ["private"] }, { caseId: 4, prompt: "private" },
      { ...simulation.input, fields: ["profit"] }, Object.create({ caseId: 1 }),
      ...["1", NaN, 0, -1, 31, 0.1, true, {}].map((caseId) => ({ caseId })),
    ].map((input) => ({ ...simulation, input })),
  ];
  for (const task of bad) {
    assert.throws(() => parseTask(task), { message: "invalid_task" });
    assert.equal(authorizeTask(task, actor, enabled).ok, false);
  }
});

test("NatureCare AI defaults closed and a restored policy cannot expand its audience by omission", () => {
  assert.equal(validatePolicy(CLOSED_POLICY), true);
  assert.equal(authorizeTask(simulation, actor, CLOSED_POLICY).ok, false);
  assert.deepEqual(authorizeTask(simulation, actor, enabled), { ok: true, units: 1 });
  const deniedActors = [
    { environment: "production" }, { environment: "preview" }, { account: "outsider" }, { role: "captain" },
    { team: "" }, { store: null }, { store: "invalid/" }, { platform: "ios" }, { appVersion: "1.2.3" },
  ];
  for (const change of deniedActors) assert.equal(authorizeTask(simulation, { ...actor, ...change }, enabled).ok, false);
  for (const change of [{ enabled: false }, { roles: [] }, { platforms: [] }, { appVersions: [] },
    { accounts: [] }, { skills: ["knowledge.read"] }]) {
    assert.equal(authorizeTask(simulation, actor, { ...enabled, ...change }).ok, false);
  }
  for (const config of [null, {}, [], { ...enabled, key: "private" }, { ...enabled, revision: -1 },
    { ...enabled, enabled: "true" }, { ...enabled, roles: ["administrator"] }, { ...enabled, accounts: ["*"] },
    { ...enabled, accounts: ["operator", "operator"] }, { ...enabled, skills: ["unreviewed"] },
    { ...enabled, skills: ["constructor"] }, { ...enabled, countries: ["xx"] }, { ...enabled, model: "../unsupported" },
    { ...enabled, provider: "https://invalid.test" }, { ...enabled, dataKinds: ["transcript"] }]) {
    assert.equal(validatePolicy(config), false);
    assert.equal(authorizeTask(simulation, actor, config).ok, false);
  }
});

test("NatureCare AI keeps the local tools available during an external stop and limits probes to the owner", () => {
  const external = {
    ...enabled, provider: "openai", providerEnabled: true, model: "lab-v1",
    countries: ["US", "SY", "XX"], dataKinds: ["health"],
  };
  const operator = { ...actor, country: "US" };
  assert.equal(authorizeTask(probe, operator, external).ok, true);
  for (const role of ["supervisor", "marketer"]) {
    assert.equal(authorizeTask(probe, { ...operator, role }, external).ok, false);
    assert.equal(authorizeTask(simulation, { ...operator, role }, external).ok, true);
  }
  for (const country of ["SY", "XX", "DE", ""]) {
    assert.equal(authorizeTask(probe, { ...operator, country }, external).ok, false);
  }
  for (const change of [{ providerEnabled: false }, { countries: [] }, { dataKinds: [] }]) {
    const blocked = { ...external, ...change };
    assert.equal(authorizeTask(probe, operator, blocked).ok, false);
    assert.equal(authorizeTask(simulation, operator, blocked).ok, true);
    assert.deepEqual(authorizeTask(fact, operator, blocked), { ok: true, units: 0 });
  }
});

test("NatureCare AI returns only sourced, human-approved, current knowledge and withdraws fields independently", () => {
  const now = Date.UTC(2026, 11, 20), until = new Date(now + 60000).toISOString();
  const approved = (id) => ({
    id, claim: id, approved: true, approvedBy: "reviewer", version: 3, sourceId: FACTS[id].sourceId,
    validUntil: until, privateNote: "sensitive", profit: 8000,
  });
  const id = fact.input.factId;
  const raw = approved(id);
  assert.deepEqual(readFact(raw, id, now), {
    kind: "fact", claim: FACTS[id].claim,
    source: { id: raw.sourceId, version: 3, readAt: new Date(now).toISOString(), validUntil: until, currency: null },
  });
  for (const row of [null, {}, { ...raw, id: "stock.confirm" }, { ...raw, approved: false },
    { ...raw, approvedBy: "" }, { ...raw, claim: "unreviewed" }, { ...raw, sourceId: "old" },
    { ...raw, version: 0 }, { ...raw, validUntil: "unknown" }, { ...raw, validUntil: new Date(now).toISOString() }]) {
    assert.deepEqual(readFact(row, id, now), { kind: "missing", open: "knowledge", factId: id });
  }
  assert.equal(readFact(raw, id, now + 60000).kind, "missing");
  assert.equal(readFact(raw, "unknown", now).factId, null);
  assert.equal(readFact(approved("stock.confirm"), "stock.confirm", now).kind, "fact");
});

test("NatureCare AI re-reads each consent separately and blocks revoked or elapsed grants", () => {
  const now = Date.UTC(2026, 11, 20);
  const grant = { grantedAt: new Date(now).toISOString(), expiresAt: new Date(now + 1000).toISOString() };
  const permissions = { assistant: grant, reminder: grant };
  assert.deepEqual(PURPOSES.assistant, [...SKILLS["lab.simulate"].input, ...SKILLS["knowledge.read"].input, ...SKILLS["sale.prepare"].input]);
  assert.equal(hasConsent(permissions, "reminder", now - 1), false);
  assert.equal(hasConsent(permissions, "reminder", now), true);
  delete permissions.reminder;
  assert.equal(hasConsent(permissions, "reminder", now + 1), false);
  assert.equal(hasConsent(permissions, "assistant", now + 1), true);
  assert.equal(hasConsent(permissions, "assistant", now + 1000), false);
  assert.equal(hasConsent({ history: grant }, "history", now), false);
  assert.equal(hasConsent({ assistant: { ...grant, expiresAt: "bad" } }, "assistant", now), false);
});
