// Cash withdrawal requests assigned to the captain: the full amount, what he pays, his fee, and whether his custody
// covers the full amount. Delivery is a deliberate hold; the receipt shows custody before and after.
import { Pull, type Refresh } from "./motion";
import React, { useState } from "react";
import { Linking, Pressable, ScrollView, TextInput, View } from "react-native";
import { Button, Card, Empty, Icon, StatusBadge, Text, useTheme } from "./primitives";
import { HoldToConfirm } from "./DeliveryConfirm";
import { date, money } from "../domain/model";
import { withdrawalCheck, withdrawalStages } from "../domain/operations";
import type { Preferences } from "../domain/preferences";
import type { Withdrawal, WithdrawalBook, WithdrawalReceipt } from "../domain/types";

type Stage = keyof typeof withdrawalStages;

export function WithdrawalsScreen({
  book,
  currency,
  prefs,
  readonly,
  busy,
  refresh,
  onStage,
  onReturn,
  onDeliver,
  hideBalance,
}: {
  book: WithdrawalBook | undefined;
  currency: string;
  prefs: Preferences;
  readonly: boolean;
  busy: boolean;
  refresh?: Refresh;
  onStage: (w: Withdrawal, stage: Stage, note: string) => Promise<void>;
  onReturn: (w: Withdrawal, reason: string) => Promise<void>;
  onDeliver: (w: Withdrawal) => Promise<WithdrawalReceipt | void>;
  hideBalance: boolean;
}) {
  const { colors, s } = useTheme();
  const [showDone, setShowDone] = useState(false),
    [receipt, setReceipt] = useState<WithdrawalReceipt | null>(null);
  // The delivered request leaves the open list after the refresh; its receipt stays on screen until dismissed.
  const deliver = async (w: Withdrawal) => {
    const r = await onDeliver(w);
    if (r) setReceipt(r);
  };
  if (!book)
    return (
      <Pull refresh={refresh}><ScrollView contentContainerStyle={s.content}>
        <Text accessibilityRole="header" style={s.pageTitle}>طلبات القبض</Text>
        <Empty title="طلبات القبض غير متاحة بعد" detail="تظهر هنا عندما تفعّلها الإدارة على الخادم." />
      </ScrollView></Pull>
    );
  return (
    <Pull refresh={refresh}><ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={s.pageTitle}>طلبات القبض</Text>
      <Card style={{ gap: 6 }}>
        <Text style={s.muted}>عهدتك الآن (المتبقي عليك للإدارة)</Text>
        <Text style={{ fontSize: 24, lineHeight: 32, fontWeight: "700", fontVariant: ["tabular-nums"] }} testID="custody">
          {hideBalance ? "••••" : money(book.custody, currency)}
        </Text>
        <Text style={s.muted}>
          تسليم طلب قبض يحتاج عهدة تغطي المبلغ الكامل، وينقصها بالمبلغ الكامل: ما تدفعه للمسوّقة وأجرتك.
        </Text>
        {Number(book.fees_total) > 0 && <Text style={s.muted}>أجورك من القبض حتى الآن: {money(book.fees_total, currency)}</Text>}
      </Card>
      {receipt && (
        <View style={{ gap: 8 }}>
          <WithdrawalTicket r={receipt} currency={currency} />
          <Button label="تم" outline onPress={() => setReceipt(null)} />
        </View>
      )}
      {!book.open.length ? (
        <Empty title="لا طلبات قبض معك الآن" detail="عندما تطلب مسوّقة من منطقتك مبلغًا يصلك هنا مع إشعار." />
      ) : (
        book.open.map((w) => (
          <WithdrawalCard
            key={w.id}
            w={w}
            custody={book.custody}
            currency={currency}
            prefs={prefs}
            readonly={readonly}
            busy={busy}
            onStage={onStage}
            onReturn={onReturn}
            onDeliver={deliver}
          />
        ))
      )}
      {!!book.done.length && (
        <Button
          label={showDone ? "إخفاء ما سلّمته" : `ما سلّمته مؤخرًا (${book.done.length})`}
          outline
          icon="receipt"
          onPress={() => setShowDone(!showDone)}
        />
      )}
      {showDone &&
        book.done.map((d) => (
          <Card key={d.id} style={{ gap: 4 }}>
            <View style={s.row}>
              <Text style={{ fontWeight: "700", flex: 1 }}>#{d.request_no} · {d.name}</Text>
              <Text style={{ color: colors.green, fontWeight: "700" }}>{money(d.net, currency)}</Text>
            </View>
            <Text style={s.muted}>
              {date(d.delivered_at)} · أجرتك {money(d.fee, currency)}
            </Text>
          </Card>
        ))}
    </ScrollView></Pull>
  );
}

function WithdrawalCard({
  w,
  custody,
  currency,
  prefs,
  readonly,
  busy,
  onStage,
  onReturn,
  onDeliver,
}: {
  w: Withdrawal;
  custody: number;
  currency: string;
  prefs: Preferences;
  readonly: boolean;
  busy: boolean;
  onStage: (w: Withdrawal, stage: Stage, note: string) => Promise<void>;
  onReturn: (w: Withdrawal, reason: string) => Promise<void>;
  onDeliver: (w: Withdrawal) => Promise<void>;
}) {
  const { colors, s } = useTheme();
  const [mode, setMode] = useState<"none" | "stage" | "return" | "deliver">("none"),
    [note, setNote] = useState(""),
    [pending, setPending] = useState(false);
  const check = withdrawalCheck(w, custody);
  const act = (work: () => Promise<unknown>) => {
    setPending(true);
    void work()
      .then(() => {
        setMode("none");
        setNote("");
      })
      .catch(() => {})
      .finally(() => setPending(false));
  };
  return (
    <Card style={{ gap: 10 }} testID={"withdrawal-" + w.request_no}>
      <View style={s.row}>
        <Icon name="cash" size={22} />
        <Text style={{ fontWeight: "700", flex: 1 }}>طلب قبض #{w.request_no}</Text>
        <StatusBadge
          label={w.stage ? withdrawalStages[w.stage] : "جديد"}
          color={w.stage === "no_answer" || w.stage === "closed" ? colors.accent : colors.primary}
          icon={w.stage === "in_progress" ? "truck" : w.stage ? "phoneoff" : "inbox"}
        />
      </View>
      <Text style={{ fontWeight: "700", fontSize: 18 }}>{w.name}</Text>
      {!!w.area && <Text style={s.muted}>{w.area}</Text>}
      <View style={[s.row, { alignItems: "flex-start" }]}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.muted}>المبلغ الكامل</Text>
          <Text style={{ fontWeight: "700", fontVariant: ["tabular-nums"] }}>{money(w.amount, currency)}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.muted}>المستحق للدفع</Text>
          <Text style={{ fontWeight: "700", fontSize: 20, color: colors.green, fontVariant: ["tabular-nums"] }}>
            {money(w.net, currency)}
          </Text>
        </View>
      </View>
      <Text style={s.muted}>أجرتك {money(w.fee, currency)} · طُلب {date(w.requested_at)}</Text>
      {!!w.stage_note && <Text>«{w.stage_note}»</Text>}
      {!check.allowed && (
        <View style={[s.notice, { borderColor: colors.red }]} accessibilityRole="alert">
          <Text style={{ fontWeight: "700", color: colors.red }}>لا يمكن التسليم الآن</Text>
          <Text>
            عهدتك {money(custody, currency)} أقل من المبلغ الكامل {money(w.amount, currency)}. ينقصك {money(check.missing, currency)}.
            سلّم الطلب بعد تحصيل المزيد أو أرجعه للإدارة.
          </Text>
        </View>
      )}
      {!!w.phone && (
        <View style={s.row}>
          <Button style={{ flex: 1 }} label="اتصال" icon="phone" outline onPress={() => void Linking.openURL("tel:" + w.phone).catch(() => {})} />
          <Button
            style={{ flex: 1 }}
            label="واتساب"
            icon="wa"
            outline
            onPress={() => void Linking.openURL("https://wa.me/" + String(w.phone).replace(/\D/g, "").replace(/^0/, "963")).catch(() => {})}
          />
        </View>
      )}
      {mode === "stage" ? (
        <View style={{ gap: 8 }}>
          <View style={[s.row, { flexWrap: "wrap" }]}>
            {(Object.keys(withdrawalStages) as Stage[]).map((k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={withdrawalStages[k]}
                disabled={pending || (k === "other" && !note.trim())}
                onPress={() => act(() => onStage(w, k, note))}
                style={[s.chip, { minHeight: 44, opacity: k === "other" && !note.trim() ? 0.5 : 1 }]}
              >
                <Text style={{ fontWeight: "700" }}>{withdrawalStages[k]}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput value={note} onChangeText={setNote} maxLength={300} placeholder="ملاحظة (مطلوبة لـ«ملاحظة»)" placeholderTextColor={colors.muted} style={s.input} accessibilityLabel="ملاحظة الحالة" />
          <Button label="رجوع" outline onPress={() => setMode("none")} />
        </View>
      ) : mode === "return" ? (
        <View style={{ gap: 8 }}>
          <TextInput value={note} onChangeText={setNote} maxLength={300} placeholder="سبب الإرجاع للإدارة" placeholderTextColor={colors.muted} style={s.input} accessibilityLabel="سبب الإرجاع" />
          <Button label="إرجاع للإدارة" icon="undo" disabled={pending || !note.trim()} onPress={() => act(() => onReturn(w, note))} />
          <Button label="رجوع" outline onPress={() => setMode("none")} />
        </View>
      ) : mode === "deliver" ? (
        <View style={{ gap: 8 }}>
          <Text style={s.muted}>ادفع {money(w.net, currency)} للمسوّقة ثم أكّد. تنقص عهدتك {money(w.amount, currency)}.</Text>
          <HoldToConfirm
            prefs={prefs}
            pending={pending}
            disabled={!check.allowed || readonly}
            action="تأكيد تسليم المبلغ"
            pendingLabel="جارٍ تسجيل التسليم…"
            testID={"withdrawal-hold-" + w.request_no}
            onConfirm={() => {
              setPending(true);
              void onDeliver(w)
                .catch(() => {})
                .finally(() => setPending(false));
            }}
          />
          <Button label="إلغاء" outline disabled={pending} onPress={() => setMode("none")} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Button
            label="تم التسليم"
            icon="checkc"
            disabled={readonly || busy || !check.allowed}
            testID={"withdrawal-deliver-" + w.request_no}
            onPress={() => setMode("deliver")}
          />
          <View style={s.row}>
            {/* Two outlined buttons share a 360 row: text only, so «إرجاع للإدارة» reads in full (roadmap ع5). */}
            <Button style={{ flex: 1 }} label="الحالة" outline disabled={readonly || busy} onPress={() => setMode("stage")} />
            <Button style={{ flex: 1 }} label="إرجاع للإدارة" outline disabled={readonly || busy} onPress={() => setMode("return")} />
          </View>
        </View>
      )}
    </Card>
  );
}

/** Ticket-shaped receipt (Dqnamo Ticket + Stamp): number, amounts, custody before and after. */
export function WithdrawalTicket({ r, currency }: { r: WithdrawalReceipt; currency: string }) {
  const { colors, s } = useTheme();
  const row = (label: string, value: string, strong = false) => (
    <View style={s.row}>
      <Text style={[s.muted, { flex: 1 }]}>{label}</Text>
      <Text style={{ fontWeight: strong ? "700" : "400", fontVariant: ["tabular-nums"] }}>{value}</Text>
    </View>
  );
  return (
    <View testID="withdrawal-receipt" style={[s.card, { gap: 8, borderStyle: "dashed", borderWidth: 1, borderColor: colors.border }]}>
      <View style={s.row}>
        <Icon name="checkc" size={26} color={colors.green} />
        <Text style={{ fontWeight: "700", flex: 1 }}>سُلّم طلب القبض #{r.request_no}</Text>
        <View style={{ borderWidth: 2, borderColor: colors.green, borderRadius: 8, paddingHorizontal: 8, transform: [{ rotate: "-6deg" }] }}>
          <Text style={{ color: colors.green, fontWeight: "700", fontSize: 12 }}>تم التسليم</Text>
        </View>
      </View>
      {row("المسوّقة", r.name)}
      {row("المدفوع لها", money(r.net, currency), true)}
      {row("أجرتك", money(r.fee, currency))}
      <View style={s.hr} />
      {row("عهدتك قبل", money(r.custody_before, currency))}
      {row("عهدتك بعد", money(r.custody_after, currency), true)}
      <Text style={s.muted}>{date(r.delivered_at)}</Text>
    </View>
  );
}
