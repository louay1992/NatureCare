// Review round of PR #355 at b6e33266 (NC355-93/94/95): a reward or voucher draft belongs to the file it was opened on,
// its balance preview to the money this screen has moved, and a move is said against her file as read after it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { draftDropped, droppedNotice, fileKey, moneyWait, moveNotice, pendingMoney, pendingSlot, quoteBasis, sendingChanged, sendOpen, slideHeld, unsureNotice, type PendingStore } from "../src/live/supervisor/moneyDraft.ts";
import { previewFor, previewSettled, previewStarted } from "../src/live/supervisor/rewardPreview.ts";

const read = (name: string) => readFileSync(new URL(`../src/live/supervisor/${name}`, import.meta.url), "utf8");
const reward = read("RewardCard.tsx");
const voucher = read("VoucherCard.tsx");
const screen = read("MemberScreen.tsx");
const app = read("SupervisorApp.tsx");

const onA = fileKey("m1", { team: "tA", revision: 7 });
const onB = fileKey("m1", { team: "tB", revision: 8 });
const quote = (available: number, amount: number) =>
  ({ member_id: "m1", name: "سارة", available, after: available - amount, enough: true, last_order_at: null, recent: [], team_id: "tA", revision: 7 });

test("NC355-94: a draft opened on A closes once B is on screen, and nothing of it is carried over", () => {
  assert.notEqual(onA, onB);
  assert.equal(fileKey("m1", { team: "tA", revision: 9 }) === onA, false, "stopped and restarted since: another file");
  assert.equal(draftDropped("open", false, onA, onB), true);
  assert.equal(draftDropped("open", false, onA, onA), false, "same file: the draft stays");
  assert.equal(draftDropped("unsure", false, onA, onB), false, "a lost answer keeps its receipt check");
  assert.equal(draftDropped("open", true, onA, onB), false, "a send in flight closes once its answer is in");
  assert.equal(draftDropped("closed", false, onA, onB), false);
  assert.match(droppedNotice("reward"), /تغيّر ملفها منذ فتحتِ المكافأة، فأُغلقت دون صرف شيء/);
  assert.match(droppedNotice("voucher"), /تغيّر ملفها منذ فتحتِ القسيمة، فأُغلقت دون حجز شيء/);
  for (const [name, card, reset] of [["reward", reward, /setText\(""\); setNote\(""\); setPreview\(undefined\); setRefusedOn\(undefined\);/],
    ["voucher", voucher, /setText\(""\); setCode\(""\); setNote\(""\); setDays\(VOUCHER_DAYS\[0\]\); setQuote\(undefined\); setRefusedOn\(undefined\);/]] as const) {
    assert.match(card, /const dropped = draftDropped\(phase\.k, busy, openedOn, file\);/, `${name}: the draft is checked against the file on screen`);
    assert.match(card, /const open = \(phase\.k === "open" \|\| phase\.k === "unsure"\) && !dropped;/, `${name}: a dropped draft is closed`);
    assert.match(card, /\{!open\s*\? <>\s*\{dropped && <View testID="\w+-dropped"><Banner tone="warning" message=\{droppedNotice\("\w+"\)\} \/><\/View>\}/,
      `${name}: says why it closed, above the button that opens it again`);
    const openForm = card.slice(card.indexOf("const openForm = () => {"), card.indexOf("};", card.indexOf("const openForm = () => {")));
    assert.match(openForm, /if \(openedOn !== file\) \{/, `${name}: a form opened on another file starts from nothing`);
    assert.match(openForm, reset, `${name}: every field and the quote are cleared, so B is reviewed from nothing`);
    assert.match(openForm, /setOpenedOn\(file\); setPhase\(\{ k: "open" \}\);/, `${name}: the form keeps the file it opened on`);
    assert.doesNotMatch(openForm, /setKey/, `${name}: the operation id stays for a receipt still owed`);
    assert.match(card, /onPress=\{openForm\}/);
  }
});

test("NC355-94: the slide waits while her file is read again, on a quote for another file, after a refusal and on a drifted draft", () => {
  const base = { ready: true, elsewhere: false, refusedOn: undefined, openedOn: onA, file: onA };
  assert.equal(slideHeld(base), false);
  assert.equal(slideHeld({ ...base, ready: false }), true, "during the refresh");
  assert.equal(slideHeld({ ...base, elsewhere: true }), true);
  assert.equal(slideHeld({ ...base, refusedOn: onA }), true);
  assert.equal(slideHeld({ ...base, file: onB }), true, "B on screen, draft from A");
  for (const card of [reward, voucher]) assert.match(card, /disabled=\{!!problem \|\| !quote \|\|(?: shown\.pending \|\|)? held\}/);
  // Both cards wait on every read of her file, the one a file-refresh button asks included, and on a failed read.
  const idle = { reward: false, voucher: false };
  assert.match(moneyWait("reward", { loading: true, error: "", sending: idle }), /جارٍ قراءة ملفها/);
  assert.match(moneyWait("voucher", { loading: false, error: "انقطع الاتصال", sending: idle }), /تعذّر تحديث ملفها/);
  assert.equal(moneyWait("reward", { loading: false, error: "", sending: idle }), "");
  assert.match(screen, /wait=\{moneyWait\("reward", moneyState\)\}/);
  assert.match(screen, /wait=\{moneyWait\("voucher", moneyState\)\}/);
  for (const [name, card] of [["reward", reward], ["voucher", voucher]] as const) {
    assert.match(card, /const ready = !wait;/, `${name}: waits whenever a reason is given`);
    assert.match(card, new RegExp(`\\{!!wait && <Txt kind="caption" tone="faint" testID="${name}-wait">\\{wait\\}</Txt>\\}`), `${name}: says why`);
  }
});

test("NC355-95: a reward or voucher sent from this screen makes the other card's preview stale, in both orders", () => {
  // Cash quoted 5.25 on 29.50, then the voucher reserved 5.25: the same amount on the same file waits for a new quote.
  let cash = previewSettled(previewStarted(quoteBasis(onA, 0), 5.25), quoteBasis(onA, 0), 5.25, { quote: quote(29.5, 5.25) });
  assert.equal(previewFor(cash, quoteBasis(onA, 0), 5.25).quote?.after, 24.25);
  const after = previewFor(cash, quoteBasis(onA, 1), 5.25);
  assert.equal(after.pending, true);
  assert.equal(after.quote, undefined, "no stale figure while the new one is asked");
  cash = previewSettled(previewStarted(quoteBasis(onA, 1), 5.25), quoteBasis(onA, 1), 5.25, { quote: quote(24.25, 5.25) });
  assert.equal(previewFor(cash, quoteBasis(onA, 1), 5.25).quote?.after, 19);
  // The voucher keeps its quote with the basis it was asked on: after the cash reward it no longer counts.
  assert.match(voucher, /const current = quoted\?\.basis === basis && quoted\.asked === asked \? quoted : undefined;/,
    "and for the value she typed, not an earlier one");
  for (const card of [reward, voucher]) {
    assert.match(card, /const basis = quoteBasis\(file, funds\);/);
    assert.match(card, /\}, \[open, member, basis, (?:amount|asked)\]\);/, "the quote is asked again on a new basis");
  }
  assert.match(screen, /if \(ended\) setFunds\(\(n\) => n \+ 1\);/, "a send that closed asks both previews again");
  assert.equal([...screen.matchAll(/funds=\{funds\}/g)].length, 2);
});

test("NC355-95: a send in flight or unresolved in one card holds the other, which then waits for a fresh quote", () => {
  assert.equal(sendOpen("open", true), true, "in flight");
  assert.equal(sendOpen("unsure", false), true, "its answer lost, its receipt not found yet");
  assert.equal(sendOpen("open", false), false);
  assert.equal(sendOpen("done", false), false);
  const idle = { reward: false, voucher: false };
  // The voucher is sent, its answer is lost and the first receipt lookup fails: the cash slide waits throughout.
  let step = sendingChanged(idle, "voucher", true);
  assert.deepEqual(step, { next: { reward: false, voucher: true }, ended: false });
  assert.match(moneyWait("reward", { loading: false, error: "", sending: step.next }), /القسيمة قيد الإرسال أو التحقق/);
  assert.equal(moneyWait("voucher", { loading: false, error: "", sending: step.next }), "", "the voucher keeps its receipt check");
  assert.equal(sendingChanged(step.next, "voucher", true).next, step.next, "still unresolved: nothing changes");
  // Its receipt is found (or the server refused it): the hold ends and both previews are asked again.
  step = sendingChanged(step.next, "voucher", false);
  assert.deepEqual(step, { next: idle, ended: true });
  assert.equal(moneyWait("reward", { loading: false, error: "", sending: step.next }), "");
  // The other order.
  const cash = sendingChanged(idle, "reward", true);
  assert.match(moneyWait("voucher", { loading: false, error: "", sending: cash.next }), /المكافأة قيد الإرسال أو التحقق/);
  assert.equal(sendingChanged(cash.next, "reward", false).ended, true);
  for (const [name, card] of [["reward", reward], ["voucher", voucher]] as const) {
    assert.match(card, /const sending = sendOpen\(phase\.k, busy\) \|\| !!pendingMoney\.get\(slot\)\?\.unsure;\s*useEffect\(\(\) => \{ onSending\(sending\); \}, \[sending, onSending\]\);/, `${name}: reports its send, unconfirmed ones included`);
    assert.match(card, /useEffect\(\(\) => \(\) => onSending\(false\), \[onSending\]\);/, `${name}: and closes it when it leaves`);
  }
  assert.match(screen, /onSending=\{rewardSending\}/);
  assert.match(screen, /onSending=\{voucherSending\}/);
});

test("NC355-04: a failed voucher quote is replaced by the next answer, so its banner goes once a quote arrives", () => {
  assert.match(voucher, /\(p\) => \{ if \(live\) setQuote\(\{ basis, asked, error: message\(p\) \}\); \}/, "the failure is kept with what it was asked on");
  assert.match(voucher, /const quoteError = current\?\.error \?\? "";/);
  assert.doesNotMatch(voucher, /\(p\) => \{ if \(live\) setError\(message\(p\)\); \}/, "never in the send's own error, which outlives it");
});

test("NC355-93: a move answered from the record is said apart from the team she is in now", () => {
  const moved = { team: "tC", teamName: "فريق النقل", name: "سارة" };
  assert.deepEqual(moveNotice(moved, { team_id: "tC", team: "فريق النقل", loading: false }),
    { tone: "success", message: "انتقلت سارة إلى فريقها الجديد «فريق النقل»." });
  assert.equal(moveNotice(moved, { team_id: "tA", team: "الفريق الأول", loading: true }).tone, "success", "until her file is read");
  assert.deepEqual(moveNotice(moved, { team_id: "tA", team: "الفريق الأول", loading: false }), {
    tone: "warning",
    message: "سُجّل نقل سارة إلى «فريق النقل» بهذه العملية، ثم تغيّر فريقها بعدها: هي الآن في «الفريق الأول».",
  });
  assert.match(moveNotice({ ...moved, teamName: "" }, { team_id: "tA", team: "الفريق الأول", loading: false }).message, /إلى فريق آخر بهذه العملية/);
  // Only A → C, and the first read after it failed: the file kept from before the move never names her current team.
  const unread = moveNotice(moved, { team_id: "tA", team: "الفريق الأول", loading: false, error: "انقطع الاتصال" });
  assert.deepEqual(unread, { tone: "success", message: "سُجّل نقل سارة إلى «فريق النقل». لم يُقرأ ملفها بعد النقل، فيظهر فريقها الحالي بعد تحديثه." });
  assert.doesNotMatch(unread.message, /الفريق الأول/);
  assert.match(screen, /moveNotice\(moved, \{ team_id: m\.team_id, team: m\.team, loading: profile\.loading, error: profile\.error \}\)/);
  assert.doesNotMatch(screen, /انتقلت \$\{m\.name\} إلى فريقها الجديد/, "the success is no longer said before her file is read");
});

// NC355-99: a lost answer, a failed receipt lookup, then the transfer form opened and closed (both cards unmount), then the
// same reward confirmed again. The card's protocol is replayed here against a server that, like earnings_team_reward and
// supervisor_voucher_send, replays an id it already has: one debit per operation, however often it is asked.
function fakeServer(balance: number) {
  const receipts = new Map<string, { amount: number; after: number }>();
  return {
    get balance() { return balance; },
    receipts,
    send(id: string, amount: number) {
      const kept = receipts.get(id);
      if (kept) return kept;
      balance = Math.round((balance - amount) * 100) / 100;
      const receipt = { amount, after: balance };
      receipts.set(id, receipt);
      return receipt;
    },
  };
}
// One mounted card, following RewardCard/VoucherCard: its id and phase come from the store when it mounts.
function mountCard(card: "reward" | "voucher", member: string) {
  const slot = pendingSlot(card, member);
  const kept = pendingMoney.get(slot);
  let key = kept?.key ?? `new-${Math.random()}`;
  let phase = kept?.unsure ? "unsure" : "closed";
  return {
    get key() { return key; }, get phase() { return phase; }, kept,
    open() { phase = pendingMoney.get(slot)?.unsure ? "unsure" : "open"; },
    /** The send; `lost` drops its answer, `lookup` is whether the receipt lookup that follows works. */
    send(server: ReturnType<typeof fakeServer>, amount: number, { lost = false, lookup = true } = {}) {
      assert.notEqual(phase, "unsure", "never a fresh send over an unconfirmed one");
      pendingMoney.hold(slot, { key, draft: { text: String(amount) }, openedOn: "m1@tA#7", unsure: true });
      server.send(key, amount);
      if (!lost) return this.finish();
      if (!lookup) { phase = "unsure"; return; }
      return this.check(server);
    },
    check(server: ReturnType<typeof fakeServer>) {
      if (server.receipts.has(key)) return this.finish();
      pendingMoney.hold(slot, { key, draft: {}, unsure: false }); phase = "open";
    },
    finish() { pendingMoney.settle(slot, key); phase = "done"; key = `new-${Math.random()}`; },
  };
}

test("NC355-99: an unconfirmed reward or voucher outlives its card and comes back on its receipt check, with one debit", () => {
  for (const card of ["reward", "voucher"] as const) {
    pendingMoney.clear();
    const server = fakeServer(40);
    const first = mountCard(card, "m1");
    first.open();
    first.send(server, 5.25, { lost: true, lookup: false });
    assert.equal(first.phase, "unsure");
    assert.equal(server.balance, 34.75);
    // The transfer form opens and is cancelled: both cards unmount and mount again.
    const again = mountCard(card, "m1");
    assert.equal(again.key, first.key, `${card}: the same operation id`);
    assert.equal(again.phase, "unsure", `${card}: back on its receipt check`);
    assert.deepEqual(again.kept?.draft, { text: "5.25" }, `${card}: and its draft`);
    again.open();
    assert.equal(again.phase, "unsure", `${card}: opening it again never offers a fresh send first`);
    // Her check finds the receipt: one debit, and the next reward is a new operation.
    again.check(server);
    assert.equal(again.phase, "done");
    assert.equal(server.balance, 34.75, `${card}: one receipt for the retried operation`);
    assert.equal(server.receipts.size, 1);
    assert.equal(pendingMoney.get(pendingSlot(card, "m1")), undefined, "settled by its receipt");
    assert.equal(mountCard(card, "m1").phase, "closed");
  }
});

test("NC355-99: a send repeated on the kept id replays its receipt, and the server saying nothing was made keeps the id", () => {
  pendingMoney.clear();
  const server = fakeServer(40);
  const card = mountCard("reward", "m1");
  card.open();
  // The answer is lost and its lookup fails; the card goes; the server had not made it yet.
  pendingMoney.hold(pendingSlot("reward", "m1"), { key: card.key, draft: { text: "5.25" }, unsure: true });
  const back = mountCard("reward", "m1");
  assert.equal(back.key, card.key);
  back.check(server);
  assert.equal(back.phase, "open", "nothing made: the form opens again");
  assert.equal(pendingMoney.get(pendingSlot("reward", "m1"))?.key, card.key, "with the same id kept");
  assert.equal(pendingMoney.get(pendingSlot("reward", "m1"))?.unsure, false, "no longer holding the voucher");
  // The first send arrives late, then she confirms again on the kept id: still one debit.
  server.send(card.key, 5.25);
  back.send(server, 5.25);
  assert.equal(server.balance, 34.75);
  assert.equal(server.receipts.size, 1);
});

test("NC355-99: the store keeps entries per card and member, ends them only by their own receipt, and lives on the phone", () => {
  pendingMoney.clear();
  const saved: PendingStore[] = [];
  pendingMoney.restore({ "voucher:m2": { key: "v-1", draft: { text: "9", days: 7, code: "", note: "" }, unsure: true } }, (all) => saved.push(all));
  assert.equal(pendingMoney.get("voucher:m2")?.key, "v-1", "an answer the app closed on comes back after it opens");
  pendingMoney.hold("reward:m2", { key: "r-1", draft: { text: "3" }, unsure: true });
  assert.deepEqual(Object.keys(saved.at(-1) ?? {}).sort(), ["reward:m2", "voucher:m2"], "every change is kept on the phone");
  pendingMoney.settle("reward:m2", "r-other");
  assert.equal(pendingMoney.get("reward:m2")?.key, "r-1", "another id never ends it");
  pendingMoney.settle("reward:m2", "r-1");
  assert.equal(pendingMoney.get("reward:m2"), undefined);
  assert.deepEqual(Object.keys(saved.at(-1) ?? {}), ["voucher:m2"]);
  // Restoring merges: an entry this session already holds is not replaced by an older copy from the phone.
  pendingMoney.hold("reward:m3", { key: "r-new", draft: {}, unsure: true });
  pendingMoney.restore({ "reward:m3": { key: "r-old", draft: {}, unsure: true } }, () => {});
  assert.equal(pendingMoney.get("reward:m3")?.key, "r-new");
  pendingMoney.clear();
  assert.equal(pendingMoney.get("voucher:m2"), undefined, "signed out: nothing carried to another supervisor");
  assert.match(unsureNotice("reward"), /لن تُصرف مرتين/);
  assert.match(unsureNotice("voucher"), /لن تُحجز مرتين/);
});

test("NC355-99: both cards take their id, draft and phase from the store, keep it before sending and end it on the receipt", () => {
  for (const [name, card, fields] of [["reward", reward, "{ text, note }"], ["voucher", voucher, "{ text, days, code, note }"]] as const) {
    assert.match(card, new RegExp(`const slot = pendingSlot\\("${name}", member\\);\\s*const \\[kept\\] = useState\\(\\(\\) => pendingMoney\\.get\\(slot\\)\\);`), `${name}: reads the store when it mounts`);
    assert.match(card, new RegExp(`useState<Phase>\\(\\(\\) => \\(kept\\?\\.unsure \\? \\{ k: "unsure", problem: unsureNotice\\("${name}"\\) \\} : \\{ k: "closed" \\}\\)\\)`), `${name}: on its receipt check`);
    assert.match(card, /const \[key, setKey\] = useState\(\(\) => kept\?\.key \?\? randomUUID\(\)\);/, `${name}: with the same id`);
    assert.match(card, new RegExp(`pendingMoney\\.hold\\(slot, \\{ key, draft: ${fields.replace(/[{}]/g, (c) => "\\" + c)}, openedOn: file, unsure: true \\}\\);\\s*setBusy\\(true\\)`), `${name}: kept before it leaves`);
    assert.match(card, /const finish = \([^)]*\) => \{\s*pendingMoney\.settle\(slot, key\);/, `${name}: ended by its receipt`);
    assert.match(card, new RegExp(`if \\(pendingMoney\\.get\\(slot\\)\\?\\.unsure\\) \\{ setPhase\\(\\{ k: "unsure", problem: unsureNotice\\("${name}"\\) \\}\\); setError\\(""\\); return; \\}`), `${name}: opening it again goes to the check`);
    assert.doesNotMatch(card, /useState\(\(\) => randomUUID\(\)\)/, `${name}: never a fresh id when it mounts over a kept one`);
  }
  assert.match(screen, /<RewardCard key=\{id\} member=\{id\}/);
  assert.match(screen, /<VoucherCard key=\{id\} member=\{id\}/);
  assert.match(app, /vault\.get<PendingStore>\(where\)\.then\(\(saved\) => pendingMoney\.restore\(saved, persist\)/, "restored on the phone at sign-in");
  assert.match(app, /return \(\) => pendingMoney\.clear\(\);/);
});
