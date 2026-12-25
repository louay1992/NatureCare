// «حسابي»: who she is here, and the few things that are hers: her orders, what she saved, the conversation, her area, the
// notifications, the app on her phone. A guest sees the same page with one line on what signing in adds; nothing on it
// asks her to sign in to look around.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { ChevronLeft, ClipboardList, Heart, LogOut, MapPin, MessageCircle, Smartphone, Store as StoreIcon } from "lucide-react-native";
import { SkeletonBlock } from "@naturecare/ui/src/Skeleton";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { AreaApi } from "../area";
import { arDigits, productsText, storeTitle } from "../format";
import { leaf, round } from "../identity";
import type { MarksApi } from "../marks";
import type { OpenStore } from "../model";
import { PushSettingsRow } from "../PushNotice";
import { ScrollPage, type ScrollHandle } from "../scroll";
import { Column, Press, PrimaryButton, T, rtlRow } from "../ui";
import type { AccountState } from "../useAccount";

export type AccountRow = { key: string; label: string; note?: string; icon: React.ReactNode; onPress: () => void };

export function AccountScreen({ store, account, marks, area, openOrders, openSaved, openArea, chat, install, signIn, signOut, otherStore, restore, page }: {
  store: OpenStore; account: AccountState; marks: MarksApi; area: AreaApi; openOrders: () => void; openSaved: () => void; openArea?: () => void;
  chat?: { open: () => void; unread: number }; install?: { open: () => void }; signIn: () => void; signOut: () => Promise<void>; otherStore: () => void;
  restore: boolean; page?: React.Ref<ScrollHandle>;
}) {
  const theme = useUITheme();
  const [leaving, setLeaving] = useState(false);
  const me = account.phase === "ready" ? account.session.me : null;
  const savedHere = marks.saved.length;
  const color = theme.brand, icon = { size: 21, color, strokeWidth: 2 } as const;
  const rows: AccountRow[] = [
    { key: "orders", label: "طلباتي", note: me ? "حالة كل طلب وإيصاله" : "تظهر بعد الدخول برقم موبايلك", icon: <ClipboardList {...icon} />, onPress: openOrders },
    { key: "saved", label: "المحفوظات", note: savedHere ? productsText(savedHere) : "ما تضغط عليه القلب", icon: <Heart {...icon} />, onPress: openSaved },
    ...(chat ? [{ key: "chat", label: `محادثة ${store.store.display_name}`, note: chat.unread ? `${arDigits(String(chat.unread))} رسائل جديدة` : "اسأل عن أي منتج قبل أن تطلب", icon: <MessageCircle {...icon} />, onPress: chat.open }] : []),
    ...(openArea ? [{ key: "area", label: "منطقتك", note: area.chosen ? `${area.chosen.provinceName}، ${area.chosen.name}` : "لتعرف رسوم التوصيل", icon: <MapPin {...icon} />, onPress: openArea }] : []),
    ...(install ? [{ key: "install", label: "ثبّت NatureCare", note: "يفتح من شاشة هاتفك مثل أي تطبيق", icon: <Smartphone {...icon} />, onPress: install.open }] : []),
    { key: "store", label: "معرض آخر", note: "افتحه برمزه", icon: <StoreIcon {...icon} />, onPress: otherStore },
  ];
  return (
    <ScrollPage place={`${store.store.code}|account`} restore={restore} testID="account" handle={page}>
      <Column style={{ maxWidth: 640, gap: 16 }}>
        <View style={{ height: 52, justifyContent: "center" }}><T size={22} bold accessibilityRole="header">حسابي</T></View>
        {account.phase === "checking" ? <SkeletonBlock height={92} radius={round.panel} />
          : me ? <View testID="account-me" style={{ padding: 16, gap: 2, backgroundColor: theme.brand, ...leaf(round.panel) }}>
            <T size={18} bold color={theme.onBrand} numberOfLines={1}>{me.name || "أهلاً بك"}</T>
            {!!me.phone && <T size={14} color={theme.onBrand} style={{ opacity: 0.9, writingDirection: "ltr", textAlign: "right" }}>{arDigits(me.phone)}</T>}
            <T size={14} color={theme.onBrand} style={{ opacity: 0.9 }} numberOfLines={1}>{account.phase === "ready" && account.session.link ? `تسوّق من ${account.session.link.display_name}` : `تتصفّح ${storeTitle(store.store.display_name)}`}</T>
          </View>
          : <View testID="account-guest" style={{ padding: 16, gap: 10, backgroundColor: theme.surfaceAlt, ...leaf(round.panel) }}>
            <T size={16} bold>{account.phase === "failed" ? "تعذّرت قراءة حسابك الآن" : "تتصفّح كزائر"}</T>
            <T size={14} color={theme.inkSoft}>{account.phase === "failed" ? "سلتك ومحفوظاتك على هذا الجهاز كما هي." : "الدخول برقم موبايلك يحفظ سلتك وطلباتك ومحادثتك على أي جهاز."}</T>
            {account.phase !== "off" && <PrimaryButton label={account.phase === "failed" ? "حاول مجدداً" : "الدخول"} onPress={signIn} testID="account-sign-in" />}
          </View>}
        <View style={{ borderWidth: 1, borderColor: theme.line, overflow: "hidden", ...leaf(round.panel) }}>
          {rows.map((r, i) => (
            <Pressable key={r.key} onPress={r.onPress} accessibilityRole="button" accessibilityLabel={[r.label, r.note].filter(Boolean).join("، ")} testID={`account-${r.key}`}
              style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 64, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: pressed ? theme.surfaceAlt : theme.surface, borderTopWidth: i ? 1 : 0, borderTopColor: theme.line }]}>
              <View style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft, ...leaf(14) }}>{r.icon}</View>
              <View style={{ flex: 1, minWidth: 0 }}><T size={16} bold numberOfLines={1}>{r.label}</T>{!!r.note && <T size={13} color={theme.inkSoft} numberOfLines={2}>{r.note}</T>}</View>
              <ChevronLeft size={20} color={theme.inkSoft} />
            </Pressable>
          ))}
        </View>
        <PushSettingsRow active={!!me} chat={!!chat} />
        {!!me && <Press onPress={() => { setLeaving(true); void signOut().finally(() => setLeaving(false)); }} disabled={leaving} label="تسجيل الخروج" testID="account-sign-out" style={{ alignItems: "center" }}>
          <View style={[rtlRow, { gap: 8 }]}><LogOut size={18} color={theme.danger} /><T size={15} bold color={theme.danger}>{leaving ? "نسجّل خروجك…" : "تسجيل الخروج"}</T></View>
        </Press>}
      </Column>
    </ScrollPage>
  );
}
