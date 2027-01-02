// Additional team workspace above the shared storefront. Closing this surface
// uncovers the original screen and its still-mounted cart, not a second seller.
import {SendReward} from "../../design/interaction/Artwork";
import React, { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { BackHandler, Platform, ScrollView, useWindowDimensions, View } from "react-native";
import { ClipboardList, Hourglass, House, ShoppingBag, Settings2, UsersRound, ChevronRight, Eye, EyeOff, XCircle } from "lucide-react-native";
import { ActionTabBar, Segmented, ScreenTransition, StatePanel } from "@naturecare/ui";
import { KitTheme } from "../../design/KitBridge";
import { WEB_COLUMN } from "../../design/webColumn";
import { ActionPressable as Pressable } from "../../design/ActionPressable";
import { JasmineBar } from "../../design/JasmineBar";
import { usePalette, useCorners, useJasmine } from "../../design/Theme";
import { Button, Txt } from "../../design/kit";
import { TeamBloom } from "./TeamMotion";
import { TeamBoard } from "./TeamBoard";
import { accountReads } from "./accountReads";
import { TeamScroll } from "./TeamScroll";
import { VoucherLog } from "./VoucherLog";
import { useFeedback } from "../../design/Feedback";
import { formatDate } from "../../design/format";
import { space, touch, font } from "../../design/tokens";
import { vault } from "../vault";
import type { TeamRoute } from "../storefront/noticePresentation";
import { useTeamTap } from "../storefront/useTeamFlip";
import { TeamPicker } from "./TeamPicker";
import { TeamCodes } from "./TeamCodes";
import { useTeamDashboard } from "./teamDashboard";
import { supervisor, type MemberFilter, type OrderState, type SupervisorSession } from "./data";
import { useLoad } from "./useLoad";
import { pendingMoney, type MoneyStore } from "./moneyDraft";
import { HomeTab, OrdersTab, TeamTab, type Period } from "./tabs";
import { TeamRecord } from "./TeamRecords";
import { MemberScreen } from "./MemberScreen";
import { useWebBack } from "../web/history";
import { AccountTab } from "./AccountTab";
import { EarningsScreen } from "./EarningsScreen";
import { StatementScreen } from "./StatementScreen";
import { PointsScreen } from "./PointsScreen";
import { TeamShowcases } from "./TeamShowcases";
import { TeamShowcaseView } from "./TeamShowcaseView";
import { Problem } from "./parts";

type Tab = "home" | "orders" | "team" | "account";
type Screen = { k: "order" | "decision"; id: string; team: string } | { k: "member"; id: string; intent?: "reward" | "report" } | { k: "earnings"; team: string | null } | { k: "statement" } | { k: "points" | "board" | "showcases" } | { k: "showcase"; id: string; name: string } | null;

type Props = Pick<import("../Shell").TeamControls, "returnHome" | "openChallenges" | "tabMode" | "navSwipe"> & { teamVisit?: number; flip?: boolean; shortcut?: import("../storefront/teamAccess").TeamShortcut; orderDensity?: "compact" | "detailed"; walletLinks?: import("../Shell").TeamControls["walletLinks"]; catalog?: import("../model").Catalog; destination?: TeamRoute; owner: string; close: () => void; newOrder: () => void; openRewards: () => void; hidden: boolean; setHidden: (v: boolean) => void;
  logout: () => void; onInvalid: () => void };
export function SupervisorApp(props: Props) {
  // Read the shop's current palette, corner and font preferences directly, even
  // on the first frame and in sheets. Keep the existing toast host.
  const palette = usePalette();
  return <KitTheme><View style={[{ flex: 1, backgroundColor: palette.ivory },
    Platform.OS === "web" && { width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" }]} testID="team-workspace">
    <TeamWorkspace {...props} />
  </View></KitTheme>;
}

function TeamWorkspace(props: Props) {
  const { owner, close, logout, onInvalid } = props;
  const session = useLoad(() => supervisor.session(), owner);
  const pending = !session.data || session.data.state !== "active" || !session.data.teams?.length;
  useEffect(() => {
    if (!pending) return;
    if (session.data) onInvalid();
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { close(); return true; });
    return () => listener.remove();
  }, [pending, session.data, close, onInvalid]);
  if (session.error && !session.data) return <View style={{ flex: 1, justifyContent: "center" }}><Problem message={session.error} retry={session.reload} />
    <View style={{ paddingHorizontal: space.lg }}><Button title="العودة للمتجر" variant="ghost" onPress={close} /></View></View>;
  if (!session.data) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: space.md }}
    accessibilityRole="progressbar" accessible accessibilityLabel="جارٍ فتح فريقي" accessibilityState={{ busy: true }}>
    <TeamBloom size={112} intro /><Txt tone="soft">جارٍ فتح فريقي…</Txt>
  </View>;
  if (session.data.state !== "active" || !session.data.teams?.length)
    return <SupervisorWaiting session={session.data} refresh={session.reload} busy={session.loading} logout={logout} />;
  return <Active {...props} session={session.data} refresh={session.reload} refreshError={session.error} />;
}

/** Her application while the administration decides, or its refusal: nothing of a team before it is hers. */
export function SupervisorWaiting({ session, refresh, busy, logout, error }: { error?: string; session: SupervisorSession; refresh: () => void; busy: boolean; logout: () => void }) {
  const palette = usePalette();
  const app = session.application;
  const rejected = session.state === "rejected";
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.lg, gap: space.md }} testID="supervisor-waiting">
      <ScreenTransition kind="rise">
        <StatePanel tone={rejected ? "problem" : "gold"}
          icon={rejected ? <XCircle size={28} color={palette.danger} aria-hidden /> : <Hourglass size={28} color={palette.goldInk} aria-hidden />}
          title={rejected ? "لم يُقبل طلبكِ هذه المرة" : session.state === "pending" ? "طلبكِ عند الإدارة" : "لا فريق لكِ بعد"}
          body={rejected ? (app?.reason || "يمكنكِ التواصل مع الإدارة لمعرفة التفاصيل.")
            : session.state === "pending" ? `قدّمتِ طلب الإشراف${app?.team_name ? " على فريق " + app.team_name : ""} ${app ? formatDate(app.created_at) : ""}. يصلكِ القرار هنا وفي الإشعارات.`
            : "حين تعتمد الإدارة فريقاً لكِ يظهر هنا مع أعضائه وأرقامه."}
          action={<Button title="تحديث" variant="ghost" loading={busy} onPress={refresh} testID="waiting-refresh" />} />
      </ScreenTransition>
      {app?.line && <Txt kind="small" tone="soft" style={{ textAlign: "center" }}>{`${app.line}${app.holder_name ? " · " + (app.holder_label ?? "") + " " + app.holder_name : ""}`}</Txt>}
      <Button title="تسجيل الخروج" variant="ghost" onPress={logout} />
    </ScrollView>
  );
}

function Active({ teamVisit, tabMode, navSwipe, returnHome, openChallenges, shortcut, flip, orderDensity, walletLinks, catalog, owner, destination, session, close, newOrder, openRewards, refresh, refreshError, hidden, setHidden }: Props & {
  session: SupervisorSession; refresh: () => void;
  /** Her session read failed and the last one stays on screen. */
  refreshError?: string;
}) {
  const tick = useFeedback();
  const jasmine = useJasmine();
  const palette = usePalette();
  const corners = useCorners();
  const teams = session.teams ?? [];
  const { width, height, fontScale } = useWindowDimensions();
  // Keep the picker mounted on rotation so an open list and its search survive.
  const inlinePicker = teams.length > 1 && (jasmine ? width >= 348 * Math.max(1, fontScale) : height <= 520 && width >= 620 * Math.max(1, fontScale));
  const assigned = teams.find((t) => t.id === destination?.team);
  // A stale notification must never silently open an applicant on another team.
  const start = assigned || !destination?.team ? destination : undefined;
  const first: Tab = shortcut === "finance" ? "account" :
    shortcut === "members" || shortcut === "requests" || start?.page === "requests" ? "team" : start?.page === "order" ? "orders" : start ? "account" : "home";
  // The shortcut badge counts every assigned team. A quiet primary team must not hide a pending request elsewhere.
  const pendingTeam = shortcut === "requests" ? teams.find(t => t.pending_members > 0) : undefined;
  const [teamId, setTeamId] = useState(() => (assigned ?? pendingTeam ?? teams.find((t) => t.primary) ?? teams[0]).id);
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const [tab, setTab] = useState<Tab>(first);
  const [seen, setSeen] = useState<Set<Tab>>(() => new Set(["home", first]));
  const [screen, setScreen] = useState<Screen>(() => {
    if (start?.applicant && assigned) return { k: "member", id: start.applicant };
    if (start?.record && (start.page === "decision" || (start.page === "order" && assigned)))
      return { k: start.page, id: start.record, team: team.id };
    return null;
  });
  useTeamDashboard(tab === "home" && !screen);
  const [leaving, setLeaving] = useState(false);
  // Back from a member's showcase uncovers the list of the team's showcases, still where she left it.
  const [showcaseLeaving, setShowcaseLeaving] = useState(false);
  const showcaseBack = useRef<(() => boolean) | null>(null);
  const [period, setPeriod] = useState<Period>(30);
  const [orderState, setOrderState] = useState<OrderState>("all");
  // The cutoff of the home figure that opened the list; her own choice of state or team reads afresh.
  const [ordersSince, setOrdersSince] = useState<string>();
  const [ordersView, setOrdersView] = useState<"team" | "mine">("team");
  const [membersVisit, setMembersVisit] = useState(0);
  const [managementVisit, setManagementVisit] = useState(0);
  const [financeVisit, setFinanceVisit] = useState(0);
  const [memberFilter, setMemberFilter] = useState<MemberFilter>(first === "team" && shortcut !== "members" ? "pending" : "all");
  const [refreshKey, setRefreshKey] = useState(0);
  // Never let a delayed restoration replace a later choice or an open record.
  const selected = useRef(false);
  const saves = useRef(Promise.resolve());
  // Her last team. The storefront owns the shared amount preference.
  useEffect(() => {
    if (destination) return;
    void vault.get<{ team?: string; hidden?: boolean }>("supervisor." + owner).then((saved) => {
      if (!selected.current && saved?.team && teams.some((t) => t.id === saved.team && (!pendingTeam || t.pending_members > 0))) setTeamId(saved.team);
    }).catch(() => {});
  }, [owner]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rewards and vouchers whose answer was not confirmed, kept in her own place on this phone until their receipt: closing
  // the app on one brings it back on its receipt check with the same id, never as a second send (NC355-99). How one ended
  // while no card was on screen stays there too until a card shows it (NC355-105/107). The store is this supervisor's
  // alone (NC355-100); the money cards wait until it is read.
  useEffect(() => {
    const where = "supervisor-money." + owner;
    pendingMoney.open(owner, { read: () => vault.get<MoneyStore>(where), write: (all) => vault.set(where, all) });
    return () => pendingMoney.close(owner);
  }, [owner]);
  const [membersPage, setMembersPage] = useState<"directory" | "rewards" | "choose">("directory");
  const rewards = membersPage === "rewards";
  const choosing = membersPage === "choose";
  const changeTeam = (id: string) => {
    if (id === team.id || !teams.some(t => t.id === id)) return;
    selected.current = true;
    setTeamId(id);
    setOrdersSince(undefined);
    if (choosing) setMembersPage("rewards");
    const key = "supervisor." + owner;
    saves.current = saves.current.then(async () => {
      const prior = await vault.get<Record<string, unknown>>(key);
      await vault.set(key, { ...prior, team: id });
    }).catch(() => {});
  };
  const go = (next: Tab, page: "directory" | "rewards" = "directory") => {
    selected.current = true;
    setMembersPage(page);
    setTab(next);
    setSeen(s => s.has(next) ? s : new Set([...s, next]));
  };
  const homeTap = useTeamTap(!!flip && !screen, tab, () => go("home"), close);
  const open = (next: Screen) => { selected.current = true; setLeaving(false); setShowcaseLeaving(false); setScreen(next); };
  const openOrder = (id: string) => open({ k: "order", id, team: team.id });
  const back = useCallback(() => {
    if (screen?.k === "order") setRefreshKey((n) => n + 1);
    if (screen?.k === "showcase") { setShowcaseLeaving(true); setScreen({ k: "showcases" }); return; }
    setLeaving(true);
    setScreen(null);
  }, [screen]);
  const handleBack = useCallback(() => {
    // The gallery steps back inside itself first (its list, filters, search, category), then leaves.
    if (screen?.k === "showcase" && showcaseBack.current?.()) return true;
    if (screen) back();
    else if (tab === "team" && choosing) setMembersPage("rewards");
    else if (tab === "team" && rewards) setMembersPage("directory");
    else if (tab !== "home") setTab("home");
    else close();
    return true;
  }, [screen, tab, choosing, rewards, back, close]);
  useWebBack(true, handleBack);
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", handleBack);
    return () => listener.remove();
  }, [handleBack]);
  const chooseRecipient = () => {
    setMemberFilter("all");
    setMembersVisit(n => n + 1);
    setMembersPage("choose");
  };
  const changed = () => { setRefreshKey((n) => n + 1); refresh(); };
  const pending = team.pending_members;
  const tabIndex = screen?.k === "member" ? 3 : screen?.k === "order" ? 1
    : screen && screen.k !== "board" ? 4 : screen ? 0 : { home: 0, orders: 1, team: 3, account: 4 }[tab];
  const jump = (next: Tab) => {
    if (screen) back();
    if (next === "home" && !screen) homeTap();
    else go(next);
  };

  // The Jasmine team emblem remains live inside the workspace. A second press
  // on the same choice is also a new visit. Keep the existing team, wallet,
  // other tab scroll positions and any in-flight reads mounted.
  const lastShortcut = useRef({ teamVisit, shortcut });
  const followShortcut = useEffectEvent(() => {
    if (!jasmine || destination) return;
    if (screen?.k === "order") setRefreshKey(n => n + 1);
    setLeaving(!!screen);
    setShowcaseLeaving(false);
    setScreen(null);
    if (shortcut === "finance") {
      setFinanceVisit(managementVisit + 1);
      setManagementVisit(managementVisit + 1);
      go("account");
    } else if (shortcut === "requests" || shortcut === "members") {
      if (pendingTeam && !team.pending_members) changeTeam(pendingTeam.id);
      setMemberFilter(shortcut === "requests" ? "pending" : "all");
      setMembersVisit(n => n + 1);
      go("team");
    } else go("home");
  });
  useLayoutEffect(() => {
    if (lastShortcut.current.teamVisit === teamVisit && lastShortcut.current.shortcut === shortcut) return;
    lastShortcut.current = { teamVisit, shortcut };
    followShortcut();
  }, [teamVisit, shortcut]);

  // A record opens over the tabs, which stay mounted underneath (hidden): Back shows them as they were, with no new
  // reads for the tabs she already visited (before, opening a record unmounted every tab and each read again on Back).
  const record = screen && (
    <ScreenTransition kind="forward" transitionKey={screen.k === "showcase" ? "showcases" : screen.k + ("id" in screen ? screen.id : "")}>
      <View style={{ flex: 1 }}>
        {(screen.k === "order" || screen.k === "decision") && <TeamRecord id={screen.id} team={screen.team} order={screen.k === "order"}
          hidden={hidden} back={back} profile={(id) => open({ k: "member", id })} manage={() => { back(); go("account"); }} />}
        {screen.k === "member" && <MemberScreen initialPeriod={period} density={orderDensity} id={screen.id} intent={screen.intent} onBack={back} onChanged={changed} hidden={hidden} />}
        {screen.k === "board" && <TeamBoard key={team.id} team={team.id} name={team.name} onBack={back} hidden={hidden} />}
        {screen.k === "earnings" && <EarningsScreen onBack={back} hidden={hidden} initialPeriod={period} initialTeam={screen.team} />}
        {screen.k === "statement" && <StatementScreen links={walletLinks} onBack={back} hidden={hidden} />}
        {(screen.k === "showcases" || screen.k === "showcase") && <View style={{ flex: 1, display: screen.k === "showcase" ? "none" : "flex" }}>
          <ScreenTransition kind={showcaseLeaving ? "back" : "fade"} transitionKey={showcaseLeaving ? "back" : "list"} initial={showcaseLeaving}>
            <TeamShowcases key={team.id} team={team.id} name={team.name} onBack={back}
              openMember={(id, name) => open({ k: "showcase", id, name })} />
          </ScreenTransition>
        </View>}
        {screen.k === "showcase" && <ScreenTransition kind="forward" transitionKey={screen.id}>
          <TeamShowcaseView team={team.id} member={screen.id} name={screen.name} catalog={catalog} hidden={hidden} onBack={back}
            registerBack={(handler) => { showcaseBack.current = handler; }} />
        </ScreenTransition>}
        {screen.k === "points" && <PointsScreen owner={owner} name={session.name ?? ""} hidden={hidden} onBack={back} onNewSale={newOrder} openRewards={openRewards} />}
      </View>
    </ScreenTransition>
  );
  return (
    <TeamCodes sessionRead={session.teams}>
    <View style={{ flex: 1 }}>
      {record}
      <View style={{ flex: 1, display: screen ? "none" : "flex" }}>
        <ScreenTransition kind={leaving ? "back" : "fade"} transitionKey={leaving ? "back" : "tabs"} initial={leaving}>
          <View style={{ flex: 1 }} testID="supervisor-app">
            <View testID="sup-heading" style={{ paddingHorizontal: space.lg, paddingVertical: space.xs, gap: inlinePicker ? space.md : space.xs,
              flexDirection: inlinePicker ? "row-reverse" : "column" }}>
              <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, flex: inlinePicker ? 1 : undefined }}>
                <Pressable testID="supervisor-team-close" accessibilityRole="button" accessibilityLabel={jasmine ? "رجوع" : "العودة للمتجر"} onPress={close}
                  style={({ pressed }) => ({ width: touch, height: touch, alignItems: "center", justifyContent: "center",
                    borderRadius: corners.pill, backgroundColor: pressed ? palette.brandSoft : jasmine ? "transparent" : palette.surface })}>
                  <ChevronRight color={palette.brand} size={24} aria-hidden />
                </Pressable>
                <View style={{ flex: jasmine && inlinePicker ? undefined : 1 }}>
                  <Txt kind="heading" accessibilityRole="header" testID="supervisor-greeting">{tab === "home" ? "فريقي" : tab === "orders" ? "الطلبات" : tab === "team" ? "المسوّقات" : jasmine && inlinePicker ? "إدارة" : "إدارة الفريق"}</Txt>
                  {teams.length === 1 && tab !== "account" && <Txt kind="caption" tone="soft" style={{ fontFamily: font.bold }} numberOfLines={1}>{team.name}</Txt>}
                </View>
                {jasmine && inlinePicker && <View style={{flex: 1}}>
                  <TeamPicker compact teams={teams} value={team.id} onChange={changeTeam} />
                </View>}
                <Pressable testID="toggle-amounts" accessibilityRole="button"
                  accessibilityLabel={hidden ? "إظهار المبالغ" : "إخفاء المبالغ"} onPress={() => setHidden(!hidden)}
                  style={({ pressed }) => ({ width: touch, height: touch, borderRadius: corners.pill, justifyContent: "center",
                    alignItems: "center", backgroundColor: pressed ? palette.surfaceAlt : palette.brandSoft })}>
                  {(jasmine ? !hidden : hidden) ? <Eye size={21} color={palette.brand} aria-hidden /> : <EyeOff size={21} color={palette.brand} aria-hidden />}
                </Pressable>
              </View>
              {teams.length > 1 && !(jasmine && inlinePicker) && (
                <View style={inlinePicker && { flex: 1.2 }}>
                  <TeamPicker teams={teams} value={team.id} onChange={changeTeam} />
                </View>
              )}
            </View>
            <ScreenTransition kind="fade" initial={false} transitionKey={tab}>
              {/* Visited tabs stay mounted (hidden), so each keeps its filter and scroll. */}
              {seen.has("home") && <View style={{ flex: 1, display: tab === "home" ? "flex" : "none" }}>
                <HomeTab openChallenges={openChallenges} openBoard={() => open({ k: "board" })} openShowcases={() => open({ k: "showcases" })} openGifts={() => go("team", "rewards")} team={team} openOrder={openOrder} readTotals={refresh} period={period} setPeriod={(p) => { setPeriod(p); setOrdersSince(undefined); }} hidden={hidden} refreshKey={refreshKey} active={!screen && tab === "home"}
                  openOrders={(s, since) => { setOrdersView("team"); setOrderState(s); setOrdersSince(since); go("orders"); }}
                  openTeam={(f) => { setMemberFilter(f); setMembersVisit((n) => n + 1); go("team"); }}
                  openManagement={() => { setManagementVisit((n) => n + 1); go("account"); }} openMember={(id) => open({ k: "member", id })}
                  openEarnings={() => open({ k: "earnings", team: team.id })} openStatement={() => open({ k: "statement" })} />
              </View>}
              {seen.has("orders") && <View style={{ flex: 1, display: tab === "orders" ? "flex" : "none" }}>
                <OrdersTab team={team} openOrder={openOrder} newOrder={newOrder} setPeriod={(p) => { setPeriod(p); setOrdersSince(undefined); }} state={orderState} setState={(s) => { setOrderState(s); setOrdersSince(undefined); }} view={ordersView} setView={setOrdersView}
                  hidden={hidden} refreshKey={refreshKey} period={period} since={ordersSince} active={!screen && tab === "orders"} />
              </View>}
              {seen.has("team") && <View style={{ flex: 1, display: tab === "team" ? "flex" : "none" }}>
                {!choosing && <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
                  <Segmented label="أقسام المسوّقات" value={membersPage} onChange={setMembersPage}
                    options={[{ key: "directory", label: "الدليل", testID: "members-directory" },
                      { key: "rewards", label: "المكافآت", testID: "members-rewards" }]} />
                </View>}
                <ScreenTransition kind="fade" initial={false} transitionKey={membersPage}>
                  <View style={{ flex: 1, display: rewards ? "none" : "flex" }}>
                    <TeamTab choosing={choosing} cancelChoice={() => setMembersPage("rewards")} key={membersVisit} team={team} setPeriod={(p) => { setPeriod(p); setOrdersSince(undefined); }} hidden={hidden} filter={memberFilter} setFilter={setMemberFilter} period={period} openMember={(id, intent) => {
                        if (choosing) setMembersPage("rewards");
                        open({ k: "member", id, intent });
                      }} refreshKey={refreshKey} active={!screen && tab === "team" && !rewards}
                      readTotals={refresh} totalsError={refreshError || undefined} />
                  </View>
                  {(rewards || choosing) && <TeamScroll key={team.id} style={{ display: rewards ? "flex" : "none" }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
                    contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxl }}>
                    <SendReward testID="team-new-reward" choose={chooseRecipient}/>
                    <Txt testID="reward-heading" kind="heading" accessibilityRole="header">سجلّ المكافآت</Txt>
                    <VoucherLog team={team.id} hidden={hidden} read={accountReads({ team: team.id, period, refreshKey,
                      section: "rewards", active: !screen && tab === "team" && rewards }).vouchers} />
                  </TeamScroll>}
                </ScreenTransition>
              </View>}
              {seen.has("account") && <View style={{ flex: 1, display: tab === "account" ? "flex" : "none" }}>
                <AccountTab initialFinance={managementVisit === financeVisit && shortcut === "finance"} key={managementVisit} active={!screen && tab === "account"} refreshKey={refreshKey} name={session.name ?? ""} team={team} sessionRead={session.teams} period={period} hidden={hidden} openEarnings={() => open({ k: "earnings", team: team.id })} openStatement={() => open({ k: "statement" })} openPoints={() => open({ k: "points" })} onTeamChanged={changed}
                  setPeriod={(p) => { setPeriod(p); setOrdersSince(undefined); }} />
              </View>}
            </ScreenTransition>
            {!jasmine && <View style={{ marginHorizontal: space.sm, marginBottom: space.sm, marginTop: 26 }}>
            <ActionTabBar testID="supervisor-tabs" value={tab} onChange={next => next === "home" ? homeTap() : go(next)} onHaptic={tick}
              action={{ label: "المتجر", icon: ShoppingBag, onPress: close, testID: "team-store", hint: "العودة إلى الشاشة السابقة في المتجر" }}
              tabs={[
                { key: "home", label: "الملخّص", icon: House, testID: "tab-home" },
                { key: "orders", label: "الطلبات", icon: ClipboardList, testID: "tab-orders" },
                { key: "team", label: "المسوّقات", compactLabel:"الفريق", icon: UsersRound, testID: "tab-team", badge: pending },
                { key: "account", label: "إدارة", icon: Settings2, testID: "tab-account" },
              ]} />
            </View>}
          </View>
        </ScreenTransition>
      </View>
      {jasmine && screen?.k !== "showcase" && screen?.k !== "showcases" && <View testID="supervisor-tabs">
        <JasmineBar active={tabIndex} mode={tabMode} swipeEnabled={navSwipe} items={[
          { icon: "chart", label: "الملخّص", testID: "tab-home", onPress: () => jump("home") },
          { icon: "order", label: "الطلبات", testID: "tab-orders", onPress: () => jump("orders") },
          { icon: "home", label: "الرئيسية", testID: "team-store", onPress: returnHome ?? close },
          { icon: "people", label: "المسوّقات", testID: "tab-team", badge: pending, spoken: pending ? `المسوّقات، ${pending} طلب انضمام` : "المسوّقات", onPress: () => jump("team") },
          { icon: "gear", label: "إدارة", testID: "tab-account", onPress: () => jump("account") },
        ]} />
      </View>}
    </View>
    </TeamCodes>
  );
}
