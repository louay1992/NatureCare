import React, { useEffect, useMemo, useRef, useState } from "react";
import { usePortalInset } from "../plus/portal/PortalHost";
import { ActivityIndicator, AppState, Pressable, StyleSheet, View } from "react-native";
import { Gift, Bell, ChevronLeft, EyeOff, LayoutGrid, LogOut, Palette, ReceiptText, RefreshCw, SlidersHorizontal, TrendingUp, UserRound, Users, Wallet, type LucideIcon } from "lucide-react-native";
import {Card, Banner, Button, Chip, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { orderProfit, type Order, type Profile } from "../model";
import { push } from "../push";
import { pushStatus } from "../../design/icons/signals";
import { avatarUrl, marketerAccount } from "../account";
import { ProfileCard, type RankView } from "../storefront/ProfileCard";
import { RankScrollView, RankStage } from "../rank/RankStage";
import { rankOf } from "../rank/rank";
import { rewardLabel } from "../storefront/club";
import type { AccountCardOptions } from "../storefront/accountCard";
import type { Overview } from "../overview";
import { rtlRow } from "../storefront/controls";
import { DraftSheet } from "../storefront/DraftSheet";
import { accountCardFields, accountCardRows, accountCardStyles } from "../storefront/draftFields";
import { useDraft } from "@naturecare/ui";
import { priceDisplayLabels } from "../storefront/pricing";
import type { StorefrontOptions } from "../storefront/preferences";
import { notificationProblem } from "../notificationProblem";

// One settings row: icon, title, optional detail, and a chevron when it opens something.
function SettingsRow({ icon: Icon, title, label, detail, value, onPress, danger, busy, trailing }: {
  icon: LucideIcon; title: string; label?: string; detail?: string; value?: string; onPress?: () => void; danger?: boolean; busy?: boolean; trailing?: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  const tint = danger ? color.danger : color.brand;
  const body = (
    <>
      <View style={[styles.rowIcon, danger && styles.rowIconDanger]}><Icon size={19} color={tint} /></View>
      <View style={styles.rowText}>
        <Txt style={danger ? [styles.bold, { color: color.danger }] : styles.bold} numberOfLines={2}>{title}</Txt>
        {!!detail && <Txt kind="caption" tone="soft" numberOfLines={2}>{detail}</Txt>}
      </View>
      {!!value && <Txt kind="small" tone="brand" style={styles.bold} numberOfLines={1}>{value}</Txt>}
      {busy ? <ActivityIndicator color={color.brand} /> : trailing ?? (onPress && <ChevronLeft size={18} color={color.inkSoft} />)}
    </>
  );
  if (!onPress) return <View style={styles.row} accessible={!trailing} accessibilityLabel={trailing ? undefined : [title, value, detail].filter(Boolean).join("، ")}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ busy }} disabled={busy} onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>{body}</Pressable>
  );
}

function SettingsGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  const styles = useStyles();
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <View style={styles.group}>
      {!!title && <Txt kind="small" tone="soft" accessibilityRole="header" style={styles.groupTitle}>{title}</Txt>}
      <View style={styles.groupBody}>
        {rows.map((row, i) => <View key={i} style={i > 0 && styles.separator}>{row}</View>)}
      </View>
    </View>
  );
}

export function AccountScreen({ owner = "", active = true, openGoals, openRewards, profile, orders, hideAmounts, amountsLocked = false, setHideAmounts, onRefresh, onLogout, busy, version, openSettings, openCustomers, openWallet, openPersonalShop, openPickups, openProgramme, customize, appearance, revised, storefront, openStorefrontSettings, overview, saveCard }: {
  /** The signed-in account: the living rank remembers what she has already seen per account. */
  owner?: string;
  /** «حسابي» is on screen (a real visit when it turns true); the tab stays mounted while hidden. */
  active?: boolean;
  /** «مستواي» in NatureCare Plus (in «مكافآتي»), from «رتبتي». */
  openGoals?: () => void;
  /** «مكافآتي» › the store in NatureCare Plus: the points on her card and her next reward. */
  openRewards?: () => void;
  profile: Profile; orders: Order[]; hideAmounts: boolean; amountsLocked?: boolean; setHideAmounts: (v: boolean) => void;
  onRefresh: () => void; onLogout: () => void; busy: boolean; version: string;
  openSettings: () => void; openCustomers: () => void; openWallet: () => void; openPersonalShop?: () => void; openPickups: () => void; openProgramme: () => void; customize: () => void; appearance: () => void; revised?: number;
  overview: Overview; saveCard: (card: AccountCardOptions) => Promise<void>;
  storefront: StorefrontOptions; openStorefrontSettings: () => void;
}) {
  // Room for the floating NatureCare Plus mark at rest, so it never covers the first or last row (plus/portal).
  const inset = usePortalInset();
  const color = usePalette();
  const styles = useStyles();
  const live = orders.filter((o) => !["cancelled", "returned", "delivered"].includes(o.status));
  const expected = live.reduce((a, o) => a + orderProfit(o).profit, 0);
  const wallet = overview.wallet;
  // The living rank: from the club's level points only (never the redeemable balance), shown at rest until the read is
  // current, and with its place kept while it loads.
  const club = overview.programme?.club_schema === 1 ? overview.programme : null;
  const rank = useMemo(() => rankOf(club), [club]);
  const rankView: RankView = { rank, loading: overview.loading && !overview.programme, failed: !overview.programme && overview.pointsError };
  const trusted = !!rank && !overview.loading && !overview.pointsError;
  const [cardOpen, setCardOpen] = useState(false);
  const [photo, setPhoto] = useState<string>();
  useEffect(() => {
    let active = true;
    void marketerAccount().then((account) => avatarUrl(account.avatar_path)).then((url) => { if (active) setPhoto(url); }).catch(() => {});
    return () => { active = false; };
  }, [revised]);
  const hide = (n: number) => (hideAmounts || amountsLocked ? "••••" : formatMoney(n));
  const shortcutsFirst = storefront.accountLayout === "shortcuts";
  const earnings = (
    <SettingsGroup title="أرباحي">
      <SettingsRow icon={Wallet} title="الرصيد المتاح" label="الرصيد وكشف الحركات" value={shortcutsFirst || storefront.accountCard.style === "minimal" || !storefront.accountCard.balance ? wallet ? hide(wallet.balance) : undefined : undefined}
        detail={wallet && wallet.held > 0 ? `محجوز ${hide(wallet.held)} · كشف الحركات` : "كشف حركات الرصيد"} onPress={openWallet} />
      <SettingsRow icon={ReceiptText} title="طلبات القبض" detail="إنشاء طلب ومتابعة الطلبات والإيصالات" onPress={openPickups} />
      <SettingsRow title="NatureCare Plus" detail="مكافآتي وأهدافي واستثماري" icon={Gift} onPress={openProgramme} />
      {(shortcutsFirst || storefront.accountCard.style === "minimal" || !storefront.accountCard.expected) && <SettingsRow icon={TrendingUp} title="ربح الطلبات الجارية" detail="متوقع عند تسليمها" value={hide(expected)} />}
    </SettingsGroup>
  );
  const customers = <SettingsRow icon={Users} title="العملاء" detail="سجل زبائنك وطلباتهم" onPress={openCustomers} />;
  return (
    <RankStage account={owner} place="account" active={active} rank={rank} trusted={trusted} loading={rankView.loading} failed={rankView.failed} retry={onRefresh} onGoals={openGoals ?? openProgramme}>
    <RankScrollView contentContainerStyle={[styles.page, { paddingTop: space.md + inset.top, paddingBottom: space.xl + inset.bottom }]}>
      {shortcutsFirst && <>{earnings}<SettingsGroup>{customers}</SettingsGroup></>}
      <ProfileCard profile={profile} photo={photo} overview={overview} options={storefront.accountCard} rank={rankView}
        hidden={hideAmounts} locked={amountsLocked} expected={expected} wallet={openWallet} points={openRewards ?? openProgramme}
        customize={() => setCardOpen(true)} toggleHidden={() => setHideAmounts(!hideAmounts)} />
      {overview.programme?.preferences?.account_target && overview.programme.target && <Card><Txt kind="caption" tone="brand">مكافأتي القادمة</Txt><Txt kind="heading">{rewardLabel(overview.programme.target.name, overview.programme.target.kind, hideAmounts || amountsLocked)}</Txt><Txt kind="small" tone="soft">{overview.programme.target.available_now?`المتبقي ${Math.max(0,overview.programme.target.points-overview.programme.available)} نقطة`:"الجائزة غير متاحة حالياً"}</Txt><Button title="متابعة هدفي" small variant="secondary" onPress={openRewards ?? openProgramme}/></Card>}
      {(overview.walletError || overview.pointsError) && <Banner tone="warning" message="تعذّر تحديث بعض الأرصدة؛ قد تكون القيم المعروضة من آخر تحديث." action={{ title: "إعادة المحاولة", onPress: onRefresh }} />}
      {!shortcutsFirst && earnings}
      <SettingsGroup title="الحساب">
        <SettingsRow icon={UserRound} title="الملف والأمان" detail="الاسم والصورة ورقم الدخول وكلمة المرور" onPress={openSettings} />
        {!shortcutsFirst && customers}
      </SettingsGroup>
      <Notifications />
      {openPersonalShop && <SettingsGroup title="التسوّق من رصيدي"><SettingsRow icon={Wallet} title="طلب لنفسي" detail="المنتجات والتوصيل من رصيدك، دون ربحك" onPress={openPersonalShop} /></SettingsGroup>}
      <SettingsGroup title="التفضيلات">
        <SettingsRow icon={Palette} title="مظهر التطبيق" onPress={appearance} />
        <SettingsRow icon={SlidersHorizontal} title="تفضيلات العرض" detail={priceDisplayLabels[storefront.priceDisplay]} onPress={openStorefrontSettings} />
        <SettingsRow icon={LayoutGrid} title="تخصيص بطاقات الرئيسية" onPress={customize} />
        <SettingsRow icon={EyeOff} title="إخفاء المبالغ والأرباح" detail={amountsLocked ? "المبالغ مخفية أيضاً بسبب قفل المحفظة" : undefined} trailing={
          <Switch accessibilityLabel="إخفاء المبالغ والأرباح" value={hideAmounts} onValueChange={setHideAmounts} trackColor={{ true: color.brand, false: color.lineStrong }} />} />
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow icon={RefreshCw} title="تحديث بيانات الحساب والكتالوج" busy={busy} onPress={onRefresh} />
        <SettingsRow icon={LogOut} title="تسجيل الخروج" danger busy={busy} onPress={onLogout} />
      </SettingsGroup>
      <Txt kind="caption" tone="faint" style={{ textAlign: "center" }}>{version}</Txt>
      {cardOpen && <CardSettings current={storefront.accountCard} save={saveCard} close={() => setCardOpen(false)}
        preview={(options) => <ProfileCard preview profile={profile} photo={photo} overview={overview} options={options} rank={rankView} hidden={hideAmounts} locked={amountsLocked}
          expected={expected} wallet={() => {}} points={() => {}} />} />}
    </RankScrollView>
    </RankStage>
  );
}

/** «تخصيص بطاقتي»: the card previews every choice live; nothing is kept before she reviews and applies it. */
function CardSettings({ current, save, close, preview }: {
  current: AccountCardOptions; save: (card: AccountCardOptions) => Promise<void>; close: () => void; preview: (options: AccountCardOptions) => React.ReactNode;
}) {
  const styles = useStyles();
  const card = useDraft(current, accountCardFields, { save, fallbackError: "تعذّر حفظ البطاقة. أعيدي المحاولة." });
  const { draft, busy } = card;
  return (
    <DraftSheet title="تخصيص بطاقتي" draft={card} onClose={close} applyTitle="اعتماد البطاقة"
      idle="معاينة مباشرة؛ تُحفظ خيارات البطاقة لهذا الحساب فقط بعد مراجعة التغييرات."
      note="المعاينة تعرض البطاقة الجديدة الآن، لكنها لا تُحفظ قبل الاعتماد.">
      {preview(draft)}
      <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="شكل البطاقة">
        {(Object.keys(accountCardStyles) as AccountCardOptions["style"][]).map((style) =>
          <Chip key={style} title={accountCardStyles[style]} radio active={draft.style === style} disabled={busy} onPress={() => card.set({ ...draft, style })} />)}
      </View>
      {draft.style !== "minimal" && <View style={styles.groupBody}>
        {accountCardRows.map(([key, title], index) =>
          <View key={key} style={[styles.row, index > 0 && styles.separator]}>
            <Txt style={styles.rowText}>{title}</Txt>
            <Switch value={draft[key]} accessibilityLabel={`إظهار ${title} في بطاقتي`} disabled={busy}
              onValueChange={(value) => card.set((now) => ({ ...now, [key]: value }))} />
          </View>)}
      </View>}
    </DraftSheet>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  choices: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  page: { padding: space.md, gap: space.lg, paddingBottom: space.xl },
  profileRow: { ...rtlRow, gap: space.md },
  avatar: { height: 64, width: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft, overflow: "hidden" },
  hero: { borderRadius: radius.xl, padding: space.lg, gap: space.xs },
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.75 },
  group: { gap: space.xs },
  groupTitle: { paddingHorizontal: space.sm },
  groupBody: { backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, overflow: "hidden" },
  separator: { borderTopWidth: 1, borderColor: color.line },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 8, paddingHorizontal: space.md, paddingVertical: space.sm },
  rowIcon: { width: 36, height: 36, borderRadius: radius.sm, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  rowIconDanger: { backgroundColor: color.dangerSoft },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
}));

function Notifications() {
  const color = usePalette();
  const [state, setState] = useState<{ configured: boolean; bound: boolean; permission: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retryEnabled, setRetryEnabled] = useState(false);
  const running = useRef(false);
  useEffect(() => {
    let active = true;
    const inspect = () => { void push.status().then((s) => { if (active) { setState(s); pushStatus.set(s); } }).catch(() => {}); };
    inspect();
    const listener = AppState.addEventListener("change", (status) => { if (status === "active") inspect(); });
    return () => { active = false; listener.remove(); };
  }, []);
  const toggle = async (enabled = !state?.bound) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setRetryEnabled(enabled);
    try {
      if (enabled) await push.enable();
      else await push.disable();
    } catch (e) {
      setError(notificationProblem(e));
    } finally {
      // Native cleanup can complete before a later surface update fails. Show the
      // actual binding, and retry the requested operation rather than flipping it.
      // The animated bell shows the same state (muted, or refused by the phone).
      await push.status().then((s) => { setState(s); pushStatus.set(s); }).catch(() => {});
      running.current = false;
      setBusy(false);
    }
  };
  // A settings row with a switch, like the other preferences. The explanation stays in its detail line.
  const detail = !state ? "جارٍ التحقق…" : !state.configured ? "غير مهيأة في هذا الإصدار"
    : state.bound ? "مفعّلة على هذا الهاتف: رقم الطلب وحالته فقط" : "عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه";
  return (
    <View style={{ gap: space.xs }}>
      <SettingsGroup title="الإشعارات">
        <SettingsRow icon={Bell} title="إشعارات الطلبات" detail={detail} busy={busy} trailing={
          <Switch accessibilityLabel="إشعارات الطلبات" disabled={!state?.configured || busy} value={!!state?.bound}
            onValueChange={() => void toggle()} trackColor={{ true: color.brand, false: color.lineStrong }} />} />
      </SettingsGroup>
      {!!error && <Banner tone="danger" message={error} action={{ title: "إعادة المحاولة", onPress: () => void toggle(retryEnabled) }} />}
    </View>
  );
}

