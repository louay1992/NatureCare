const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, webcrypto } = require("node:crypto");
const { createNatureAiClient } = require("../apps/marketer/src/live/natureAi/client.ts");
const { createSealedVault, memoryStore } = require("../apps/marketer/src/live/vaultCore.ts");

const origin = "https://lab.supabase.co";
const workspace = { accountId: randomUUID(), role: "supervisor", teamId: randomUUID(), storeId: randomUUID(), view: "personal" };
const eligible = { ok: true, eligible: true, consent: true };
const operation = () => ({ operationId: randomUUID(), task: { skill: "lab.simulate", version: 1, input: { caseId: 22 } } });
const success = ({ operationId }) => ({ ok: true, operationId, state: "succeeded", receiptId: randomUUID() });

function device() {
  const store = memoryStore(webcrypto.subtle);
  const vault = createSealedVault(store, webcrypto.subtle, bytes => webcrypto.getRandomValues(bytes));
  const calls = [];
  const open = (options = {}) => createNatureAiClient({
    origin, workspace, current: () => options.workspace ?? workspace, vault, ephemeral: async () => false,
    appVersion: "1.0.0", platform: "web", online: () => true, ...options,
    async invoke(body, signal) {
      calls.push(body);
      if (body.action === "eligibility") return options.access ?? eligible;
      return options.invoke(body, signal);
    },
  });
  return { store, calls, open };
}

test("NatureCare AI • offline encrypted working draft resumes after restart, without a network or outbox", async () => {
  const { store, calls, open } = device();
  const draft = { id: "local", revision: 1, text: "مسوّدة تجريبية خاصة" };
  const client = open({ online: () => false });
  assert.equal(await client.saveDraft(draft), "on_device");
  assert.equal(store.entries.size, 1);
  const [record] = store.entries.values();
  assert.ok(!Buffer.from(record.data).includes(draft.text));
  await assert.rejects(client.saveDraft(draft), /draft_changed/);
  client.setActive(false);
  await assert.rejects(client.restoreDraft(), /stale_workspace/);
  client.setActive(true);
  assert.deepEqual(await client.restoreDraft(), draft);
  client.close();
  const resumed = open();
  assert.deepEqual(await resumed.restoreDraft(), draft);
  for (const change of [
    { accountId: randomUUID() }, { role: "marketer" }, { teamId: randomUUID() }, { storeId: randomUUID() }, { view: "team" },
  ]) assert.equal(await open({ workspace: { ...workspace, ...change } }).restoreDraft(), null);
  assert.equal(await open({ origin: "https://other.supabase.co" }).restoreDraft(), null);
  assert.deepEqual(calls, []);
  await resumed.removeDraft();
  assert.equal(await resumed.restoreDraft(), null);
  assert.equal(await open({ ephemeral: async () => true }).saveDraft(draft), "memory_only");
});

test("NatureCare AI • no history or product prefetch, twenty messages per request, eight thumbnails from 5000", async () => {
  const { calls, open } = device();
  let reads = 0;
  const url = origin + "/storage/v1/object/public/catalogue-media/" + randomUUID() + ".webp";
  const products = new Proxy(Array.from({ length: 5000 }, (_, i) => ({
    id: String(i), name: "اختبار", price: 444, profit: 20, media: [{ kind: "image", url: i ? url : "https://example.test/a.jpg" }],
  })), {
    get(target, key) {
      if (/^\d+$/.test(String(key))) reads++;
      return target[key];
    },
  });
  const client = open();
  assert.equal(reads, 0);
  assert.deepEqual(calls, []);
  await client.eligibility();
  const first = client.products(products);
  assert.equal(reads, 8);
  assert.equal(first.rows[0].thumbnail, null);
  assert.deepEqual(Object.keys(first.rows[1]), ["id", "name", "thumbnail"]);
  assert.match(first.rows[1].thumbnail, /width=480&height=480/);
  assert.equal(client.products(products, first.next).rows[0].id, "8");
  assert.equal(client.products(products, 4992).next, null);
  assert.equal(reads, 24);
  let pages = 0;
  async function history(cursor, limit) {
    pages++;
    assert.equal(limit, 20);
    return { rows: Array.from({ length: limit }, (_, i) => i + Number(cursor)), next: cursor ? null : "20" };
  }
  assert.equal(pages, 0);
  const page = await client.history(history);
  assert.equal(pages, 1);
  assert.equal((await client.history(history, page.next)).rows[0], 20);
  await assert.rejects(client.history(async () => ({ rows: Array(5000), next: null })), /invalid_page/);
  client.setActive(false);
  client.setActive(true);
  await assert.rejects(client.history(history), /manual_only/);
  assert.equal(pages, 2);
  assert.equal(calls.length, 1);
});

test("NatureCare AI • changes of account/team, background and kill switch fence late replies", async () => {
  for (const change of ["team", "account", "pause", "kill"]) {
    const entered = Promise.withResolvers(), result = Promise.withResolvers();
    let current = workspace;
    const client = device().open({
      current: () => current,
      invoke(_body, signal) { entered.resolve(signal); return result.promise; },
    });
    await client.eligibility();
    const op = operation(), running = client.run(op);
    const signal = await entered.promise;
    if (change === "team") current = { ...workspace, teamId: randomUUID() };
    if (change === "account") current = { ...workspace, accountId: randomUUID() };
    if (change === "pause") { client.setActive(false); client.setActive(true); }
    if (change === "kill") client.lock();
    result.resolve(success(op));
    await assert.rejects(running, /stale_workspace/);
    assert.ok(signal.aborted);
  }
});

test("NatureCare AI • lost response and second launch query the receipt, never repeating a debit", async () => {
  const { calls, open } = device();
  const op = operation(), receipt = success(op);
  const client = open({ invoke() { throw Error("lost_response"); } });
  await client.eligibility();
  const running = client.run(op);
  assert.equal(client.run(op), running);
  await assert.rejects(running, /lost_response/);
  client.close();
  const resumed = open({ invoke: () => receipt });
  assert.deepEqual(await resumed.lastOperation(), op);
  assert.deepEqual(calls.map(item => item.action), ["eligibility", "run"]);
  await resumed.eligibility();
  assert.deepEqual(await resumed.run(op), receipt);
  assert.deepEqual(calls.map(item => item.action), ["eligibility", "run", "eligibility", "status"]);
  await assert.rejects(resumed.run({ ...op, task: { ...op.task, input: { caseId: 1 } } }), /changed_operation/);
});

test("NatureCare AI • unknown is unresolved; only explicit same-id retry after not_found sends again", async () => {
  const { calls, open } = device();
  const op = operation();
  let status = { ok: true, operationId: op.operationId, state: "unknown" };
  let attempts = 0;
  const client = open({ invoke(body) {
    if (body.action === "status") return status;
    if (!attempts++) throw Error("offline");
    return success(op);
  } });
  await client.eligibility();
  await assert.rejects(client.run(op), /offline/);
  assert.equal((await client.run(op)).state, "unknown");
  await assert.rejects(client.run(operation()), /unresolved_operation/);
  assert.equal(attempts, 1);
  status = { ok: false, code: "not_found" };
  assert.equal((await client.run(op)).state, "succeeded");
  assert.deepEqual(calls.filter(x => x.action === "run").map(x => x.operationId), [op.operationId, op.operationId]);
});

test("NatureCare AI • closed by default, explicit consent, no free text or account in requests", async () => {
  const { calls, open } = device();
  const op = operation();
  for (const access of [{ ...eligible, eligible: false }, { ...eligible, consent: false }]) {
    const client = open({ access });
    assert.throws(() => client.run(op), /manual_only/);
    await client.eligibility();
    assert.throws(() => client.run(op), /manual_only/);
  }
  const client = open({ invoke: (body) => body.action === "run" ? success(body) : { ok: true, consent: false, reminder: false } });
  await client.eligibility();
  assert.throws(() => client.run({ ...op, task: { skill: "provider.check", version: 1 } }), /unsupported_task/);
  const text = "تفاصيل خاصة";
  await client.run({ ...op, accountId: workspace.accountId, task: { ...op.task, input: { ...op.task.input, text } } });
  await client.permission("revoke", "assistant");
  assert.throws(() => client.run(op), /manual_only/);
  assert.ok(!JSON.stringify(calls).includes(text));
  assert.ok(!JSON.stringify(calls).includes(workspace.accountId));
  assert.equal(calls.filter(x => x.action === "run").length, 1);
});

test("NatureCare AI • a supervisor's team view cannot dispatch or read a personal sale operation", async () => {
  const { calls, open } = device();
  const team = open({ workspace: { ...workspace, view: "team" } });
  await assert.rejects(team.eligibility(), /manual_only/);
  await assert.rejects(team.status(randomUUID()), /manual_only/);
  assert.throws(() => team.run(operation()), /manual_only/);
  await assert.rejects(team.exportPermissions(), /manual_only/);
  assert.deepEqual(calls, []);
});

test("NatureCare AI • consent export and deletion stay separate from the private draft and close access", async () => {
  const { calls, open } = device();
  const permissions = { assistant: { grantedAt: "2026-12-20T00:00:00Z", expiresAt: "2026-12-21T00:00:00Z" } };
  const client = open({ invoke(body) {
    if (body.action === "export") return { ok: true, permissions };
    return { ok: true, consent: body.action === "consent", reminder: false };
  } });
  const draft = { id: "private", revision: 1, text: "تجربة خصوصية" };
  await client.saveDraft(draft);
  await client.permission("consent", "assistant");
  await client.eligibility();
  assert.deepEqual(await client.exportPermissions(), { ok: true, permissions });
  assert.deepEqual(await client.deletePermissions(), { ok: true, consent: false, reminder: false });
  assert.throws(() => client.run(operation()), /manual_only/);
  assert.deepEqual(await client.restoreDraft(), draft);
  assert.equal(calls[0].purpose, "assistant");
  assert.deepEqual(calls.map(x => x.action), ["consent", "eligibility", "export", "delete"]);
  for (const body of calls.slice(2)) assert.deepEqual(Object.keys(body).sort(), ["action", "scope"]);
  await assert.rejects(client.permission("consent", draft.text), /invalid_permission/);
});

test("NatureCare AI • no terminal success without a matching server receipt, and no operation queued offline", async () => {
  const { calls, open } = device();
  let online = true;
  const op = operation();
  const client = open({ online: () => online, invoke: () => ({ ok: true, state: "succeeded", operationId: op.operationId }) });
  await client.eligibility();
  online = false;
  await assert.rejects(client.run(op), /offline/);
  assert.equal(await client.lastOperation(), null);
  online = true;
  assert.equal(calls.length, 1);
  await assert.rejects(client.run({ ...op, operationId: op.operationId.toUpperCase() }), /invalid_receipt/);
  assert.equal(calls.at(-1).operationId, op.operationId);
  await assert.rejects(client.status(randomUUID()), /invalid_receipt/);
});

test('desk | encrypted history and scoped Warda style never send threads, contact details or arbitrary fields',async()=>{
  const {store,open,calls}=device();
  const routes=Object.fromEntries(['orders','practice','sales','account'].map(k=>[k,{provider:'local',limit:3,timeout:10}]));
  const client=open({invoke:async()=>({ok:true,routes,articles:[],version:1,synced:true,tone:'warm'})});
  const journal={threads:[{id:randomUUID(),title:'Private topic'}],cards:{},muted:{}};
  await assert.rejects(client.journal(journal));
  await client.eligibility();
  await client.journal(journal);
  assert.equal(Buffer.from([...store.entries.values()][0].data).includes('Private topic'),false);
  await client.board({action:'tone',tone:'warm',version:0,contact:'secret'});
  assert.deepEqual(Object.keys(calls.at(-1)).sort(),['action','scope','tone','version']);
  assert.doesNotMatch(JSON.stringify(calls),/secret|Private topic/);
  const other=open({workspace:{...workspace,teamId:randomUUID()}});
  await other.eligibility();
  assert.equal((await other.journal()).book,null);
  assert.deepEqual((await client.journal()).book,journal);
  await client.journal(null);
  assert.equal((await client.journal()).book,null);
});

test("chat is explicit, has no persistent outbox and rejects a late reply after a team/identity change",async()=>{
  const {open,calls,store}=device();
  let finish;
  const client=open({invoke:()=>new Promise(resolve=>{finish=resolve})});
  const question={text:"شو في عنا للشعر؟",context:"start",previous:""};
  await client.eligibility();
  assert.equal(await client.interpret(question,randomUUID(),false),undefined);
  assert.equal(await client.interpret({...question,text:"رقمها ٠٩٨٧٦٥٤٣٢١"},randomUUID(),"assisted-text-v1"),undefined);
  assert.equal(calls.length,1);
  const pending=client.interpret(question,randomUUID(),"assisted-text-v1");
  client.close();
  finish({ok:true,direction:{intent:"discover",keywords:"شعر",copy:"",pick:0}});
  await assert.rejects(pending,/stale_workspace/);
  assert.equal(store.entries.size,0);
  assert.equal(calls.length,2);
});
