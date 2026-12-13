// «مشرفة NatureCare»: the supervisor's own app (owner's brief, section 7). A bottom bar «الرئيسية · الطلبات ·
// [طلب جديد] · فريقي · حسابي»; a record (a marketer's file, a new sale) opens full screen over the tabs and Back
// returns to the same tab, filter and list position (the tabs stay mounted). Before her post is active she sees only
// her application and its state.
//
// Motion map: a record enters from the left (RTL forward) and leaves to the right (back), 240ms; a tab switch fades its
// content in (160ms); the bar's pill and action follow the kit (ActionTabBar). Reduced motion: no slide, no fade.
import React, { useCallback, useEffect, useState, type ReactNode } from "react";
import { BackHandler, ScrollView, View } from "react-native";
import { ClipboardList, Hourglass, House, Plus, UserRound, UsersRound, XCircle } from "lucide-react-native";
import { ActionTabBar, ScreenTransition, Segmented, StatePanel } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Button, Txt } from "../../design/kit";
import { BrandLoading } from "../../design/BrandLoading";
import { useFeedback } from "../../design/Feedback";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { vault } from "../vault";
import type { Catalog } from "../model";
import { supervisor, type MemberFilter, type OrderState, type SupervisorSession } from "./data";
import { useLoad } from "./useLoad";
import { pendingMoney, type MoneyStore } from "./moneyDraft";
import { HomeTab, OrdersTab, TeamTab, type Period } from "./tabs";
import { MemberScreen } from "./MemberScreen";
import { SaleScreen } from "./SaleScreen";
import { AccountTab } from "./AccountTab";
import { EarningsScreen } from "./EarningsScreen";
import { StatementScreen } from "./StatementScreen";
import { PointsScreen } from "./PointsScreen";
import { Problem, ScreenHeader } from "./parts";

type Tab = "home" | "orders" | "team" | "account";
type Screen = { k: "member"; id: string } | { k: "sale" } | { k: "leader" } | { k: "earnings"; team: string | null } | { k: "statement" } | { k: "points" } | null;

/** `leader`: the sections she already had as a leader (challenges, purchases, ads, investment), opened from «حسابي». */
export function SupervisorApp({ owner, catalog, logout, leader }: { owner: string; catalog: Catalog; logout: () => void; leader: (hidden: boolean) => ReactNode }) {
  const session = useLoad(() => supervisor.session(), owner);
  if (session.error && !session.data) return <View style={{ flex: 1, justifyContent: "center" }}><Problem message={session.error} retry={session.reload} />
    <View style={{ paddingHorizontal: space.lg }}><Button title="تسجيل الخروج" variant="ghost" onPress={logout} /></View></View>;
  if (!session.data) return <BrandLoading label="جارٍ فتح لوحة فريقكِ…" />;
  if (session.data.state !== "active" || !session.data.teams?.length)
    return <Waiting session={session.data} refresh={session.reload} busy={session.loading} logout={logout} />;
  return <Active owner={owner} session={session.data} catalog={catalog} logout={logout} leader={leader} refresh={session.reload} refreshError={session.error} />;
}

/** Her application while the administration decides, or its refusal: nothing of a team before it is hers. */
function Waiting({ session, refresh, busy, logout }: { session: SupervisorSession; refresh: () => void; busy: boolean; logout: () => void }) {
  const palette = usePalette();
  const app = session.application;
  const rejected = session.state === "rejected";
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.lg, gap: space.md }} testID="supervisor-waiting">
      <ScreenTransition kind="rise">
        <StatePanel tone={rejected ? "problem" : "gold"}
          icon={rejected ? <XCircle size={28} color={palette.danger} aria-hidden /> : <Hourglass size={28} color={palette.goldInk} aria-hidden />}
          title={rejected ? "لم تُقبل طلبكِ هذه المرة" : session.state === "pending" ? "طلبكِ عند الإدارة" : "لا فريق لكِ بعد"}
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

function Active({ owner, session, catalog, logout, leader, refresh, refreshError }: {
  owner: string; session: SupervisorSession; catalog: Catalog; logout: () => void; leader: (hidden: boolean) => ReactNode; refresh: () => void;
  /** Her session read failed and the last one stays on screen. */
  refreshError?: string;
}) {
  const tick = useFeedback();
  const teams = session.teams ?? [];
  const [teamId, setTeamId] = useState(() => (teams.find((t) => t.primary) ?? teams[0]).id);
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const [tab, setTab] = useState<Tab>("home");
  const [seen, setSeen] = useState<Set<Tab>>(() => new Set(["home"]));
  const [screen, setScreen] = useState<Screen>(null);
  const [leaving, setLeaving] = useState(false);
  const [period, setPeriod] = useState<Period>(30);
  const [orderState, setOrderState] = useState<OrderState>("all");
  // The cutoff of the home figure that opened the list; her own choice of state or team reads afresh.
  const [ordersSince, setOrdersSince] = useState<string>();
  const [ordersView, setOrdersView] = useState<"team" | "mine">("team");
  const [memberFilter, setMemberFilter] = useState<MemberFilter>("all");
  const [hidden, setHidden] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  // Her choices on this phone: the team she looked at last and «إخفاء المبالغ».
  useEffect(() => {
    void vault.get<{ team?: string; hidden?: boolean }>("supervisor." + owner).then((saved) => {
      if (saved?.team && teams.some((t) => t.id === saved.team)) setTeamId(saved.team);
      if (saved?.hidden) setHidden(true);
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
  const remember = (patch: { team?: string; hidden?: boolean }) => {
    void vault.get<Record<string, unknown>>("supervisor." + owner).then((saved) => vault.set("supervisor." + owner, { ...saved, ...patch })).catch(() => {});
  };
  const go = (next: Tab) => { setTab(next); setSeen((s) => (s.has(next) ? s : new Set([...s, next]))); };
  const open = (next: Screen) => { setLeaving(false); setScreen(next); };
  const back = useCallback(() => { setLeaving(true); setScreen(null); }, []);
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (screen) { back(); return true; }
      if (tab !== "home") { setTab("home"); return true; }
      return false;
    });
    return () => listener.remove();
  }, [screen, tab, back]);
  const changed = () => { setRefreshKey((n) => n + 1); refresh(); };
  const pending = team.pending_members;

  // A record opens over the tabs, which stay mounted underneath (hidden): Back shows them as they were, with no new
  // reads for the tabs she already visited (before, opening a record unmounted every tab and each read again on Back).
  const record = screen && (
    <ScreenTransition kind="forward" transitionKey={screen.k + ("id" in screen ? screen.id : "")}>
      <View style={{ flex: 1 }}>
        {screen.k === "member" && <MemberScreen id={screen.id} onBack={back} onChanged={changed} hidden={hidden} />}
        {screen.k === "sale" && <SaleScreen onBack={back}
          onDone={() => { setScreen(null); setOrdersView("mine"); go("orders"); setRefreshKey((n) => n + 1); }} />}
        {screen.k === "leader" && <View style={{ flex: 1 }}><ScreenHeader title="تحدياتي وأهدافي ومشترياتي" onBack={back} />{leader(hidden)}</View>}
        {screen.k === "earnings" && <EarningsScreen onBack={back} hidden={hidden} initialPeriod={period} initialTeam={screen.team} />}
        {screen.k === "statement" && <StatementScreen onBack={back} hidden={hidden} />}
        {screen.k === "points" && <PointsScreen owner={owner} name={session.name ?? ""} hidden={hidden} onBack={back} onNewSale={() => open({ k: "sale" })} />}
      </View>
    </ScreenTransition>
  );
  return (
    <View style={{ flex: 1 }}>
      {record}
      <View style={{ flex: 1, display: screen ? "none" : "flex" }}>
        <ScreenTransition kind={leaving ? "back" : "fade"} transitionKey={leaving ? "back" : "tabs"} initial={leaving}>
          <View style={{ flex: 1 }} testID="supervisor-app">
            <View style={{ paddingHorizontal: space.lg, paddingTop: space.md, gap: space.sm }}>
              <View style={{ flexDirection: "row-reverse", alignItems: "baseline", gap: space.sm }}>
                <Txt kind="title" accessibilityRole="header" testID="supervisor-greeting">{tab === "home" ? `أهلاً ${session.name ?? ""}` : tab === "orders" ? "الطلبات" : tab === "team" ? "فريقي" : "حسابي"}</Txt>
              </View>
              {teams.length > 1 && (
                <Segmented label="الفريق" testID="team-switch" value={teamId} maxInTrack={3}
                  onChange={(id) => { setTeamId(id); setOrdersSince(undefined); remember({ team: id }); }} options={teams.map((t) => ({ key: t.id, label: t.name }))} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              {/* Visited tabs stay mounted (hidden), so each keeps its filter and scroll. */}
              {seen.has("home") && <View style={{ flex: 1, display: tab === "home" ? "flex" : "none" }}>
                <HomeTab team={team} period={period} setPeriod={(p) => { setPeriod(p); setOrdersSince(undefined); }} hidden={hidden} refreshKey={refreshKey} active={!screen && tab === "home"}
                  openOrders={(s, since) => { setOrdersView("team"); setOrderState(s); setOrdersSince(since); go("orders"); }}
                  openTeam={(f) => { setMemberFilter(f); go("team"); }} openMember={(id) => open({ k: "member", id })}
                  openEarnings={() => open({ k: "earnings", team: team.id })} openStatement={() => open({ k: "statement" })} />
              </View>}
              {seen.has("orders") && <View style={{ flex: 1, display: tab === "orders" ? "flex" : "none" }}>
                <OrdersTab team={team} state={orderState} setState={(s) => { setOrderState(s); setOrdersSince(undefined); }} view={ordersView} setView={setOrdersView}
                  hidden={hidden} refreshKey={refreshKey} period={period} since={ordersSince} active={!screen && tab === "orders"} />
              </View>}
              {seen.has("team") && <View style={{ flex: 1, display: tab === "team" ? "flex" : "none" }}>
                <TeamTab team={team} filter={memberFilter} setFilter={setMemberFilter} period={period} openMember={(id) => open({ k: "member", id })} refreshKey={refreshKey} active={!screen && tab === "team"}
                  readTotals={refresh} totalsError={refreshError || undefined} />
              </View>}
              {seen.has("account") && <View style={{ flex: 1, display: tab === "account" ? "flex" : "none" }}>
                <AccountTab active={!screen && tab === "account"} refreshKey={refreshKey} name={session.name ?? ""} team={team} sessionRead={session.teams} period={period} hidden={hidden} logout={logout} openLeader={() => open({ k: "leader" })} openEarnings={() => open({ k: "earnings", team: team.id })} openStatement={() => open({ k: "statement" })} openPoints={() => open({ k: "points" })} onTeamChanged={changed}
                  setHidden={(v) => { setHidden(v); remember({ hidden: v }); }} />
              </View>}
            </View>
            <ActionTabBar testID="supervisor-tabs" value={tab} onChange={go} onHaptic={tick}
              action={{ label: "طلب جديد", icon: Plus, onPress: () => open({ k: "sale" }), testID: "tab-new-sale", hint: "بيع باسمكِ بسعر الإدارة" }}
              tabs={[
                { key: "home", label: "الرئيسية", icon: House, testID: "tab-home" },
                { key: "orders", label: "الطلبات", icon: ClipboardList, testID: "tab-orders" },
                { key: "team", label: "فريقي", icon: UsersRound, testID: "tab-team", badge: pending },
                { key: "account", label: "حسابي", icon: UserRound, testID: "tab-account" },
              ]} />
          </View>
        </ScreenTransition>
      </View>
    </View>
  );
}
