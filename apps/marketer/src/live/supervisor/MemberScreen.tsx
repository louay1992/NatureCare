// A marketer's file, full screen: contact, figures by period, the supervisor's share of her orders, her orders with
// their customers, and the supervisor's decisions on her (accept or refuse, stop or restart, promote as team deputy,
// move to another of her teams). Every action waits for the server's answer and says the outcome on the same screen.
import React, { useState } from "react";
import { Linking, ScrollView, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Crown, MoveLeft, Phone } from "lucide-react-native";
import { Segmented, SlideToConfirm, StatePanel } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Banner, Button, Chip, Field, Txt } from "../../design/kit";
import { useKitHaptics, useNotify } from "../../design/Feedback";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { supervisor, dayTime, DEPUTY_RATES, type DeputyPreview } from "./data";
import { useLoad } from "./useLoad";
import { RewardCard } from "./RewardCard";
import { VoucherCard } from "./VoucherCard";
import { ListCard, Line, Loading, Problem, ScreenHeader, StatusPill, message, money } from "./parts";

type Mode = { k: "view" } | { k: "refuse" } | { k: "stop" } | { k: "promote" } | { k: "move" } | { k: "removeDeputy" };

export function MemberScreen({ id, onBack, onChanged, hidden }: { id: string; onBack: () => void; onChanged: () => void; hidden: boolean }) {
  const palette = usePalette();
  const notify = useNotify();
  const haptics = useKitHaptics();
  const profile = useLoad(() => supervisor.profile(id), id);
  const [period, setPeriod] = useState<"7" | "30" | "90">("30");
  const [mode, setMode] = useState<Mode>({ k: "view" });
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [rate, setRate] = useState<number>(20);
  const [preview, setPreview] = useState<DeputyPreview>();
  const [target, setTarget] = useState<string>();
  const [key] = useState(() => randomUUID());

  const run = async (work: () => Promise<unknown>, success: string) => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      await work();
      notify(true); setDone(success); setMode({ k: "view" }); setReason(""); setPreview(undefined);
      profile.reload(); onChanged();
    } catch (problem) {
      notify(false); setError(message(problem));
    } finally { setBusy(false); }
  };
  const loadPreview = (value: number) => {
    setRate(value); setPreview(undefined); setError("");
    supervisor.deputyPreview(id, value).then(setPreview).catch((p) => setError(message(p)));
  };

  if (profile.error && !profile.data) return <View style={{ flex: 1 }}><ScreenHeader title="ملف المسوّقة" onBack={onBack} /><Problem message={profile.error} retry={profile.reload} /></View>;
  const m = profile.data;
  if (!m) return <View style={{ flex: 1 }}><ScreenHeader title="ملف المسوّقة" onBack={onBack} /><Loading label="جارٍ تحميل الملف" count={3} /></View>;
  const p = m.periods?.[period] ?? { count: 0, value: 0 };
  const deputy = m.deputy;
  return (
    <View style={{ flex: 1 }}>
      <ScreenHeader title={m.name} subtitle={`${m.team}${m.province ? " · " + m.province : ""}`} onBack={onBack} testID="member-title"
        trailing={<StatusPill status={m.status} member />} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.lg, gap: space.md, paddingBottom: space.xxl * 3 }}>
        {!!done && <Banner tone="success" message={done} />}
        {!!error && <Banner tone="danger" message={error} />}

        <ListCard>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between" }}>
            <Txt kind="body" numeric selectable>{m.phone}</Txt>
            <Button small variant="secondary" title="اتصال" icon={Phone} onPress={() => { void Linking.openURL("tel:" + m.phone); }} testID="member-call" />
          </View>
          {m.joined_at && <Txt kind="caption" tone="faint">{`انضمّت ${formatDate(m.joined_at)}`}</Txt>}
          {m.balance !== null && <Line label="رصيدها" value={hidden ? "••••" : money(m.balance)} />}
        </ListCard>

        <Segmented label="فترة الأرقام" value={period} onChange={setPeriod}
          options={[{ key: "7", label: "٧ أيام" }, { key: "30", label: "٣٠ يوماً" }, { key: "90", label: "٩٠ يوماً" }]} />
        <ListCard testID="member-figures">
          <Line label="طلباتها" value={String(p.count)} strong />
          <Line label="قيمة منتجاتها" value={money(p.value)} />
          <Line label="حصتي من طلباتها (كل الوقت)" value={hidden ? "••••" : money(m.my_share)} tone="success" />
        </ListCard>

        {deputy && (
          <ListCard testID="member-deputy">
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
              <Crown size={18} color={palette.goldInk} aria-hidden />
              <Txt kind="body" style={{ fontWeight: "700" }}>{deputy.state === "pending" ? "ترقية تنتظر السريان" : "نائبة الفريق"}</Txt>
            </View>
            <Txt kind="small">{deputy.state === "pending" ? `بنسبة ${deputy.rate}% تسري ${dayTime(deputy.effective_at)}` : `تأخذ ${deputy.rate}% من حصتكِ في الإشراف على طلبات الفريق الجديدة`}</Txt>
            {deputy.state === "pending"
              ? <Button variant="ghost" title="إلغاء الترقية قبل سريانها" loading={busy} testID="deputy-cancel"
                  onPress={() => run(() => supervisor.deputyCancel(deputy.id), "أُلغيت الترقية قبل سريانها.")} />
              : <Button variant="danger" title="إنهاء النيابة" testID="deputy-remove" onPress={() => setMode({ k: "removeDeputy" })} />}
          </ListCard>
        )}

        {/* Decisions: one at a time, each with what it changes in words before it is sent. */}
        {mode.k === "view" && (
          <View style={{ gap: space.sm }}>
            {m.status === "pending" && <>
              <Button title="قبول في الفريق" loading={busy} testID="member-approve" onPress={() => run(() => supervisor.decide(id, true, ""), `انضمّت ${m.name} إلى فريقكِ.`)} />
              <Button variant="ghost" title="رفض الطلب" testID="member-refuse" onPress={() => setMode({ k: "refuse" })} />
            </>}
            {m.status === "approved" && <>
              <RewardCard member={id} name={m.name} hidden={hidden} onRewarded={() => { profile.reload(); onChanged(); }} />
              <VoucherCard member={id} name={m.name} hidden={hidden} onSent={() => { profile.reload(); onChanged(); }} />
              {!deputy && <Button variant="secondary" title="ترقيتها نائبةً للفريق" icon={Crown} testID="member-promote" onPress={() => { setMode({ k: "promote" }); loadPreview(rate); }} />}
              {m.move_to.length > 0 && <Button variant="secondary" title="نقلها إلى فريق آخر" icon={MoveLeft} testID="member-move" onPress={() => setMode({ k: "move" })} />}
              <Button variant="ghost" title="إيقافها مؤقتاً" testID="member-stop" onPress={() => setMode({ k: "stop" })} />
            </>}
            {m.status === "suspended" && <Button title="إعادة تفعيلها" loading={busy} testID="member-restart"
              onPress={() => run(() => supervisor.setActive(id, true, ""), `عادت ${m.name} إلى العمل.`)} />}
          </View>
        )}
        {(mode.k === "refuse" || mode.k === "stop" || mode.k === "removeDeputy") && (
          <ListCard>
            <Txt kind="body" style={{ fontWeight: "700" }}>{mode.k === "refuse" ? "سبب الرفض" : mode.k === "stop" ? "سبب الإيقاف" : "إنهاء النيابة الآن"}</Txt>
            <Txt kind="small" tone="soft">{mode.k === "refuse" ? "يصلها السبب مع القرار." : mode.k === "stop" ? "لا تستطيع إنشاء طلبات حتى تعيدي تفعيلها. طلباتها المفتوحة تكمل طريقها."
              : "ينتهي المنصب فوراً. الطلبات التي أُنشئت قبل الآن تحتفظ بحصتها وتُدفع عند التسليم."}</Txt>
            <Field label="السبب" value={reason} onChangeText={setReason} testID="member-reason" multiline />
            <Button variant={mode.k === "refuse" ? "primary" : "danger"} loading={busy} testID="member-confirm"
              title={mode.k === "refuse" ? "تأكيد الرفض" : mode.k === "stop" ? "تأكيد الإيقاف" : "تأكيد إنهاء النيابة"}
              disabled={mode.k !== "removeDeputy" && reason.trim().length < 3}
              onPress={() => run(() => mode.k === "refuse" ? supervisor.decide(id, false, reason.trim()) : mode.k === "stop"
                ? supervisor.setActive(id, false, reason.trim()) : supervisor.deputyRemove(m.team_id, reason.trim()),
              mode.k === "refuse" ? "رُفض الطلب وأُبلغت بالسبب." : mode.k === "stop" ? `أُوقفت ${m.name}.` : "انتهت النيابة.")} />
            <Button variant="ghost" title="تراجع" onPress={() => { setMode({ k: "view" }); setError(""); }} />
          </ListCard>
        )}
        {mode.k === "promote" && (
          <ListCard testID="deputy-promote">
            <Txt kind="body" style={{ fontWeight: "700" }}>{`ترقية ${m.name} نائبةً للفريق`}</Txt>
            <Txt kind="small" tone="soft">تأخذ نسبة من حصتكِ أنتِ في الإشراف، على الطلبات التي تُنشأ بعد ٢٤ ساعة من الحفظ. لا تمسّ ربح المسوّقات ولا الإدارة.</Txt>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
              {DEPUTY_RATES.map((r) => <Chip key={r} title={`${r}%`} active={rate === r} radio onPress={() => loadPreview(r)} testID={`deputy-rate-${r}`} />)}
            </View>
            {preview ? (
              <View style={{ gap: 4 }} testID="deputy-preview">
                <Line label="من كل ١٠٠٠ من حصتكِ" value={money(preview.per_1000)} strong />
                <Line label="على أرقام آخر ٣٠ يوماً كانت ستأخذ" value={hidden ? "••••" : money(preview.last_30_days_share)} />
                <Line label="تسري" value={dayTime(preview.effective_at)} />
                <Txt kind="caption" tone="soft">{preview.message}</Txt>
              </View>
            ) : !error && <Txt kind="caption" tone="faint">جارٍ حساب المعاينة…</Txt>}
            <SlideToConfirm label="اسحبي لتأكيد الترقية" accessibilityLabel="تأكيد ترقية النائبة" busyLabel="جارٍ الحفظ…" doneLabel="حُفظت الترقية"
              disabled={!preview} busy={busy} onHaptic={haptics} testID="deputy-slide"
              onConfirm={() => run(() => supervisor.deputyPromote(key, id, rate), `حُفظت الترقية؛ تسري ${preview ? dayTime(preview.effective_at) : "بعد ٢٤ ساعة"}.`)} />
            <Button variant="ghost" title="تراجع" onPress={() => { setMode({ k: "view" }); setError(""); }} />
          </ListCard>
        )}
        {mode.k === "move" && (
          <ListCard testID="member-move-card">
            <Txt kind="body" style={{ fontWeight: "700" }}>{`نقل ${m.name} إلى فريق آخر من فرقكِ`}</Txt>
            <Txt kind="small" tone="soft">لا تنتقل وعليها طلب مفتوح. إن كانت نائبة الفريق ينتهي منصبها بالنقل.</Txt>
            <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
              {m.move_to.map((t) => <Chip key={t.id} title={t.name} radio active={target === t.id} onPress={() => setTarget(t.id)} testID={`move-${t.name}`} />)}
            </View>
            <Button title="نقلها الآن" loading={busy} disabled={!target} testID="member-move-confirm"
              onPress={() => target && run(async () => {
                const check = await supervisor.transferCheck(id, target);
                if (check && check.allowed === false) throw Error(String(check.reason ?? "لا يمكن النقل الآن"));
                await supervisor.transfer(key, id, target, "");
              }, `انتقلت ${m.name} إلى فريقها الجديد.`)} />
            <Button variant="ghost" title="تراجع" onPress={() => { setMode({ k: "view" }); setError(""); }} />
          </ListCard>
        )}

        <Txt kind="heading" accessibilityRole="header">طلباتها الأخيرة</Txt>
        {m.orders.length === 0 ? <StatePanel title="لا طلبات بعد" body="أول طلب لها يظهر هنا مع زبونه وحصتكِ منه." /> : m.orders.map((o) => (
          <ListCard key={o.id} testID={`member-order-${o.order_no}`}>
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center" }}>
              <Txt kind="body" style={{ fontWeight: "700" }} numeric>{`#${o.order_no}`}</Txt>
              <StatusPill status={o.status} />
            </View>
            <Txt kind="small" tone="soft">{`${o.customer} · ${o.customer_phone}`}</Txt>
            <Line label="قيمة المنتجات" value={money(o.items_total)} />
            <Line label="حصتي" value={hidden ? "••••" : money(o.my_share)} tone="success" />
          </ListCard>
        ))}
      </ScrollView>
    </View>
  );
}
