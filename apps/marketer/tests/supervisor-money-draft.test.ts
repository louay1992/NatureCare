// Review round of PR #355 at b6e33266 (NC355-93/94/95): a reward or voucher draft belongs to the file it was opened on,
// its balance preview to the money this screen has moved, and a move is said against her file as read after it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { draftDropped, droppedNotice, fileKey, moneyWait, moveNotice, pendingMoney, pendingSlot, quoteBasis, sendingChanged, sendOpen, slideHeld, unsureNotice, pendingWait, receiptMatches, awayNotice, earlierNotice, notMadeNotice, type Landing, type MoneySent, type MoneyStore, type PendingPersist, type PendingStore } from "../src/live/supervisor/moneyDraft.ts";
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
    assert.match(card, /const sending = sendOpen\(phase\.k, busy\) \|\| !!pendingMoney\.get\(slot\)\?\.unsure;[\s\S]*?const away = !busy && flight\?\.key === key;\s*useEffect\(\(\) => \{ onSending\(sending \|\| away\); \}, \[sending, away, onSending\]\);/, `${name}: reports its send, unconfirmed ones and one on its way from an earlier mount included`);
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

// NC355-99: a lost answer, a failed receipt lookup, then the transfer form opened and closed (both cards unmount), or the
// app closed, then the same reward confirmed again. The card's protocol is replayed here against a server that, like
// earnings_team_reward and supervisor_voucher_send, replays an id it already has: one debit per operation, however often
// it is asked. The server records every id sent and every id looked up, so each case names the exact id it asked about.
function fakeServer(balance: number) {
  const receipts = new Map<string, { amount: number; message: string | null; team_id: string; after: number }>();
  const sent: string[] = [];
  const looked: string[] = [];
  return {
    get balance() { return balance; },
    receipts, sent, looked,
    send(id: string, amount: number, { note = "", team = "tA" }: { note?: string; team?: string } = {}) {
      sent.push(id);
      const kept = receipts.get(id);
      if (kept) {
        if (kept.amount !== amount || (kept.message ?? "") !== note || kept.team_id !== team) throw Error("رقم العملية مستعمل لمكافأة أخرى");
        return kept;
      }
      if (amount > balance) throw Error("رصيدكِ المتاح لا يكفي");
      balance = Math.round((balance - amount) * 100) / 100;
      const receipt = { amount, message: note || null, team_id: team, after: balance };
      receipts.set(id, receipt);
      return receipt;
    },
    lookup(id: string) { looked.push(id); return receipts.get(id); },
  };
}
// Her place on the phone (the vault entry supervisor-money.<owner>): what it holds, and whether a read or write fails.
// `earlier` is what an earlier shape of it held, read as it is.
function phone(initial: PendingStore = {}, earlier?: unknown) {
  let stored: MoneyStore = structuredClone((earlier ?? { pending: initial, unseen: {} }) as MoneyStore);
  const place = {
    /** The operations kept on the phone. */
    held: () => stored.pending ?? stored as unknown as PendingStore,
    /** How sends ended while no card was on screen, kept until a card shows them (NC355-105/107). */
    shown: () => stored.unseen ?? {},
    failRead: false, failWrite: false, reads: 0, writes: 0, gate: undefined as Promise<void> | undefined,
    persist: {
      read: async () => { place.reads++; if (place.failRead) throw Error("unreadable"); return structuredClone(stored); },
      write: async (all: MoneyStore) => {
        place.writes++;
        if (place.gate) await place.gate;
        if (place.failWrite) throw Error("disk full");
        stored = structuredClone(all);
      },
    } satisfies PendingPersist,
  };
  return place;
}
function later<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
const settled = () => new Promise((done) => setTimeout(done, 0));
async function signIn(owner: string, place = phone()) {
  pendingMoney.open(owner, place.persist);
  await settled();
  return place;
}
// One mounted card, following RewardCard/VoucherCard: it mounts only once the store is read (MemberScreen), its id and
// phase come from the store when it does, and every call it makes carries the session it mounted in. A request on its way
// from an earlier mount is shown on its way (`away`), and how it ends lands on the card on screen (`sync`, the effect).
function mountCard(card: "reward" | "voucher", member: string) {
  assert.equal(pendingMoney.status(), "ready", "a card mounts only once the store is read");
  const store = pendingMoney.current();
  const slot = pendingSlot(card, member);
  const kept = pendingMoney.get(slot);
  // How its last send ended while no card was on screen is shown once when one mounts: its receipt (NC355-105), or the
  // refusal on the form, on its id (NC355-107).
  const unseen = kept?.unsure ? undefined : pendingMoney.unseen(slot);
  let key = kept?.key ?? `new-${Math.random()}`;
  let phase = kept?.unsure ? "unsure" : !unseen ? "closed" : "refused" in unseen ? "open" : "done";
  let error = unseen && "refused" in unseen ? unseen.refused : "";
  let busy = false;
  let mounted = true;
  let shown: Extract<Landing, { receipt: unknown }> | undefined = unseen && !("refused" in unseen) ? unseen : undefined;
  if (unseen) pendingMoney.ack(slot, unseen.key);
  return {
    get key() { return key; }, get phase() { return phase; }, get error() { return error; }, get shown() { return shown; }, kept,
    get away() { return !busy && pendingMoney.flying(slot)?.key === key; },
    open() { phase = pendingMoney.get(slot)?.unsure ? "unsure" : "open"; },
    /** Off screen (the transfer form opened, or her file closed): its request goes on, its receipt waits for the next card. */
    unmount() { mounted = false; },
    /** The send; `lost` drops its answer, `cut` drops the request before it reaches the server, `lookup` is whether the
     *  receipt lookup that follows works, `reply` holds the request back until it resolves. */
    async send(server: ReturnType<typeof fakeServer>, amount: number,
      { lost = false, cut = false, lookup = true, reply, note = "", team = "tA" }: { lost?: boolean; cut?: boolean; lookup?: boolean; reply?: Promise<void>; note?: string; team?: string } = {}) {
      assert.notEqual(phase, "unsure", "never a fresh send over an unconfirmed one");
      assert.equal(this.away, false, "never a send while one is on its way");
      error = "";
      const sent: MoneySent = { amount, note, team };
      try { await pendingMoney.hold(store, slot, { key, draft: { text: String(amount), note }, sent, openedOn: `m1@${team}#7`, unsure: true }); }
      catch { error = "not kept"; return; }
      busy = true;
      const request = (async () => {
        if (reply) await reply;
        if (cut) throw Error("");
        const receipt = server.send(key, amount, { note, team });
        if (lost) throw Error("lost");
        return receipt;
      })();
      pendingMoney.fly(store, slot, key, request);
      try { return await this.finish(await request, sent); }
      catch (problem) {
        if (!lookup) { phase = "unsure"; return; }
        return await this.check(server, undefined, problem);
      } finally { busy = false; }
    },
    /** The receipt lookup, asked by her (no `problem`) or after a send failed; `answer` holds its reply back. */
    async check(server: ReturnType<typeof fakeServer>, answer?: Promise<void>, problem?: unknown) {
      assert.equal(this.away, false, "no lookup while its request is on its way");
      const asked = pendingMoney.get(slot);
      const found = server.lookup(key);
      if (answer) await answer;
      if (!pendingMoney.live(store)) { error = "closed"; return; }
      if (found) return this.finish(found, asked?.sent);
      const said = problem === undefined ? notMadeNotice(card) : (problem as Error).message || "تعذّر الاتصال بالنظام";
      await pendingMoney.notMade(store, slot, asked, { key, draft: { text: "kept" }, unsure: false }, said).catch(() => {});
      if (!mounted) return;
      pendingMoney.ack(slot, key);
      phase = "open"; error = said;
    },
    async finish(receipt: { amount: number; message: string | null }, sent: MoneySent | undefined) {
      if (!pendingMoney.live(store)) { error = "closed"; return; }
      const other = !receiptMatches(receipt, sent);
      await pendingMoney.settle(store, slot, key, { receipt, other });
      if (!mounted) return;
      pendingMoney.ack(slot, key);
      shown = { key, receipt, other }; phase = "done"; key = `new-${Math.random()}`;
    },
    /** The card's effect: how a request sent from another mount ended is shown here, once. */
    sync() {
      const landing = pendingMoney.unseen(slot);
      if (busy || !landing || landing === unseen || landing.key !== key) return;
      pendingMoney.ack(slot, landing.key);
      if ("refused" in landing) { phase = "open"; error = landing.refused; return; }
      shown = landing; phase = "done"; key = `new-${Math.random()}`;
    },
  };
}

test("NC355-99: an unconfirmed reward or voucher outlives its card and comes back on its receipt check, with one debit", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const place = await signIn("sup-1");
    const server = fakeServer(40);
    const first = mountCard(card, "m1");
    first.open();
    await first.send(server, 5.25, { lost: true, lookup: false });
    const id = first.key;
    assert.equal(first.phase, "unsure");
    assert.equal(server.balance, 34.75);
    assert.equal(place.held()[pendingSlot(card, "m1")]?.key, id, `${card}: its id was on the phone before it left`);
    // The transfer form opens and is cancelled: both cards unmount and mount again.
    const again = mountCard(card, "m1");
    assert.equal(again.key, id, `${card}: the same operation id`);
    assert.equal(again.phase, "unsure", `${card}: back on its receipt check`);
    assert.deepEqual(again.kept?.draft, { text: "5.25", note: "" }, `${card}: and its draft`);
    again.open();
    assert.equal(again.phase, "unsure", `${card}: opening it again never offers a fresh send first`);
    // Her check finds the receipt: one debit, and the next reward is a new operation.
    await again.check(server);
    assert.equal(again.phase, "done");
    assert.deepEqual(server.sent, [id]);
    assert.deepEqual(server.looked, [id], `${card}: the receipt asked for is the one of this very id`);
    assert.equal(server.balance, 34.75, `${card}: one receipt for the retried operation`);
    assert.equal(server.receipts.size, 1);
    assert.equal(pendingMoney.get(pendingSlot(card, "m1")), undefined, "settled by its receipt");
    assert.deepEqual(place.held(), {}, "and gone from the phone");
    assert.equal(mountCard(card, "m1").phase, "closed");
    pendingMoney.close("sup-1");
  }
});

test("NC355-99: closing the app on a lost answer brings it back from the phone on its receipt check, with one debit", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const place = await signIn("sup-1");
    const server = fakeServer(40);
    const first = mountCard(card, "m1");
    first.open();
    await first.send(server, 5.25, { lost: true, lookup: false });
    const id = first.key;
    // The app is closed and opened again: memory is gone, only the phone has it.
    pendingMoney.close("sup-1");
    assert.equal(pendingMoney.get(pendingSlot(card, "m1")), undefined);
    await signIn("sup-1", place);
    const back = mountCard(card, "m1");
    assert.equal(back.key, id, `${card}: the id kept on the phone`);
    assert.equal(back.phase, "unsure");
    await back.check(server);
    assert.deepEqual(server.sent, [id]);
    assert.deepEqual(server.looked, [id]);
    assert.equal(server.receipts.size, 1);
    assert.equal(server.balance, 34.75);
    assert.deepEqual(place.held(), {});
    pendingMoney.close("sup-1");
  }
});

test("NC355-99: a send repeated on the kept id replays its receipt, and the server saying nothing was made keeps the id", async () => {
  await signIn("sup-1");
  const server = fakeServer(40);
  const card = mountCard("reward", "m1");
  card.open();
  // The answer is lost and its lookup fails; the card goes; the server had not made it yet.
  await pendingMoney.hold(pendingMoney.current(), pendingSlot("reward", "m1"), { key: card.key, draft: { text: "5.25" }, unsure: true });
  const back = mountCard("reward", "m1");
  assert.equal(back.key, card.key);
  await back.check(server);
  assert.equal(back.phase, "open", "nothing made: the form opens again");
  assert.equal(pendingMoney.get(pendingSlot("reward", "m1"))?.key, card.key, "with the same id kept");
  assert.equal(pendingMoney.get(pendingSlot("reward", "m1"))?.unsure, false, "no longer holding the voucher");
  // The first send arrives late, then she confirms again on the kept id: still one debit.
  server.send(card.key, 5.25);
  await back.send(server, 5.25);
  assert.deepEqual(server.looked, [card.key]);
  assert.deepEqual(server.sent, [card.key, card.key]);
  assert.equal(server.balance, 34.75);
  assert.equal(server.receipts.size, 1);
  pendingMoney.close("sup-1");
});

test("NC355-99: a read that fails keeps what the phone has, writes nothing, and the cards wait for a retry", async () => {
  const place = phone({ "reward:m1": { key: "r-kept", draft: { text: "5.25" }, unsure: true } });
  place.failRead = true;
  await signIn("sup-1", place);
  assert.equal(pendingMoney.status(), "failed");
  assert.match(pendingWait("failed"), /تعذّر قراءة المكافآت والقسائم المعلّقة على هذا الهاتف؛ لا يُرسل شيء قبل قراءتها/);
  assert.throws(() => mountCard("reward", "m1"), /a card mounts only once the store is read/);
  await assert.rejects(pendingMoney.hold(pendingMoney.current(), "reward:m1", { key: "r-fresh", draft: {}, unsure: true }), /pending_store_not_ready/, "no send before the read");
  await pendingMoney.settle(pendingMoney.current(), "reward:m1", "r-kept");
  assert.equal(place.writes, 0, "nothing written over what the phone has");
  assert.equal(place.held()["reward:m1"]?.key, "r-kept");
  // Her retry reads it: the card comes back on the kept id, and the receipt of the first send ends it.
  place.failRead = false;
  pendingMoney.retry();
  assert.equal(pendingMoney.status(), "reading");
  await settled();
  assert.equal(pendingMoney.status(), "ready");
  assert.equal(place.reads, 2);
  const server = fakeServer(40);
  server.send("r-kept", 5.25);
  const card = mountCard("reward", "m1");
  assert.equal(card.key, "r-kept");
  assert.equal(card.phase, "unsure");
  await card.check(server);
  assert.deepEqual(server.looked, ["r-kept"]);
  assert.equal(server.receipts.size, 1);
  assert.equal(server.balance, 34.75);
  assert.deepEqual(place.held(), {});
  pendingMoney.close("sup-1");
});

test("NC355-99: a read that finishes late holds the cards, and the id it brings is the one the card takes", async () => {
  const slow = later<PendingStore>();
  const seen: string[] = [];
  const stop = pendingMoney.subscribe(() => seen.push(pendingMoney.status()));
  pendingMoney.open("sup-1", { read: () => slow.promise, write: async () => {} });
  assert.equal(pendingMoney.status(), "reading");
  assert.match(pendingWait("reading"), /جارٍ قراءة المكافآت والقسائم المعلّقة على هذا الهاتف/);
  assert.equal(pendingWait("ready"), "");
  assert.throws(() => mountCard("voucher", "m1"), /a card mounts only once the store is read/, "no card on a fresh id meanwhile");
  await assert.rejects(pendingMoney.hold(pendingMoney.current(), "voucher:m1", { key: "v-fresh", draft: {}, unsure: true }), /pending_store_not_ready/);
  slow.resolve({ "voucher:m1": { key: "v-kept", draft: { text: "9", days: 7, code: "", note: "" }, unsure: true } });
  await settled();
  stop();
  assert.deepEqual(seen.slice(-1), ["ready"], "the screen is told once it is read");
  const card = mountCard("voucher", "m1");
  assert.equal(card.key, "v-kept");
  assert.equal(card.phase, "unsure");
  const server = fakeServer(40);
  await card.check(server);
  assert.deepEqual(server.looked, ["v-kept"]);
  assert.equal(card.phase, "open", "nothing made: the same id goes with her next send");
  await card.send(server, 9);
  assert.deepEqual(server.sent, ["v-kept"]);
  assert.equal(server.receipts.size, 1);
  pendingMoney.close("sup-1");
});

test("NC355-99: a write that fails sends nothing, and the id stays for her next try with one receipt", async () => {
  const place = await signIn("sup-1");
  place.failWrite = true;
  const server = fakeServer(40);
  const card = mountCard("reward", "m1");
  card.open();
  const id = card.key;
  await card.send(server, 5.25);
  assert.equal(card.error, "not kept");
  assert.deepEqual(server.sent, [], "never sent without its id on the phone");
  assert.equal(server.balance, 40);
  assert.equal(pendingMoney.get("reward:m1"), undefined, "memory goes back to what the phone has");
  place.failWrite = false;
  await card.send(server, 5.25);
  assert.deepEqual(server.sent, [id], "the same id, once the phone keeps it");
  assert.equal(server.receipts.size, 1);
  assert.equal(server.balance, 34.75);
  assert.deepEqual(place.held(), {});
  for (const [name, card, fields, what] of [["reward", reward, "{ text, note }", "المكافأة"], ["voucher", voucher, "{ text, days, code, note }", "القسيمة"]] as const) {
    const escaped = fields.replace(/[{}]/g, (c) => "\\" + c);
    assert.match(card, new RegExp(`setBusy\\(true\\); setError\\(""\\);\\s*const sent: MoneySent = [^;]+;\\s*try \\{ await pendingMoney\\.hold\\(store, slot, \\{ key, draft: ${escaped}, sent, openedOn: file, unsure: true \\}\\); \\}\\s*` +
      `catch \\{ setBusy\\(false\\); setError\\("تعذّر حفظ ${what} على هذا الهاتف قبل إرسالها، فلم يُرسل شيء\\. حاولي مرة أخرى\\."\\); return; \\}\\s*const request = supervisor\\.`),
    `${name}: the request leaves only after its id is on the phone`);
  }
  pendingMoney.close("sup-1");
});

test("NC355-100: each supervisor keeps only her own pending operations, and another session's late answers are ignored", async () => {
  const a = phone({ "reward:m1": { key: "a-1", draft: { text: "3" }, unsure: true } });
  const b = phone();
  // A's read is slow; she signs out and B signs in before it finishes.
  const slow = later<PendingStore>();
  pendingMoney.open("sup-a", { read: () => slow.promise, write: a.persist.write });
  pendingMoney.close("sup-a");
  await signIn("sup-b", b);
  slow.resolve(a.held());
  await settled();
  assert.equal(pendingMoney.get("reward:m1"), undefined, "A's late read never lands in B's session");
  assert.equal(pendingMoney.status(), "ready");
  // A's screen cleaning up late never closes B.
  pendingMoney.close("sup-a");
  assert.equal(pendingMoney.status(), "ready");
  await pendingMoney.hold(pendingMoney.current(), "voucher:m2", { key: "b-1", draft: { text: "9" }, unsure: true });
  assert.deepEqual(Object.keys(b.held()), ["voucher:m2"], "B writes to her own place");
  assert.deepEqual(Object.keys(a.held()), ["reward:m1"], "and never to A's");
  assert.equal(a.writes, 0);
  // A write of B's still on its way when she signs out lands in her place, never in the next supervisor's.
  let open!: () => void;
  b.gate = new Promise((done) => { open = done; });
  const leaving = pendingMoney.hold(pendingMoney.current(), "reward:m3", { key: "b-2", draft: {}, unsure: true });
  pendingMoney.close("sup-b");
  assert.equal(pendingMoney.status(), "none");
  await signIn("sup-a", a);
  assert.equal(pendingMoney.status(), "ready", "A's read never waits on B's writes");
  open();
  await assert.rejects(leaving, /pending_session_closed/, "written for B, and B's closed session sends nothing");
  await settled();
  assert.deepEqual(Object.keys(b.held()).sort(), ["reward:m3", "voucher:m2"]);
  assert.deepEqual(Object.keys(a.held()), ["reward:m1"]);
  assert.equal(pendingMoney.get("reward:m1")?.key, "a-1", "A's own come back to her");
  assert.equal(pendingMoney.get("voucher:m2"), undefined, "and none of B's");
  assert.equal(pendingMoney.get("reward:m3"), undefined);
  pendingMoney.close("sup-a");
  assert.equal(pendingMoney.get("reward:m1"), undefined, "signed out: nothing carried to another supervisor");
  assert.match(app, /const where = "supervisor-money\." \+ owner;\s*pendingMoney\.open\(owner, \{ read: \(\) => vault\.get<MoneyStore>\(where\), write: \(all\) => vault\.set\(where, all\) \}\);\s*return \(\) => pendingMoney\.close\(owner\);\s*\}, \[owner\]\);/,
    "opened on her own place at sign-in, closed for her alone");
});

test("NC355-99: a write still on its way as the app closes is read back by her next session, and the closed one never sends", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const place = await signIn("sup-1");
    let release!: () => void;
    place.gate = new Promise((done) => { release = done; });
    const server = fakeServer(40);
    const first = mountCard(card, "m1");
    first.open();
    const id = first.key;
    const sending = first.send(server, 5.25, { lost: true, lookup: false });
    // The app closes and opens again on the same account and member before the write lands.
    pendingMoney.close("sup-1");
    pendingMoney.open("sup-1", place.persist);
    await settled();
    assert.equal(pendingMoney.status(), "reading", `${card}: her next read waits for the write still on its way`);
    release();
    await sending;
    await settled();
    assert.equal(first.error, "not kept");
    assert.deepEqual(server.sent, [], `${card}: the closed session never sends`);
    assert.equal(pendingMoney.status(), "ready");
    const back = mountCard(card, "m1");
    assert.equal(back.key, id, `${card}: the id written as the app closed is read back`);
    assert.equal(back.phase, "unsure", `${card}: on its receipt check, never a fresh send`);
    await back.check(server);
    assert.deepEqual(server.looked, [id]);
    assert.equal(back.phase, "open", "nothing made: her next send keeps the id");
    await back.send(server, 5.25);
    assert.deepEqual(server.sent, [id]);
    assert.equal(server.receipts.size, 1);
    assert.equal(server.balance, 34.75);
    assert.deepEqual(place.held(), {});
    pendingMoney.close("sup-1");
  }
});

test("NC355-100: a receipt answer that arrives after another supervisor signed in changes nothing in either store", async () => {
  for (const card of ["reward", "voucher"] as const) {
    for (const made of [false, true]) {
      const slot = pendingSlot(card, "m1");
      const mine = { [slot]: { key: "a-op", draft: { text: "5.25" }, unsure: true } };
      const a = phone(mine);
      const b = phone();
      await signIn("sup-a", a);
      const server = fakeServer(40);
      if (made) server.send("a-op", 5.25);
      const cardA = mountCard(card, "m1");
      const sessionA = pendingMoney.current();
      assert.equal(cardA.phase, "unsure");
      let answer!: () => void;
      const checking = cardA.check(server, new Promise((done) => { answer = done; }));
      // A signs out and B signs in before A's lookup answers.
      pendingMoney.close("sup-a");
      await signIn("sup-b", b);
      answer();
      await checking;
      await settled();
      const what = `${card}, ${made ? "made" : "not made"}`;
      assert.equal(cardA.error, "closed", `${what}: A's card does nothing once her session closed`);
      assert.deepEqual(server.looked, ["a-op"]);
      assert.deepEqual(server.sent, made ? ["a-op"] : [], `${what}: no stale send`);
      assert.equal(pendingMoney.get(slot), undefined, `${what}: nothing of A's in B's session`);
      assert.deepEqual(b.held(), {}, `${what}: nor in B's place`);
      assert.equal(b.writes, 0);
      assert.deepEqual(a.held(), mine, `${what}: A's place keeps only her own, for her next check`);
      // The store itself refuses a call from A's closed session, whatever the card does.
      await assert.rejects(pendingMoney.hold(sessionA, slot, { key: "a-op", draft: { text: "5.25" }, unsure: false }), /pending_store_not_ready/);
      await pendingMoney.settle(sessionA, slot, "a-op");
      assert.equal(pendingMoney.get(slot), undefined);
      assert.deepEqual(b.held(), {}, `${what}: B's place untouched`);
      pendingMoney.close("sup-b");
    }
  }
});

test("NC355-100: a send whose write lands after another supervisor signed in never leaves, and nothing of it enters her store", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const slot = pendingSlot(card, "m1");
    const a = await signIn("sup-a");
    const b = phone();
    let release!: () => void;
    a.gate = new Promise((done) => { release = done; });
    const server = fakeServer(40);
    const cardA = mountCard(card, "m1");
    cardA.open();
    const id = cardA.key;
    const sending = cardA.send(server, 5.25);
    // A signs out and B signs in while A's id is being written.
    pendingMoney.close("sup-a");
    await signIn("sup-b", b);
    assert.equal(pendingMoney.status(), "ready", `${card}: B's read never waits on A's writes`);
    release();
    await sending;
    await settled();
    assert.equal(cardA.error, "not kept");
    assert.deepEqual(server.sent, [], `${card}: no send under B`);
    assert.equal(server.balance, 40);
    assert.equal(pendingMoney.get(slot), undefined, `${card}: nothing of A's in B's session`);
    assert.deepEqual(b.held(), {}, `${card}: nor in B's place`);
    assert.equal(b.writes, 0);
    assert.deepEqual(Object.keys(a.held()), [slot], `${card}: A's place has only her own`);
    assert.equal(a.held()[slot]?.key, id);
    pendingMoney.close("sup-b");
    // A's next session: back on its check with the same id, nothing made, then one receipt.
    await signIn("sup-a", a);
    const back = mountCard(card, "m1");
    assert.equal(back.key, id);
    assert.equal(back.phase, "unsure");
    await back.check(server);
    assert.deepEqual(server.looked, [id]);
    await back.send(server, 5.25);
    assert.deepEqual(server.sent, [id]);
    assert.equal(server.receipts.size, 1);
    assert.equal(server.balance, 34.75);
    pendingMoney.close("sup-a");
  }
});

test("NC355-102: a late empty receipt answer from an earlier mount never replaces a newer operation or recreates a settled one", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const slot = pendingSlot(card, "m1");
    const place = await signIn("sup-1");
    const server = fakeServer(40);
    // 1. A 5.25 send fails before the server makes it; its empty receipt answer is held back. The transfer form opens
    //    and is cancelled, so the card mounts again.
    const first = mountCard(card, "m1");
    first.open();
    const one = first.key;
    await pendingMoney.hold(pendingMoney.current(), slot, { key: one, draft: { text: "5.25" }, unsure: true });
    let answer!: () => void;
    const late = first.check(server, new Promise((done) => { answer = done; }));
    // 2. The new card checks, confirms 5.25 on the same id, then commits 7.25, loses its reply and fails its lookup.
    const second = mountCard(card, "m1");
    assert.equal(second.key, one);
    await second.check(server);
    assert.equal(second.phase, "open");
    await second.send(server, 5.25);
    assert.equal(second.phase, "done");
    second.open();
    const two = second.key;
    assert.notEqual(two, one);
    await second.send(server, 7.25, { lost: true, lookup: false });
    assert.equal(second.phase, "unsure");
    // 3. The old empty answer arrives.
    answer();
    await late;
    await settled();
    const kept = pendingMoney.get(slot);
    assert.equal(kept?.key, two, `${card}: the 7.25 operation keeps its own id`);
    assert.equal(kept?.unsure, true, `${card}: and stays on its receipt check`);
    assert.equal(place.held()[slot]?.key, two, `${card}: on the phone too`);
    // 4. Mounted again, the card is on the 7.25 check with its exact id, and finds its receipt.
    const third = mountCard(card, "m1");
    assert.equal(third.key, two);
    assert.equal(third.phase, "unsure");
    await third.check(server);
    assert.equal(third.phase, "done");
    assert.deepEqual(server.looked, [one, one, two], `${card}: the second check asks for the exact 7.25 id`);
    assert.deepEqual(server.sent, [one, two]);
    assert.equal(server.receipts.size, 2);
    assert.equal(server.balance, 27.5);
    assert.deepEqual(place.held(), {});
    // A late empty answer never brings back an entry its receipt ended.
    const again = mountCard(card, "m1");
    await pendingMoney.hold(pendingMoney.current(), slot, { key: again.key, draft: { text: "1" }, unsure: true });
    let answer2!: () => void;
    const late2 = again.check(server, new Promise((done) => { answer2 = done; }));
    server.send(again.key, 1);
    await mountCard(card, "m1").check(server);
    assert.equal(pendingMoney.get(slot), undefined);
    answer2();
    await late2;
    await settled();
    assert.equal(pendingMoney.get(slot), undefined, `${card}: a settled operation is never recreated`);
    assert.deepEqual(place.held(), {});
    // Nor clears the check of a later send on the same id whose reply was lost.
    const fourth = mountCard(card, "m1");
    fourth.open();
    const three = fourth.key;
    await pendingMoney.hold(pendingMoney.current(), slot, { key: three, draft: { text: "2" }, unsure: true });
    let answer3!: () => void;
    const late3 = fourth.check(server, new Promise((done) => { answer3 = done; }));
    const fifth = mountCard(card, "m1");
    await fifth.check(server);
    assert.equal(fifth.phase, "open");
    await fifth.send(server, 2, { lost: true, lookup: false });
    assert.equal(fifth.key, three);
    answer3();
    await late3;
    await settled();
    assert.equal(pendingMoney.get(slot)?.unsure, true, `${card}: the same id sent again stays on its receipt check`);
    const sixth = mountCard(card, "m1");
    assert.equal(sixth.phase, "unsure");
    await sixth.check(server);
    assert.equal(sixth.phase, "done");
    assert.equal(server.looked.at(-1), three);
    assert.equal(server.receipts.get(three)?.amount, 2, `${card}: one receipt for it`);
    pendingMoney.close("sup-1");
  }
});

test("NC355-103: a request still on its way when the card mounts again is shown on its way, and its receipt lands on the card on screen", async () => {
  for (const card of ["reward", "voucher"] as const) {
    for (const lost of [false, true]) {
      const what = `${card}, ${lost ? "reply lost and its lookup failed" : "normal reply"}`;
      const place = await signIn("sup-1");
      const server = fakeServer(40);
      const first = mountCard(card, "m1");
      first.open();
      const one = first.key;
      // 1. A 5.25 send leaves and is held before the server makes it; the transfer form opens and is cancelled.
      let commit!: () => void;
      const sending = first.send(server, 5.25, { lost, lookup: false, reply: new Promise((done) => { commit = done; }) });
      await settled();
      first.unmount();
      const second = mountCard(card, "m1");
      assert.equal(second.key, one);
      assert.equal(second.away, true, `${what}: shown on its way`);
      await assert.rejects(second.check(server), /no lookup while its request is on its way/, `${what}: no lookup that could find nothing yet`);
      await assert.rejects(second.send(server, 7.25), /never a fresh send over an unconfirmed one|never a send while one is on its way/, `${what}: no new amount on its id`);
      assert.deepEqual(server.looked, []);
      // Nor does an empty answer from any other lookup take it off its check while it is on its way.
      const slot = pendingSlot(card, "m1");
      await pendingMoney.notMade(pendingMoney.current(), slot, pendingMoney.get(slot), { key: one, draft: { text: "5.25" }, unsure: false });
      assert.equal(pendingMoney.get(slot)?.unsure, true, `${what}: nothing found while it is on its way is not nothing made`);
      // 2. The original is made.
      commit();
      await sending;
      await settled();
      assert.equal(second.away, false);
      second.sync();
      if (lost) {
        assert.equal(second.phase, "unsure", `${what}: back on its receipt check, never an open form`);
        await second.check(server);
        assert.deepEqual(server.looked, [one], `${what}: the check asks for the original id`);
      }
      assert.equal(second.phase, "done", `${what}: its receipt on the card on screen`);
      assert.equal(second.shown?.receipt && (second.shown.receipt as { amount: number }).amount, 5.25);
      assert.equal(second.shown?.other, false, `${what}: the receipt of what was sent`);
      // 3. A separate send afterwards: a fresh id and its own receipt.
      const two = second.key;
      assert.notEqual(two, one, `${what}: a fresh id for the next send`);
      second.open();
      await second.send(server, 7.25);
      assert.equal((second.shown?.receipt as { amount: number }).amount, 7.25);
      assert.equal(second.shown?.other, false);
      assert.deepEqual(server.sent, [one, two]);
      assert.equal(server.receipts.size, 2);
      assert.equal(server.balance, 27.5, `${what}: 5.25 then 7.25, each once`);
      assert.deepEqual(place.held(), {});
      pendingMoney.close("sup-1");
    }
  }
});

test("NC355-103: a changed amount sent under an id whose earlier send was made is never acknowledged by its receipt", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const slot = pendingSlot(card, "m1");
    // The app closed on a 5.25 send still on its way: after it opens, its lookup finds nothing yet, then it is made.
    const place = await signIn("sup-1", phone({ [slot]: { key: "k-1", draft: { text: "5.25" }, sent: { amount: 5.25, note: "" }, unsure: true } }));
    const server = fakeServer(40);
    const back = mountCard(card, "m1");
    assert.equal(back.phase, "unsure");
    await back.check(server);
    assert.equal(back.phase, "open");
    assert.equal(back.key, "k-1", "nothing made yet: the same id goes with her next send");
    server.send("k-1", 5.25);
    // She confirms 7.25: the server refuses another payload under the id, and its receipt is the 5.25 one.
    await back.send(server, 7.25);
    assert.equal(back.phase, "done");
    assert.equal((back.shown?.receipt as { amount: number }).amount, 5.25);
    assert.equal(back.shown?.other, true, `${card}: shown as the earlier send's receipt, never as 7.25`);
    assert.equal(server.receipts.size, 1);
    assert.equal(server.balance, 34.75, "7.25 was not debited");
    assert.notEqual(back.key, "k-1", "a fresh id once it is settled");
    assert.deepEqual(place.held(), {});
    // An explicitly separate 7.25 goes under that fresh id.
    const fresh = back.key;
    back.open();
    await back.send(server, 7.25);
    assert.equal(back.shown?.other, false);
    assert.deepEqual(server.sent, ["k-1", "k-1", fresh]);
    assert.equal(server.receipts.size, 2);
    assert.equal(server.balance, 27.5);
    pendingMoney.close("sup-1");
  }
  // What makes a receipt hers: amount and message, and for a voucher its validity and code.
  const sent: MoneySent = { amount: 5.25, note: " شكراً ", days: 7, code: "AB12" };
  const receipt = { amount: 5.25, message: "شكراً", valid_days: 7, code: "AB12" };
  assert.equal(receiptMatches(receipt, sent), true);
  assert.equal(receiptMatches({ ...receipt, amount: 7.25 }, sent), false);
  assert.equal(receiptMatches({ ...receipt, message: null }, sent), false);
  assert.equal(receiptMatches({ ...receipt, valid_days: 30 }, sent), false);
  assert.equal(receiptMatches({ ...receipt, code: null }, sent), false);
  assert.equal(receiptMatches({ ...receipt, code: null }, { ...sent, code: "" }), true, "no code typed: the server makes one");
  assert.equal(receiptMatches({ amount: 5.25, message: null }, { amount: 5.25, note: "" }), true);
  assert.equal(receiptMatches({ amount: 7.25, message: null }, undefined), true, "an entry kept before this check had no payload: taken as hers");
  assert.match(awayNotice("reward"), /في طريقها/);
  assert.match(awayNotice("voucher"), /في طريقها/);
  assert.match(earlierNotice("reward"), /ولم تُرسل المكافأة الجديدة/);
  assert.match(earlierNotice("voucher"), /ولم تُرسل القسيمة الجديدة/);
});

test("NC355-104: a receipt made on her earlier team never acknowledges a send refused on her new one", async () => {
  for (const card of ["reward", "voucher"] as const) {
    for (const note of ["", "شكراً"]) {
      const what = `${card}, ${note ? "with a message" : "no message"}`;
      const slot = pendingSlot(card, "m1");
      // A 5.25 send on team A, the app reopened before it was made: its check finds nothing yet, then A makes it.
      const place = await signIn("sup-1", phone({ [slot]: { key: "k-a", draft: { text: "5.25", note }, sent: { amount: 5.25, note, team: "tA" }, unsure: true } }));
      const server = fakeServer(40);
      const back = mountCard(card, "m1");
      await back.check(server);
      assert.equal(back.key, "k-a");
      server.send("k-a", 5.25, { note, team: "tA" });
      // She is moved to team C; on C she confirms 5.25 with the same message and options.
      await back.send(server, 5.25, { note, team: "tC" });
      assert.equal(back.phase, "done");
      assert.equal(back.shown?.other, true, `${what}: shown as the earlier send on A, never as made on C`);
      assert.equal((back.shown?.receipt as { team_id: string }).team_id, "tA");
      assert.equal(server.receipts.size, 1, `${what}: nothing made on C`);
      assert.equal(server.balance, 34.75);
      assert.notEqual(back.key, "k-a", `${what}: A's operation recovered and ended; a fresh id for C`);
      assert.deepEqual(place.held(), {});
      // A separate 5.25 on C goes under the fresh id.
      back.open();
      await back.send(server, 5.25, { note, team: "tC" });
      assert.equal(back.shown?.other, false);
      assert.equal((back.shown?.receipt as { team_id: string }).team_id, "tC");
      assert.equal(server.receipts.size, 2);
      assert.equal(server.balance, 29.5);
      pendingMoney.close("sup-1");
    }
  }
  assert.equal(receiptMatches({ amount: 5.25, message: null, team_id: "tA" }, { amount: 5.25, note: "", team: "tC" }), false);
  assert.equal(receiptMatches({ amount: 5.25, message: null, team_id: "tA" }, { amount: 5.25, note: "", team: "tA" }), true);
  assert.equal(receiptMatches({ amount: 5.25, message: null, team_id: "tA" }, { amount: 5.25, note: "" }), true, "kept before teams were recorded: not compared");
});

test("NC355-105: a receipt that comes while no card is on screen is shown once when she returns, before any separate send", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const slot = pendingSlot(card, "m1");
    const place = await signIn("sup-1");
    const server = fakeServer(40);
    const first = mountCard(card, "m1");
    first.open();
    const one = first.key;
    let commit!: () => void;
    const sending = first.send(server, 5.25, { reply: new Promise((done) => { commit = done; }) });
    await settled();
    // The transfer form opens: no card on screen. The normal success arrives meanwhile.
    first.unmount();
    commit();
    await sending;
    await settled();
    assert.equal(pendingMoney.get(slot), undefined, `${card}: ended by its receipt`);
    assert.deepEqual(place.held(), {});
    assert.equal(first.shown, undefined, `${card}: nothing shown on the card that left`);
    // She cancels the form: the card on screen shows the receipt once.
    const back = mountCard(card, "m1");
    assert.equal(back.phase, "done", `${card}: its receipt on return`);
    assert.equal((back.shown?.receipt as { amount: number }).amount, 5.25);
    assert.equal(back.shown?.other, false);
    assert.notEqual(back.key, one, `${card}: the next send is a new operation`);
    const later = mountCard(card, "m1");
    assert.equal(later.phase, "closed", `${card}: shown once`);
    // Only an explicitly separate send debits again, under a fresh id.
    later.open();
    await later.send(server, 5.25);
    assert.equal(server.sent.length, 2);
    assert.equal(server.sent[0], one);
    assert.notEqual(server.sent[1], one, `${card}: the separate send is a new operation`);
    assert.equal(server.receipts.size, 2);
    assert.equal(server.balance, 29.5);
    assert.equal(mountCard(card, "m1").phase, "closed", `${card}: a receipt shown on its own card is not shown again`);
    pendingMoney.close("sup-1");
  }
});

test("NC355-105: a receipt no card has shown is kept on her phone: after a restart it is shown once, to her alone", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const slot = pendingSlot(card, "m1");
    const place = await signIn("sup-1");
    const server = fakeServer(40);
    const first = mountCard(card, "m1");
    first.open();
    const one = first.key;
    let commit!: () => void;
    const sending = first.send(server, 5.25, { reply: new Promise((done) => { commit = done; }) });
    await settled();
    // The transfer form opens, the normal success arrives meanwhile, and the phone finishes writing.
    first.unmount();
    commit();
    await sending;
    await settled();
    assert.deepEqual(place.held(), {}, `${card}: ended by its receipt`);
    assert.equal(place.shown()[slot]?.key, one, `${card}: its receipt kept on the phone until a card shows it`);
    // The app closes and opens again before she returns. Another supervisor signing in on this phone sees nothing of it.
    pendingMoney.close("sup-1");
    const other = await signIn("sup-2");
    assert.equal(mountCard(card, "m1").phase, "closed", `${card}: nothing for another supervisor`);
    assert.deepEqual(other.shown(), {});
    pendingMoney.close("sup-2");
    await signIn("sup-1", place);
    const back = mountCard(card, "m1");
    assert.equal(back.phase, "done", `${card}: its receipt after the restart`);
    assert.equal(back.shown?.key, one);
    assert.equal((back.shown?.receipt as { amount: number }).amount, 5.25);
    assert.equal(back.shown?.other, false);
    assert.notEqual(back.key, one, `${card}: the next send is a new operation`);
    await settled();
    assert.deepEqual(place.shown(), {}, `${card}: once shown, gone from the phone`);
    // A restart after she saw it shows nothing again, and nothing more was sent or debited.
    pendingMoney.close("sup-1");
    await signIn("sup-1", place);
    assert.equal(mountCard(card, "m1").phase, "closed", `${card}: shown once, across restarts too`);
    assert.deepEqual(server.sent, [one]);
    assert.equal(server.balance, 34.75);
    pendingMoney.close("sup-1");
  }
});

test("NC355-105: her place in its earlier shape still brings its operations back, and anything unreadable in it is left out", async () => {
  const place = phone({}, { "reward:m1": { key: "r-old", draft: { text: "5.25" }, unsure: true } });
  await signIn("sup-1", place);
  assert.equal(pendingMoney.get("reward:m1")?.key, "r-old", "an operation kept before NC355-105 comes back");
  assert.equal(mountCard("reward", "m1").phase, "unsure", "on its receipt check");
  await pendingMoney.hold(pendingMoney.current(), "voucher:m1", { key: "v-1", draft: { text: "9" }, unsure: true });
  assert.deepEqual(Object.keys(place.held()).sort(), ["reward:m1", "voucher:m1"], "and is written back in the new shape");
  assert.deepEqual(place.shown(), {});
  pendingMoney.close("sup-1");
  const odd = phone({}, { pending: {}, unseen: { "reward:m1": { key: 7 }, "voucher:m1": { key: "v-x", receipt: null, other: false }, "reward:m2": { key: "r-y" } } });
  await signIn("sup-1", odd);
  for (const [card, member] of [["reward", "m1"], ["voucher", "m1"], ["reward", "m2"]] as const)
    assert.equal(mountCard(card, member).phase, "closed", `${card}:${member}: nothing unreadable is shown`);
  pendingMoney.close("sup-1");
});

test("NC355-107: a refusal that comes while no card is on screen is shown on the form when she returns, on the same id, once", async () => {
  for (const card of ["reward", "voucher"] as const) {
    const slot = pendingSlot(card, "m1");
    const place = await signIn("sup-1");
    const server = fakeServer(4);
    const first = mountCard(card, "m1");
    first.open();
    const one = first.key;
    let commit!: () => void;
    const sending = first.send(server, 5.25, { reply: new Promise((done) => { commit = done; }) });
    await settled();
    first.unmount();
    commit();
    await sending;
    await settled();
    assert.equal(server.receipts.size, 0, `${card}: refused, nothing made`);
    assert.equal(pendingMoney.get(slot)?.unsure, false, `${card}: off its receipt check`);
    assert.equal(first.error, "", `${card}: nothing shown on the card that left`);
    assert.equal(place.shown()[slot]?.key, one, `${card}: why kept on the phone with its id`);
    // She returns after a restart: the form is open on the same id, with the server's refusal.
    pendingMoney.close("sup-1");
    await signIn("sup-1", place);
    const back = mountCard(card, "m1");
    assert.equal(back.phase, "open", `${card}: the form on its draft`);
    assert.equal(back.key, one, `${card}: on the same id`);
    assert.equal(back.error, "رصيدكِ المتاح لا يكفي", `${card}: with the server's refusal`);
    await settled();
    assert.deepEqual(place.shown(), {}, `${card}: once shown, gone from the phone`);
    assert.equal(mountCard(card, "m1").error, "", `${card}: shown once`);
    // On its way when she returns: the refusal lands on the card on screen, once.
    const again = mountCard(card, "m1");
    again.open();
    let commit2!: () => void;
    const resending = again.send(server, 5.25, { reply: new Promise((done) => { commit2 = done; }) });
    await settled();
    again.unmount();
    const onScreen = mountCard(card, "m1");
    assert.equal(onScreen.away, true, `${card}: shown on its way`);
    commit2();
    await resending;
    await settled();
    onScreen.sync();
    assert.equal(onScreen.phase, "open");
    assert.equal(onScreen.error, "رصيدكِ المتاح لا يكفي", `${card}: the refusal on the card on screen`);
    assert.equal(onScreen.key, one, `${card}: its id kept for her next send`);
    assert.equal(pendingMoney.unseen(slot), undefined, `${card}: and not shown again`);
    assert.deepEqual(server.sent, [one, one]);
    assert.equal(server.balance, 4);
    // A refusal kept for an id that is no longer hers to send is never shown.
    await pendingMoney.hold(pendingMoney.current(), slot, { key: "newer", draft: { text: "1" }, unsure: false });
    pendingMoney.close("sup-1");
  }
  await signIn("sup-1", phone({ "reward:m1": { key: "newer", draft: { text: "1" }, unsure: false } }));
  await pendingMoney.notMade(pendingMoney.current(), "reward:m1", pendingMoney.get("reward:m1"), { key: "newer", draft: { text: "1" }, unsure: false }, "مرفوضة");
  await pendingMoney.hold(pendingMoney.current(), "reward:m1", { key: "newest", draft: { text: "2" }, unsure: false });
  assert.equal(pendingMoney.unseen("reward:m1"), undefined, "a refusal of an id since replaced is not hers to see");
  assert.equal(mountCard("reward", "m1").error, "");
  pendingMoney.close("sup-1");
});

test("NC355-107: her own check that finds nothing made says so, not that the connection failed", async () => {
  for (const card of ["reward", "voucher"] as const) {
    await signIn("sup-1");
    const server = fakeServer(40);
    const c = mountCard(card, "m1");
    c.open();
    const one = c.key;
    await c.send(server, 5.25, { cut: true, lookup: false });
    assert.equal(c.phase, "unsure", `${card}: the request never reached the server, and its lookup failed`);
    await c.check(server);
    assert.equal(c.phase, "open");
    assert.equal(c.error, notMadeNotice(card), `${card}: nothing was made under its id`);
    assert.doesNotMatch(c.error, /تعذّر الاتصال/);
    assert.equal(c.key, one, `${card}: and its id stays for her send`);
    assert.equal(server.receipts.size, 0);
    pendingMoney.close("sup-1");
  }
  assert.match(notMadeNotice("reward"), /لم تُصرف المكافأة.*لن تُصرف مرتين/);
  assert.match(notMadeNotice("voucher"), /لم تُحجز القسيمة.*لن تُحجز مرتين/);
});

test("NC355-99: the store keeps entries per card and member and ends them only by their own receipt", async () => {
  const place = await signIn("sup-1", phone({ "voucher:m2": { key: "v-1", draft: { text: "9", days: 7, code: "", note: "" }, unsure: true } }));
  assert.equal(pendingMoney.get("voucher:m2")?.key, "v-1", "an answer the app closed on comes back after it opens");
  const now = pendingMoney.current();
  await pendingMoney.hold(now, "reward:m2", { key: "r-1", draft: { text: "3" }, unsure: true });
  assert.deepEqual(Object.keys(place.held()).sort(), ["reward:m2", "voucher:m2"], "every change is kept on the phone");
  await pendingMoney.settle(now, "reward:m2", "r-other");
  assert.equal(pendingMoney.get("reward:m2")?.key, "r-1", "another id never ends it");
  await pendingMoney.settle(now - 1, "reward:m2", "r-1");
  assert.equal(pendingMoney.get("reward:m2")?.key, "r-1", "nor a receipt from another session");
  await pendingMoney.settle(now, "reward:m2", "r-1");
  assert.equal(pendingMoney.get("reward:m2"), undefined);
  assert.deepEqual(Object.keys(place.held()), ["voucher:m2"]);
  pendingMoney.close("sup-1");
  assert.match(unsureNotice("reward"), /لن تُصرف مرتين/);
  assert.match(unsureNotice("voucher"), /لن تُحجز مرتين/);
});

test("NC355-99/101: both cards wait for the store, take their id from it, keep it before sending, and have keys of their own", () => {
  for (const [name, card] of [["reward", reward], ["voucher", voucher]] as const) {
    assert.match(card, new RegExp(`const slot = pendingSlot\\("${name}", member\\);\\s*// [^\\n]*\\n\\s*const \\[store\\] = useState\\(\\(\\) => pendingMoney\\.current\\(\\)\\);\\s*const \\[kept\\] = useState\\(\\(\\) => pendingMoney\\.get\\(slot\\)\\);`), `${name}: reads the store when it mounts`);
    assert.match(card, new RegExp(`useState<Phase>\\(\\(\\) => \\(kept\\?\\.unsure \\? \\{ k: "unsure", problem: unsureNotice\\("${name}"\\) \\}\\s*: !unseen \\? \\{ k: "closed" \\} : "refused" in unseen \\? \\{ k: "open" \\} : \\{ k: "done", receipt: unseen\\.receipt as \\w+, other: unseen\\.other \\}\\)\\)`),
      `${name}: on its receipt check, or on how its last send ended while no card was on screen (NC355-105/107)`);
    assert.match(card, /const \[unseen\] = useState\(\(\) => \(kept\?\.unsure \? undefined : pendingMoney\.unseen\(slot\)\)\);/);
    assert.match(card, /useEffect\(\(\) => \{\s*if \(!unseen\) return;\s*pendingMoney\.ack\(slot, unseen\.key\);\s*if \("refused" in unseen && fileChanged\(unseen\.refused\)\) onFileChanged\(\);/, `${name}: shown once, and a refusal of her file reads it again`);
    assert.match(card, /const \[error, setError\] = useState\(\(\) => \(unseen && "refused" in unseen \? unseen\.refused : ""\)\);/, `${name}: a refusal on the form (NC355-107)`);
    assert.match(card, /const \[refusedOn, setRefusedOn\] = useState<string \| undefined>\(\(\) => \(unseen && "refused" in unseen && fileChanged\(unseen\.refused\) \? kept\?\.openedOn : undefined\)\);/, `${name}: and the slide held on the file it was refused on`);
    assert.match(card, /const landing = useSyncExternalStore\(pendingMoney\.subscribe, \(\) => pendingMoney\.unseen\(slot\)\);/, `${name}: an outcome is shown once`);
    assert.match(card, /if \(busy \|\| !landing \|\| landing === unseen \|\| landing\.key !== key\) return;\s*pendingMoney\.ack\(slot, landing\.key\);\s*\/\/ [^\n]*\n\s*if \("refused" in landing\) refuse\(landing\.refused\); else show\(landing\.receipt as \w+, landing\.other\);/,
      `${name}: how a request from another mount ended lands on the card on screen, never twice what it found when it mounted`);
    assert.match(card, /const sent: MoneySent = \{ amount, note,[^}]*team: seen\.team \};/, `${name}: the team it is sent on is part of what a receipt must match (NC355-104)`);
    assert.match(card, /const \[key, setKey\] = useState\(\(\) => kept\?\.key \?\? randomUUID\(\)\);/, `${name}: with the same id`);
    assert.match(card, /const \[store\] = useState\(\(\) => pendingMoney\.current\(\)\);/, `${name}: bound to the session it mounts in`);
    assert.match(card, /const finish = \([^)]*\) => \{\s*if \(!pendingMoney\.live\(store\)\) return;\s*const other = !receiptMatches\(receipt, sent\);\s*void pendingMoney\.settle\(store, slot, key, \{ receipt, other \}\);/, `${name}: ended by its receipt, in its own session, and told whether it is of what was sent`);
    assert.match(card, /if \(receipt\) return finish\(receipt, asked\?\.sent\);/, `${name}: a receipt found is checked against what was sent under its id (NC355-103)`);
    assert.match(card, /const request = supervisor\.\w+\([^)]*\);\s*pendingMoney\.fly\(store, slot, key, request\);\s*try \{ finish\(await request, sent\); \}/, `${name}: its request is on its way in the store until it answers`);
    assert.match(card, new RegExp(`\\{away\\s*\\? <View testID="${name}-away"><Banner tone="info" message=\\{awayNotice\\("${name}"\\)\\} /></View>\\s*: phase\\.k === "unsure"`), `${name}: on its way, neither the check nor the slide`);
    assert.match(card, new RegExp(`note=\\{phase\\.other \\? earlierNotice\\("${name}"\\)`), `${name}: an earlier send's receipt says the new one was not sent`);
    assert.match(card, new RegExp(`const receipt = await supervisor\\.${name}Receipt\\(key\\);\\s*// [^\\n]*\\n\\s*if \\(!pendingMoney\\.live\\(store\\)\\) return;\\s*if \\(receipt\\) return finish\\(receipt, asked\\?\\.sent\\);`),
      `${name}: a receipt answer that arrives after its session closed changes nothing`);
    assert.equal(card.match(/pendingMoney\.hold\(store, slot, /g)?.length, 1, `${name}: every hold carries its session`);
    assert.match(card, new RegExp(`const check = async \\(problem\\?: unknown\\) => \\{\\s*// [^\\n]*\\n\\s*const asked = pendingMoney\\.get\\(slot\\);\\s*try \\{\\s*const receipt = await supervisor\\.${name}Receipt\\(key\\);`),
      `${name}: the operation is taken as it stands when the lookup is asked`);
    assert.match(card, new RegExp(`const said = problem === undefined \\? notMadeNotice\\("${name}"\\) : message\\(problem\\);\\s*await pendingMoney\\.notMade\\(store, slot, asked, \\{ key, draft: [^}]+\\}, openedOn: openedOn \\?\\? file, unsure: false \\}, said\\)\\.catch\\(\\(\\) => \\{\\}\\);\\s*if \\(!mounted\\.current\\) return;\\s*pendingMoney\\.ack\\(slot, key\\);\\s*refuse\\(said\\);`),
      `${name}: nothing made changes it only if it is still the one asked about (NC355-102), and why is kept for the card on screen (NC355-107)`);
    assert.match(card, /onPress=\{\(\) => \{ setBusy\(true\); void check\(\)\.finally\(\(\) => setBusy\(false\)\); \}\}/, `${name}: her own check finding nothing says so (NC355-107)`);
    assert.doesNotMatch(card, /pendingMoney\.(hold|settle)\(slot,/);
    assert.match(card, new RegExp(`if \\(pendingMoney\\.get\\(slot\\)\\?\\.unsure\\) \\{ setPhase\\(\\{ k: "unsure", problem: unsureNotice\\("${name}"\\) \\}\\); setError\\(""\\); return; \\}`), `${name}: opening it again goes to the check`);
    assert.doesNotMatch(card, /useState\(\(\) => randomUUID\(\)\)/, `${name}: never a fresh id when it mounts over a kept one`);
  }
  // NC355-106: the validity stays as sent while its request is on its way.
  assert.match(voucher, /<Chip key=\{d\} title=\{voucherDaysLabel\(d\)\} active=\{days === d\} radio grow disabled=\{busy \|\| away\} testID=\{`voucher-days-\$\{d\}`\}\s*onPress=\{\(\) => \{ if \(!busy && !away\) setDays\(d\); \}\} \/>/);
  assert.equal(voucher.match(/setDays\(d\)/g)?.length, 1, "the chips are the only place that picks a validity");
  assert.match(screen, /const pendingStatus = useSyncExternalStore\(pendingMoney\.subscribe, pendingMoney\.status\);/);
  assert.match(screen, /\{pendingStatus === "ready" \? <>\s*<RewardCard key=\{`reward:\$\{id\}`\} member=\{id\}/, "the cards mount once the store is read");
  assert.match(screen, /<VoucherCard key=\{`voucher:\$\{id\}`\} member=\{id\}/);
  assert.doesNotMatch(screen, /<(Reward|Voucher)Card key=\{id\}/, "NC355-101: siblings never share a key");
  assert.match(screen, /testID="money-pending-wait"/);
  assert.match(screen, /pendingStatus === "failed"\s*\? <><Banner tone="warning" message=\{pendingWait\(pendingStatus\)\} \/>\s*<Button small variant="secondary" title="إعادة المحاولة" testID="money-pending-retry" onPress=\{pendingMoney\.retry\} \/><\/>\s*: <Txt kind="caption" tone="faint">\{pendingWait\(pendingStatus\)\}<\/Txt>\}/);
});
