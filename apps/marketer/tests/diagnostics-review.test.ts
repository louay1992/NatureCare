import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import * as policy from "../src/diagnosticPolicy.ts";
import { createDiagnosticDelivery, type DiagnosticSession } from "../src/diagnosticTransport.ts";
import * as core from "../../../diagnostics-core.js";
import * as installationReport from "../src/live/installationReport.ts";

test("expected access, feature and business errors never reach the RPC reporter", () => {
  for (const code of ["401", "403", "408", "42501", "PGRST202", "P0001", "PT403"]) {
    assert.equal(policy.shouldReportRpcFailure({ code }, 400), false, code);
    assert.equal(policy.expectedDiagnosticFailure({ code }), true, code);
  }
  for (const status of [401, 403, 408, 500, 503, 599]) {
    assert.equal(policy.shouldReportRpcFailure({ code: "OTHER" }, status), false, String(status));
  }
  assert.equal(policy.shouldReportRpcFailure({ code: "22P02" }, 400), true);
  assert.equal(policy.shouldReportRpcFailure(new TypeError("Unexpected mapping")), true);
  assert.equal(policy.expectedDiagnosticFailure({ name: "AbortError" }), true);
  assert.equal(policy.expectedDiagnosticFailure({ name: "TimeoutError" }), true);
  assert.equal(policy.expectedDiagnosticFailure({ code: "HTTP_408" }), true);
});

test("a failed fetch is owned by the connection layer and not reported again by RPC", () => {
  const failure = new TypeError("Network connection failed");
  policy.markDiagnosticReported(failure);
  assert.equal(policy.wasDiagnosticReported(failure), true);
  assert.equal(policy.shouldReportRpcFailure(failure), false);
  assert.equal(policy.shouldReportRpcFailure({ message: "PostgREST wrapped the rejected fetch" }, 0), false);
  assert.equal(policy.wasDiagnosticReported(new TypeError("Another failure")), false);
});

test("screen context accepts only templates and strips detail identities", () => {
  for (const route of ["screen_order", "order_$id", "order/96a7ad42-3456-4567-abcd-123456789abc", "/order/123?phone=0933000000", "screen_order_customer-name"]) {
    assert.equal(policy.diagnosticRouteTemplate(route), "order_$id");
  }
  assert.equal(policy.diagnosticRouteTemplate("screen_product"), "product_$id");
  assert.equal(policy.diagnosticRouteTemplate("screen_wallet"), "wallet");
  assert.equal(policy.diagnosticRouteTemplate("receipt/123"), "receipt_$id");
  assert.equal(policy.diagnosticRouteTemplate("arbitrary-private-customer-name"), "unknown");
  assert.equal(policy.diagnosticRouteTemplate(undefined, "orders"), "orders");
});

test("every current Shell layer and bottom-navigation tab has a safe diagnostic template", () => {
  // The shell's layer union lives with the web address that writes it (web/routes.ts).
  const shell = ts.createSourceFile("routes.ts", readFileSync(new URL("../src/live/web/routes.ts", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const layer = shell.statements.find((node): node is ts.TypeAliasDeclaration => ts.isTypeAliasDeclaration(node) && node.name.text === "Layer");
  assert.ok(layer && ts.isUnionTypeNode(layer.type), "read the actual navigation union, so new screens cannot silently become unknown");
  const layerNames = layer.type.types.map((node) => {
    assert.ok(ts.isTypeLiteralNode(node));
    const tag = node.members.find((member): member is ts.PropertySignature => ts.isPropertySignature(member) && ts.isIdentifier(member.name) && member.name.text === "k");
    assert.ok(tag?.type && ts.isLiteralTypeNode(tag.type) && ts.isStringLiteral(tag.type.literal));
    return tag.type.literal.text;
  });
  const bottomNav = ts.createSourceFile("BottomNav.tsx", readFileSync(new URL("../src/live/storefront/BottomNav.tsx", import.meta.url), "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = bottomNav.statements.filter(ts.isVariableStatement).flatMap((node) => [...node.declarationList.declarations])
    .find((node) => ts.isIdentifier(node.name) && node.name.text === "tabLabels");
  assert.ok(declaration?.initializer);
  const labels = ts.isAsExpression(declaration.initializer) ? declaration.initializer.expression : declaration.initializer;
  assert.ok(ts.isObjectLiteralExpression(labels));
  const tabNames = labels.properties.map((node) => {
    assert.ok(ts.isPropertyAssignment(node) && ts.isIdentifier(node.name));
    return node.name.text;
  });
  assert.ok(layerNames.length > 0 && tabNames.length > 0);
  for (const name of [...layerNames, ...tabNames]) {
    assert.equal(policy.diagnosticRouteTemplate("screen_" + name),
      name === "order" || name === "product" ? name + "_$id" : name, name);
  }
});

test("named settings and account panels stay useful without admitting arbitrary route suffixes", () => {
  for (const name of ["appearance", "notifications", "withdrawal", "settings-account", "ads"]) {
    assert.equal(policy.diagnosticRouteTemplate(name), name);
    assert.equal(policy.diagnosticRouteTemplate("screen_" + name), name);
    assert.equal(policy.diagnosticRouteTemplate(name + "/private-customer-id"), "unknown");
    assert.equal(policy.diagnosticRouteTemplate(name + "_0933000000"), "unknown");
  }
});

test("diagnostic delivery reads the renewed session per attempt without crossing accounts", async () => {
  let session: DiagnosticSession = { user: { id: "owner-a" }, access_token: "first-session" };
  const sent: RequestInit[] = [];
  const deliver = createDiagnosticDelivery({
    endpoint: "https://diagnostics.test/functions/v1/app-diagnostics", apiKey: "public-key",
    getSession: async () => session,
    fetch: async (_url, init) => { sent.push(init!); return new Response("", { status: 202 }); },
  });
  const event = { route: "order_$id", operation: "load" };
  await deliver(event, "owner-a");
  session = { user: { id: "owner-a" }, access_token: "renewed-session" };
  await deliver(event, "owner-a");
  session = { user: { id: "owner-b" }, access_token: "different-user" };
  await deliver(event, "owner-a");
  await deliver(event, null);
  session = null;
  await deliver(event, "owner-a");
  assert.deepEqual(sent.map((request) => new Headers(request.headers).get("Authorization")), [
    "Bearer first-session", "Bearer renewed-session", null, null, null,
  ]);
  for (const request of sent) assert.equal(request.body, JSON.stringify(event));
});

/** Execute the real adapter with its platform imports replaced; business/reporting code is unchanged. */
function adapter(savedQueue?: string) {
  const requests: { event: Record<string, unknown>; authorization: string | null }[] = [];
  let session: DiagnosticSession = { user: { id: "11111111-1111-4111-8111-111111111111" }, access_token: "current-session" };
  let sessionGate: Promise<void> | undefined;
  let authListener: ((_event: string, session: DiagnosticSession) => void) | undefined;
  let response: Response | Error = new Response("{}", { status: 200 });
  let stored = savedQueue ?? null;
  const module = { exports: {} as Record<string, any> };
  const imports: Record<string, unknown> = {
    react: { Component: class {}, createElement() {} },
    "react-native": { AppState: { addEventListener() {} }, Platform: { OS: "web", Version: "test" } },
    "expo-constants": { expoConfig: { version: "1.3.2", android: { versionCode: 10302 } } },
    "@react-native-async-storage/async-storage": { getItem: async () => stored, setItem: async (_key: string, value: string) => { stored = value; } },
    expo: { requireOptionalNativeModule: () => null },
    "../../../diagnostics-core.js": core,
    "./diagnosticPolicy": policy,
    "./diagnosticTransport": { createDiagnosticDelivery },
    "./live/installationReport": installationReport,
  };
  const source = ts.transpileModule(readFileSync(new URL("../src/diagnostics.tsx", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
  }).outputText;
  const run = vm.runInNewContext(`(function(require,module,exports){${source}\n})`, {
    URL, AbortController, setTimeout, clearTimeout, process: { env: {} },
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).endsWith("/app-diagnostics")) {
        requests.push({ event: JSON.parse(String(init?.body)), authorization: new Headers(init?.headers).get("Authorization") });
        return new Response("{}", { status: 202 });
      }
      if (response instanceof Error) throw response;
      return response;
    },
  });
  run((id: string) => {
    if (!(id in imports)) throw Error("Unexpected adapter dependency: " + id);
    return imports[id];
  }, module, module.exports);
  return {
    diagnosticContext: module.exports.diagnosticContext as (route?: string, operation?: string) => void,
    diagnosticFetch: module.exports.diagnosticFetch as typeof fetch,
    diagnostics: module.exports.diagnostics as core.Reporter,
    requests,
    setResponse(value: Response | Error) { response = value; },
    setSession(value: DiagnosticSession, notify = false) { session = value; if (notify) authListener?.("SIGNED_IN", value); },
    pauseSession() {
      let release!: () => void;
      sessionGate = new Promise<void>((resolve) => { release = resolve; });
      return () => { release(); sessionGate = undefined; };
    },
    attach() { module.exports.attachDiagnosticClient({ auth: {
      getSession: async () => { await sessionGate; return { data: { session }, error: null }; },
      onAuthStateChange: (callback: typeof authListener) => { authListener = callback; return { data: { subscription: { unsubscribe() { authListener = undefined; } } } }; },
    } }); },
    async settle() {
      await new Promise<void>((resolve) => setImmediate(resolve));
      await module.exports.diagnostics.flush();
    },
  };
}

test("the real connection adapter reports 5xx once, ignores 408/abort and keeps route templates", async () => {
  const app = adapter();
  try {
    app.attach();
    await app.settle();
    app.diagnosticContext("screen_order", "load");
    for (const status of [401, 403, 408]) {
      app.setResponse(new Response("{}", { status }));
      await app.diagnosticFetch("https://backend.test/rest/v1/rpc/marketer_order_followup");
    }
    const aborted = Object.assign(new Error("cancelled"), { name: "AbortError" });
    app.setResponse(aborted);
    await assert.rejects(app.diagnosticFetch("https://backend.test/rest/v1/rpc/marketer_order_followup"));
    for (const code of ["401", "403", "408", "42501", "PGRST202", "P0001", "PT403"]) {
      app.diagnostics.capture({ code });
    }
    await app.settle();
    assert.equal(app.requests.length, 0);
    app.setResponse(new Response("{}", { status: 503 }));
    await app.diagnosticFetch("https://backend.test/rest/v1/rpc/marketer_order_followup");
    app.diagnostics.capture({ code: "503", status: 503 });
    await app.settle();
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].event.route, "order_$id");
    assert.equal(app.requests[0].event.error_code, "HTTP_503");
    assert.equal(app.requests[0].authorization, "Bearer current-session");
    const offline = new TypeError("Network unavailable");
    app.setResponse(offline);
    await assert.rejects(app.diagnosticFetch("https://backend.test/rest/v1/rpc/marketer_order_followup"));
    app.diagnostics.capture(offline);
    await app.settle();
    assert.equal(app.requests.length, 2, "the same rejected fetch does not create another event");
  } finally { app.diagnostics.stop(); }
});

test("restored signed-in reports wait for Auth and send with the matching restored session", async () => {
  const actor = "11111111-1111-4111-8111-111111111111";
  const app = adapter(JSON.stringify({ installation: "22222222-2222-4222-8222-222222222222", queue: [{ actor, event: {
    schema: 1, event_id: "33333333-3333-4333-8333-333333333333", installation: "22222222-2222-4222-8222-222222222222",
    app: "marketer", platform: "android", version: "1.3.2", build: 10302, category: "ui_render", route: "order_$id", occurred_at: new Date().toISOString(),
  } }] }));
  try {
    await app.settle();
    assert.equal(app.requests.length, 0);
    assert.equal(app.diagnostics.status().pending, 1);
    app.attach();
    await app.settle();
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].authorization, "Bearer current-session");
    assert.equal(app.diagnostics.status().pending, 0);
  } finally { app.diagnostics.stop(); }
});

test("a restored report cannot become anonymous when Auth resolves during its first delivery", async () => {
  const actor = "11111111-1111-4111-8111-111111111111";
  const app = adapter(JSON.stringify({ installation: "22222222-2222-4222-8222-222222222222", queue: [{ actor, event: {
    schema: 1, event_id: "44444444-4444-4444-8444-444444444444", installation: "22222222-2222-4222-8222-222222222222",
    app: "marketer", platform: "android", version: "1.3.2", build: 10302, category: "ui_render", route: "order_$id", occurred_at: new Date().toISOString(),
  } }] }));
  const release = app.pauseSession();
  try {
    app.attach();
    await new Promise<void>((resolve) => setImmediate(resolve));
    app.setSession({ user: { id: actor }, access_token: "restored-session" }, true);
    release();
    await app.settle();
    await app.settle();
    assert.equal(app.requests.length, 1);
    assert.equal(app.requests[0].authorization, "Bearer restored-session");
  } finally { release(); app.diagnostics.stop(); }
});
