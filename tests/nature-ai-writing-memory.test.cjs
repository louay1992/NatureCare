const { test } = require("node:test");
const assert = require("node:assert/strict");
const { webcrypto, randomUUID } = require("node:crypto");
const { createNatureAiClient } = require("../apps/marketer/src/live/natureAi/client.ts");
const { createSealedVault, memoryStore } = require("../apps/marketer/src/live/vaultCore.ts");
const { newBook } = require("../apps/marketer/src/live/natureAi/followup.ts");
const {
  writingRequest,
  rememberWriting,
  writingPreferences,
  forgetWriting,
} = require("../apps/marketer/src/live/natureAi/writingMemory.ts");

const choices = { short: true, plain: true };
const savedAt = Date.UTC(2026, 11, 22);
test("writing memory · only approved options enter memory, never a message, name or address", () => {
  const request = writingRequest("تذكّري إنّي بحب البوستات قصيرة وبدون إيموجي. جوالي ٠٩١٢٣٤٥٦٧٨");
  assert.deepEqual(request, choices);
  assert.deepEqual(writingRequest("شو بتتذكّري عنّي؟"), {});
  assert.deepEqual(writingRequest("يا وردة، ممكن تتذكّري إني بفضّل ردود مختصرة؟"), { short: true });
  assert.deepEqual(writingRequest("بدي ياكي تذكري أسلوبي بلا رموز"), { plain: true });
  assert.deepEqual(writingRequest("لو سمحتي احفظي تفضيلاتي"), {});
  assert.equal(writingRequest("ذكريني تابع طلباتي"), undefined);
  assert.deepEqual(writingRequest("انسي أسلوبي"), {});
  assert.deepEqual(writingRequest("تذكّري رقم زبونتي ٠٩١٢٣٤٥٦٧٨"), {});
  assert.equal(writingRequest("اكتبيلي بوست قصير"), undefined);
  const local = newBook();
  assert.equal(writingPreferences(local), undefined);
  assert.throws(() => rememberWriting(local, request, false, savedAt));
  assert.throws(() => rememberWriting(local, { short: false, plain: false }, true, savedAt));
  const next = rememberWriting(local, { ...request, msg: "private" }, true, savedAt);
  assert.deepEqual(next.writing, { ...choices, savedAt });
  assert.equal(local.writing, undefined);
  assert.deepEqual(writingPreferences(next), choices);
  assert.equal(writingPreferences(next, true), undefined);
  assert.equal(writingPreferences({ ...next, disabled: true }), undefined);
  assert.throws(() => rememberWriting({ ...next, disabled: true }, choices, true));
  assert.equal(writingPreferences({ ...next, writing: { ...next.writing, plain: "false" } }), undefined);
  assert.equal(writingPreferences({ ...next, writing: { ...next.writing, savedAt: Infinity } }), undefined);
  assert.deepEqual(forgetWriting(next), local);
});

test("writing memory · a preference survives restart within the same encrypted account only", async () => {
  const store = memoryStore(webcrypto.subtle);
  const vault = createSealedVault(store, webcrypto.subtle, bytes => webcrypto.getRandomValues(bytes));
  const workspace = {
    accountId: randomUUID(), role: "supervisor", view: "personal", teamId: randomUUID(), storeId: randomUUID(),
  };
  const open = (change = {}) => {
    const current = { ...workspace, ...change };
    return createNatureAiClient({
      origin: "https://lab.invalid", appVersion: "1.0.0", platform: "web",
      workspace: current, current: () => current, online: () => true, ephemeral: async () => false, vault,
      async invoke(body) {
        assert.equal(body.action, "eligibility");
        assert.doesNotMatch(JSON.stringify(body), /writing|short|plain|savedAt/);
        return { ok: true, eligible: true, consent: true, conversation: true };
      },
    });
  };
  const original = open();
  await assert.rejects(original.journal());
  await original.eligibility();
  await original.journal(rememberWriting(newBook(), choices, true, savedAt));
  original.close();
  for (const change of [
    { accountId: randomUUID() }, { role: "marketer" }, { teamId: randomUUID() }, { storeId: randomUUID() },
  ]) {
    const other = open(change);
    await other.eligibility();
    assert.equal(writingPreferences((await other.journal()).book), undefined);
  }
  const team = open({ view: "team" });
  await assert.rejects(team.eligibility(), /manual_only/);
  const resumed = open();
  await resumed.eligibility();
  const next = (await resumed.journal()).book;
  assert.deepEqual(writingPreferences(next), choices);
  await resumed.journal(forgetWriting(next));
  assert.equal(writingPreferences((await resumed.journal()).book), undefined);
  await resumed.journal(next);
  await resumed.journal(null);
  assert.equal((await resumed.journal()).book, null);
});
