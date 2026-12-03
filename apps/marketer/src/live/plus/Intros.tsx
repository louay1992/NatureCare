// The two introduction pages of NatureCare Plus (owner's decision, 3 December 2026: the outer shell only for now).
//
// - GoalsIntro: a compact card on top of «أهدافي» that says honestly what the personal-goals section will offer and that
//   it is coming. Everything already built in «أهدافي» (the level card, the garden, the vouchers and the challenges)
//   follows it unchanged and keeps working.
// - InvestIntro: the whole «استثماري» tab. There is no investment contract on the server yet, so it shows no balance,
//   no number and no button that moves money: only what the section will hold and that nothing is asked of her now.
// The artwork is drawn from NatureCare's own forms (a sprout, the gold of the bag) and never moves.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Circle, Ellipse, Path, Rect } from "react-native-svg";
import { BookOpenText, Footprints, Layers, PackageSearch, ReceiptText, Target, Wallet, type LucideIcon } from "lucide-react-native";
import { OfferTag } from "@naturecare/ui";
import { Card, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { space, touch } from "../../design/tokens";
import { AnimatedChevron, Collapsible } from "../storefront/ClubParts";

type Feature = { icon: LucideIcon; title: string; body: string };

const goalFeatures: Feature[] = [
  { icon: Target, title: "هدف شخصي تختارينه", body: "باسمكِ ومقياسه وفترته، مع فصل ما تحقق عمّا ينتظر وما تبقّى." },
  { icon: Footprints, title: "خطوتكِ الأقرب", body: "خطوة واحدة من بياناتكِ الفعلية، ومعها سبب اختيارها." },
  { icon: BookOpenText, title: "قصة إنجازي", body: "ما تحقق والمحطة التالية، ومشاركة اختيارية تحمي خصوصيتكِ." },
];

const investFeatures: Feature[] = [
  { icon: PackageSearch, title: "استكشاف المنتجات", body: "تكلفة القطعة وربحها المحدد في شروطها، والكمية المتاحة للمشاركة." },
  { icon: Layers, title: "مشاركاتي", body: "كل مشاركة برقمها وشروطها كما اعتُمدت يوم المشاركة." },
  { icon: Wallet, title: "المحفظة", body: "رأس المال النشط والأصل المسترد والربح المحقق، كلٌّ في سطره ولا يُجمعان." },
  { icon: ReceiptText, title: "سجل التوزيعات", body: "كل توزيع بسببه ووقته ومرجعه." },
];

const soon = <OfferTag label="قريباً" tone="gold" accessibilityLabel="قريباً، قسم قيد الإعداد" />;

function FeatureRow({ feature }: { feature: Feature }) {
  const c = usePalette();
  const corners = useCorners();
  const Icon = feature.icon;
  return (
    <View style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: space.md }} accessible accessibilityLabel={`${feature.title}: ${feature.body}`}>
      <View style={{ width: 36, height: 36, borderRadius: corners.sm, borderCurve: "continuous", backgroundColor: c.brandSoft, alignItems: "center", justifyContent: "center" }}>
        <Icon size={18} color={c.brand} strokeWidth={1.8} aria-hidden />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Txt kind="small" style={{ fontFamily: "ArabicBold" }}>{feature.title}</Txt>
        <Txt kind="caption" tone="soft">{feature.body}</Txt>
      </View>
    </View>
  );
}

/** A sprout rising toward a small gold flag on a hill: a goal, still ahead. */
function GoalsArt({ size }: { size: number }) {
  const c = usePalette();
  return (
    <Svg width={size} height={size} viewBox="0 0 72 72" accessible={false} aria-hidden>
      <Ellipse cx={36} cy={60} rx={26} ry={7} fill={c.brandSoft} />
      <Path d="M36 59 C36 50 35 44 36 36" stroke={c.brand} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      <Path d="M36 46 C29 46 25 41 25 35 C31 35 36 39 36 46 Z" fill={c.brand} />
      <Path d="M36 41 C42 41 47 37 47 30 C40 30 36 34 36 41 Z" fill={c.success} opacity={0.85} />
      <Path d="M52 58 L52 22" stroke={c.goldInk} strokeWidth={2} strokeLinecap="round" />
      <Path d="M52 23 L63 27 L52 31 Z" fill={c.gold} />
      <Circle cx={22} cy={20} r={2} fill={c.gold} opacity={0.7} />
      <Circle cx={30} cy={13} r={1.4} fill={c.gold} opacity={0.5} />
    </Svg>
  );
}

/** A product box with a leaf, and coins stacked beside it in their own pile: the product and what it earns, apart. */
function InvestArt({ size }: { size: number }) {
  const c = usePalette();
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessible={false} aria-hidden>
      <Ellipse cx={60} cy={100} rx={46} ry={9} fill={c.brandSoft} />
      <Rect x={22} y={44} width={46} height={52} rx={8} fill={c.goldSoft} stroke={c.gold} strokeWidth={2} />
      <Path d="M22 58 H68" stroke={c.gold} strokeWidth={2} />
      <Path d="M45 44 C45 32 52 24 62 22 C62 34 56 42 45 44 Z" fill={c.brand} />
      <Path d="M45 44 C44 36 39 31 32 30 C32 38 37 43 45 44 Z" fill={c.success} opacity={0.85} />
      <Circle cx={45} cy={76} r={9} fill="none" stroke={c.brand} strokeWidth={2} />
      <Path d="M41 76 C43 73 47 73 49 76 C47 79 43 79 41 76 Z" fill={c.brand} />
      {[0, 1, 2].map((i) => (
        <React.Fragment key={i}>
          <Ellipse cx={92} cy={92 - i * 9} rx={14} ry={5} fill={c.gold} />
          <Rect x={78} y={86 - i * 9} width={28} height={6} fill={c.gold} />
          <Ellipse cx={92} cy={86 - i * 9} rx={14} ry={5} fill={i === 2 ? c.goldSoft : c.gold} stroke={c.goldInk} strokeWidth={1} />
        </React.Fragment>
      ))}
    </Svg>
  );
}

/** On top of «أهدافي»: what the personal goals will be, and that they are coming. Folded details, no action. */
export function GoalsIntro() {
  const c = usePalette();
  const corners = useCorners();
  const [open, setOpen] = useState(false);
  return (
    <Card style={{ gap: space.md }}>
      <View style={{ flexDirection: "row-reverse", gap: space.md, alignItems: "center" }}>
        <View style={{ width: 76, height: 76, borderRadius: corners.md, borderCurve: "continuous", backgroundColor: c.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
          <GoalsArt size={68} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2, alignItems: "flex-end" }}>
          {soon}
          <Txt kind="heading" accessibilityRole="header" style={{ alignSelf: "stretch" }}>أهدافكِ الشخصية</Txt>
          <Txt kind="small" tone="soft" style={{ alignSelf: "stretch" }}>قسم تحددين فيه هدفكِ وتتابعين أقرب خطوة إليه. حديقتكِ وتحدياتكِ أدناه تعمل كما هي.</Txt>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} aria-expanded={open} accessibilityLabel="ماذا ستقدّم أهدافي؟"
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => ({ flexDirection: "row-reverse", alignItems: "center", gap: space.sm, minHeight: touch, opacity: pressed ? 0.7 : 1 })}>
        <Txt kind="small" tone="brand" style={{ flex: 1, fontFamily: "ArabicBold" }}>ماذا ستقدّم أهدافي؟</Txt>
        <AnimatedChevron open={open} color={c.brand} />
      </Pressable>
      <Collapsible open={open} gap={space.md}>
        {goalFeatures.map((feature) => <FeatureRow key={feature.title} feature={feature} />)}
        <Txt kind="caption" tone="soft">لا يُنشأ لكِ هدف أو عدّاد تلقائياً؛ حين يصبح القسم متاحاً تختارين بنفسكِ.</Txt>
      </Collapsible>
    </Card>
  );
}

/** «استثماري»: the introduction page, honest that nothing is live yet. No figures, no money action. */
export function InvestIntro() {
  const c = usePalette();
  const corners = useCorners();
  return (
    <View style={{ gap: space.md }} testID="invest-intro">
      <Card style={{ alignItems: "center", gap: space.sm, paddingVertical: space.xl }}>
        <View style={{ width: 132, height: 132, borderRadius: 66, backgroundColor: c.surfaceAlt, alignItems: "center", justifyContent: "center" }}>
          <InvestArt size={120} />
        </View>
        <View style={{ alignSelf: "center" }}>{soon}</View>
        <Txt kind="title" accessibilityRole="header" style={{ textAlign: "center" }}>استثماري</Txt>
        <Txt kind="body" tone="soft" style={{ textAlign: "center", maxWidth: 420 }}>
          مساحة لمشاركتكِ في منتجات NatureCare، بشروط واضحة لكل قطعة.
        </Txt>
      </Card>
      <View style={{ gap: space.xs, paddingHorizontal: space.xs }}>
        <Txt kind="small" tone="soft" accessibilityRole="header" style={{ fontFamily: "ArabicBold" }}>ما الذي سيضمّه القسم</Txt>
      </View>
      <Card style={{ gap: space.lg }}>
        {investFeatures.map((feature) => <FeatureRow key={feature.title} feature={feature} />)}
      </Card>
      <View style={{ flexDirection: "row-reverse", gap: space.sm, alignItems: "flex-start", padding: space.md, borderRadius: corners.md, borderCurve: "continuous",
        backgroundColor: c.infoSoft }} accessible accessibilityLabel="القسم قيد الإعداد. لا توجد الآن مشاركات أو أرصدة استثمار في التطبيق، ولا يُطلب منكِ أي دفع أو تسجيل. حين تعتمد الإدارة شروطه وتفعّله يظهر هنا.">
        <Txt kind="small" tone="info" style={{ flex: 1 }}>
          القسم قيد الإعداد. لا توجد الآن مشاركات أو أرصدة استثمار في التطبيق، ولا يُطلب منكِ أي دفع أو تسجيل. حين تعتمد الإدارة شروطه وتفعّله يظهر هنا.
        </Txt>
      </View>
    </View>
  );
}
