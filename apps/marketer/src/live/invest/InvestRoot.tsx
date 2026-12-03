// The investment section as one self-contained root: its own header, its own small stack of screens and the motion
// between them. A marketer reaches it from the «استثماري» tab of NatureCare Plus (the Shell shows it as a layer and
// starts it at the screen she opened); a supervisor reaches it from her shop surface, where it starts at the hub.
//
// - Screens under the top one stay mounted, hidden and silent, so going back finds the list where she left it (scroll,
//   filters, loaded pages); they re-read quietly only after a confirmed write.
// - Motion follows the direction of the move in a right-to-left layout: forward enters from the left edge, back from
//   the right, a receipt rises, a replaced screen fades (kit ScreenTransition, duration.screen; still under reduced
//   motion). The leaving screen simply goes: exits are never staged.
// - Back is asked of the screen in view first (a step inside a flow, a refusal while sending), then pops the stack,
//   then leaves the section.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Platform, StyleSheet, View } from "react-native";
import { ChevronRight, PowerOff, ShieldAlert } from "lucide-react-native";
import { ScreenTransition, StatePanel } from "@naturecare/ui";
import { Button, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { IconButton, rtlRow } from "../storefront/controls";
import { Hub, HubSkeleton } from "./Hub";
import { LoadProblem, Page } from "./parts";
import { popRoute, pushRoute, replaceRoute, returnTo, routeKey, routeTitle, startStack, topRoute, type InvestRoute, type Stack } from "./routes";
import { FocusProvider, GuardProvider, InvestProvider, useForeground, useInvest, useInvestGate, useInvestHide, type BackGuard, type InvestNav, type InvestSession } from "./session";
import { StatementScreen } from "./Statement";
import { TransferReceiptScreen, TransferScreen } from "./Transfer";
import { DepositNewScreen, DepositScreen, DepositsScreen } from "./Deposit";
import { ProductsScreen } from "./Selected";
import { PositionScreen, PositionsScreen } from "./Positions";
import { CampaignScreen, CampaignsScreen } from "./Collective";
import { BasketScreen, BasketsScreen } from "./Baskets";

export type InvestRootProps = {
  owner: string;
  /** Where the stack starts: the hub for a supervisor, the screen she opened for a marketer. */
  initial: InvestRoute;
  /** Amounts hidden by the app's own setting. */
  hidden: boolean;
  /** Ask for the device's confirmation before a money write (the payout lock). */
  requireVerification: boolean;
  onExit: () => void;
  /** The host's Back (header arrow, hardware back) asks this first; true means the section used it. Without a host
   * (the supervisor's surface) the section listens to the hardware back itself. */
  registerBack?: (handler: (() => boolean) | null) => void;
};

export function InvestRoot({ owner, initial, hidden, requireVerification, onExit, registerBack }: InvestRootProps) {
  const styles = useStyles();
  const color = usePalette();
  const reading = useInvestGate(owner);
  const hide = useInvestHide(owner, hidden);
  const [stack, setStack] = useState<Stack>(() => startStack(initial));
  const stackRef = useRef(stack);
  stackRef.current = stack;
  const [stamp, setStamp] = useState(0);
  const guard = useRef<BackGuard | null>(null);
  const setGuard = useCallback((next: BackGuard | null) => { guard.current = next; }, []);
  const exit = useRef(onExit);
  exit.current = onExit;
  const refresh = reading.refresh;

  const back = useCallback(() => {
    if (guard.current?.()) return true;
    const next = popRoute(stackRef.current);
    if (!next) return false;
    setStack(next);
    return true;
  }, []);
  const nav = useMemo<InvestNav>(() => ({
    push: (route) => setStack((current) => pushRoute(current, route)),
    pop: () => { const next = popRoute(stackRef.current); if (next) setStack(next); else exit.current(); },
    replace: (route) => setStack((current) => replaceRoute(current, route)),
    returnTo: (route) => setStack((current) => returnTo(current, route)),
    exit: () => exit.current(),
  }), []);
  useEffect(() => {
    if (registerBack) { registerBack(back); return () => registerBack(null); }
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { if (!back()) exit.current(); return true; });
    return () => listener.remove();
  }, [registerBack, back]);

  const home = reading.home;
  const session = useMemo<InvestSession | null>(() => home ? {
    owner, home, stale: reading.stale, hidden: hide.hidden, requireVerification, stamp,
    changed: () => { setStamp((n) => n + 1); void refresh(); },
    refreshHome: async () => { await refresh(); },
    nav,
  } : null, [owner, home, reading.stale, hide.hidden, requireVerification, stamp, refresh, nav]);

  const top = topRoute(stack);
  const header = (
    <View style={styles.header}>
      <IconButton icon={ChevronRight} label="رجوع" onPress={() => { if (!back()) onExit(); }} />
      <Txt kind="title" numberOfLines={1} style={styles.flex} accessibilityRole="header" testID="invest-title">{routeTitle(top)}</Txt>
    </View>
  );
  let body: React.ReactNode;
  if (!session) {
    body = reading.view === "skeleton" || (reading.loading && reading.view !== "ineligible" && !reading.gate) ? <Page><HubSkeleton /></Page>
      : reading.view === "ineligible" ? (
        <Page><StatePanel testID="invest-ineligible" icon={<ShieldAlert size={28} color={color.brand} strokeWidth={1.8} />} title="القسم غير متاح لحسابكِ"
          body={reading.gate?.k === "ineligible" ? reading.gate.reason : undefined} action={<Button small variant="secondary" title="رجوع" onPress={onExit} />} /></Page>
      ) : reading.gate?.k === "error" ? (
        <Page><LoadProblem connection={reading.gate.connection} message={reading.gate.message} onRetry={() => void refresh()} busy={reading.loading} /></Page>
      ) : (
        <Page><StatePanel testID="invest-off" icon={<PowerOff size={28} color={color.brand} strokeWidth={1.8} />} title="القسم غير متاح الآن"
          body="أُوقف قسم الاستثمار مؤقتاً. ما سُجِّل في محفظتكِ محفوظ كما هو، ويعود للظهور عند إعادة تشغيله."
          action={<Button small variant="secondary" title="رجوع" onPress={onExit} />} /></Page>
      );
  } else {
    body = (
      <InvestProvider value={session}>
        <GuardProvider value={setGuard}>
          <View style={styles.flex}>
            {stack.routes.map((route, index) => {
              const focused = index === stack.routes.length - 1;
              return (
                // A covered screen keeps its place and state but is out of sight, out of reach and silent to screen readers.
                <View key={`${index}:${routeKey(route)}`} pointerEvents={focused ? "auto" : "none"} aria-hidden={!focused} accessibilityElementsHidden={!focused}
                  importantForAccessibility={focused ? "auto" : "no-hide-descendants"}
                  style={[StyleSheet.absoluteFill, !focused && styles.covered]}>
                  <FocusProvider value={focused}>
                    <ScreenTransition kind={focused ? stack.move : "fade"} transitionKey={focused ? stack.turn : -1}>
                      <Screen route={route} />
                    </ScreenTransition>
                  </FocusProvider>
                </View>
              );
            })}
          </View>
        </GuardProvider>
      </InvestProvider>
    );
  }
  return <View style={styles.root} testID="invest-root">{header}{body}</View>;
}

function Screen({ route }: { route: InvestRoute }) {
  switch (route.k) {
    case "hub": return <HubScreen />;
    case "transfer": return <TransferScreen direction={route.direction} amount={route.amount} reason={route.reason} />;
    case "transferReceipt": return <TransferReceiptScreen id={route.id} fresh={!!route.fresh} />;
    case "statement": return <StatementScreen />;
    case "depositNew": return <DepositNewScreen channel={route.channel} />;
    case "deposits": return <DepositsScreen />;
    case "deposit": return <DepositScreen id={route.id} fresh={!!route.fresh} />;
    case "products": return <ProductsScreen />;
    case "positions": return <PositionsScreen />;
    case "position": return <PositionScreen id={route.id} fresh={!!route.fresh} />;
    case "campaigns": return <CampaignsScreen />;
    case "campaign": return <CampaignScreen id={route.id} />;
    case "baskets": return <BasketsScreen />;
    case "basket": return <BasketScreen id={route.id} />;
  }
}

/** The hub as a screen of its own (the supervisor's root). */
function HubScreen() {
  const session = useInvest();
  const hide = useInvestHide(session.owner, false);
  const foreground = useForeground();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); await session.refreshHome(); setRefreshing(false); };
  return (
    <Page testID="invest-hub-screen" refreshing={refreshing && foreground} onRefresh={() => void refresh()}>
      <Hub home={session.home} hidden={session.hidden} hideForced={session.hidden && !hide.own} onToggleHide={hide.toggle} stale={session.stale}
        refreshing={refreshing} onRetry={() => void refresh()} onOpen={session.nav.push} />
    </Page>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  root: { flex: 1, backgroundColor: color.ivory },
  flex: { flex: 1, minWidth: 0 },
  header: { ...rtlRow, paddingHorizontal: space.lg, paddingVertical: space.sm, gap: space.sm, minHeight: 64 },
  // The web export hides a covered screen from pointer and readers with `visibility`; native keeps it in place, unseen.
  covered: Platform.OS === "web" ? ({ visibility: "hidden" } as object) : { opacity: 0 },
}));
