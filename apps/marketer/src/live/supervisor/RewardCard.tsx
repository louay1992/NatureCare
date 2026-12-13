// «مكافأة نقدية» from the marketer's file (owner's brief, section 7.1). One operation id per reward, made before the
// first send and kept through retries, so a lost answer is settled by reading the receipt back, never by sending twice.
// Her available balance before and after shows before the slide; the celebration plays only on the server's receipt.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Gift } from "lucide-react-native";
import { Celebration, SlideToConfirm } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { formatDate } from "../../design/format";
import { SuccessCheck } from "../../design/SuccessCheck";
import { formatAmountText, rawAmountText } from "../screens/wallet/amountInput";
import { supervisor, type RewardQuote, type RewardReceipt } from "./data";
import { REWARD_NOTE_MAX, rewardProblem } from "./reward";
import { ListCard, Line, message, money } from "./parts";

type Phase = { k: "closed" } | { k: "open" } | { k: "unsure"; problem: string } | { k: "done"; receipt: RewardReceipt };

export function RewardCard({ member, name, hidden, onRewarded }: { member: string; name: string; hidden: boolean; onRewarded: () => void }) {
  const palette = usePalette();
  const notify = useNotify();
  const haptics = useKitHaptics();
  const [phase, setPhase] = useState<Phase>({ k: "closed" });
  const [key, setKey] = useState(() => randomUUID());
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [quote, setQuote] = useState<RewardQuote>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const amount = Number(rawAmountText(text) || 0);
  const open = phase.k === "open" || phase.k === "unsure";

  // The preview follows the amount after a short pause; a stale answer never replaces a newer one.
  useEffect(() => {
    if (!open) return;
    let live = true;
    const timer = setTimeout(() => {
      supervisor.rewardQuote(member, amount > 0 ? amount : 0).then((q) => { if (live) setQuote(q); }, (p) => { if (live) setError(message(p)); });
    }, 350);
    return () => { live = false; clearTimeout(timer); };
  }, [open, member, amount]);

  const finish = (receipt: RewardReceipt) => {
    notify(true);
    setPhase({ k: "done", receipt });
    setKey(randomUUID()); setText(""); setNote(""); setQuote(undefined);
    onRewarded();
  };
  // A lost answer: the receipt says whether the reward was made. Only a refusal from the server is final.
  const check = async (problem: unknown) => {
    try {
      const receipt = await supervisor.rewardReceipt(key);
      if (receipt) return finish(receipt);
      notify(false); setPhase({ k: "open" }); setError(message(problem));
    } catch {
      notify(false); setPhase({ k: "unsure", problem: "لم نتأكد من وصول المكافأة. تحقّقي قبل أي إرسال جديد؛ لن تُصرف مرتين." });
    }
  };
  const send = async () => {
    if (busy || rewardProblem(amount, note, quote)) return;
    setBusy(true); setError("");
    try { finish(await supervisor.reward(key, member, amount, note)); }
    catch (problem) { await check(problem); }
    finally { setBusy(false); }
  };

  const problem = rewardProblem(amount, note, quote);
  const mask = (value: number) => (hidden ? "••••" : money(value));
  return (
    <>
      {phase.k === "closed" || phase.k === "done"
        ? <Button variant="secondary" title="مكافأة نقدية" icon={Gift} testID="member-reward" onPress={() => { setPhase({ k: "open" }); setError(""); }} />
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
                  <SlideToConfirm label="اسحبي لإرسال المكافأة" tappedLabel="انقري مرة أخرى للإرسال" busyLabel="جارٍ التحويل"
                    accessibilityLabel={`إرسال مكافأة ${amount > 0 ? money(amount) : ""} إلى ${name}`} disabled={!!problem || !quote} busy={busy}
                    onHaptic={haptics} onConfirm={send} testID="reward-slide" />
                </>}
            <Button variant="ghost" title="تراجع" disabled={busy} onPress={() => { setPhase({ k: "closed" }); setError(""); }} />
          </ListCard>
        )}
      {phase.k === "done" && (
        <Celebration visible testID="reward-done" eyebrow="مكافأة من مشرفتكِ" title={`وصلت المكافأة إلى ${phase.receipt.name}`}
          body={hidden ? "حُوّلت من رصيدكِ إلى رصيدها." : `${money(phase.receipt.amount)} — رصيدكِ ${money(phase.receipt.before)} ← ${money(phase.receipt.after)}`}
          note={phase.receipt.message ?? undefined} label={`وصلت المكافأة إلى ${phase.receipt.name}`}
          art={<View style={{ alignItems: "center", justifyContent: "center", flex: 1 }}><SuccessCheck size={64} ink={palette.success} /></View>}
          primary={{ label: "تم", onPress: () => setPhase({ k: "closed" }) }} onClose={() => setPhase({ k: "closed" })} />
      )}
    </>
  );
}
