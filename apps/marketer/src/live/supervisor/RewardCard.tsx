// «مكافأة نقدية» from the marketer's file (owner's brief, section 7.1). One operation id per reward, made before the
// first send and kept through retries, so a lost answer is settled by reading the receipt back, never by sending twice.
// Her available balance before and after shows before the slide; the celebration plays only on the server's receipt.
// The reward goes on the file on screen (NC355-94): its quote is asked for that file, and the slide waits while the file
// is read again or when the quote names another one; the server refuses it on an older file with no debit or notice. An
// unsent draft belongs to the file it was opened on and closes once another is on screen (moneyDraft.ts); the quote is
// asked again after the voucher card moves her balance (NC355-95).
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Gift } from "lucide-react-native";
import { Celebration, SlideToConfirm } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { formatDate, keepUnit } from "../../design/format";
import { SuccessCheck } from "../../design/SuccessCheck";
import { formatAmountText, rawAmountText } from "../screens/wallet/amountInput";
import { supervisor, type RewardReceipt } from "./data";
import { REWARD_NOTE_MAX, rewardProblem } from "./reward";
import { previewFor, previewSettled, previewStarted, type RewardPreview } from "./rewardPreview";
import { fileChanged, quoteOnFile } from "./memberDraft";
import { draftDropped, droppedNotice, fileKey, pendingMoney, pendingSlot, quoteBasis, sendOpen, slideHeld, unsureNotice, type FileSeen } from "./moneyDraft";
import { ListCard, Line, message, money } from "./parts";

type Phase = { k: "closed" } | { k: "open" } | { k: "unsure"; problem: string } | { k: "done"; receipt: RewardReceipt };

export function RewardCard({ member, name, hidden, onRewarded, seen, wait, onFileChanged, funds, onSending }: {
  member: string; name: string; hidden: boolean; onRewarded: () => void;
  /** Her file as on screen; a refusal for a changed file reloads it. */
  seen: FileSeen; onFileChanged: () => void;
  /** Why the card waits (her file read again, or the voucher's send still open), empty when it can send (moneyWait). */
  wait: string;
  /** Sends this screen has closed: each one asks the balance preview again (NC355-95). */
  funds: number;
  /** This card's send opened (in flight, or its answer lost) or closed: the voucher waits meanwhile. */
  onSending: (open: boolean) => void;
}) {
  const palette = usePalette();
  const notify = useNotify();
  const haptics = useKitHaptics();
  // A reward whose answer is not confirmed comes back with its id and draft, on its receipt check (NC355-99).
  const slot = pendingSlot("reward", member);
  // Bound to the session it mounts in: after it closes, nothing this card does is sent or kept (NC355-100).
  const [store] = useState(() => pendingMoney.current());
  const [kept] = useState(() => pendingMoney.get(slot));
  const [phase, setPhase] = useState<Phase>(() => (kept?.unsure ? { k: "unsure", problem: unsureNotice("reward") } : { k: "closed" }));
  const [key, setKey] = useState(() => kept?.key ?? randomUUID());
  const [text, setText] = useState(() => String(kept?.draft.text ?? ""));
  const [note, setNote] = useState(() => String(kept?.draft.note ?? ""));
  const [preview, setPreview] = useState<RewardPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // The file a send was refused on because it changed: the slide waits until her file is read again.
  const [refusedOn, setRefusedOn] = useState<string>();
  // The file the form was opened on (NC355-94).
  const [openedOn, setOpenedOn] = useState<string | undefined>(() => kept?.openedOn);
  const amount = Number(rawAmountText(text) || 0);
  // The quote belongs to this member on this file and this balance: a file read again, or a reward or voucher sent from
  // this screen, asks it again, and the old one no longer counts.
  const file = fileKey(member, seen);
  const basis = quoteBasis(file, funds);
  // Another file on screen than the one she opened the form on: the unsent draft is closed and never sent, and the form
  // opens again empty on the new file. Its operation id stays: unused, or kept for the receipt of a lost answer.
  const dropped = draftDropped(phase.k, busy, openedOn, file);
  const open = (phase.k === "open" || phase.k === "unsure") && !dropped;
  const ready = !wait;
  // Its send in flight or unresolved holds the voucher; once it closes both previews are asked again (NC355-95).
  // Closing the form on an unconfirmed send does not end it: the other card keeps waiting (NC355-99).
  const sending = sendOpen(phase.k, busy) || !!pendingMoney.get(slot)?.unsure;
  useEffect(() => { onSending(sending); }, [sending, onSending]);
  useEffect(() => () => onSending(false), [onSending]);

  // The preview follows the amount after a short pause. It belongs to this member and this amount: it is marked pending
  // the moment either changes (the slide waits), and only the answer for them settles it (rewardPreview.ts).
  useEffect(() => {
    if (!open) return;
    const asked = amount > 0 ? amount : 0;
    // Until the quote for what she typed is asked, previewFor already reads as pending: nothing to reset here.
    const timer = setTimeout(() => {
      setPreview(previewStarted(basis, asked));
      supervisor.rewardQuote(member, asked).then((q) => setPreview((p) => previewSettled(p, basis, asked, { quote: q })),
        (p) => setPreview((cur) => previewSettled(cur, basis, asked, { error: message(p) })));
    }, 350);
    return () => clearTimeout(timer);
  }, [open, member, basis, amount]);
  const shown = previewFor(preview, basis, amount > 0 ? amount : 0);
  const quote = shown.quote;
  // A quote that names another file than the one on screen: her file changed since it was read.
  const elsewhere = !!quote && !quoteOnFile(quote, seen);
  const held = slideHeld({ ready, elsewhere, refusedOn, openedOn, file });
  // Opening on another file than the last draft's starts from nothing: amount, message and quote are typed and asked again.
  // A reward still unconfirmed opens on its receipt check, never on a fresh send (NC355-99).
  const openForm = () => {
    if (pendingMoney.get(slot)?.unsure) { setPhase({ k: "unsure", problem: unsureNotice("reward") }); setError(""); return; }
    if (openedOn !== file) { setText(""); setNote(""); setPreview(undefined); setRefusedOn(undefined); }
    setOpenedOn(file); setPhase({ k: "open" }); setError("");
  };

  const finish = (receipt: RewardReceipt) => {
    if (!pendingMoney.live(store)) return;
    void pendingMoney.settle(store, slot, key);
    notify(true);
    setPhase({ k: "done", receipt });
    setKey(randomUUID()); setText(""); setNote(""); setPreview(undefined);
    onRewarded();
  };
  // A lost answer: the receipt says whether the reward was made. Only a refusal from the server is final.
  const check = async (problem: unknown) => {
    // The operation this lookup is about, as it stands when asked: a later change to it wins over a late answer (NC355-102).
    const asked = pendingMoney.get(slot);
    try {
      const receipt = await supervisor.rewardReceipt(key);
      // Its session closed meanwhile: the next one finds this id on its own check.
      if (!pendingMoney.live(store)) return;
      if (receipt) return finish(receipt);
      // Nothing made with this id: the next send keeps it, so a late arrival of this one still replays.
      void pendingMoney.notMade(store, slot, asked, { key, draft: { text, note }, openedOn: openedOn ?? file, unsure: false }).catch(() => {});
      const said = message(problem);
      notify(false); setPhase({ k: "open" }); setError(said);
      if (fileChanged(said)) { setRefusedOn(file); onFileChanged(); }
    } catch {
      notify(false); setPhase({ k: "unsure", problem: unsureNotice("reward") });
    }
  };
  const send = async () => {
    if (busy || !quote || held || shown.pending || rewardProblem(amount, note, quote)) return;
    // Kept on the phone before it leaves: if the card or the app goes before the answer is known, it comes back on this id.
    // If the phone cannot keep it, nothing is sent (NC355-99).
    setBusy(true); setError("");
    try { await pendingMoney.hold(store, slot, { key, draft: { text, note }, openedOn: file, unsure: true }); }
    catch { setBusy(false); setError("تعذّر حفظ المكافأة على هذا الهاتف قبل إرسالها، فلم يُرسل شيء. حاولي مرة أخرى."); return; }
    try { finish(await supervisor.reward(key, member, amount, note, seen)); }
    catch (problem) { await check(problem); }
    finally { setBusy(false); }
  };

  const problem = rewardProblem(amount, note, quote) || (amount > 0 && shown.error ? shown.error : "");
  const mask = (value: number) => (hidden ? "••••" : money(value));
  return (
    <>
      {!open
        ? <>
            {dropped && <View testID="reward-dropped"><Banner tone="warning" message={droppedNotice("reward")} /></View>}
            <Button variant="secondary" title="مكافأة نقدية" icon={Gift} testID="member-reward" disabled={!ready} onPress={openForm} />
          </>
        : (
          <ListCard testID="reward-card">
            <Txt kind="body" style={{ fontWeight: "700" }}>مكافأة نقدية إلى {name}</Txt>
            <Txt kind="small" tone="soft">تُحوَّل من رصيدكِ المتاح إلى رصيدها بعملية واحدة، وتظهر لها بسبب «مكافأة من مشرفتكِ».</Txt>
            <Field label="المبلغ" ltr keyboardType="decimal-pad" inputMode="decimal" value={formatAmountText(rawAmountText(text))} onChangeText={setText}
              placeholder="0" testID="reward-amount" editable={!busy} />
            <Field label={`رسالة لها (اختيارية، ${note.length}/${REWARD_NOTE_MAX})`} value={note} onChangeText={(v) => setNote(v.slice(0, REWARD_NOTE_MAX))}
              multiline maxLength={REWARD_NOTE_MAX} testID="reward-message" editable={!busy} />
            {quote && (
              <View style={{ gap: 4 }} testID="reward-preview">
                <Line label="رصيدكِ المتاح الآن" value={mask(quote.available)} />
                <Line label="بعد المكافأة" value={mask(quote.after)} strong tone={quote.enough ? undefined : "danger"} />
                <Line label="آخر طلب لها" value={quote.last_order_at ? formatDate(quote.last_order_at) : "لم تنشئ طلباً بعد"} />
                {quote.recent.length > 0 && <Line label="آخر مكافأة منكِ" value={`${mask(quote.recent[0].amount)} · ${formatDate(quote.recent[0].at)}`} />}
              </View>
            )}
            {phase.k === "unsure"
              ? <>
                  <Banner tone="warning" message={phase.problem} />
                  <Button title="تحقّقي من وصولها" loading={busy} testID="reward-check"
                    onPress={() => { setBusy(true); void check(new Error("")).finally(() => setBusy(false)); }} />
                </>
              : <>
                  {(error || (amount > 0 && problem)) ? <Banner tone="danger" message={error || problem} /> : null}
                  {amount > 0 && !problem && shown.pending && <Txt kind="caption" tone="faint" testID="reward-preview-pending">جارٍ حساب رصيدكِ بعد المكافأة…</Txt>}
                  {!!wait && <Txt kind="caption" tone="faint" testID="reward-wait">{wait}</Txt>}
                  {elsewhere && (
                    <View style={{ gap: 4 }} testID="reward-file-changed">
                      <Banner tone="warning" message="تغيّر ملفها منذ فتحتِه، فالرصيد محسوب على ملف غير المعروض. حدّثي ملفها ثم راجعي المكافأة." />
                      <Button small variant="secondary" title="تحديث ملفها" testID="reward-file-refresh" onPress={onFileChanged} />
                    </View>
                  )}
                  <SlideToConfirm label="اسحبي لإرسال المكافأة" tappedLabel="انقري مرة أخرى للإرسال" busyLabel="جارٍ التحويل"
                    accessibilityLabel={`إرسال مكافأة ${amount > 0 ? money(amount) : ""} إلى ${name}`} disabled={!!problem || !quote || shown.pending || held} busy={busy}
                    onHaptic={haptics} onConfirm={send} testID="reward-slide" />
                </>}
            <Button variant="ghost" title="تراجع" disabled={busy} onPress={() => { setPhase({ k: "closed" }); setError(""); }} />
          </ListCard>
        )}
      {phase.k === "done" && (
        <Celebration visible testID="reward-done" eyebrow="مكافأة من مشرفتكِ" title={`وصلت المكافأة إلى ${phase.receipt.name}`}
          body={hidden ? "حُوّلت من رصيدكِ إلى رصيدها." : keepUnit(`${money(phase.receipt.amount)} — رصيدكِ ${money(phase.receipt.before)} ← ${money(phase.receipt.after)}`)}
          note={phase.receipt.message ?? undefined} label={`وصلت المكافأة إلى ${phase.receipt.name}`}
          art={<View style={{ alignItems: "center", justifyContent: "center", flex: 1 }}><SuccessCheck size={64} ink={palette.success} /></View>}
          primary={{ label: "تم", onPress: () => setPhase({ k: "closed" }) }} onClose={() => setPhase({ k: "closed" })} />
      )}
    </>
  );
}
