import type { Entry } from "../management/types";
import { SalesMetrics } from "../management/Entry";
import {RewardRing} from "../../design/interaction/RewardRing";
import {rewardProgress} from "../../design/interaction/values";
import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { usePortalInset } from "../plus/portal/PortalHost";
import { ActivityIndicator, AppState, Platform, Pressable, StyleSheet, View } from "react-native";
import { waitingText } from "../customerChats/inbox";
import { Gift, Bell, ChevronLeft, EyeOff, LayoutGrid, LogOut, MessageCircleMore, Palette, ReceiptText, RefreshCw, SlidersHorizontal, Smartphone, Settings, ShieldCheck, Store, TrendingUp, UserRound, Users, Wallet, type LucideIcon } from "lucide-react-native";
import {Card, Banner, Button, Chip, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { continuous, font, radius, space, touch } from "../../design/tokens";
import { AccountJewel } from "../../design/icons/JasmineAccountLayers";
import { JasmineIcon, type JasmineMark } from "../../design/JasmineIcon";
import { usePalette, themedStyles, useJasmine } from "../../design/Theme";
import { formatMoney } from "../../design/format";
import { orderProfit, type Order, type Profile } from "../model";
import { push, type PushState } from "../push";
import { openPushSheet } from "../web/PushSheet";
import { place as pushPlace } from "../web/webPush";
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
import { BrandIcon, useAppActive, useIconStyle, useSignal, useVisit } from "../../design/icons";
import type { AccountIconOptions } from "../../design/icons/account-brand";
import { createRowStage, RowStageProvider, useRowMotion } from "../../design/icons/rows";
import { alertMode, alertsReducer, initialAlerts, initialRefresh, refreshReducer, themeDot, type LogoutState } from "../../design/icons/account-states";
import { themeNames } from "../../design/palettes";
import { deliveredCustomers } from "../storefront/orderHistory";
import { SIMULATED_PUSH_STATUS } from "../storefront/NotificationBell";
import { DeputySpaceSection } from "./DeputySpace";
const rowClamp = Platform.OS === "web" ? undefined : 2;

const accountMarks: Partial<Record<AccountIconOptions["name"], JasmineMark>> = {
  wallet: "wallet", receipt: "ticket", gift: "gift", trend: "chart", profile: "account", customers: "people",
  orderAlerts: "bell", palette: "palette", sliders: "sliders", grid: "grid", amounts: "eye", refresh: "repeat", logout: "exit",
};

type RowBrand = AccountIconOptions extends infer P ? P extends unknown ? Omit<P, "entrance" | "pre" | "seen"> : never : never;

// One settings row: icon, title, optional detail, and a chevron when it opens something. With `brand`, «متحرّك وتفاعلي»
// draws the family's icon in the same box (entering once per visit when the row is first seen, see rows.tsx);
// «كلاسيكي» keeps exactly the icon and chevron below.
function SettingsRow({ icon: Icon, brand, item, quietBusy = false, title, label, detail, value, onPress, danger, busy, disabled = false, numericDetail = false, trailing }: {
  icon: LucideIcon; title: string; label?: string; detail?: string; value?: string; onPress?: () => void; danger?: boolean; trailing?: React.ReactNode;
  /** This row's own operation runs: the spinner replaces the trailing (classic) and the row cannot be pressed again. */
  busy?: boolean;
  /** Another operation runs: the row is dimmed and cannot be pressed, without a spinner (it is not the one working). */
  disabled?: boolean;
  /** The detail line carries a figure that changes (the held amount): tabular digits keep its width. */
  numericDetail?: boolean;
  /** The row's icon in both styles (BrandIcon). */
  brand?: RowBrand;
  /** Its key in the visit's entrance memory (defaults to the icon's name). */
  item?: string;
  /** «متحرّك وتفاعلي» only: the icon itself shows this row's waiting, so the spinner does not replace the trailing. */
  quietBusy?: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  const jasmine = useJasmine();
  const art = brand ? accountMarks[brand.name] : Icon === Store ? "store" : Icon === MessageCircleMore ? "chat"
    : Icon === Users ? "team" : Icon === Smartphone ? "phone" : Icon === ShieldCheck ? "secure" : Icon === Settings ? "gear" : undefined;
  const animated = useIconStyle() === "animated" && !!brand;
  const anchor = useRef<React.ComponentRef<typeof View>>(null);
  const motion = useRowMotion(animated ? item ?? brand?.name : undefined, anchor);
  const tint = danger ? color.danger : color.brand;
  const body = (pressed: boolean) => (
    <>
      <View ref={anchor} style={[styles.rowIcon, danger && styles.rowIconDanger]}>
        {jasmine && art && (!brand || !animated) ? <JasmineIcon name={art} size={27} />
        : brand ? <AccountJewel.Provider value={jasmine ? brand.name : null}>
        <BrandIcon {...brand} {...motion} classic={{ draw: () => <Icon size={19} color={tint} /> }} size={jasmine ? 27 : 20} color={tint}
            halo={danger ? color.dangerSoft : color.brandSoft} pressed={pressed} />
        </AccountJewel.Provider>
        : <Icon size={19} color={tint} />}</View>
      <View style={styles.rowText}>
        {/* Safari's engine misplaces the line-clamp ellipsis in Arabic that carries a Latin run («iPhone», «NatureCare»):
            on the web these short sentences wrap whole instead. */}
        <Txt style={danger ? [styles.bold, { color: color.danger }] : styles.bold} numberOfLines={rowClamp}>{title}</Txt>
        {!!detail && <Txt kind="caption" tone="soft" numberOfLines={rowClamp} numeric={numericDetail}>{detail}</Txt>}
      </View>
      {/* A balance or a profit that changes on a refresh or when shown again: tabular digits keep the row still. */}
      {!!value && <Txt kind="small" tone="brand" style={styles.bold} numberOfLines={1} numeric>{value}</Txt>}
      {busy && !(animated && quietBusy) ? <ActivityIndicator color={color.brand} /> : trailing ?? (onPress && (brand
        ? <BrandIcon name="chevron" classic={{ draw: () => <ChevronLeft size={18} color={color.inkSoft} /> }} size={18} color={color.inkSoft} pressed={pressed} />
        : <ChevronLeft size={18} color={color.inkSoft} />))}
    </>
  );
  if (!onPress) return <View style={styles.row} accessible={!trailing} accessibilityLabel={trailing ? undefined : [title, value, detail].filter(Boolean).join("، ")}>{body(false)}</View>;
  return (
    // aria-*: the web build does not pass accessibilityState on, and the browser's screen reader reads these.
    <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} accessibilityState={{ busy, disabled: busy || disabled }} aria-busy={!!busy} aria-disabled={!!(busy || disabled)}
      disabled={busy || disabled} onPress={onPress}
      style={({ pressed }) => [styles.row, disabled && !busy && styles.dimmed, pressed && styles.pressed]}>{({ pressed }) => body(pressed)}</Pressable>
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

export function AccountScreen({ appTools, salesAccess, teamAccess, owner = "", active = true, openLevel, openRewards, profile, orders, hideAmounts, amountsLocked = false, setHideAmounts, onRefresh, onLogout, busy, version, openSettings, openCustomers, openShowcase, openChats, chatsUnread = 0, openWallet, openTelecom, openPersonalShop, openPickups, openProgramme, customize, appearance, revised, storefront, openStorefrontSettings, overview, saveCard, secured = false, appliedTheme, leaving }: {
  /** The signed-in account: the living rank remembers what she has already seen per account. */
  owner?: string;
  appTools?: React.ReactNode;
  salesAccess?: Entry;
  /** «حسابي» is on screen (a real visit when it turns true); the tab stays mounted while hidden. */
  active?: boolean;
  /** «مستواي» in NatureCare Plus (in «مكافآتي»), from «رتبتي». */
  openLevel?: () => void;
  /** «مكافآتي» › the store in NatureCare Plus: the points on her card and her next reward. */
  openRewards?: () => void;
  profile: Profile; orders: Order[]; hideAmounts: boolean; amountsLocked?: boolean; setHideAmounts?: (v: boolean) => void;
  /** Starts the refresh and resolves with whether it succeeded (the animated refresh icon ends with a check or a
   *  warning); null when the press was turned away because another operation is running (no result at all). */
  onRefresh: () => void | null | Promise<boolean>; onLogout: () => void; busy: boolean; version: string;
  openSettings: (view?: "security" | "storage") => void; openCustomers: () => void; openShowcase?: () => void; /** «محادثات الزبائن», where the server has them; the conversations with something unread. */ openChats?: () => void; chatsUnread?: number; openWallet: () => void; openTelecom?: () => void; openPersonalShop?: () => void; openPickups: () => void; openProgramme: () => void; customize: () => void; appearance: () => void; revised?: number;
  overview: Overview; saveCard: (card: AccountCardOptions) => Promise<void>;
  teamAccess?: { name: string; open: () => void; configure: () => void };
  storefront: StorefrontOptions; openStorefrontSettings: () => void;
  /** A protection of this phone is really on (the animated profile icon shows its lock only then). */
  secured?: boolean;
  /** The colours she applied (not a preview): the animated palette's gold dot stands on them. */
  appliedTheme?: string;
  /** Her sign-out as the confirmation sheet runs it (the animated door only completes after a confirmed success). */
  leaving?: LogoutState;
}) {
  // Room for the floating NatureCare Plus mark at rest, so it never covers the first or last row (plus/portal).
  const inset = usePortalInset();
  const jasmine = useJasmine();
  const color = usePalette();
  const styles = useStyles();
  // «متحرّك وتفاعلي»: the rows enter once per real visit when first seen, in one wave (rows.tsx). Classic: nothing.
  const animatedIcons = useIconStyle() === "animated";
  const visitCount = useVisit("account", active);
  const appActive = useAppActive();
  const [stage] = useState(createRowStage);
  const scrollRef = useRef<React.ComponentRef<typeof RankScrollView>>(null);
  const rowsLive = animatedIcons && active && appActive;
  const visit = visitCount ? `account:${visitCount}` : undefined;
  useEffect(() => { stage.setScroll(() => scrollRef.current); stage.set(visit, rowsLive); }, [stage, visit, rowsLive]);
  useEffect(() => () => stage.stop(), [stage]);
  const stageValue = useMemo(() => (animatedIcons ? { stage, visit, live: rowsLive } : null), [animatedIcons, stage, visit, rowsLive]);
  const customerPhones = useMemo(() => deliveredCustomers(orders).map((customer) => customer.phone), [orders]);
  // Her refresh from this row: the animated icon turns only while it runs, then checks or keeps a warning until the next
  // try. A press turned away (another operation runs) shows no result. Text and announcements are classic's, unchanged.
  // `refreshing` (both styles) is this row's own refresh: only this row waits on it; the sign-out row is just dimmed.
  const [refreshState, dispatchRefresh] = useReducer(refreshReducer, initialRefresh);
  const [refreshing, setRefreshing] = useState(false);
  const refreshRun = useRef(0);
  const refreshNow = () => {
    const asked = onRefresh();
    if (!asked) return;
    const id = ++refreshRun.current;
    setRefreshing(true);
    if (animatedIcons) dispatchRefresh({ type: "start", id });
    const end = (ok: boolean) => {
      if (refreshRun.current === id) setRefreshing(false);
      if (animatedIcons) dispatchRefresh({ type: "end", id, ok });
    };
    void asked.then(end, () => end(false));
  };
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
  const target=overview.programme?.target;
  const earned=overview.programme?.available??Number.NaN;
  const showRing=!!target && !!rewardProgress(earned,target.points,!!target.available_now&&!hideAmounts&&!amountsLocked);
  const nativeRoom=showRing && Platform.OS!=="web"?{paddingLeft:80}:undefined;
  const hide = (n: number) => (hideAmounts || amountsLocked ? "••••" : formatMoney(n));
  const shortcutsFirst = !salesAccess && storefront.accountLayout === "shortcuts";
  const earnings = (
    <SettingsGroup title="أرباحي">
      <SettingsRow icon={Wallet} brand={{ name: "wallet", balance: wallet?.balance, hidden: hideAmounts || amountsLocked }} title="الرصيد المتاح" label="الرصيد وكشف الحركات" value={shortcutsFirst || storefront.accountCard.style === "minimal" || !storefront.accountCard.balance ? wallet ? hide(wallet.balance) : undefined : undefined}
        detail={wallet && wallet.held > 0 ? `محجوز ${hide(wallet.held)} · كشف الحركات` : "كشف حركات الرصيد"} numericDetail={!!wallet && wallet.held > 0} onPress={openWallet} />
      {openTelecom && <SettingsRow icon={Smartphone} title="خدمات الاتصالات" detail="رصيد وفواتير وكاش · سيرياتيل وMTN" onPress={openTelecom} />}
      <SettingsRow icon={ReceiptText} brand={{ name: "receipt" }} title="طلبات القبض" detail="إنشاء طلب ومتابعة الطلبات والإيصالات" onPress={openPickups} />
      <SettingsRow title="NatureCare Plus" detail="مكافآتي وأهدافي واستثماري" icon={Gift} brand={{ name: "gift" }} onPress={openProgramme} />
      {(shortcutsFirst || storefront.accountCard.style === "minimal" || !storefront.accountCard.expected) && <SettingsRow icon={TrendingUp} brand={{ name: "trend" }} title="ربح الطلبات الجارية" detail="متوقع عند تسليمها" value={hide(expected)} />}
    </SettingsGroup>
  );
  const customers = <SettingsRow icon={Users} brand={{ name: "customers", customers: customerPhones }} title="العملاء" detail="سجل زبائنك وطلباتهم" onPress={openCustomers} />;
  const showcase = openShowcase && <SettingsRow icon={Store} item="showcase" title="معرض الزبائن" detail="منتجاتك وأسعارك كما يراها زبائنك" onPress={openShowcase} />;
  const chats = openChats && <SettingsRow icon={MessageCircleMore} item="chats" title="محادثات الزبائن" detail={waitingText(chatsUnread) || "أسئلة زبائن معرضك وردودك"} onPress={openChats} />;
  return (
    <RankStage account={owner} place="account" active={active} rank={rank} trusted={trusted} loading={rankView.loading} failed={rankView.failed} retry={onRefresh} onGoals={openLevel ?? openProgramme}>
    <RowStageProvider value={stageValue}>
    <RankScrollView ref={scrollRef} contentContainerStyle={[styles.page, { paddingTop: space.md + inset.top, paddingBottom: space.xl + inset.bottom }]} scrollEventThrottle={animatedIcons ? 100 : undefined}
      onScroll={animatedIcons ? stage.tick : undefined} onLayout={animatedIcons ? stage.tick : undefined} onContentSizeChange={animatedIcons ? stage.tick : undefined}>
      {shortcutsFirst && <>{earnings}<SettingsGroup>{customers}{showcase}{chats}</SettingsGroup></>}
      <ProfileCard profile={profile} photo={photo} overview={overview} options={storefront.accountCard} rank={rankView}
        salesMetrics={salesAccess && storefront.accountCard.balance && storefront.accountCard.style !== "minimal" ?
          <SalesMetrics entry={salesAccess} masked={hideAmounts || amountsLocked} balance={wallet?.balance} points={overview.programme?.available}
            loading={overview.loading} openPoints={storefront.accountCard.points?(openRewards ?? openProgramme):undefined} pickups={openPickups}/> : undefined}
        hidden={hideAmounts} locked={amountsLocked} expected={expected} wallet={openWallet} points={openRewards ?? openProgramme}
        customize={() => setCardOpen(true)} toggleHidden={setHideAmounts && (() => setHideAmounts(!hideAmounts))} />
      {salesAccess && <View style={[styles.salesBar,{backgroundColor:color.surface,borderColor:color.line}]}>
        <Pressable accessibilityRole="button" onPress={()=>void salesAccess.open(salesAccess.manager?"insights":"inbox")} style={({pressed})=>[styles.salesLink, pressed && {opacity:.68,transform:[{scale:.972}]}]}>
          {jasmine?<JasmineIcon name={salesAccess.manager?"wallet":"chat"} size={23}/>:salesAccess.manager?<Wallet size={19} color={color.brand}/>:<MessageCircleMore size={19} color={color.brand}/>}
          <Txt kind="small" tone="brand" style={{fontFamily:font.bold}}>{salesAccess.manager?"أرباحي من الفرق":"محادثات الإدارة"}</Txt>
          <ChevronLeft size={14} color={color.brand} aria-hidden/>
        </Pressable>
        <View style={{backgroundColor:color.line,height:18,width:1}}/>
        <Pressable accessibilityRole="button" onPress={()=>void salesAccess.open(salesAccess.manager?"invite":"teams")} style={({pressed})=>[styles.salesLink, pressed && {opacity:.68,transform:[{scale:.972}]}]}>
          <Txt kind="small" tone="brand" style={{fontFamily:font.bold}}>{salesAccess.manager?"رمز الإحالة":"أداء فريقي"}</Txt>
          <ChevronLeft size={14} color={color.brand} aria-hidden/>
        </Pressable>
      </View>}
      {overview.programme?.preferences?.account_target && target && <Card>
        {showRing && <RewardRing have={earned} want={target.points}/>}
        <Txt kind="caption" style={nativeRoom} tone="brand">مكافأتي القادمة</Txt>
        <Txt kind="heading" style={nativeRoom}>{rewardLabel(target.name,target.kind,hideAmounts||amountsLocked)}</Txt>
        <Txt kind="small" style={nativeRoom} tone="soft" numeric>{target.available_now?
          hideAmounts||amountsLocked ? "المتبقي •••• نقطة" : `المتبقي ${Math.max(0,target.points-earned)} نقطة`
          :"الجائزة غير متاحة حالياً"}</Txt>
        <Button title="متابعة هدفي" small variant={nativeRoom?"primary":"secondary"} onPress={openRewards??openProgramme}/>
      </Card>}
      {(overview.walletError || overview.pointsError) && <Banner tone="warning" message="تعذّر تحديث بعض الأرصدة؛ قد تكون القيم المعروضة من آخر تحديث." action={{ title: "إعادة المحاولة", onPress: onRefresh }} />}
      {!shortcutsFirst && earnings}
      {salesAccess?.manager && <SettingsGroup title="إدارة المبيعات">
        <SettingsRow title="فرقي" icon={Users} onPress={()=>void salesAccess.open("teams")}/>
        <SettingsRow title="محادثات الإدارة" icon={MessageCircleMore} onPress={()=>void salesAccess.open("inbox")}/>
      </SettingsGroup>}
      <DeputySpaceSection active={active} hidden={hideAmounts || amountsLocked} refreshKey={overview} />
      <SettingsGroup title="الحساب">
        {teamAccess && <SettingsRow icon={Users} title="فتح فريقي" onPress={teamAccess.open} />}
        <SettingsRow icon={UserRound} brand={{ name: "profile", secured }} title="الملف الشخصي" detail="الصورة والاسم ورقم الموبايل" onPress={() => openSettings()} />
        <SettingsRow icon={ShieldCheck} title="الأمان" detail="كلمة المرور وحماية الجهاز" onPress={() => openSettings("security")} />
        <SettingsRow icon={Settings} title="الإعدادات" detail="التخزين وتوفير البيانات" onPress={() => openSettings("storage")} />
        {!shortcutsFirst && customers}
        {!shortcutsFirst && showcase}
        {!shortcutsFirst && chats}
      </SettingsGroup>
      {appTools}
      <Notifications />
      {openPersonalShop && <SettingsGroup title="التسوّق من رصيدي"><SettingsRow icon={Wallet} brand={{ name: "wallet" }} item="wallet-personal" title="طلب لنفسي" detail="المنتجات والتوصيل من رصيدك، دون ربحك" onPress={openPersonalShop} /></SettingsGroup>}
      <SettingsGroup title="التفضيلات">
        {teamAccess && <SettingsRow icon={Users} title="الوصول إلى فريقي" detail={teamAccess.name} onPress={teamAccess.configure} />}
        <SettingsRow icon={Palette} brand={{ name: "palette", theme: appliedTheme ?? "nature", dot: themeDot(appliedTheme ?? "nature", themeNames) }} title="مظهر التطبيق" onPress={appearance} />
        <SettingsRow icon={SlidersHorizontal} brand={{ name: "sliders", options: storefront }} title="تفضيلات العرض" detail={priceDisplayLabels[storefront.priceDisplay]} onPress={openStorefrontSettings} />
        <SettingsRow icon={LayoutGrid} brand={{ name: "grid" }} title="تخصيص بطاقات الرئيسية" onPress={customize} />
        <SettingsRow icon={EyeOff} brand={{ name: "amounts", closed: hideAmounts || amountsLocked }} title="إخفاء المبالغ والأرباح" detail={amountsLocked ? "المبالغ مخفية أيضاً بسبب قفل المحفظة" : undefined} trailing={
          <Switch accessibilityLabel="إخفاء المبالغ والأرباح" disabled={!setHideAmounts} value={hideAmounts} onValueChange={setHideAmounts} trackColor={{ true: color.brand, false: color.lineStrong }} />} />
      </SettingsGroup>
      <SettingsGroup>
        <SettingsRow icon={RefreshCw} brand={{ name: "refresh", state: refreshState }} quietBusy={refreshState.phase === "loading"} title="تحديث بيانات الحساب والكتالوج"
          busy={refreshing} disabled={busy} onPress={refreshNow} />
        <SettingsRow icon={LogOut} brand={{ name: "logout", phase: leaving?.phase, seq: leaving?.seq }} title="تسجيل الخروج" danger
          busy={leaving?.phase === "leaving"} disabled={busy} onPress={onLogout} />
      </SettingsGroup>
      {/* Support asks for the version: it can be long-pressed and copied. */}
      <Txt kind="caption" tone="faint" style={{ textAlign: "center" }} selectable>{version}</Txt>
      {cardOpen && <CardSettings current={storefront.accountCard} save={saveCard} close={() => setCardOpen(false)}
        preview={(options) => <ProfileCard preview profile={profile} photo={photo} overview={overview} options={options} rank={rankView} hidden={hideAmounts} locked={amountsLocked}
          expected={expected} wallet={() => {}} points={() => {}} />} />}
    </RankScrollView>
    </RowStageProvider>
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
  salesBar:{ ...rtlRow,borderWidth:1,borderRadius:18,minHeight:52,alignItems:"center" },
  salesLink:{ ...rtlRow,flex:1,justifyContent:"center",alignItems:"center",minHeight:48,gap:4,flexWrap:"wrap",padding:3 },
  choices: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  page: { padding: space.md, gap: space.lg, paddingBottom: space.xl },
  profileRow: { ...rtlRow, gap: space.md },
  avatar: { height: 64, width: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft, overflow: "hidden" },
  hero: { borderRadius: radius.xl, padding: space.lg, gap: space.xs },
  bold: { fontFamily: font.bold },
  pressed: { opacity: 0.75 },
  dimmed: { opacity: 0.55 },
  group: { gap: space.xs },
  groupTitle: { paddingHorizontal: space.sm },
  groupBody: { backgroundColor: color.surface, borderRadius: radius.lg, ...continuous, borderWidth: 1, borderColor: color.line, overflow: "hidden" },
  separator: { borderTopWidth: 1, borderColor: color.line },
  row: { ...rtlRow, gap: space.md, minHeight: touch + 8, paddingHorizontal: space.md, paddingVertical: space.sm },
  rowIcon: { width: 36, height: 36, borderRadius: radius.sm, ...continuous, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  rowIconDanger: { backgroundColor: color.dangerSoft },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
  webBadgeRow: { ...rtlRow, gap: space.xs, flexShrink: 0 },
  webBadge: { borderRadius: radius.pill ?? 999, paddingHorizontal: space.sm, paddingVertical: 2, maxWidth: 120 },
}));

function Notifications() {
  const color = usePalette();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retryEnabled, setRetryEnabled] = useState(false);
  const running = useRef(false);
  // The animated bell of this row: the real binding, the waiting while the phone answers, the answer.
  const [alerts, dispatchAlerts] = useReducer(alertsReducer, undefined, () => initialAlerts());
  useEffect(() => {
    let active = true;
    const inspect = () => { void push.status().then((s) => { if (active) { setState(s); pushStatus.set(s); dispatchAlerts({ type: "status", mode: alertMode(s) }); } }).catch(() => {}); };
    inspect();
    const listener = AppState.addEventListener("change", (status) => { if (status === "active") inspect(); });
    // Web reviews only (the browser has no notifications): the review stands in the phone's state. The event carries
    // it, as for the header bell (which sets the shared status itself, so this row never overwrites it).
    const web = globalThis as unknown as { addEventListener?: Window["addEventListener"]; removeEventListener?: Window["removeEventListener"] };
    const simulate = (event: Event) => {
      const detail = (event as CustomEvent<{ configured?: unknown; bound?: unknown; permission?: unknown }>).detail;
      const s = { configured: detail?.configured === true, bound: detail?.bound === true, permission: String(detail?.permission ?? "unavailable") };
      if (active) { setState(s); dispatchAlerts({ type: "status", mode: alertMode(s) }); }
    };
    if (Platform.OS === "web") web.addEventListener?.(SIMULATED_PUSH_STATUS, simulate);
    return () => { active = false; listener.remove(); if (Platform.OS === "web") web.removeEventListener?.(SIMULATED_PUSH_STATUS, simulate); };
  }, []);
  // One source for every surface: the header bell, «تفعيل إشعارات التوصيل» in the display preferences and, on the web
  // app, the notifications sheet set the shared status; the row follows it while the tab stays mounted (an Android
  // permission dialog never sends the app to the background, and a permission already granted shows none at all).
  const shared = useSignal(pushStatus);
  useEffect(() => {
    if (!shared || running.current) return;
    setState(shared as PushState);
    dispatchAlerts({ type: "status", mode: alertMode(shared) });
  }, [shared]);
  const toggle = async (enabled = !state?.bound) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setRetryEnabled(enabled);
    dispatchAlerts({ type: "start", enable: enabled });
    let ok = true;
    let mode = alertMode(state);
    try {
      if (enabled) await push.enable();
      else await push.disable();
    } catch (e) {
      ok = false;
      setError(notificationProblem(e));
    } finally {
      // Native cleanup can complete before a later surface update fails. Show the
      // actual binding, and retry the requested operation rather than flipping it.
      // The animated bell shows the same state (muted, or refused by the phone).
      await push.status().then((s) => { setState(s); pushStatus.set(s); mode = alertMode(s); }).catch(() => {});
      dispatchAlerts({ type: "end", ok, mode });
      running.current = false;
      setBusy(false);
    }
  };
  // The web app (a browser's real state, never a review's stand-in): the row opens the notifications sheet, which
  // explains, asks the browser from her tap, and guides an iPhone tab to the home-screen app first.
  if (Platform.OS === "web" && state?.web) return <WebNotifications state={state} alerts={alerts} busy={busy} error={error}
    turnOff={() => void toggle(false)} retry={() => void toggle(retryEnabled)} />;
  // A settings row with a switch, like the other preferences. The explanation stays in its detail line.
  const detail = !state ? "جارٍ التحقق…" : !state.configured ? "غير مهيأة في هذا الإصدار"
    : state.bound ? "مفعّلة على هذا الهاتف: رقم الطلب وحالته فقط" : "عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه";
  return (
    <View style={{ gap: space.xs }}>
      <SettingsGroup title="الإشعارات">
        <SettingsRow icon={Bell} brand={{ name: "orderAlerts", state: alerts }} quietBusy title="إشعارات الطلبات" detail={detail} busy={busy} trailing={
          <Switch accessibilityLabel="إشعارات الطلبات" disabled={!state?.configured || busy} value={!!state?.bound}
            onValueChange={() => void toggle()} trackColor={{ true: color.brand, false: color.lineStrong }} />} />
      </SettingsGroup>
      {!!error && <Banner tone="danger" message={error} action={{ title: "إعادة المحاولة", onPress: () => void toggle(retryEnabled) }} />}
    </View>
  );
}

/** «إشعارات الطلبات» on the web app: the row says what this browser does now and opens the notifications sheet
 *  (web/PushSheet.tsx). Turning them on always goes through the sheet (what she receives, then the browser's question
 *  from her tap); turning them off is the switch, at once. */
function WebNotifications({ state, alerts, busy, error, turnOff, retry }: {
  state: PushState; alerts: ReturnType<typeof initialAlerts>; busy: boolean; error: string; turnOff: () => void; retry: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const ready = state.configured && state.permission !== "denied";
  // A tab: «هذا المتصفح»; the home-screen app and the installed app: the device (iOS asks itself).
  const place = useMemo(() => pushPlace(), []);
  const tab = place.asker === "المتصفح";
  const detail = state.web === "install" ? "على iPhone تصل بعد إضافة التطبيق إلى الشاشة الرئيسية"
    : state.web === "update" ? "تحتاج iOS 16.4 أو أحدث"
      : state.web === "inapp" ? "افتحي التطبيق في المتصفح لتفعيلها"
        : !state.configured ? "هذا المتصفح لا يستقبل الإشعارات"
          : state.permission === "denied" ? `مرفوضة في إعدادات ${tab ? "المتصفح" : place.asker}: اضغطي لخطوات السماح`
            : state.bound ? `مفعّلة على ${place.here}: رقم الطلب وحالته فقط` : "عند تغيّر حالة طلباتك، دون اسم الزبون أو رقمه";
  const badge = state.web === "install" ? "تحتاج الإضافة" : state.permission === "denied" ? "مرفوضة" : !state.configured ? "غير متاحة" : null;
  const tone = state.permission === "denied" ? { ink: color.warning, fill: color.warningSoft } : { ink: color.brand, fill: color.brandSoft };
  return (
    <View style={{ gap: space.xs }}>
      <SettingsGroup title="الإشعارات">
        <SettingsRow icon={Bell} brand={{ name: "orderAlerts", state: alerts }} quietBusy title="إشعارات الطلبات" detail={detail} busy={busy}
          onPress={openPushSheet} trailing={ready
            ? <Switch accessibilityLabel="إشعارات الطلبات" disabled={busy} value={state.bound}
                onValueChange={(on) => { if (on) openPushSheet(); else turnOff(); }} trackColor={{ true: color.brand, false: color.lineStrong }} />
            : <View style={styles.webBadgeRow}>
                {!!badge && <View style={[styles.webBadge, { backgroundColor: tone.fill }]}><Txt kind="caption" style={[styles.bold, { color: tone.ink }]} numberOfLines={1}>{badge}</Txt></View>}
                <ChevronLeft size={18} color={color.inkSoft} />
              </View>} />
      </SettingsGroup>
      {!!error && <Banner tone="danger" message={error} action={{ title: "إعادة المحاولة", onPress: retry }} />}
    </View>
  );
}
