// «حسابي»: who she is here, and what is hers. Her card is the page's one rich surface: the deep green of the brand with the
// logo's flower grown large behind it, her initial in a gold ring, and one pass of light as she arrives. Under it the four
// places she comes for, as tiles, then the delivery and the app, the notifications' switch, and a quiet way out. A guest
// sees the same page with what signing in adds; nothing on it asks her to sign in to look around.
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { BellRing, ChevronLeft, ClipboardList, Heart, LogOut, MapPin, MessageCircle, Smartphone, Store as StoreIcon } from "lucide-react-native";
import { CountBadge } from "@naturecare/ui/src/CountBadge";
import { NatureCareFlower } from "@naturecare/ui/src/Flower";
import { GradientFill } from "@naturecare/ui/src/GradientFill";
import { Landing } from "@naturecare/ui/src/Landing";
import { SkeletonBlock } from "@naturecare/ui/src/Skeleton";
import { duration } from "@naturecare/ui/src/motion";
import { useReduceMotion, useUITheme } from "@naturecare/ui/src/theme";
import type { AreaApi } from "../area";
import { arDigits, productsText, storeTitle } from "../format";
import { leaf, round, wordmark, type ViewNode } from "../identity";
import type { MarksApi } from "../marks";
import type { OpenStore } from "../model";
import { NoticeBell, useNoticeDoor } from "../NoticeBell";
import { unreadText } from "../notices";
import { useNotices } from "../noticeStore";
import { PushSettingsRow } from "../PushNotice";
import { ScrollPage, type ScrollHandle } from "../scroll";
import { Column, Press, PrimaryButton, T, rtlRow } from "../ui";
import type { AccountState } from "../useAccount";

type Place = { id: string; label: string; note: string; icon: React.ReactNode; onPress: (node?: unknown) => void; count?: number };

export type AccountProps = {
  store: OpenStore; account: AccountState; marks: MarksApi; area: AreaApi; openOrders: () => void; openSaved: () => void; openArea?: () => void;
  chat?: { open: () => void; unread: number }; install?: { open: () => void }; signIn: () => void; signOut: () => Promise<void>; otherStore: () => void;
  restore: boolean; page?: React.Ref<ScrollHandle>;
  openAddresses?: () => void; addressText?: string; openRecent?: () => void;
  openCart?: () => void; cartCount?: number; shop?: (code: string) => void;
};

export function AccountScreen({ store, account, marks, area, openOrders, openSaved, openArea, chat, install, signIn, signOut, otherStore, restore, page }: AccountProps) {
  const theme = useUITheme();
  const [leaving, setLeaving] = useState(false);
  const notices = useNotices(), door = useNoticeDoor();
  const me = account.phase === "ready" ? account.session.me : null;
  const savedHere = marks.saved.length;
  const icon = { size: 22, color: theme.brand, strokeWidth: 2 } as const;
  const areaRow: Place | null = openArea ? { id: "area", label: "منطقتك", note: area.chosen ? `${area.chosen.provinceName}، ${area.chosen.name}` : "لتعرف رسوم التوصيل", icon: <MapPin {...icon} />, onPress: openArea } : null;
  const tiles: Place[] = [
    { id: "orders", label: "طلباتي", note: me ? "حالة كل طلب وإيصاله" : "تظهر بعد الدخول", icon: <ClipboardList {...icon} />, onPress: openOrders },
    { id: "saved", label: "المحفوظات", note: savedHere ? productsText(savedHere) : "ما تضغط عليه القلب", icon: <Heart {...icon} />, onPress: openSaved },
    ...(chat ? [{ id: "chat", label: "المحادثة", note: chat.unread ? "رد جديد ينتظرك" : "اسأل قبل أن تطلب", icon: <MessageCircle {...icon} />, onPress: chat.open, count: chat.unread }] : []),
    ...(notices.phase !== "off" ? [{ id: "notices", label: "الإشعارات", note: me ? unreadText(notices.unread) : "كل جديد عن طلباتك", icon: <BellRing {...icon} />, onPress: door, count: notices.unread }] : []),
  ];
  // Two by two: a place without its pair takes the area beside it.
  const paired = tiles.length % 2 === 1 && !!areaRow;
  if (paired) tiles.push(areaRow);
  const rows: Place[] = [
    ...(areaRow && !paired ? [areaRow] : []),
    ...(install ? [{ id: "install", label: "ثبّت NatureCare", note: "يفتح من شاشة هاتفك مثل أي تطبيق", icon: <Smartphone {...icon} />, onPress: install.open }] : []),
    { id: "store", label: "معرض آخر", note: "افتحه برمزه", icon: <StoreIcon {...icon} />, onPress: otherStore },
  ];
  const shop = account.phase === "ready" && account.session.link ? `تسوّق من ${account.session.link.display_name}` : `تتصفّح ${storeTitle(store.store.display_name)}`;
  return (
    <ScrollPage place={`${store.store.code}|account`} restore={restore} testID="account" handle={page}>
      <Column style={{ maxWidth: 640, gap: 20 }}>
        <View style={[rtlRow, { height: 60, justifyContent: "space-between" }]}><T size={22} bold accessibilityRole="header">حسابي</T><NoticeBell /></View>
        <View style={{ marginTop: -8 }}>
          {account.phase === "checking" ? <SkeletonBlock height={184} radius={round.sheet} />
            : me ? <Card testID="account-me">
              <View style={[rtlRow, { gap: 14 }]}>
                <Medal>{initial(me.name)}</Medal>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <T size={22} bold color={theme.onHero} numberOfLines={1} style={{ lineHeight: 32 }}>{me.name || "أهلاً بك"}</T>
                  {!!me.phone && <T size={14} color={theme.onHero} style={{ opacity: 0.88, writingDirection: "ltr", textAlign: "right" }}>{arDigits(me.phone)}</T>}
                </View>
              </View>
              <Foot text={shop} />
            </Card>
            : <Card testID="account-guest">
              <View style={[rtlRow, { gap: 14, alignItems: "flex-start" }]}>
                <Medal><NatureCareFlower size={40} label="" /></Medal>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <T size={20} bold color={theme.onHero} style={{ lineHeight: 30 }}>{account.phase === "failed" ? "تعذّرت قراءة حسابك الآن" : "أهلاً بك"}</T>
                  <T size={14} color={theme.onHero} style={{ opacity: 0.9, lineHeight: 22 }}>{account.phase === "failed" ? "سلتك ومحفوظاتك على هذا الجهاز كما هي." : "تتصفّح كزائر. الدخول برقم موبايلك يحفظ سلتك وطلباتك ومحادثتك على أي جهاز."}</T>
                </View>
              </View>
              {account.phase !== "off" && <PrimaryButton tone="soft" label={account.phase === "failed" ? "حاول مجدداً" : "الدخول برقم الموبايل"} onPress={signIn} testID="account-sign-in" />}
            </Card>}
        </View>
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 12 }}>
          {tiles.map((t) => <Tile key={t.id} {...t} />)}
        </View>
        <View style={{ gap: 10 }}>
          <Title>الإعدادات</Title>
          <PushSettingsRow key={account.phase === "ready" ? account.user : "guest"} active={!!me} chat={!!chat} />
          <View style={{ borderWidth: 1, borderColor: theme.line, overflow: "hidden", ...leaf(round.panel) }}>
            {rows.map((r, i) => <Row key={r.id} {...r} first={!i} />)}
          </View>
        </View>
        {!!me && <Press onPress={() => { setLeaving(true); void signOut().finally(() => setLeaving(false)); }} disabled={leaving} label="تسجيل الخروج" testID="account-sign-out" style={{ alignItems: "center" }}>
          <View style={[rtlRow, { gap: 8 }]}><LogOut size={18} color={theme.danger} /><T size={15} bold color={theme.danger}>{leaving ? "نسجّل خروجك…" : "تسجيل الخروج"}</T></View>
        </Press>}
      </Column>
    </ScrollPage>
  );
}

const initial = (name: string | null) => { const letter = [...(name ?? "").trim()][0]; return letter ? <Letter>{letter}</Letter> : <NatureCareFlower size={40} label="" />; };
function Letter({ children }: { children: string }) {
  const theme = useUITheme();
  return <T size={28} bold fixed center color={theme.brand} style={{ lineHeight: 40 }}>{children}</T>;
}
const Title = ({ children }: { children: string }) => <T size={16} bold accessibilityRole="header">{children}</T>;

/** The one pass of light plays on the first card of a visit. */
let lit = false;

function Card({ children, testID }: { children: React.ReactNode; testID: string }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const { width } = useWindowDimensions();
  const [plays] = useState(() => !lit);
  const light = useSharedValue(0);
  useEffect(() => {
    lit = true;
    if (plays && !reduced) light.set(withDelay(duration.enter, withTiming(1, { duration: 900, easing: Easing.bezier(0.77, 0, 0.175, 1) })));
  }, [plays, reduced, light]);
  const across = Math.min(width, 640) + 160;
  const pass = useAnimatedStyle(() => ({ opacity: Math.sin(Math.PI * light.get()), transform: [{ translateX: across - 160 - across * light.get() }, { rotate: "14deg" }] }));
  return (
    <Landing from={{ y: 8 }} ms={duration.enter} gentle play={plays}>
      <View testID={testID} style={{ minHeight: 168, padding: 18, gap: 18, justifyContent: "space-between", overflow: "hidden", ...leaf(round.sheet), boxShadow: "0px 10px 24px rgba(8,52,29,0.22)" }}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <GradientFill colors={[theme.heroFrom, theme.heroTo, "#1a6a41"]} locations={[0, 0.6, 1]} start={{ x: 1, y: 0 }} end={{ x: 0, y: 1 }} />
          <View style={{ position: "absolute", left: -46, bottom: -58, opacity: 0.16 }}><NatureCareFlower size={230} color={theme.onHero} side={false} label="" /></View>
          <Animated.View style={[{ position: "absolute", top: -60, bottom: -60, left: 0, width: 90, backgroundColor: "rgba(255,250,240,0.10)", opacity: 0 }, pass]} />
          <View style={[StyleSheet.absoluteFill, leaf(round.sheet), { borderWidth: 1, borderColor: theme.gold, opacity: 0.55 }]} />
        </View>
        {children}
      </View>
    </Landing>
  );
}

/** Her initial, or the logo, on ivory inside a gold ring. */
function Medal({ children }: { children: React.ReactNode }) {
  const theme = useUITheme();
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" style={{ width: 68, height: 68, borderRadius: 34, borderWidth: 2, borderColor: theme.gold, padding: 3 }}>
      <View style={{ flex: 1, borderRadius: 30, alignItems: "center", justifyContent: "center", backgroundColor: theme.onHero }}>{children}</View>
    </View>
  );
}

function Foot({ text }: { text: string }) {
  const theme = useUITheme();
  return (
    <View style={{ gap: 12 }}>
      <View style={{ height: 1, backgroundColor: theme.gold, opacity: 0.45 }} />
      <View style={[rtlRow, { gap: 10, justifyContent: "space-between" }]}>
        <T size={14} color={theme.onHero} numberOfLines={1} style={{ flexShrink: 1, opacity: 0.94 }}>{text}</T>
        <T size={16} fixed color={theme.gold} style={{ fontFamily: wordmark, lineHeight: 22 }}>NatureCare</T>
      </View>
    </View>
  );
}

function Tile({ label, note, icon, onPress, count = 0, id }: Place) {
  const theme = useUITheme();
  const node = useRef<ViewNode>(null);
  return (
    <View ref={node} style={{ flexGrow: 1, flexBasis: "45%", minWidth: 130 }}>
      <Press onPress={() => onPress(node.current)} label={[label, note].join("، ")} testID={`account-${id}`}
        style={{ minHeight: 112, justifyContent: "flex-start", padding: 14, gap: 10, backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.line, ...leaf(round.panel) }}>
        <View style={{ alignSelf: "flex-end", width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft, ...leaf(14) }}>
          {icon}
          <CountBadge count={count} numerals="arabic" tone={id === "notices" ? "danger" : "brand"} style={{ top: -7, left: -7 }} />
        </View>
        <View><T size={16} bold numberOfLines={1}>{label}</T><T size={13} color={theme.inkSoft} numberOfLines={2}>{note}</T></View>
      </Press>
    </View>
  );
}

function Row({ label, note, icon, onPress, first, id }: Place & { first: boolean }) {
  const theme = useUITheme();
  return (
    <Pressable onPress={() => onPress()} accessibilityRole="button" accessibilityLabel={`${label}، ${note}`} testID={`account-${id}`}
      style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 64, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: pressed ? theme.surfaceAlt : theme.surface, borderTopWidth: first ? 0 : 1, borderTopColor: theme.line }]}>
      <View style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft, ...leaf(14) }}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0 }}><T size={16} bold numberOfLines={1}>{label}</T><T size={13} color={theme.inkSoft} numberOfLines={2}>{note}</T></View>
      <ChevronLeft size={20} color={theme.inkSoft} />
    </Pressable>
  );
}
