import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Calculator, CloudOff, Gift, TicketPercent, Trophy } from "lucide-react-native";
import { Celebration, StatePanel } from "@naturecare/ui";
import { Banner, Button, Card, Field, Txt } from "../../design/kit";
import { formatMoney } from "../../design/format";
import { useNotify } from "../../design/Feedback";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { useSound } from "../../sound/SoundProvider";
import { useCoversScene } from "../plus/ambience/screen";
import type { Goal, GoalVoucher, Programme } from "../programme";
import { goalClaimAction, maskMoney } from "../storefront/club";
import { Sheet } from "../storefront/controls";
import { goalVoucher, usableStatus, voucherBasis, voucherCreditForBase, voucherStatus } from "../storefront/vouchers";
import { vault } from "../vault";
import { damascusMoment } from "./challenge";
import { GoalDeck } from "./GoalDeck";
import { GoalGalleryWaiting } from "./GoalGalleryWaiting";
import type { GoalBrowse } from "./GoalsHome";
import { companyPreview } from "./goalViews";
import { daysCount } from "./model";
import { GoalArrivalArt, ToolRow } from "./parts";

type Props = {
  owner: string; data?: Programme | null; now: number; hidden: boolean; busy: boolean; quiet: boolean; stale: boolean;
  loading: boolean; error: string;
  browse: GoalBrowse; requested?: string;
  onRetry: () => void; onClaim: (goal: Goal) => void; onTrack: () => void; onVouchers: () => void;
};

export function CompanyGoals(p: Props) {
  const c = usePalette();
  const notify = useNotify();
  const sound = useSound();
  const [detail, setDetail] = useState<{ id: string | undefined; request: string | undefined }>(() => ({ id: p.requested, request: p.requested }));
  if (detail.request !== p.requested) setDetail({ id: p.requested, request: p.requested });

  const [scene, setScene] = useState<{ goal: Goal; voucherId: string; visible: boolean } | null>(null);
  const [previous, setPrevious] = useState<string[] | null>();
  const goals = p.data?.goals ?? [];
  const selected = goals.find((g) => g.id === detail.id);
  const closeRef = useRef<(() => void) | null>(null);
  const next = useRef<(() => void) | null>(null);
  const afterClose = (action: () => void) => {
    next.current = action;
    closeRef.current?.();
  };
  const closed = () => {
    setDetail({ id: undefined, request: p.requested });
    const action = next.current;
    next.current = null;
    action?.();
  };
  const voucherFor = (id: string) => p.data?.vouchers?.find((v) => v.goal_id === id);
  const voucherKey = "plus.goals.issued." + p.owner;
  useEffect(() => {
    let active = true;
    void vault.get<string[]>(voucherKey).then(
      (stored) => { if (active) setPrevious(Array.isArray(stored) ? stored : null); },
      () => {},
    );
    return () => { active = false; };
  }, [voucherKey]);

  const vouchers = p.data?.vouchers;
  const current = !!p.data && !p.stale && !p.error;
  useEffect(() => {
    if (!current || previous !== null) return;
    // The first confirmed visit establishes a baseline. Only later issuances open the scene.
    const ids = (vouchers ?? []).filter((v) => v.goal_id).map((v) => v.id);
    let active = true;
    void vault.set(voucherKey, ids).catch(() => {}).then(() => { if (active) setPrevious(ids); });
    return () => { active = false; };
  }, [current, previous, voucherKey, vouchers]);

  const issued = previous && vouchers?.find((v) =>
    !!v.goal_id && !previous.includes(v.id) && usableStatus(voucherStatus(v, p.now)) && goals.some((goal) => goal.id === v.goal_id));
  const celebrateGoal = goals.find((g) => g.id === issued?.goal_id);
  const quiet = p.quiet || !current || !!selected || !!scene;
  if (!quiet && celebrateGoal && issued) setScene({ goal: celebrateGoal, voucherId: issued.id, visible: true });

  function markCelebrationShown() {
    if (!scene || !previous || previous.includes(scene.voucherId)) return;
    const ids = [...previous, scene.voucherId].slice(-500);
    setPrevious(ids);
    void vault.set(voucherKey, ids).catch(() => {});
    notify(true);
    sound("goal");
  }
  useCoversScene(!!selected || !!scene);

  if (p.loading && !p.data) return <GoalGalleryWaiting layout={p.browse.layout} testID="company-goals-loading" label="جارٍ تحميل أهداف الشركة" />;
  if (p.error && !p.data) {
    return <StatePanel tone="problem" icon={<CloudOff color={c.danger} size={26} />} title="تعذّر تحميل أهداف الشركة"
      action={<Button title="إعادة المحاولة" small onPress={p.onRetry} />} testID="company-goals-error" />;
  }
  if (!goals.length) {
    return <StatePanel icon={<Trophy size={28} color={c.goldInk} />} title="لا أهداف منشورة لحسابكِ الآن"
      body="تظهر هنا أهداف الشركة المتاحة لكِ عند نشرها." testID="company-goals-empty" />;
  }

  return (
    <>
      {p.requested && !p.loading && !goals.some((g) => g.id === p.requested) && <Banner tone="neutral" message="الهدف المطلوب غير متاح لحسابكِ الآن." />}
      {p.error && <Banner tone="warning" message="تعذّر التحديث. نعرض آخر قراءة لأهداف الشركة." action={{ title: "إعادة المحاولة", onPress: p.onRetry }} />}
      <GoalDeck items={goals.map((goal) => companyPreview(goal, voucherFor(goal.id), p.now, p.hidden))}
        {...p.browse} onOpen={(id) => setDetail({ id, request: p.requested })} testID="company-goals-gallery" dialogOpen={!!selected} />
      <ToolRow standalone icon={TicketPercent} title="قسائمي" detail="راجعي قسائم الأهداف وصلاحيتها" testID="company-goal-vouchers" onPress={p.onVouchers} />
      <ToolRow standalone icon={Gift} title="جوائز الأهداف" detail="تابعي طلبات استلام الجوائز" testID="company-goal-claims" onPress={p.onTrack} />
      {selected && <Sheet title={companyPreview(selected, voucherFor(selected.id), p.now, p.hidden).title} onClose={closed} closeRef={closeRef} opensItself={selected.id === p.requested} expanded>
        <CompanyDetails goal={selected} issued={voucherFor(selected.id)} now={p.now} hidden={p.hidden} busy={p.busy || p.stale || !!p.error}
          onClaim={p.onClaim} onTrack={p.onTrack} onVouchers={p.onVouchers} afterClose={afterClose} />
      </Sheet>}
      {scene && (
        <Celebration visible={scene.visible && !p.quiet} testID="company-goal-arrival" eyebrow="أهداف الشركة التنافسية"
          title={maskMoney(`اكتمل «${scene.goal.title}»`, p.hidden)} body="صدرت قسيمة هدفكِ. تجدينها في مكافآتي ← قسائمي."
          label={maskMoney(`اكتمل ${scene.goal.title} وصدرت القسيمة`, p.hidden)}
          art={(state) => <GoalArrivalArt icon="gift" reached height={state.heroHeight} entered={state.entered} reduced={state.reduced} />}
          pulse={scene.visible ? 1 : 0} onShown={markCelebrationShown}
          primary={{ label: "متابعة", onPress: () => setScene({ ...scene, visible: false }) }}
          onClose={() => setScene({ ...scene, visible: false })} onHidden={() => setScene(null)} />
      )}
    </>
  );
}

function CompanyDetails({ goal, issued, now, hidden, busy, onClaim, onTrack, onVouchers, afterClose }: {
  goal: Goal; issued?: GoalVoucher; now: number; hidden: boolean; busy: boolean;
  onClaim: Props["onClaim"]; onTrack: Props["onTrack"]; onVouchers: Props["onVouchers"]; afterClose: (action: () => void) => void;
}) {
  const preview = companyPreview(goal, issued, now, hidden);
  const voucher = goalVoucher(goal);
  const action = goalClaimAction(goal, now);
  const start = goal.starts_at && damascusMoment(goal.starts_at);
  const end = damascusMoment(goal.ends_at);

  return (
    <View style={{ gap: space.md }} testID="company-goal-details">
      <Card>
        <Txt kind="caption" tone="brand">{preview.state}</Txt>
        <Txt kind="heading">{preview.progress ?? "التقدّم غير متاح"}</Txt>
        {[preview.remaining, preview.context].filter(Boolean).map((text) => <Txt kind="small" key={text}>{text}</Txt>)}
        {(start || end) && <Txt kind="small" tone="soft">{[start && `من ${start}`, end && `حتى ${end}`].filter(Boolean).join(" · ")} بتوقيت دمشق</Txt>}
        {!!preview.rule && <Txt kind="small">{preview.rule} الطلبات غير المسلَّمة خارج التقدّم المؤكد.</Txt>}
        {!!goal.product_id && <Txt kind="small" tone="soft">يُحتسب المنتج المحدّد في شروط هذا الهدف.</Txt>}
      </Card>
      {preview.reward && <Card>
        <Txt kind="heading" accessibilityRole="header">{preview.reward}</Txt>
        {voucher && <Txt kind="small" tone="soft">
          {voucher.kind === "fixed" ? "تُضاف قيمة القسيمة عند استخدامها من «قسائمي»." :
            `تُحسب على أساس ${voucherBasis(voucher.seller_role)} في طلب مؤهل. تُضاف قيمتها إلى الرصيد عند استخدامها بعد التسليم.`}
        </Txt>}
        {voucher && (issued || goal.winner_available !== false) && (issued ? <Txt kind="small" tone="soft">تاريخ الإصدار {damascusMoment(issued.issued_at)} · الصلاحية حتى {damascusMoment(issued.expires_at)}</Txt>
          : <Txt kind="small" tone="soft">تُصدر بعد تحقق الشروط{voucher.days > 0 ? `، وتبقى صالحة ${daysCount(voucher.days)} من إصدارها` : ""}.</Txt>)}
        {!!goal.max_winners && <Txt kind="small" tone="soft">{!voucher && goal.seller_role === "supervisor" ? "الجوائز" : "القسائم"} محدودة لأول {goal.max_winners} من المستحقّات بحسب شروط الهدف.</Txt>}
        {issued && <Button title="فتح قسائمي" icon={TicketPercent} onPress={() => afterClose(onVouchers)} />}
        {action === "claim" && <Button title="المطالبة بجائزة التحدي" icon={Trophy} disabled={busy} onPress={() => afterClose(() => onClaim(goal))} />}
        {action === "track" && <Button title="متابعة جائزة التحدي" icon={Trophy} onPress={() => afterClose(onTrack)} />}
      </Card>}
      {voucher?.kind === "percent" && !hidden && (issued ? usableStatus(voucherStatus(issued, now)) : goal.winner_available !== false) && <VoucherEstimate voucher={voucher} />}
    </View>
  );
}

function VoucherEstimate({ voucher }: { voucher: NonNullable<ReturnType<typeof goalVoucher>> }) {
  const [raw, setRaw] = useState("");
  const input = raw.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) - (digit >= "۰" ? 1776 : 1632))).replace(/[٬,\s]/g, "");
  const base = /^\d{1,12}$/.test(input) ? Number(input) : 0;
  return (
    <Card>
      <Txt kind="heading" accessibilityRole="header">احسبي قيمة القسيمة</Txt>
      <Txt kind="small" tone={base ? "brand" : "soft"} accessibilityLiveRegion="polite" testID={base ? "company-voucher-estimate" : undefined}>
        {base ? `التقدير ${formatMoney(voucherCreditForBase(voucher, base))}` : "أدخلي قيمة المنتجات لعرض التقدير."}
      </Txt>
      <Field label={`قيمة المنتجات ب${voucherBasis(voucher.seller_role)}`} suffix="ل.س" icon={Calculator} value={raw} onChangeText={setRaw} inputMode="numeric"
        maxLength={16} ltr error={raw && !base ? "أدخلي مبلغاً صحيحاً أكبر من صفر." : undefined} testID="company-voucher-base" />
    </Card>
  );
}
