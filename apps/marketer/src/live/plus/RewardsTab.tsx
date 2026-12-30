import { RewardVoucherEntry } from "./RewardVoucherEntry";
// The shortcuts lead to the wheel, the existing level and the points breakdown. The nearest action lives in its own
// section, beside the store, vouchers, claims and history. Programme owns the data and store filters across sections.
import { ActivityHeading, ActivityStrip } from "./unified/ActivityStrip";
import type { Activities } from "./unified/useActivities";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ChevronLeft, Footprints, Gift, History, Hourglass, Search, Star, Target, TicketPercent, X } from "lucide-react-native";
import { PumpCounter, StatePanel } from "@naturecare/ui";
import { Button, Card, Field, Txt } from "../../design/kit";
import { formatQty, keepUnit, pointsCount, pointsUnit } from "../../design/format";
import { themedStyles, usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import type { GoalVoucher, Programme, Reward } from "../programme";
import { rtlRow, Sheet } from "../storefront/controls";
import { FilterRail, HistoryDayGroup, PopOnChange, RewardArt, tabular } from "../storefront/ClubParts";
import { VoucherList } from "../storefront/GoalVouchers";
import { rewardFilters, rewardLabel, rewardProgress, rewardStages, type RewardFilter } from "../storefront/club";
import { programmeDate, programmeDay, type PointsDay, type PointsFilter } from "../storefront/pointsHistory";
import type { RewardsSection } from "./place";
import type { RewardsLayout } from "../storefront/preferences";
import { RewardsResults } from "./RewardsView";
import { SectionTabs, type TabItem } from "./PlusTabs";
import { Progress } from "./Progress";
import { RewardsShortcuts } from "./RewardsShortcuts";
import type { WheelState } from "./rewardWheel";

type Claim = Programme["claims"][number];

export const pointFilters: Record<PointsFilter, string> = {
  all: "الكل", earned: "المكتسبة", redeemed: "الاستبدال", expired: "المنتهية", reversed: "المعكوسة", released: "تحرير الحجز", adjusted: "تعديلات الإدارة",
};
const rewardOptions = (Object.keys(rewardFilters) as RewardFilter[]).map((id) => [id, rewardFilters[id]] as const);
const pointOptions = (Object.keys(pointFilters) as PointsFilter[]).map((id) => [id, pointFilters[id]] as const);
const STAGES = ["pending", "preparing", "with_captain", "fulfilled"] as const;

export type RewardsTabProps = {
  activities:Activities;onMonthly?:()=>void;onStudio?:()=>void;
  data: Programme; hasClub: boolean; now: number; hidden: boolean; busy: boolean;
  owner: string; wheel?: WheelState; onWheelState: (wheel: WheelState) => void; onWheelAward: () => void;
  section: RewardsSection; onSection: (section: RewardsSection) => void;
  filter: RewardFilter; setFilter: (filter: RewardFilter) => void;
  search: string; setSearch: (search: string) => void; searchOpen: boolean; setSearchOpen: (open: boolean) => void;
  historyFilter: PointsFilter; setHistoryFilter: (filter: PointsFilter) => void;
  offers: Reward[]; favourites: ReadonlySet<string>; days: PointsDay[];
  fresh: ReadonlySet<string>; arrived: ReadonlySet<string>;
  onReview: (reward: Reward) => void; onFavourite: (reward: Reward) => void; onClaim: (id: string) => void;
  onUseVoucher: (voucher: GoalVoucher) => void; onArrived: (id: string) => void;
  onLevel: () => void; onClearTarget: () => void;
  onWallet?: () => void;
  /** «منذ زيارتكِ», above the sections. */
  summary?: React.ReactNode;
  /** The current action from the programme, when there is one. */
  nearest?: React.ReactNode;
  goalGifts?: React.ReactNode;
  /** «مستواي»: the level card, the garden and the challenges. */
  level?: React.ReactNode;
  levelName?: string | null;
  /** Where the sections row sits in the tab, so a new section can bring it back into view. */
  onSectionsLayout?: (y: number) => void;
  /** How the store shows its rewards (one choice per account), and the reward she is browsing in it. */
  rewardsLayout: RewardsLayout; onRewardsLayout: (next: RewardsLayout) => void;
  rewardFocus?: string; onRewardFocus: (id: string | undefined) => void;
  /** The part of the page she sees, measured on the screen, and a way to scroll the page by an amount. */
  viewport: (done: (view: { top: number; height: number }) => void) => void;
  scrollBy: (dy: number) => void;
};

export function RewardsTab(p: RewardsTabProps) {
  const { section } = p;
  const c = usePalette();
  const [detail, setDetail] = useState<"wheel" | "points" | "archive" | null>(null);
  const [WheelSheet, setWheelSheet] = useState<typeof import("./RewardWheelSheet").RewardWheelSheet>();
  const [wheelLoadError, setWheelLoadError] = useState(false);
  function openWheel() {
    setDetail("wheel");
    if (WheelSheet) return;
    setWheelLoadError(false);
    void import("./RewardWheelSheet").then(
      ({ RewardWheelSheet }) => setWheelSheet(() => RewardWheelSheet),
      () => setWheelLoadError(true),
    );
  }
  function dismissWheelPlaceholder() {
    // The loaded sheet can replace this one mid-exit, before its animated close notifies the parent.
    setDetail(null);
    return true;
  }
  const {state:draw,launch,query,request,report,failed,refresh}=p.activities;
  const openDraw=()=>{if(draw?.id)launch({activity:"draw",campaign:draw.id})};
  const monthly=p.onMonthly;
  useEffect(()=>{
    if(!query||(!draw&&!failed))return;
    // Finish switching to the rewards tab before presenting a notice's sheet.
    const frame = requestAnimationFrame(() => {
      if(query.activity==="month"&&draw?.activities?.month===query.campaign)monthly?.();
      else if(query.activity==="wheel"&&draw?.activities?.wheel===query.campaign)openWheel();
      else report("انتهت هذه الدورة أو توقّفت. يمكنكِ مراجعة سجل الجوائز.");
      request(null);
    });
    return () => cancelAnimationFrame(frame);
  },[query,draw,failed,monthly,report,request]); // eslint-disable-line react-hooks/exhaustive-deps -- one launch per notice
  const sections: TabItem<RewardsSection>[] = [
    { key: "store", label: "المتجر" },
    { key: "next", label: "خطوتكِ الأقرب" },
    { key: "vouchers", label: "قسائمي", dot: p.fresh.size > 0, hint: p.fresh.size > 0 ? "فيها قسيمة جديدة" : undefined },
    { key: "claims", label: "استبدالاتي" },
    { key: "history", label: "السجل" },
  ];
  return (
    <>
      <ActivityHeading onArchive={()=>setDetail("archive")}/>
      <RewardsShortcuts state={draw} hidden={p.hidden} onMonthly={monthly} onDraw={openDraw} available={p.data.available} levelName={p.levelName} levelSelected={section === "level"}
        wheelSpins={p.wheel?.spins} wheelActive={!!p.wheel?.campaign}
        onLevel={p.onLevel} onWheel={openWheel} onPoints={() => setDetail("points")} />
      {section !== "level" && <ActivityStrip state={draw} wheel={p.wheel} hidden={p.hidden}
        onOpen={k=>k==="wheel"?openWheel():k==="draw"?openDraw():monthly?.()}/>}
      {failed&&<Button small variant="secondary" title="إعادة تحميل الأنشطة" onPress={refresh}/>}
      {p.onStudio&&<Button title="تصاميمي" variant="secondary" testID="plus-nav-studio" onPress={p.onStudio}/>}
      {detail==="archive"&&<Sheet title="سجل الجوائز" onClose={()=>setDetail(null)}>
         {draw?.rounds.map(r=><Button key={r.id} title={r.name} variant="secondary" onPress={()=>{setDetail(null);launch({activity:"draw",campaign:r.id})}}/>)}
         <Button title="جوائز القرص" variant="secondary" onPress={openWheel}/>
         {monthly&&<Button title="زهرة الشهر" variant="secondary" onPress={()=>{setDetail(null);monthly()}}/>}
         <Button title="قسائمي" variant="secondary" onPress={()=>{setDetail(null);p.onSection("vouchers")}}/>
         <Button title="استبدالاتي" variant="secondary" onPress={()=>{setDetail(null);p.onSection("claims")}}/>
       </Sheet>}
      {p.summary}
      <View onLayout={(e) => p.onSectionsLayout?.(e.nativeEvent.layout.y)}>
        <SectionTabs label="أقسام مكافآتي" items={sections} value={section} onChange={p.onSection} />
      </View>
      {section === "store" && <StoreSection {...p} />}
      {section === "next" && (p.nearest ?? <StatePanel icon={<Footprints size={24} color={c.brand} />}
        title="ما في خطوة مقترحة حالياً" body="تصفّحي المتجر لتشوفي المكافآت المتاحة."
        action={<Button title="عرض المتجر" small variant="secondary" onPress={() => p.onSection("store")} />} />)}
      {section === "level" && p.level}
      {(section === "vouchers" || section === "claims") && p.goalGifts}
      {section === "vouchers" && <><RewardVoucherEntry key={p.owner} list hidden={p.hidden} disabled={p.busy} onClaimed={p.onWheelAward} /><VouchersSection {...p} /></>}
      {section === "claims" && <ClaimsSection {...p} />}
      {section === "history" && <HistorySection {...p} />}
      {detail === "wheel" && (WheelSheet
        ? <WheelSheet key={p.owner} owner={p.owner} hidden={p.hidden} snapshot={p.wheel}
            onState={p.onWheelState} onAward={p.onWheelAward} onClose={() => setDetail(null)}
            onNavigate={(destination) => {
              if (destination === "wallet") { p.onWallet?.(); return; }
              if (destination === "points") { setDetail("points"); return; }
              setDetail(null);
              p.onSection(destination);
            }} />
        : <Sheet title="قرص الجوائز" onClose={() => setDetail(null)} holdClose={dismissWheelPlaceholder}>
            {wheelLoadError ? <StatePanel title="تعذّر فتح قرص الجوائز" body="تحققي من الاتصال وأعيدي المحاولة."
              action={<Button title="إعادة المحاولة" onPress={openWheel} />} /> :
              <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">جارٍ فتح قرص الجوائز…</Txt>}
          </Sheet>)}
      {detail === "points" && <Sheet title="رصيد النقاط" onClose={() => setDetail(null)}
        footer={<Button title="عرض الجوائز برصيدي" onPress={() => {
          setDetail(null);
          p.setSearch("");
          p.setFilter("available");
          p.onSection("store");
        }} />}>
        <PointsCard {...p} />
      </Sheet>}
    </>
  );
}

/** Preserve every balance category and the expiry/debt notices in the points detail sheet. */
function PointsCard({ data, hasClub, now }: RewardsTabProps) {
  const c = usePalette();
  const s = useStyles();
  const known = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
  const details = hasClub ? ([["محجوزة", data.reserved], ["متوقعة", data.expected]] as const).filter(([, n]) => known(n) && n > 0) : [];
  return (
    <Card style={{ gap: space.sm, paddingVertical: 10 }}>
      <View style={[s.row, { alignItems: "center" }]}>
        <PopOnChange value={data.available} style={s.tile}>
          <Star color={c.goldInk} fill={data.available > 0 ? c.gold : "none"} size={22} strokeWidth={1.7} aria-hidden />
        </PopOnChange>
        <View style={s.flex} accessibilityHint="تُصرف هذه النقاط في المتجر، ولا يغيّر صرفها مستواكِ">
          <Txt kind="caption" tone="soft">رصيدكِ للاستبدال</Txt>
          <View style={[s.row, { alignItems: "flex-end", gap: space.xs }]}>
            <PumpCounter value={data.available} currency={false} color={c.brand} size={28} accessibilityLabel={`نقاطكِ المتاحة للاستبدال ${pointsCount(data.available)}`} />
            <Txt kind="small" tone="soft" aria-hidden importantForAccessibility="no" style={{ paddingBottom: 4 }}>{pointsUnit(data.available)}</Txt>
          </View>
        </View>
        {details.length > 0 && (
          <View style={{ alignItems: "flex-start", gap: 2, flexShrink: 0 }}>
            {details.map(([label, n]) => (
              <Txt key={label} kind="caption" tone="soft" style={tabular} accessibilityLabel={`${label === "محجوزة" ? "محجوزة لاستبدال جارٍ" : "متوقعة من طلبات جارية"}: ${pointsCount(n as number)}`}>
                {label} <Txt kind="caption" style={[tabular, { fontFamily: "ArabicBold" }]}>{formatQty(n as number)}</Txt>
              </Txt>
            ))}
          </View>
        )}
      </View>
      {data.expiring > 0 && (
        <View style={[s.row, s.notice, { backgroundColor: c.warningSoft }]}>
          <Hourglass size={16} color={c.warning} strokeWidth={1.8} aria-hidden style={{ marginTop: 2 }} />
          <Txt kind="small" tone="warning" style={s.flex}>
            {keepUnit(`${pointsCount(data.expiring)} تنتهي خلال 30 يوماً`)}
            {/* The nearest expiry on its own line, so the date never splits. */}
            {data.next_expiry ? `\nأقرب انتهاء ${programmeDay(data.next_expiry, now).replace(/ /g, "\u00A0")}` : ""}
          </Txt>
        </View>
      )}
      {data.debt > 0 && <Txt kind="small" tone="warning">{keepUnit(`يُسوّى عجز ${pointsCount(data.debt)} من اكتسابك القادم.`)}</Txt>}
    </Card>
  );
}

/** «مكافأتي القادمة»: her chosen reward, honest when it is out of stock or stopped, with a way to change it. */
function NextReward({ data, onReview, setFilter, setSearch, onClearTarget, busy, hidden }: RewardsTabProps) {
  const c = usePalette();
  const s = useStyles();
  const target = data.target;
  if (!target) return null;
  const left = target.points - data.available;
  const name = rewardLabel(target.name, target.kind, hidden);
  const soldOut = target.quantity <= 0;
  if (target.available_now) {
    // Compact: the whole card opens the reward; the progress says what is left in words.
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={`مكافأتي القادمة: ${name}`} accessibilityHint="يفتح تفاصيل المكافأة" onPress={() => onReview(target)}>
        {({ pressed }) => (
          <Card style={[{ gap: space.sm, paddingVertical: space.md }, pressed && { backgroundColor: c.surfaceAlt }]}>
            <View style={[s.row, { alignItems: "center" }]}>
              <RewardArt reward={target} label={name} compact />
              <View style={[s.flex, { gap: 4 }]}>
                <View style={[s.row, { alignItems: "center", gap: 6 }]}>
                  <Target color={c.brand} size={14} strokeWidth={2} aria-hidden />
                  <Txt kind="caption" tone="brand" style={{ fontFamily: "ArabicBold" }}>مكافأتي القادمة</Txt>
                </View>
                <Txt kind="small" numberOfLines={2} style={{ fontFamily: "ArabicBold" }}>{name}</Txt>
                <Progress value={rewardProgress(data.available, target)} label={`التقدم نحو ${name}`} height={6} />
                <Txt kind="caption" tone={left <= 0 ? "success" : "soft"} style={tabular}>
                  {left <= 0 ? "وصلتِ إلى هدفك! راجعي الاستبدال." : keepUnit(`باقي لكِ ${pointsCount(left)} من ${pointsCount(target.points)}`)}
                </Txt>
              </View>
              <ChevronLeft size={18} color={c.inkSoft} aria-hidden />
            </View>
          </Card>
        )}
      </Pressable>
    );
  }
  return (
    <Card>
      <View style={[s.row, { alignItems: "center" }]}>
        <View style={{ opacity: 0.5 }}><RewardArt reward={target} label={name} compact /></View>
        <View style={s.flex}>
          <Txt kind="caption" tone="brand">مكافأتي القادمة</Txt>
          <Txt kind="heading" numberOfLines={2}>{name}</Txt>
        </View>
        <Target color={c.brand} size={23} aria-hidden />
      </View>
      <Txt kind="small" tone="warning">
        {soldOut ? "نفدت كميتها حالياً، فلا يمكن استبدالها الآن." : "أوقفت الإدارة إتاحتها حالياً."} اختاري مكافأة أخرى، أو أبقيها هدفكِ حتى تعود.
      </Txt>
      <View style={[s.row, { gap: space.sm }]}>
        <View style={s.flex}><Button title="اختاري مكافأة أخرى" small variant="secondary" onPress={() => { setSearch(""); setFilter("all"); }} /></View>
        <View style={s.flex}><Button title="إزالة من هدفي" small variant="ghost" loading={busy} onPress={onClearTarget} /></View>
      </View>
      <Txt kind="caption" tone="soft">اختيار مكافأتكِ القادمة لا يحجز نقاطاً أو مخزوناً.</Txt>
    </Card>
  );
}

function StoreSection(p: RewardsTabProps) {
  const { data, filter, setFilter, search, setSearch, searchOpen, setSearchOpen, offers, favourites, hasClub, busy, onReview, onFavourite, onLevel } = p;
  const c = usePalette();
  const s = useStyles();
  const filtered = !!search.trim() || filter !== "all";
  return (
    <>
      <NextReward {...p} />
      {/* With nothing in the catalogue, search and filters have nothing to act on: the empty panel alone. */}
      {data.rewards.length > 0 && <>
        {(searchOpen || !!search) && (
          <Field icon={Search} label="ابحثي عن مكافأة" hideLabel autoFocus={searchOpen && !search} value={search} onChangeText={setSearch}
            placeholder="ابحثي عن منتج، حقيبة، رصيد…" />
        )}
        <View style={[s.row, { alignItems: "center", gap: space.xs }]}>
          <Pressable accessibilityRole="button" accessibilityLabel={searchOpen || search ? "إغلاق البحث" : "ابحثي عن مكافأة"}
            accessibilityState={{ expanded: searchOpen || !!search }} aria-expanded={searchOpen || !!search}
            onPress={() => { if (searchOpen || search) { setSearch(""); setSearchOpen(false); } else setSearchOpen(true); }}
            style={({ pressed }) => [s.searchToggle, { backgroundColor: pressed ? c.surfaceAlt : c.surface }]}>
            {searchOpen || search ? <X size={20} color={c.brand} aria-hidden /> : <Search size={20} color={c.brand} aria-hidden />}
          </Pressable>
          <View style={s.flex}><FilterRail options={rewardOptions} value={filter} onChange={setFilter} /></View>
        </View>
      </>}
      {!offers.length && (
        <StatePanel tone="gold" icon={<Gift size={28} color={c.goldInk} strokeWidth={1.6} />}
          title={filtered ? "لا مكافآت تطابق بحثك" : "مكافآتكِ القادمة تبدأ هنا"}
          body={filtered ? "غيّري كلمة البحث أو أعيدي عرض جميع الأقسام." : "تظهر هنا الجوائز التي تتيحها الإدارة. تابعي مستواكِ وتحدياتكِ في هذه الأثناء."}
          action={<Button small variant="secondary" title={filtered ? "مسح البحث والفلاتر" : "تابعي مستواكِ"}
            onPress={filtered ? () => { setSearch(""); setFilter("all"); } : onLevel} />} />
      )}
      {/* The same rewards, in the same order, as the moving gallery of cards or as the list of rows (RewardsView.tsx). */}
      {data.rewards.length > 0 && (
        <RewardsResults offers={offers} available={data.available} favourites={favourites} club={hasClub} busy={busy} hidden={p.hidden}
          onReview={onReview} onFavourite={onFavourite} layout={p.rewardsLayout} onLayoutChange={p.onRewardsLayout}
          focus={p.rewardFocus} onFocus={p.onRewardFocus} viewport={p.viewport} scrollBy={p.scrollBy} />
      )}
    </>
  );
}

function VouchersSection({ data, now, hidden, busy, fresh, arrived, onUseVoucher, onArrived, goalGifts }: RewardsTabProps) {
  const c = usePalette();
  if (goalGifts && !data.vouchers?.length) return null;
  if (data.voucher_schema !== 1) {
    return <StatePanel tone="gold" icon={<TicketPercent size={28} color={c.goldInk} strokeWidth={1.6} />} title="قسائمكِ تظهر هنا"
      body="حين تفعّل الإدارة القسائم، تصلكِ هنا قسائم الأهداف وقسائم الإدارة بصلاحيتها وشروطها." />;
  }
  // Under the «قسائمي» tab, the list needs no heading of its own: its live summary leads.
  return <VoucherList data={data} now={now} hidden={hidden} busy={busy} fresh={fresh} arrived={arrived} onUse={onUseVoucher} onArrived={onArrived} heading={false} />;
}

/** «استبدالاتي»: each request with its real stage on a four-step track, opening its journey. */
function ClaimsSection({ data, onClaim, onSection, hidden, goalGifts }: RewardsTabProps) {
  const c = usePalette();
  if (!data.claims.length && goalGifts) return null;
  if (!data.claims.length) {
    return <StatePanel tone="gold" icon={<Gift size={28} color={c.goldInk} strokeWidth={1.6} />} title="أول مكافأة بانتظاركِ"
      body="بعد الاستبدال تظهر هنا مراحل تجهيز الجائزة وتسليمها."
      action={<Button small variant="secondary" title="تصفّحي متجر النقاط" onPress={() => onSection("store")} />} />;
  }
  return <View style={{ gap: space.sm }}>{data.claims.map((x) => <ClaimRow key={x.id} claim={x} hidden={hidden} onClaim={onClaim} />)}</View>;
}

export const claimStage = (x: Claim) => x.kind==="voucher"?(x.state==="fulfilled"?"قسيمتك متاحة في قسائمي":x.state==="rejected"?"رُفض الاستبدال وأُعيدت النقاط":"بانتظار اعتماد القسيمة") : (x.kind === "cash" && x.state === "fulfilled" ? "أُضيف الرصيد إلى محفظتكِ" : rewardStages[x.stage ?? x.state]);

function ClaimRow({ claim: x, hidden, onClaim }: { claim: Claim; hidden: boolean; onClaim: (id: string) => void }) {
  const c = usePalette();
  const s = useStyles();
  const stage = x.stage ?? x.state;
  const reached = STAGES.indexOf(stage as (typeof STAGES)[number]);
  const track = x.state !== "rejected" && !["cash","voucher"].includes(x.kind??"");
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`تفاصيل الجائزة ${rewardLabel(x.reward_name, x.kind, hidden)}`} accessibilityHint={claimStage(x)} onPress={() => onClaim(x.id)}>
      {({ pressed }) => (
        <Card style={[{ gap: space.sm }, pressed && { backgroundColor: c.surfaceAlt }]}>
          <View style={[s.row, { alignItems: "center" }]}>
            <View style={[s.tile, { backgroundColor: x.state === "rejected" ? c.surfaceAlt : c.brandSoft }]}>
              <Gift color={x.state === "rejected" ? c.inkSoft : c.brand} size={20} aria-hidden />
            </View>
            <View style={s.flex}>
              <Txt kind="small" numberOfLines={2} style={{ fontFamily: "ArabicBold" }}>{rewardLabel(x.reward_name, x.kind, hidden)}</Txt>
              <Txt kind="caption" tone="soft" style={tabular}>{x.request_no ? `طلب جائزة #${x.request_no}` : programmeDate(x.created_at)}</Txt>
            </View>
            <Txt kind="small" tone={x.state === "fulfilled" ? "success" : x.state === "rejected" ? "danger" : "brand"} style={{ fontFamily: "ArabicBold", maxWidth: "40%" }}>{claimStage(x)}</Txt>
            <ChevronLeft size={18} color={c.inkSoft} aria-hidden />
          </View>
          {track && (
            <View style={[s.row, { gap: 4 }]} accessible={false}>
              {STAGES.map((step, i) => <View key={step} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i <= reached ? c.brand : c.line }} />)}
            </View>
          )}
          <Txt kind="caption" tone="soft">{x.cost ? keepUnit(pointsCount(x.cost)) : "جائزة تحدٍ دون خصم نقاط"} · عرض التفاصيل</Txt>
        </Card>
      )}
    </Pressable>
  );
}

function HistorySection({ days, historyFilter, setHistoryFilter, onClaim, onSection, hidden }: RewardsTabProps) {
  const c = usePalette();
  return (
    <>
      <FilterRail options={pointOptions} value={historyFilter} onChange={setHistoryFilter} />
      {!days.length && (
        <StatePanel icon={<History size={28} color={c.brand} strokeWidth={1.6} />}
          title={historyFilter === "all" ? "سجل نقاطكِ يبدأ مع أول طلب مسلَّم" : `لا حركات في «${pointFilters[historyFilter]}»`}
          body={historyFilter === "all" ? "تُسجَّل هنا كل نقطة تكسبينها أو تستبدلينها أو تنتهي صلاحيتها، مع تعديلات الإدارة وسببها." : "جرّبي فئة أخرى، أو اعرضي كل الحركات."}
          action={historyFilter === "all"
            ? <Button small variant="secondary" title="تصفّحي متجر النقاط" onPress={() => onSection("store")} />
            : <Button small variant="secondary" title="عرض كل الحركات" onPress={() => setHistoryFilter("all")} />} />
      )}
      {days.map((day) => <HistoryDayGroup key={day.key} day={day} hidden={hidden} onClaim={onClaim} />)}
      {!!days.length && <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>الحركات كما وصلت مع آخر تحديث للنقاط، بتوقيت دمشق.</Txt>}
    </>
  );
}

const useStyles = themedStyles((c, corners) => StyleSheet.create({
  row: { ...rtlRow, gap: space.sm, flexWrap: "nowrap" },
  flex: { flex: 1, minWidth: 0 },
  tile: { width: 44, height: 44, borderRadius: corners.md, borderCurve: "continuous", alignItems: "center", justifyContent: "center", backgroundColor: c.goldSoft },
  notice: { alignItems: "flex-start", paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: corners.sm, borderCurve: "continuous" },
  searchToggle: { width: touch, height: touch, borderRadius: radius.pill, borderWidth: 1, borderColor: c.lineStrong, alignItems: "center", justifyContent: "center" },
}));
