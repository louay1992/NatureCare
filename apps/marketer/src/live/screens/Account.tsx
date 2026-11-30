import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Gift, Bell, ChevronLeft, EyeOff, LayoutGrid, LogOut, Palette, ReceiptText, RefreshCw, SlidersHorizontal, TrendingUp, UserRound, Users, Wallet, type LucideIcon } from "lucide-react-native";
import { Banner, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { orderProfit, type Order, type Profile } from "../model";
import { push } from "../push";
import { avatarUrl, loadWallet, marketerAccount } from "../account";
import { rtlRow } from "../storefront/controls";
import { priceDisplayLabels } from "../storefront/pricing";
import type { StorefrontOptions } from "../storefront/preferences";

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

export function AccountScreen({ profile, orders, hideAmounts, amountsLocked = false, setHideAmounts, onRefresh, onLogout, busy, version, openSettings, openCustomers, openWallet, openPickups, openProgramme, customize, appearance, revised, storefront, openStorefrontSettings }: {
  profile: Profile; orders: Order[]; hideAmounts: boolean; amountsLocked?: boolean; setHideAmounts: (v: boolean) => void;
  onRefresh: () => void; onLogout: () => void; busy: boolean; version: string;
  openSettings: () => void; openCustomers: () => void; openWallet: () => void; openPickups: () => void; openProgramme: () => void; customize: () => void; appearance: () => void; revised?: number;
  storefront: StorefrontOptions; openStorefrontSettings: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const live = orders.filter((o) => !["cancelled", "returned", "delivered"].includes(o.status));
  const expected = live.reduce((a, o) => a + orderProfit(o).profit, 0);
  const [wallet, setWallet] = useState<{ balance: number; held: number } | null>(null);
  const [photo, setPhoto] = useState<string>();
  useEffect(() => {
    let active = true;
    void marketerAccount().then((account) => avatarUrl(account.avatar_path)).then((url) => { if (active) setPhoto(url); }).catch(() => {});
    loadWallet().then((s) => active && setWallet(s ? { balance: s.balance, held: s.held } : null)).catch(() => {});
    return () => { active = false; };
  }, [revised]);
  const hide = (n: number) => (hideAmounts || amountsLocked ? "••••" : formatMoney(n));
  const shortcutsFirst = storefront.accountLayout === "shortcuts";
  const earnings = (
    <SettingsGroup title="أرباحي">
      <SettingsRow icon={Wallet} title="الرصيد المتاح" label="الرصيد وكشف الحركات" value={wallet ? hide(wallet.balance) : undefined}
        detail={wallet && wallet.held > 0 ? `محجوز ${hide(wallet.held)} · كشف الحركات` : "كشف حركات الرصيد"} onPress={openWallet} />
      <SettingsRow icon={ReceiptText} title="طلبات القبض" detail="إنشاء طلب ومتابعة الطلبات والإيصالات" onPress={openPickups} />
      <SettingsRow title="النقاط والأهداف" icon={Gift} onPress={openProgramme} />
      <SettingsRow icon={TrendingUp} title="ربح الطلبات الجارية" detail="متوقع عند تسليمها" value={hide(expected)} />
    </SettingsGroup>
  );
  const customers = <SettingsRow icon={Users} title="العملاء" detail="سجل زبائنك وطلباتهم" onPress={openCustomers} />;
  return (
    <ScrollView contentContainerStyle={styles.page}>
      {shortcutsFirst && <>{earnings}<SettingsGroup>{customers}</SettingsGroup></>}
      {/* Same hero band as the balance and customer headers, in every theme. */}
      <LinearGradient colors={[color.heroFrom, color.heroTo]} start={{ x: 0.97, y: 0 }} end={{ x: 0, y: 1 }} style={styles.hero}>
        <View style={styles.profileRow}>
          <View style={styles.avatar}>
            {photo ? <Image source={photo} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory"
              accessibilityLabel="الصورة الشخصية" onError={() => setPhoto(undefined)} /> : <UserRound size={28} color={color.brand} />}
          </View>
          <View style={styles.rowText}>
            <Txt kind="title" tone="onHero">{profile.name}</Txt>
            <Txt kind="small" tone="onHero">{[profile.team, profile.province].filter(Boolean).join(" · ")}</Txt>
          </View>
        </View>
      </LinearGradient>
      {!shortcutsFirst && earnings}
      <SettingsGroup title="الحساب">
        <SettingsRow icon={UserRound} title="الملف والأمان" detail="الاسم والصورة ورقم الدخول وكلمة المرور" onPress={openSettings} />
        {!shortcutsFirst && customers}
      </SettingsGroup>
      <Notifications />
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
  const running = useRef(false);
  useEffect(() => {
    let active = true;
    const inspect = () => { void push.status().then((s) => active && setState(s)).catch(() => {}); };
    inspect();
    const listener = AppState.addEventListener("change", (status) => { if (status === "active") inspect(); });
    return () => { active = false; listener.remove(); };
  }, []);
  const toggle = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      if (state?.bound) await push.disable();
      else await push.enable();
      setState(await push.status());
    } catch (e) {
      setError((e as Error).message);
    } finally {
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
      {!!error && <Banner tone="danger" message={error} />}
    </View>
  );
}

