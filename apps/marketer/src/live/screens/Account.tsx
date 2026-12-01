import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Gift, Bell, ChevronLeft, EyeOff, LayoutGrid, LogOut, Palette, ReceiptText, RefreshCw, SlidersHorizontal, TrendingUp, UserRound, Users, Wallet, type LucideIcon } from "lucide-react-native";
import {Card, Banner, Button, Chip, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { orderProfit, type Order, type Profile } from "../model";
import { push } from "../push";
import { avatarUrl, marketerAccount } from "../account";
import { ProfileCard } from "../storefront/ProfileCard";
import type { AccountCardOptions } from "../storefront/accountCard";
import type { Overview } from "../overview";
import { rtlRow, Sheet } from "../storefront/controls";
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

export function AccountScreen({ profile, orders, hideAmounts, amountsLocked = false, setHideAmounts, onRefresh, onLogout, busy, version, openSettings, openCustomers, openWallet, openPersonalShop, openPickups, openProgramme, customize, appearance, revised, storefront, openStorefrontSettings, overview, saveCard }: {
  profile: Profile; orders: Order[]; hideAmounts: boolean; amountsLocked?: boolean; setHideAmounts: (v: boolean) => void;
  onRefresh: () => void; onLogout: () => void; busy: boolean; version: string;
  openSettings: () => void; openCustomers: () => void; openWallet: () => void; openPersonalShop?: () => void; openPickups: () => void; openProgramme: () => void; customize: () => void; appearance: () => void; revised?: number;
  overview: Overview; saveCard: (card: AccountCardOptions) => Promise<void>;
  storefront: StorefrontOptions; openStorefrontSettings: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const live = orders.filter((o) => !["cancelled", "returned", "delivered"].includes(o.status));
  const expected = live.reduce((a, o) => a + orderProfit(o).profit, 0);
  const wallet = overview.wallet;
  const [cardDraft, setCardDraft] = useState<AccountCardOptions>();
  const [cardBusy, setCardBusy] = useState(false);
  const [cardError, setCardError] = useState("");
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
      <SettingsRow title="نادي NatureCare · النقاط والمكافآت" icon={Gift} onPress={openProgramme} />
      {(shortcutsFirst || storefront.accountCard.style === "minimal" || !storefront.accountCard.expected) && <SettingsRow icon={TrendingUp} title="ربح الطلبات الجارية" detail="متوقع عند تسليمها" value={hide(expected)} />}
    </SettingsGroup>
  );
  const customers = <SettingsRow icon={Users} title="العملاء" detail="سجل زبائنك وطلباتهم" onPress={openCustomers} />;
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {shortcutsFirst && <>{earnings}<SettingsGroup>{customers}</SettingsGroup></>}
      <ProfileCard profile={profile} photo={photo} overview={overview} options={storefront.accountCard}
        hidden={hideAmounts} locked={amountsLocked} expected={expected} wallet={openWallet} points={openProgramme}
        customize={() => { setCardError(""); setCardDraft({ ...storefront.accountCard }); }} toggleHidden={() => setHideAmounts(!hideAmounts)} />
      {overview.programme?.preferences?.account_target && overview.programme.target && <Card><Txt kind="caption" tone="brand">مكافأتي القادمة</Txt><Txt kind="heading">{overview.programme.target.name}</Txt><Txt kind="small" tone="soft">{overview.programme.target.available_now?`المتبقي ${Math.max(0,overview.programme.target.points-overview.programme.available)} نقطة`:"الجائزة غير متاحة حالياً"}</Txt><Button title="متابعة هدفي" small variant="secondary" onPress={openProgramme}/></Card>}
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
      {cardDraft && <Sheet title="تخصيص بطاقتي" onClose={() => setCardDraft(undefined)} busy={cardBusy} footer={<>
        {!!cardError && <Banner tone="danger" message={cardError} />}
        <Button title="اعتماد البطاقة" loading={cardBusy} onPress={() => {
          if (cardBusy) return;
          setCardBusy(true); setCardError("");
          void saveCard(cardDraft).then(() => setCardDraft(undefined)).catch(() => setCardError("تعذّر حفظ البطاقة. أعيدي المحاولة."))
            .finally(() => setCardBusy(false));
        }} />
        <Button title="تجاهل التغييرات" variant="ghost" disabled={cardBusy} onPress={() => setCardDraft(undefined)} />
      </>}>
        <Txt kind="small" tone="soft">معاينة مباشرة؛ تُحفظ خيارات البطاقة لهذا الحساب فقط بعد الاعتماد.</Txt>
        <ProfileCard preview profile={profile} photo={photo} overview={overview} options={cardDraft} hidden={hideAmounts} locked={amountsLocked}
          expected={expected} wallet={() => {}} points={() => {}} />
        <View style={{ ...rtlRow, flexWrap: "wrap", gap: space.sm }}>
          {([['wallet', 'بطاقة الأرصدة'], ['classic', 'الملف والأرصدة'], ['minimal', 'مختصرة']] as const).map(([style, title]) =>
            <Chip key={style} title={title} radio active={cardDraft.style === style} onPress={() => setCardDraft({ ...cardDraft, style })} />)}
        </View>
        {cardDraft.style !== "minimal" && ([['balance', 'الرصيد المالي'], ['points', 'رصيد النقاط'], ['held', 'المحجوز للقبض'], ['expected', 'ربح الطلبات الجارية']] as const).map(([key, title]) =>
          <View key={key} style={styles.row}><Txt style={styles.rowText}>{title}</Txt><Switch value={cardDraft[key]} accessibilityLabel={`إظهار ${title} في بطاقتي`} disabled={cardBusy}
            onValueChange={(value) => setCardDraft({ ...cardDraft, [key]: value })} /></View>)}
      </Sheet>}
    </ScrollView>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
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
    const inspect = () => { void push.status().then((s) => active && setState(s)).catch(() => {}); };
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
      await push.status().then(setState).catch(() => {});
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

