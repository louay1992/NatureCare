// «قسيمة» from the marketer's file (owner's brief, section 7.2): a fixed amount reserved from her available balance, a
// validity in days, an optional code and a message. One operation id per voucher, made before the first send and kept
// through retries, so a lost answer is settled by reading the receipt back, never by reserving twice. Her balance
// before and after shows before the slide; the celebration plays only on the server's receipt. The voucher goes on the
// file on screen (NC355-94): its quote is asked for that file, the slide waits while the file is read again or when the
// quote names another one, and the server refuses it on an older file with no hold or notice. An unsent draft belongs to
// the file it was opened on and closes once another is on screen (moneyDraft.ts); the quote is asked again after the
// reward card moves her balance (NC355-95).
import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { TicketPercent } from "lucide-react-native";
import { Celebration, SlideToConfirm } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { formatDate } from "../../design/format";
import { SuccessCheck } from "../../design/SuccessCheck";
import { formatAmountText, rawAmountText } from "../screens/wallet/amountInput";
import { supervisor, type RewardQuote, type VoucherReceipt } from "./data";
import { VOUCHER_DAYS, VOUCHER_NOTE_MAX, voucherCode, voucherDaysLabel, voucherProblem, voucherReceiptLine } from "./voucher";
import { ListCard, Line, message, money } from "./parts";
import { fileChanged, quoteOnFile } from "./memberDraft";
import { draftDropped, droppedNotice, fileKey, pendingMoney, pendingSlot, quoteBasis, receiptMatches, sendOpen, slideHeld, unsureNotice, awayNotice, earlierNotice, notMadeNotice, type FileSeen, type MoneySent } from "./moneyDraft";

type Phase = { k: "closed" } | { k: "open" } | { k: "unsure"; problem: string } | { k: "done"; receipt: VoucherReceipt; other: boolean };

export function VoucherCard({ member, name, hidden, onSent, seen, wait, onFileChanged, funds, onSending, onForm, otherOpen }: {
  member: string; name: string; hidden: boolean; onSent: () => void;
  /** Her file as on screen; a refusal for a changed file reloads it. */
  seen: FileSeen; onFileChanged: () => void;
  /** Why the card waits (her file read again, or the reward's send still open), empty when it can send (moneyWait). */
  wait: string;
  /** Sends this screen has closed: each one asks the balance preview again (NC355-95). */
  funds: number;
  /** This card's send opened (in flight, or its answer lost) or closed: the reward waits meanwhile. */
  onSending: (open: boolean) => void;
  onForm?: (open: boolean) => void;
  otherOpen?: boolean;
}) {
  const palette = usePalette();
  const notify = useNotify();
  const haptics = useKitHaptics();
  // A voucher whose answer is not confirmed comes back with its id and draft, on its receipt check (NC355-99).
  const slot = pendingSlot("voucher", member);
  // Bound to the session it mounts in: after it closes, nothing this card does is sent or kept (NC355-100).
  const [store] = useState(() => pendingMoney.current());
  const [kept] = useState(() => pendingMoney.get(slot));
  // How its last send ended while no card was on screen (the transfer form open, her file closed, or the app closed), shown
  // once now: its receipt (NC355-105), or the server's refusal on the form, with its id and draft (NC355-107).
  const [unseen] = useState(() => (kept?.unsure ? undefined : pendingMoney.unseen(slot)));
  const [phase, setPhase] = useState<Phase>(() => (kept?.unsure ? { k: "unsure", problem: unsureNotice("voucher") }
    : !unseen ? { k: "closed" } : "refused" in unseen ? { k: "open" } : { k: "done", receipt: unseen.receipt as VoucherReceipt, other: unseen.other }));
  useEffect(() => {
    if (!unseen) return;
    pendingMoney.ack(slot, unseen.key);
    if ("refused" in unseen && fileChanged(unseen.refused)) onFileChanged();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, for what it found when it mounted.
  }, [slot, unseen]);
  const [key, setKey] = useState(() => kept?.key ?? randomUUID());
  const [text, setText] = useState(() => String(kept?.draft.text ?? ""));
  const [days, setDays] = useState<number>(() => Number(kept?.draft.days ?? VOUCHER_DAYS[0]));
  const [code, setCode] = useState(() => String(kept?.draft.code ?? ""));
  const [note, setNote] = useState(() => String(kept?.draft.note ?? ""));
  // The quote with the file, balance and value it was asked on: one asked on an older file, before a reward or voucher sent
  // from this screen, or for another value, no longer counts.
  const [quoted, setQuote] = useState<{ basis: string; asked: number; quote?: RewardQuote; error?: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => (unseen && "refused" in unseen ? unseen.refused : ""));
  // The file a send was refused on because it changed: the slide waits until her file is read again.
  const [refusedOn, setRefusedOn] = useState<string | undefined>(() => (unseen && "refused" in unseen && fileChanged(unseen.refused) ? kept?.openedOn : undefined));
  // The file the form was opened on (NC355-94).
  const [openedOn, setOpenedOn] = useState<string | undefined>(() => kept?.openedOn);
  const amount = Number(rawAmountText(text) || 0);
  const file = fileKey(member, seen);
  // Another file on screen than the one she opened the form on: the unsent draft is closed and never sent, and the form
  // opens again empty on the new file. Its operation id stays: unused, or kept for the receipt of a lost answer.
  const dropped = draftDropped(phase.k, busy, openedOn, file);
  const open = (phase.k === "open" || phase.k === "unsure") && !dropped;
  const ready = !wait;
  // Its send in flight or unresolved holds the reward; once it closes both previews are asked again (NC355-95).
  // Closing the form on an unconfirmed send does not end it: the other card keeps waiting (NC355-99).
  useEffect(() => { onForm?.(open); }, [open, onForm]);
  useEffect(() => () => onForm?.(false), [onForm]);
  const sending = sendOpen(phase.k, busy) || !!pendingMoney.get(slot)?.unsure;
  // A request sent from an earlier mount and still on its way: this card shows it on its way and asks nothing until it
  // answers, and its receipt is shown here (NC355-103).
  const flight = useSyncExternalStore(pendingMoney.subscribe, () => pendingMoney.flying(slot));
  const landing = useSyncExternalStore(pendingMoney.subscribe, () => pendingMoney.unseen(slot));
  const away = !busy && flight?.key === key;
  useEffect(() => { onSending(sending || away); }, [sending, away, onSending]);
  useEffect(() => () => onSending(false), [onSending]);
  const basis = quoteBasis(file, funds);
  const asked = amount > 0 ? amount : 0;
  const current = quoted?.basis === basis && quoted.asked === asked ? quoted : undefined;
  const quote = current?.quote;
  // A failed quote counts only for what it was asked on: the next answer replaces it (NC355-04).
  const quoteError = current?.error ?? "";
  const elsewhere = !!quote && !quoteOnFile(quote, seen);
  const held = slideHeld({ ready, elsewhere, refusedOn, openedOn, file });
  // Opening on another file than the last draft's starts from nothing: value, validity, code, message and quote again.
  // A voucher still unconfirmed opens on its receipt check, never on a fresh send (NC355-99).
  const openForm = () => {
    if (pendingMoney.get(slot)?.unsure) { setPhase({ k: "unsure", problem: unsureNotice("voucher") }); setError(""); return; }
    if (openedOn !== file) { setText(""); setCode(""); setNote(""); setDays(VOUCHER_DAYS[0]); setQuote(undefined); setRefusedOn(undefined); }
    setOpenedOn(file); setPhase({ k: "open" }); setError("");
  };

  // Her balance before and after follows the amount after a short pause; a stale answer never replaces a newer one.
  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(() => {
      supervisor.rewardQuote(member, asked).then((q) => { if (live) setQuote({ basis, asked, quote: q }); },
        (p) => { if (live) setQuote({ basis, asked, error: message(p) }); });
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [open, member, basis, asked]);

  // Its receipt on screen. One of another payload than the send it answers is the earlier send under this id: the new
  // amount was not sent, it stays typed for a separate send under a fresh id (NC355-103).
  const show = (receipt: VoucherReceipt, other: boolean) => {
    notify(true);
    setPhase({ k: "done", receipt, other });
    setKey(randomUUID()); setQuote(undefined);
    if (!other) { setText(""); setCode(""); setNote(""); setDays(VOUCHER_DAYS[0]); }
    onSent();
  };
  // A card that left the screen still ends its operation and refreshes her file; the card on screen shows the receipt.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const finish = (receipt: VoucherReceipt, sent: MoneySent | undefined) => {
    if (!pendingMoney.live(store)) return;
    const other = !receiptMatches(receipt, sent);
    void pendingMoney.settle(store, slot, key, { receipt, other });
    if (mounted.current) { pendingMoney.ack(slot, key); show(receipt, other); } else onSent();
  };
  // A refusal, or her own check finding nothing made: the form stays open on its id and draft, for a send she decides.
  const refuse = (said: string) => {
    notify(false); setPhase({ k: "open" }); setError(said);
    if (fileChanged(said)) { setRefusedOn(file); onFileChanged(); }
  };
  // How a request this card did not send itself ended, kept by the store when it answered; what it found when it mounted
  // is shown already.
  useEffect(() => {
    if (busy || !landing || landing === unseen || landing.key !== key) return;
    pendingMoney.ack(slot, landing.key);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the answer of a request kept by the store, outside React.
    if ("refused" in landing) refuse(landing.refused); else show(landing.receipt as VoucherReceipt, landing.other);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs on a new outcome for this id, not on each render.
  }, [landing, key, busy]);
  // A lost answer: the receipt says whether the voucher was made. Only a refusal from the server is final.
  // Asked by her (no problem given) or after a send failed.
  const check = async (problem?: unknown) => {
    // The operation this lookup is about, as it stands when asked: a later change to it wins over a late answer (NC355-102).
    const asked = pendingMoney.get(slot);
    try {
      const receipt = await supervisor.voucherReceipt(key);
      // Its session closed meanwhile: the next one finds this id on its own check.
      if (!pendingMoney.live(store)) return;
      if (receipt) return finish(receipt, asked?.sent);
      // Nothing made with this id: the next send keeps it, so a late arrival of this one still replays. Why is kept with it
      // for the card on screen, or the next one on this slot if this card left meanwhile (NC355-107).
      const said = problem === undefined ? notMadeNotice("voucher") : message(problem);
      await pendingMoney.notMade(store, slot, asked, { key, draft: { text, days, code, note }, openedOn: openedOn ?? file, unsure: false }, said).catch(() => {});
      if (!mounted.current) return;
      pendingMoney.ack(slot, key);
      refuse(said);
    } catch {
      notify(false); setPhase({ k: "unsure", problem: unsureNotice("voucher") });
    }
  };
  const send = async () => {
    if (busy || !quote || held || voucherProblem(amount, days, code, note, quote)) return;
    // Kept on the phone before it leaves: if the card or the app goes before the answer is known, it comes back on this id.
    // If the phone cannot keep it, nothing is sent (NC355-99).
    setBusy(true); setError("");
    const sent: MoneySent = { amount, note, days, code, team: seen.team };
    try { await pendingMoney.hold(store, slot, { key, draft: { text, days, code, note }, sent, openedOn: file, unsure: true }); }
    catch { setBusy(false); setError("تعذّر حفظ القسيمة على هذا الهاتف قبل إرسالها، فلم يُرسل شيء. حاولي مرة أخرى."); return; }
    const request = supervisor.voucherSend(key, member, amount, days, code, note, seen);
    pendingMoney.fly(store, slot, key, request);
    try { finish(await request, sent); }
    catch (problem) { await check(problem); }
    finally { setBusy(false); }
  };

  const problem = voucherProblem(amount, days, code, note, quote);
  const mask = (value: number) => (hidden ? "••••" : money(value));
  return (
    <>
      {!open
        ? <>
            {dropped && <View testID="voucher-dropped"><Banner tone="warning" message={droppedNotice("voucher")} /></View>}
            {!otherOpen && <ListCard>
              <Button variant="secondary" title="قسيمة شراء" icon={TicketPercent} testID="member-voucher" disabled={!ready} onPress={openForm} />
              <Txt kind="small" tone="soft">يُحجز المبلغ لطلباتها، ويعود إليكِ ما لم تستخدمه عند انتهاء القسيمة.</Txt>
            </ListCard>}
          </>
        : (
          <ListCard testID="voucher-card">
            <Txt kind="body" style={{ fontWeight: "700" }}>قسيمة شراء إلى {name}</Txt>
            <Txt kind="small" tone="soft">
              تُحجز قيمتها من رصيدكِ المتاح الآن، وتستعملها لطلبها من رصيدها أو لطلب زبونتها، دون عروض المنتجات. يعود غير المستعمل إليكِ عند انتهائها.
            </Txt>
            <Field label="قيمة القسيمة" ltr keyboardType="decimal-pad" inputMode="decimal" value={formatAmountText(rawAmountText(text))} onChangeText={setText}
              placeholder="0" testID="voucher-amount" editable={!busy && !away} />
            <View style={{ gap: 6 }}>
              <Txt kind="small" tone="soft">الصلاحية</Txt>
              <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
                {VOUCHER_DAYS.map((d) => (
                  <Chip key={d} title={voucherDaysLabel(d)} active={days === d} radio grow disabled={busy || away} testID={`voucher-days-${d}`}
                    onPress={() => { if (!busy && !away) setDays(d); }} />
                ))}
              </View>
            </View>
            <Field label="كود القسيمة (اختياري)" ltr value={code} onChangeText={(v) => setCode(voucherCode(v).slice(0, 12))} autoCapitalize="characters"
              autoCorrect={false} maxLength={12} testID="voucher-code" editable={!busy && !away} hint="من 4 إلى 12 حرفاً لاتينياً أو رقماً، يظهر لها على القسيمة." />
            <Field label={`رسالة لها (اختيارية، ${note.length}/${VOUCHER_NOTE_MAX})`} value={note} onChangeText={(v) => setNote(v.slice(0, VOUCHER_NOTE_MAX))}
              multiline maxLength={VOUCHER_NOTE_MAX} testID="voucher-message" editable={!busy && !away} />
            {quote && (
              <View style={{ gap: 4 }} testID="voucher-preview">
                <Line label="رصيدكِ المتاح الآن" value={mask(quote.available)} />
                <Line label="بعد حجز القسيمة" value={mask(quote.after)} strong tone={quote.enough ? undefined : "danger"} />
                <Line label="آخر طلب لها" value={quote.last_order_at ? formatDate(quote.last_order_at) : "لم تنشئ طلباً بعد"} />
              </View>
            )}
            {away
              ? <View testID="voucher-away"><Banner tone="info" message={awayNotice("voucher")} /></View>
              : phase.k === "unsure"
              ? <>
                  <Banner tone="warning" message={phase.problem} />
                  <Button title="تحقّقي من وصولها" loading={busy} testID="voucher-check"
                    onPress={() => { setBusy(true); void check().finally(() => setBusy(false)); }} />
                </>
              : <>
                  {(error || (amount > 0 && (problem || quoteError))) ? <Banner tone="danger" message={error || problem || quoteError} /> : null}
                  {!quote && !quoteError && !error && !problem && <Txt kind="caption" tone="faint" testID="voucher-preview-pending">جارٍ حساب رصيدكِ بعد الحجز…</Txt>}
                  {!!wait && <Txt kind="caption" tone="faint" testID="voucher-wait">{wait}</Txt>}
                  {elsewhere && (
                    <View style={{ gap: 4 }} testID="voucher-file-changed">
                      <Banner tone="warning" message="تغيّر ملفها منذ فتحتِه، فالرصيد محسوب على ملف غير المعروض. حدّثي ملفها ثم راجعي القسيمة." />
                      <Button small variant="secondary" title="تحديث ملفها" testID="voucher-file-refresh" onPress={onFileChanged} />
                    </View>
                  )}
                  <SlideToConfirm label="اسحبي لإرسال القسيمة" tappedLabel="انقري مرة أخرى للإرسال" busyLabel="جارٍ الحجز"
                    accessibilityLabel={`إرسال قسيمة ${amount > 0 ? money(amount) : ""} إلى ${name}`} disabled={!!problem || !quote || held} busy={busy}
                    onHaptic={haptics} onConfirm={send} testID="voucher-slide" />
                </>}
            <Button variant="ghost" title="تراجع" disabled={busy} onPress={() => { setPhase({ k: "closed" }); setError(""); }} />
          </ListCard>
        )}
      {phase.k === "done" && (
        <Celebration visible testID={phase.other ? "voucher-done-earlier" : "voucher-done"} eyebrow="قسيمة من مشرفتكِ"
          title={phase.other ? `قسيمة سابقة وصلت إلى ${phase.receipt.name}` : `وصلت القسيمة إلى ${phase.receipt.name}`}
          body={hidden ? "حُجزت قيمتها من رصيدكِ." : voucherReceiptLine(phase.receipt)}
          note={phase.other ? earlierNotice("voucher") : phase.receipt.message ?? undefined} label={`وصلت القسيمة إلى ${phase.receipt.name}`}
          art={<View style={{ alignItems: "center", justifyContent: "center", flex: 1 }}><SuccessCheck size={64} ink={palette.success} /></View>}
          primary={{ label: "تم", onPress: () => setPhase({ k: "closed" }) }} onClose={() => setPhase({ k: "closed" })} />
      )}
    </>
  );
}
