// The store's states that are not a store: loading, a slow line, no connection, a wrong code, a store that is paused or
// closed. Each says what happened in the customer's words and offers the one thing to do next.
import React from "react";
import { Animated, ScrollView, View } from "react-native";
import { Clock, SearchX, Store as StoreIcon, WifiOff } from "lucide-react-native";
import { AnimatedLogo } from "@naturecare/ui/src/AnimatedLogo";
import { SkeletonBlock } from "@naturecare/ui/src/Skeleton";
import { StatePanel } from "@naturecare/ui/src/StatePanel";
import { useUITheme } from "@naturecare/ui/src/theme";
import { useArrival } from "@naturecare/ui/src/useArrival";
import { gap, round } from "../identity";
import { useShelf } from "../ProductGrid";
import { HEAD, SEARCH } from "../StoreHeader";
import { Column, PrimaryButton, T } from "../ui";

/** The categories' place (CategoryRail), where a slow line's words take over from their skeleton (a 56 dp logo, 8 dp and
 *  one line of text fit in it), so the tiles never move when they appear. */
const SLOW_SLOT = 118;

export function StoreSkeleton({ slow }: { slow: boolean }) {
  const { columns, width, height } = useShelf();
  return (
    <ScrollView testID="store-loading" accessibilityLabel="جارٍ فتح المعرض">
      {/* The page's own measures (StoreHeader, CategoryRail, ProductCard), so nothing moves when the store arrives. */}
      <Column>
        <View style={{ height: HEAD, flexDirection: "row-reverse", alignItems: "center", gap: 10 }}>
          <SkeletonBlock width={40} height={40} radius={14} /><SkeletonBlock width={150} height={18} />
        </View>
        <View style={{ height: SEARCH, justifyContent: "center" }}><SkeletonBlock height={48} radius={round.field} /></View>
        <View style={{ minHeight: SLOW_SLOT, justifyContent: "center" }} testID="store-slow-slot">{slow ? <SlowLine /> : <Rail />}</View>
        <View style={{ height: 44, justifyContent: "center" }}><SkeletonBlock width={120} height={18} /></View>
        <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: gap.card }}>
          {Array.from({ length: columns * 2 }, (_, i) => <View key={i} style={{ width, height, gap: 10 }}>
            <SkeletonBlock height={width} radius={round.picture} />
            <SkeletonBlock height={14} width={width * 0.85} />
            <SkeletonBlock height={18} width={width * 0.5} />
            <SkeletonBlock height={44} radius={round.button} />
          </View>)}
        </View>
      </Column>
    </ScrollView>
  );
}
const Rail = () => (
  <View style={{ flexDirection: "row-reverse", gap: 12, overflow: "hidden" }}>
    {[0, 1, 2, 3, 4, 5].map((i) => <View key={i} style={{ alignItems: "center", gap: 6 }}><SkeletonBlock width={64} height={64} radius={round.mark} /><SkeletonBlock width={48} height={12} /></View>)}
  </View>
);

/** The slow connection's line, in the slot the skeleton keeps for it so nothing around it moves: the logo waits (it
 *  breathes, its assembly played once a session: motion map §2) and the line fades in once, in place. */
function SlowLine() {
  const theme = useUITheme();
  const arrival = useArrival(0, 0);
  return (
    <Animated.View style={[{ alignItems: "center", gap: 8 }, arrival]} testID="store-slow">
      <AnimatedLogo size={56} mode="wait" label="" once="customer-slow" />
      <T size={14} center color={theme.inkSoft}>الاتصال بطيء. ما زلنا نفتح المعرض…</T>
    </Animated.View>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingVertical: 32 }}><Column style={{ maxWidth: 520 }}>{children}</Column></ScrollView>;
}

export function Offline({ retry, kind }: { retry: () => void; kind: "offline" | "server" | "unconfigured" }) {
  const theme = useUITheme();
  const words = kind === "offline"
    ? { title: "لا اتصال بالإنترنت", body: "تحقّق من الاتصال ثم حاول مجدداً. سلتك محفوظة على هذا الجهاز." }
    : kind === "unconfigured"
      ? { title: "هذه النسخة غير موصولة بخادم", body: "نسخة المعاينة هذه بلا إعداد خادم، فلا يمكنها فتح أي معرض." }
      : { title: "تعذّر فتح المعرض الآن", body: "حدث خلل مؤقت عندنا. حاول بعد قليل، وسلتك محفوظة على هذا الجهاز." };
  return <Centered>
    <StatePanel testID="store-offline" tone="problem" icon={<WifiOff size={28} color={theme.danger} />} title={words.title} body={words.body}
      action={kind === "unconfigured" ? undefined : <PrimaryButton label="حاول مجدداً" onPress={retry} testID="store-retry" />} />
  </Centered>;
}

export function NotFound({ home }: { home: () => void }) {
  const theme = useUITheme();
  return <Centered>
    <StatePanel testID="store-not-found" icon={<SearchX size={28} color={theme.brand} />} title="لم نجد هذا المعرض"
      body="ربما في الرابط خطأ، أو لم يُنشر المعرض بعد. اطلب الرابط من جديد ممن أرسله لك."
      action={<PrimaryButton label="فتح معرض برمز آخر" onPress={home} tone="soft" />} />
  </Centered>;
}

export function Paused({ name }: { name: string }) {
  const theme = useUITheme();
  return <Centered>
    <StatePanel testID="store-paused" tone="gold" icon={<Clock size={28} color={theme.goldInk} />} title={`${name} في استراحة`}
      body="أوقفت صاحبة المعرض استقبال الزوار مؤقتاً. ستجد المعرض هنا حين تعيد فتحه، وسلتك محفوظة على هذا الجهاز." />
  </Centered>;
}

export function Closed({ home }: { home: () => void }) {
  const theme = useUITheme();
  return <Centered>
    <StatePanel testID="store-closed" icon={<StoreIcon size={28} color={theme.brand} />} title="هذا المعرض لم يعد متاحاً"
      body="أُغلق المعرض. يمكنك فتح معرض آخر برمزه."
      action={<PrimaryButton label="فتح معرض برمز آخر" onPress={home} tone="soft" />} />
  </Centered>;
}
