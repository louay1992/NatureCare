import { readBoundedText } from "../_shared/request-body.ts";
import {
  type Actor,
  authorizeTask,
  hasConsent,
  parseTask,
  PURPOSES,
  readFact,
  SKILLS,
  type Task,
} from "./policy.ts";
import {
  administer,
  type Control,
  type Data,
  fail,
  type Identity,
  keys,
  object,
  type Seat,
  seatFor,
  settings,
  type Snapshot,
} from "./laboratory.ts";
import { type Metric, simulateCase } from "./evaluation.ts";
import { fields, projectDesk, requestFor } from "./followup.ts";
import { expansion } from "./expansion.ts";
import { LAB_SNAPSHOT } from "./lab.ts";

import { sellerPolicy, webAdmin, webSeat } from "./web.ts";

import { maxBudgetMicros, routeQuestion, type ConversationProvider } from "./chatProvider.ts";
import { verifyMarket } from "./marketProof.ts";
type Dependencies = {
  conversation?: ConversationProvider;
  webRelease?: boolean;
  marketPublicKey?: string;
  enabled: boolean;
  origin: string;
  sellerOrigin?: string;
  seats: Seat[];
  countries: string[];
  identify(token: string, scope: Data): Promise<Identity | null>;
  rpc(name: string, args: Data): Promise<unknown>;
  probe(model: string, timeoutMs?: number): Promise<string>;
};
const input: Record<string, string[]> = {
  ...fields,
  expand: ["tool", "params"],
  orderReview: ["days"],
  conversation: ["operationId","accept","question"],
  overview: [],
  configure: ["revision", "patch"],
  stop: ["revision"],
  rollback: ["revision"],
  compare: ["revision", "fault"],
  checkpoint: ["revision"],
  approve: ["revision", "factId"],
  withdraw: ["revision", "factId"],
  workspace: [],
  intake: ["areaId"],
  review: ["areaId", "operationId", "version", "displayed", "fresh"],
  handoff: ["areaId", "operationId", "version", "displayed", "fresh"],
  eligibility: [],
  balance: [],
  history: [],
  consent: ["purpose"],
  revoke: ["purpose"],
  export: [],
  delete: [],
  status: ["operationId"],
  run: ["operationId", "task"],
};
// Only the policy fields are used when testing availability. No reservation is made.
const salesProbe = {
  skill: "sale.prepare",
  version: 1,
  input: { draftId: "00000000-0000-4000-8000-000000000000" },
} as const;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function receipt(row: Data): Data {
  if (!row.ok) return fail(typeof row.code === "string" ? row.code : "unavailable");
  const { operationId, state, remaining, replayed, receiptId, resultCode } = row;
  return {
    ok: true,
    operationId,
    state,
    remaining,
    replayed,
    receiptId,
    resultCode,
    ...(row.reviewState === "transferred" ? { transferred: true } : {}),
  };
}

async function fingerprint(task: Task, revision: number) {
  const bytes = new TextEncoder().encode(JSON.stringify([task, revision]));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (n) => n.toString(16).padStart(2, "0")).join("");
}

async function execute(deps: Dependencies, token: string, body: Data, verifiedMarket?: string): Promise<Data> {
  const action = body.action;
  if (
    typeof action !== "string" || !Object.hasOwn(input, action) ||
    !keys(body, ["action", "scope", ...input[action]])
  ) return fail("invalid_request");
  const selector = body.scope === undefined ? {} : body.scope;
  if (!object(selector) || !keys(selector, ["role", "teamId", "storeId", "platform", "appVersion"])) {
    return fail("invalid_scope");
  }
  if (action !== "workspace" && selector.role && !selector.storeId) return fail("invalid_scope");
  if (
    action === "workspace" && (selector.storeId !== undefined ||
      !["supervisor", "marketer"].includes(String(selector.role)))
  ) return fail("invalid_scope");
  const identity = await deps.identify(token, selector);
  if (!identity) return fail("forbidden");
  const owner = identity.role === "owner";
  const actor: Actor = {
    ...identity,
    environment: "lab",
    country: deps.webRelease ? verifiedMarket ?? "XX" : "XX",
    platform: owner ? "web" : selector.platform as Actor["platform"],
    appVersion: owner ? "1.0.0" : selector.appVersion as string,
  };
  const seat = deps.webRelease ? webSeat(actor) : seatFor(actor, deps.seats);
  if (deps.webRelease && !owner && !seat) return fail("forbidden");
  if (!seat && !owner && !["revoke", "export", "delete"].includes(action)) return fail("outside_sample");
  actor.country = seat?.country ?? "XX";
  // Check the verified identity before disclosing a workspace or reading
  // any assistant data. Keep withdrawal and data rights available on removal.
  const privacy = ["revoke", "delete", "export"].includes(action);
  const privateAccess = !!(deps.webRelease && !owner && deps.conversation?.approved?.(actor.account));
  if (deps.webRelease && !owner && !privateAccess && !privacy) return fail("forbidden");
  if (action === "workspace") {
    if (
      !seat || owner || seat.role !== selector.role || !seat.skills.includes("sale.prepare") ||
      (selector.teamId !== undefined && selector.teamId !== seat.team)
    ) return fail("outside_sample");
    return { ok: true, ...(privateAccess ? { privateAccess: true } : {}), role: seat.role, teamId: seat.team, storeId: seat.store, plan: seat.plan };
  }
  const scope = {
    accountId: actor.account,
    environment: "lab",
    role: actor.role,
    teamId: actor.team,
    storeId: actor.store,
    mode: owner ? "admin" : "personal",
  };
  const stillMember = async () => {
    const current = await deps.identify(token, selector);
    return current?.account === actor.account && current.role === actor.role &&
      current.team === actor.team && current.store === actor.store;
  };
  const control: Control = async <T>(name: string, data: Data = {}) =>
    await deps.rpc("nature_ai_control", { p_action: name, p_scope: scope, p_data: data }) as T;
  const read = () => control<Snapshot>("read");
  const state = await read();
  const config = settings(state);
  if (deps.webRelease && owner) {
    if (!await stillMember()) return fail("forbidden");
    const result = await webAdmin(body, state, config, control);
    return await stillMember() ? result : fail("forbidden");
  }
  const effective = (snapshot: Snapshot) => {
    const policy = deps.webRelease ? sellerPolicy(settings(snapshot), actor) : settings(snapshot);
    return {
      ...policy,
      skills: policy.skills.filter((k) =>
        !snapshot.paused.includes(k) &&
        !(k === "sale.prepare" && snapshot.paused.includes("lab.simulate")) &&
        (owner || seat?.skills.includes(k))
      ),
    };
  };

  const followup = async (name: string, data: Data = {}) =>
    await deps.rpc("nature_ai_followup", {
      p_action: name,
      p_scope: scope,
      p_data: { ...data, revision: state.revision },
    }) as Data;
  const canChat = (snap: Snapshot) => !!(deps.conversation && !owner && seat &&
    (!deps.webRelease || verifiedMarket) && deps.conversation.authorized(seat) &&
    hasConsent(snap.permissions,"assistant") && snap.permissions.assistant.grantedAt===state.permissions.assistant?.grantedAt &&
    snap.revision===state.revision && !snap.paused.length && authorizeTask(salesProbe,actor,effective(snap)).ok);
  if (action === "orderReview") {
    if (!deps.webRelease || !canChat(state) || !await stillMember()) return fail("forbidden");
    if (body.days !== 1 && body.days !== 7 && body.days !== 30) return fail("invalid_period");
    const report = await deps.rpc("nature_ai_order_review", {
      p_scope: scope,
      p_data: { days: body.days, revision: state.revision, granted: state.permissions.assistant.grantedAt },
    });
    if (!await stillMember() || !canChat(await read())) return fail("access_changed");
    return { ok: true, report };
  }
  if(action==="conversation"){
    const provider=deps.conversation;
    if (deps.webRelease && (!verifiedMarket || (seat && provider && !provider.authorized(seat))))
      return fail("market_blocked");
    if(!seat||!provider||!canChat(state)||!await stillMember())return fail("forbidden");
    if(typeof body.operationId!=="string"||!uuid.test(body.operationId))return fail("invalid_operation");
    const operation=body.operationId.toLowerCase();
    const current=async()=>await stillMember() && canChat(await read());
    return await routeQuestion(body,seat,provider,async(name,data={})=>await deps.rpc("nature_ai_ledger",{
      p_action:name,p_scope:scope,p_operation_id:operation,p_data:data,
    }) as Data,current,state.revision);
  }
  if (action === "expand") {
    if (deps.webRelease && ["billing", "previewMonth", "activate", "renewal", "refund"].includes(String(body.tool))) {
      return fail("forbidden");
    }
    const permitted = (snap: Snapshot) => {
      const policy = effective(snap);
      return policy.enabled && !snap.paused.includes("lab.simulate") &&
        (owner || (seat && hasConsent(snap.permissions, "assistant") &&
          snap.permissions.assistant?.grantedAt === state.permissions.assistant?.grantedAt &&
          authorizeTask(salesProbe, actor, policy).ok));
    };
    const input = expansion(body.tool, body.params, owner, seat?.plan, actor.role === "supervisor");
    if (!input || !permitted(state) || !await stillMember()) return fail("forbidden");
    const value = await deps.rpc("nature_ai_expand", {
      p_action: body.tool,
      p_scope: scope,
      p_data: {
        ...input,
        revision: state.revision,
        ...(owner ? {} : { plan: seat?.plan, granted: state.permissions.assistant.grantedAt }),
      },
    }) as Data;
    const latest = await read();
    if (!await stillMember() || state.revision !== latest.revision || !permitted(latest)) {
      return fail("access_changed");
    }
    return value;
  }
  if (Object.hasOwn(fields, action)) {
    const policy = effective(state);
    if (
      !owner && (!seat || !hasConsent(state.permissions, "assistant") ||
        !authorizeTask(salesProbe, actor, policy).ok)
    ) return fail("forbidden");
    const health = { skill: "provider.check", version: 1, input: {} } as const;
    const model = owner && config.provider === "openai" && seat?.skills.includes("provider.check") &&
        deps.countries.includes(actor.country) && authorizeTask(health, actor, policy).ok
      ? config.model
      : null;
    const request = requestFor(action, body, owner, seat?.plan, model);
    if (!request || !await stillMember()) return fail("forbidden");
    const result = await followup(action, {
      ...request,
      ...(owner
        ? { probe: await fingerprint(health, config.revision) }
        : { plan: seat?.plan, granted: state.permissions.assistant.grantedAt }),
    });
    if (!await stillMember()) return fail("forbidden");
    const latest = await read();
    if (
      latest.revision !== state.revision || (!owner && (!hasConsent(latest.permissions, "assistant") ||
        latest.permissions.assistant.grantedAt !== state.permissions.assistant.grantedAt))
    ) return fail("access_changed");
    return projectDesk(result, owner, effective(latest).skills.includes("knowledge.read"), model);
  }

  if (["consent", "revoke", "delete", "export", "eligibility"].includes(action)) {
    if (action === "consent" || action === "revoke") {
      if (typeof body.purpose !== "string" || !Object.hasOwn(PURPOSES, body.purpose)) {
        return fail("invalid_purpose");
      }
      if (deps.webRelease && action === "consent" && !authorizeTask(salesProbe, actor, effective(state)).ok) {
        return fail("disabled");
      }
      await control(action, { purpose: body.purpose });
    }
    if (action === "delete") await control("delete");
    const latest = await read();
    if (!await stillMember()) return fail("forbidden");
    if (action === "export") return { ok: true, permissions: latest.permissions };
    if (deps.webRelease && !privateAccess) return { ok: true, eligible: false, consent: false };
    const access = effective(latest);
    const sales = !!seat && authorizeTask(salesProbe, actor, access).ok;
    const eligible = sales ||
      (!!seat && access.skills.some((skill) =>
        skill !== "provider.check" && authorizeTask(
          skill === "knowledge.read"
            ? { skill, version: 1, input: { factId: "sale.review" } }
            : { skill: "lab.simulate", version: 1, input: { caseId: 1 } },
          actor,
          access,
        ).ok
      ));
    return {
      ok: true,
      eligible,
      ...(canChat(latest)?{conversation:true}:{}),
      ...(seat?.skills.includes("sale.prepare") ? { sales, plan: seat.plan } : {}),
      consent: hasConsent(latest.permissions, "assistant"),
      reminder: hasConsent(latest.permissions, "reminder"),
    };
  }
  if (action === "history" || action === "balance") {
    const data = action === "history"
      ? {}
      : { plan: seat?.plan ?? "zahra", limits: { units: seat?.units ?? 0 } };
    const activity = await deps.rpc("nature_ai_ledger", {
      p_action: action,
      p_scope: scope,
      p_operation_id: null,
      p_data: data,
    }) as Data;
    if (!await stillMember()) return fail("forbidden");
    if (action === "history" || !activity.ok) return activity;
    const active = effective(state);
    const costs = Object.fromEntries(
      Object.entries(SKILLS)
        .filter(([skill]) =>
          active.enabled && active.skills.includes(skill) && (owner || skill !== "provider.check")
        )
        .map(([skill, rule]) => [skill, rule.units]),
    );
    return { ...activity, costs };
  }
  if (action === "intake" || action === "review" || action === "handoff") {
    if (typeof body.areaId !== "string" || !uuid.test(body.areaId)) return fail("invalid_area");
    if (action === "intake") {
      const policy = effective(state);
      const access = authorizeTask(salesProbe, actor, policy);
      if (
        !access.ok || owner ||
        !hasConsent(state.permissions, "assistant") || !await stillMember()
      ) return fail("forbidden");
      const accepting = await deps.rpc("nature_ai_sale_open", { p_area: body.areaId });
      return await stillMember() ? { ok: true, accepting: accepting === true } : fail("forbidden");
    }
    if (
      typeof body.operationId !== "string" || !uuid.test(body.operationId) ||
      !Number.isSafeInteger(body.version) || Number(body.version) < 1 ||
      ![body.displayed, body.fresh].every((v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v))
    ) return fail("invalid_review");
    const approved = authorizeTask(
      { skill: "sale.prepare", version: 1, input: { draftId: body.operationId } },
      actor,
      effective(state),
    );
    if (!approved.ok || !hasConsent(state.permissions, "assistant") || !await stillMember()) {
      return fail("forbidden");
    }
    const result = await deps.rpc("nature_ai_handoff", {
      p_scope: scope,
      p_revision: state.revision,
      p_granted: state.permissions.assistant.grantedAt,
      p_operation: body.operationId,
      p_area: body.areaId,
      p_version: body.version,
      p_displayed: body.displayed,
      p_fresh: body.fresh,
      p_prepare: action === "review",
    }) as Data;
    return await stillMember() ? result : fail("forbidden");
  }
  if (action !== "run" && action !== "status") {
    if (!owner || !await stillMember()) return fail("forbidden");
    const result = await administer(body, state, actor, control, deps.seats, deps.countries);
    return await stillMember() ? result : fail("forbidden");
  }
  if (typeof body.operationId !== "string" || !uuid.test(body.operationId)) return fail("invalid_operation");
  const id = body.operationId.toLowerCase();
  const ledger = async (name: string, data: Data = {}) =>
    await deps.rpc("nature_ai_ledger", {
      p_action: name,
      p_scope: scope,
      p_operation_id: id,
      p_data: data,
    }) as Data;
  if (action === "status") {
    // Let a user reconcile their own receipt even after a stop. Never replay the private output.
    const row = await ledger("status");
    return await stillMember() ? receipt(row) : fail("forbidden");
  }

  let task: Task;
  try {
    task = parseTask(body.task);
  } catch {
    return fail("invalid_task");
  }
  if (task.skill === "sale.prepare" && task.input.draftId !== id) return fail("invalid_operation");
  const access = authorizeTask(task, actor, effective(state));
  if (!access.ok) return fail(access.reason);
  if (!owner && !hasConsent(state.permissions, "assistant")) return fail("consent_required");
  const external = task.skill === "provider.check" && config.provider !== "simulation";
  if (external && (!deps.countries.includes(actor.country) || !seat?.skills.includes(task.skill))) {
    return fail("market_blocked");
  }

  const probeRule = external ? await followup("probeRule") : null;
  if (
    external &&
    !((probeRule?.provider === "inherit" ||
      (probeRule?.provider === "openai" && probeRule.model === config.model)) &&
      Number.isInteger(probeRule.timeout))
  ) return fail("provider_unavailable");

  // These operations can only reserve zero (maxCost below). Previous chat expenditure
  // must not block local sale preparation, even when provider access has since been removed.
  const previousSpendCeiling = maxBudgetMicros;
  const hold = await ledger("reserve", {
    skill: task.skill,
    version: String(task.version),
    provider: external ? config.provider : "simulation",
    fingerprint: await fingerprint(task, config.revision),
    ttlSeconds: 90,
    plan: seat?.plan ?? "zahra",
    kind: owner ? "admin" : "text",
    units: access.units,
    maxCost: 0,
    limits: {
      units: seat?.units ?? 0,
      accountDaily: previousSpendCeiling,
      accountMonthly: previousSpendCeiling,
      companyDaily: previousSpendCeiling,
      companyMonthly: previousSpendCeiling,
      kindDaily: previousSpendCeiling,
      attemptsPerMinute: 60,
      experiment: previousSpendCeiling,
      accountConcurrent: 1,
      companyConcurrent: deps.webRelease ? 100 : 4,
    },
  });
  if (!hold.ok || hold.replayed || hold.state !== "reserved") {
    return await stillMember() ? receipt(hold) : fail("forbidden");
  }

  const current = async () => {
    if (!await stillMember()) return false;
    const now = await read();
    return now.revision === state.revision && authorizeTask(task, actor, effective(now)).ok &&
      (owner || (hasConsent(now.permissions, "assistant") &&
        now.permissions.assistant.grantedAt === state.permissions.assistant.grantedAt));
  };
  const release = () => ledger("release", { actualCost: 0, resultCode: "access_changed" });
  const started = performance.now();
  let code: string, result: unknown, critical: Metric["critical"];
  let outcome: Metric["outcome"] = "correct";
  if (task.skill === "lab.simulate") {
    const simulation = simulateCase(task.input.caseId);
    code = simulation.code;
    outcome = simulation.metric.outcome;
    critical = simulation.metric.critical;
    result = {
      kind: "simulation",
      caseId: task.input.caseId,
      code,
      source: {
        id: LAB_SNAPSHOT,
        version: 1,
        readAt: new Date().toISOString(),
        currency: "SYP",
        validUntil: null,
      },
    };
  } else if (task.skill === "sale.prepare") {
    code = "sale_ready";
    result = { kind: "draft_receipt", draftId: id };
  } else if (task.skill === "knowledge.read") {
    const fact = readFact(state.facts[task.input.factId], task.input.factId);
    code = fact.kind === "fact" ? "fact_found" : "fact_missing";
    result = fact;
  } else {
    if (external) {
      if (!await current()) {
        await release();
        return fail("access_changed");
      }
      const sent = await ledger("dispatch");
      if (!sent.ok || sent.replayed || sent.state !== "dispatched") return fail("pending");
      code = await deps.probe(config.model, Number(probeRule?.timeout) * 1000);
      if (code !== "provider_ready") outcome = "failed";
    } else {
      code = "simulation_only";
    }
  }

  const metric: Metric = {
    skill: task.skill,
    version: task.version + "." + state.revision,
    scope: owner ? "admin" : "personal",
    outcome,
    elapsedMs: Math.ceil(performance.now() - started),
    costMicros: null,
    costKind: "unknown",
    simulated: !external,
    ...(critical ? { critical } : {}),
  };
  if (critical || !await current()) {
    await control("record", { id: crypto.randomUUID(), metric: { ...metric, outcome: "failed" } });
    await release();
    return fail("access_changed");
  }
  if (
    task.skill === "knowledge.read" && code === "fact_found" &&
    readFact(state.facts[task.input.factId], task.input.factId).kind !== "fact"
  ) {
    await release();
    return fail("source_expired");
  }
  const row = await control<Data>("finish", {
    revision: state.revision,
    operationId: id,
    resultCode: code,
    metric,
    id: crypto.randomUUID(),
    grantedAt: state.permissions.assistant?.grantedAt,
    factId: task.skill === "knowledge.read" && code === "fact_found" ? task.input.factId : undefined,
  });
  if (!await current()) return fail("access_changed");
  return row.ok && row.state === "succeeded" ? { ...receipt(row), result } : receipt(row);
}

export function createNatureAiHandler(deps: Dependencies) {
  return async (request: Request) => {
    const origin = request.headers.get("origin");
    const headers = new Headers({
      "Cache-Control": "no-store",
      "Vary": "Origin",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    });
    const reply = (value: Data, status = 200) => Response.json(value, { status, headers });
    if (origin && origin !== deps.origin && origin !== deps.sellerOrigin) {
      return reply(fail("forbidden"), 403);
    }
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (!deps.enabled) return reply(fail("lab_closed"), 403);
    if (request.method !== "POST") return reply(fail("method"), 405);
    const token = /^Bearer ([^\s,]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    if (!token || token.length > 8192) return reply(fail("unauthorized"), 401);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return reply(fail("invalid_request"), 415);
    }
    try {
      const raw = await readBoundedText(request, 4096);
      if (raw === null) return reply(fail("too_large"), 413);
      let body: unknown;
      try {
        body = JSON.parse(raw);
      } catch {
        return reply(fail("invalid_request"), 400);
      }
      if (!object(body)) return reply(fail("invalid_request"), 400);
      if (origin && origin !== deps.origin && (!object(body.scope) || !body.scope.role)) {
        return reply(fail("forbidden"), 403);
      }
      if (deps.webRelease) {
        const seller = object(body.scope) && !!body.scope.role;
        if (!origin || origin !== (seller ? deps.sellerOrigin : deps.origin) ||
          (seller && (!object(body.scope) || body.scope.platform !== "web"))) {
          return reply(fail("forbidden"), 403);
        }
      }
      const market = deps.webRelease && ["eligibility", "conversation", "orderReview"].includes(String(body.action))
        ? await verifyMarket(deps.marketPublicKey, request.headers.get("x-nature-ai-market"), token, raw)
        : undefined;
      const response = await execute(deps, token, body, market);
      const status = response.code === "forbidden"
        ? 403
        : response.code === "not_found"
        ? 404
        : typeof response.code === "string" && response.code.startsWith("invalid_")
        ? 400
        : 200;
      return reply(response, status);
    } catch {
      // No session token, request payload, SQL detail or upstream error text in logs or responses.
      return reply(fail("unavailable"), 503);
    }
  };
}
