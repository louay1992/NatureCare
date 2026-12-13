// Review round of PR #355 at b6e33266 (NC355-93/94/95): a reward or voucher draft belongs to the file it was opened on,
// its balance preview to the money this screen has moved, and a move is said against her file as read after it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { draftDropped, droppedNotice, fileKey, moneyWait, moveNotice, quoteBasis, sendingChanged, sendOpen, slideHeld } from "../src/live/supervisor/moneyDraft.ts";
import { previewFor, previewSettled, previewStarted } from "../src/live/supervisor/rewardPreview.ts";

const read = (name: string) => readFileSync(new URL(`../src/live/supervisor/${name}`, import.meta.url), "utf8");
const reward = read("RewardCard.tsx");
const voucher = read("VoucherCard.tsx");
const screen = read("MemberScreen.tsx");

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
    assert.match(card, /const sending = sendOpen\(phase\.k, busy\);\s*useEffect\(\(\) => \{ onSending\(sending\); \}, \[sending, onSending\]\);/, `${name}: reports its send`);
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
