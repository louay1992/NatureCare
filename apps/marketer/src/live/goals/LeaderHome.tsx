// The leader's home in this app, once the administration has opened team challenges or personal goals for her: the
// destinations it opened, on one track, «تحدّي الفريق — أهدافي — مشترياتي» (goals/leaderGoals decides which; each
// switch opens its own tab, review NC355-113). «مشترياتي» is the personal shop exactly as it was (or its "not
// available" notice); the home adds nothing to it. A destination is built the first time she opens it and then
// stays alive, so a basket she was filling is still there when she comes back (plus/motion.ts row 3 moves the pill;
// tabs are peers, so the panes themselves do not slide).
import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { ShoppingBag, Target, Trophy } from "lucide-react-native";
import { useChrome } from "../../design/Chrome";
import { isDark, schemes } from "../../design/palettes";
import { themedStyles, useAppearance, usePalette, useTextScale } from "../../design/Theme";
import { space } from "../../design/tokens";
import { PlusTabs, type TabItem } from "../plus/PlusTabs";
import type { ChallengesPage } from "./challenge";
import { ChallengeStudio } from "./ChallengeStudio";
import type { LeaderDestination } from "./leaderGoals";
import { MyGoals } from "./MyGoals";
import { SupportInbox } from "./SupportInbox";
import type { Resource } from "./useResource";

type Destination = LeaderDestination;
const TAB: Record<Destination, TabItem<Destination>> = {
  challenge: { key: "challenge", label: "تحدّي الفريق", icon: Trophy },
  goals: { key: "goals", label: "أهدافي", icon: Target },
  shop: { key: "shop", label: "مشترياتي", icon: ShoppingBag },
};

/** Leaders have no workspace shell around them, so the home tells the app's frame which theme it is drawn in: the
 * safe-area background, the status bar and the shared kit follow her saved appearance. */
function useLeaderChrome(embedded: boolean) {
  const chrome = useChrome();
  const appearance = useAppearance();
  const page = usePalette().ivory;
  useEffect(() => {
    // The supervisor workspace stays mounted and owns chrome during embedded visits.
    if (embedded) return;
    chrome(page, isDark(appearance.theme), appearance);
    return () => chrome(schemes.nature.palette.ivory, false);
  }, [embedded, chrome, page, appearance]);
}

export function LeaderHome({ owner, resource, walletLock, requireVerification, shop, destinations, hidden, seller }: {
  owner: string; resource: Resource<ChallengesPage>; walletLock: boolean; requireVerification: boolean;
  /** «مشترياتي»: the personal shop, or its notice, as the app showed it before this home existed. */
  shop: React.ReactNode;
  /** What the administration opened for her, in order, the shop last (leaderDestinations; never empty here). */
  destinations: Destination[];
  /** Amounts masked: her «إخفاء المبالغ», or the wallet lock (leaderMasked, review NC355-114). */
  hidden: boolean;
  /** She also sells in her name (a supervisor), so her goals count her own sales too (review NC355-115). */
  seller: boolean;
}) {
  useLeaderChrome(seller);
  const s = useStyles();
  const first = destinations[0] ?? "shop";
  const [chosen, setAt] = useState<Destination>(first);
  const [opened, setOpened] = useState<Destination[]>([first]);
  // A switch the administration turns off while she is here takes its tab away; she lands on the first one left.
  const at = destinations.includes(chosen) ? chosen : first;
  const has = (key: Destination) => destinations.includes(key) && (opened.includes(key) || at === key);
  // «أهدافي» reads the server again each time she comes back to it.
  const [goalsTick, setGoalsTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  function go(next: Destination) {
    if (next === "goals" && opened.includes("goals")) setGoalsTick((n) => n + 1);
    setOpened((list) => (list.includes(next) ? list : [...list, next]));
    setAt(next);
  }
  const pane = (key: Destination) => [s.pane, at !== key && s.away];
  // Three names on one track: on a narrow phone or at large text the icons give their room to the names.
  const { width, fontScale } = useWindowDimensions();
  const textScale = useTextScale();
  const tabs = destinations.map((key) => TAB[key]);
  const names = width < 400 || textScale * fontScale > 1 ? tabs.map(({ key, label }) => ({ key, label })) : tabs;
  return (
    <View style={s.home}>
      <View style={s.tabs}><PlusTabs label="أقسام حسابكِ" items={names} value={at} onChange={go} /></View>
      {has("challenge") && (
        <View style={pane("challenge")} accessibilityRole="tabpanel" accessibilityLabel="تحدّي الفريق" aria-hidden={at !== "challenge"}
          importantForAccessibility={at === "challenge" ? "auto" : "no-hide-descendants"}>
          <ChallengeStudio resource={resource} hidden={hidden} walletLock={walletLock} requireVerification={requireVerification} />
        </View>
      )}
      {has("goals") && (
        <View style={pane("goals")} accessibilityRole="tabpanel" accessibilityLabel="أهدافي" aria-hidden={at !== "goals"}
          importantForAccessibility={at === "goals" ? "auto" : "no-hide-descendants"}>
          <ScrollView style={s.pane} contentContainerStyle={s.goals} keyboardShouldPersistTaps="handled">
            {/* Mount point for the supervisor's goals (built in parallel): her team's support requests, then her own
                goals counted from her share of the team's orders. */}
            <SupportInbox owner={owner} refreshKey={goalsTick} />
            <MyGoals leader seller={seller} owner={owner} hidden={hidden} now={now} refreshKey={goalsTick} quiet={false} />
          </ScrollView>
        </View>
      )}
      {has("shop") && (
        <View style={pane("shop")} accessibilityRole="tabpanel" accessibilityLabel="مشترياتي" aria-hidden={at !== "shop"}
          importantForAccessibility={at === "shop" ? "auto" : "no-hide-descendants"}>
          {shop}
        </View>
      )}
    </View>
  );
}

const useStyles = themedStyles((c) => StyleSheet.create({
  home: { flex: 1, backgroundColor: c.ivory },
  tabs: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs },
  pane: { flex: 1 },
  away: { display: "none" },
  goals: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
}));
