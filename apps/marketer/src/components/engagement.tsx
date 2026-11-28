import React, { useState } from "react";
import {
  View,
  Pressable,
  Modal,
  ScrollView,
  Image,
  StyleSheet,
} from "react-native";
import Svg, { Circle } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Shell, T, Row, Card, Button, Icon, Section, Tag, Empty } from "./ui";
import { Reveal, Tactile } from "./motion";
import { useAppearance } from "../theme/AppearanceProvider";
import { useStore } from "../state/store";
import { shapeRadius } from "../theme/preferences";
import { money, totals } from "../domain/orders";
import { covers } from "../data/media";
export const demoGoals = [
  {
    id: "rose-goal",
    productId: "rose",
    name: "تحدّي العناية بالبشرة",
    subtitle: "10 قطع من ماء الورد الطبيعي",
    done: 4,
    target: 10,
    reward: "30,000 ل.س",
    rewardType: "مكافأة نقدية توضيحية",
    status: "active",
    period: "حتى 15 كانون الأول 2026",
  },
  {
    id: "hair-goal",
    productId: "hair",
    name: "خطوة جديدة للشعر",
    subtitle: "8 عبوات من شامبو الأعشاب",
    done: 2,
    target: 8,
    reward: "200 نقطة",
    rewardType: "نقاط توضيحية",
    status: "active",
    period: "حتى 20 كانون الأول 2026",
  },
  {
    id: "soap-goal",
    productId: "soap",
    name: "أول إنجاز لكِ",
    subtitle: "5 قطع من صابون الغار",
    done: 5,
    target: 5,
    reward: "100 نقطة",
    rewardType: "تسوية المكافأة لم تُربط",
    status: "completed",
    period: "مثال على هدف مكتمل",
  },
];
export const pointEntries = [
  {
    id: "p1",
    name: "مكافأة هدف سابق",
    value: 200,
    status: "posted",
    date: "27 تشرين الثاني",
  },
  {
    id: "p2",
    name: "نقاط بيع مؤهلة",
    value: 120,
    status: "posted",
    date: "26 تشرين الثاني",
  },
  {
    id: "p3",
    name: "نقاط بيع مؤهلة",
    value: 80,
    status: "posted",
    date: "25 تشرين الثاني",
  },
  {
    id: "p4",
    name: "استخدام نقاط سابق",
    value: -60,
    status: "posted",
    date: "24 تشرين الثاني",
  },
  {
    id: "p5",
    name: "نقاط بانتظار الاستحقاق",
    value: 70,
    status: "pending",
    date: "اليوم",
  },
];
const investments = [
  {
    id: "i1",
    name: "مجموعة العناية بالشعر",
    amount: 300000,
    expected: 12000,
    status: "active",
    shares: 10,
    total: 10,
    period: "30 يومًا",
    unit: 100000,
  },
  {
    id: "i2",
    name: "مجموعة العناية اليومية",
    amount: 200000,
    expected: 8000,
    status: "preparing",
    shares: 7,
    total: 10,
    period: "30 يومًا",
    unit: 100000,
  },
];
function Ring({
  done,
  total,
  size = 76,
}: {
  done: number;
  total: number;
  size?: number;
}) {
  const { colors: C } = useAppearance();
  const r = size / 2 - 6,
    c = 2 * Math.PI * r,
    p = Math.min(1, Math.max(0, total ? done / total : 0));
  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={C.line}
          strokeWidth={5}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={C.green}
          strokeWidth={5}
          fill="none"
          strokeDasharray={`${c * p} ${c}`}
          strokeLinecap="round"
          rotation={-90}
          origin={`${size / 2},${size / 2}`}
        />
      </Svg>
      <T bold style={{ fontSize: 17, lineHeight: 29, color: C.green }}>
        {Math.round(p * 100)}%
      </T>
    </View>
  );
}
export function GrowthLinks() {
  const router = useRouter(),
    { colors: C, preferences } = useAppearance();
  return (
    <View style={{ gap: 10 }}>
      {[
        {
          path: "/goals",
          name: "الأهداف",
          subtitle: "تقدّمكِ، خطوة بخطوة",
          icon: "target",
          meta: "هدفان جاريان",
        },
        {
          path: "/points",
          name: "النقاط",
          subtitle: "رصيدكِ وحركاته بوضوح",
          icon: "star",
          meta: "340 نقطة توضيحية",
        },
        {
          path: "/investments",
          name: "الاستثمار",
          subtitle: "محفظتكِ وفرص النمو",
          icon: "invest",
          meta: "استكشاف المحفظة",
        },
      ].map((x, i) => (
        <Reveal key={x.path} index={i}>
          <Tactile label={x.name} onPress={() => router.push(x.path as "/")}>
            <View
              style={{
                backgroundColor: C.white,
                borderWidth: 1,
                borderColor: C.line,
                borderRadius: shapeRadius(preferences),
                padding: 16,
                flexDirection: "row-reverse",
                alignItems: "center",
                gap: 14,
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 18,
                  backgroundColor: C.mint,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={x.icon} size={24} />
              </View>
              <View style={{ flex: 1 }}>
                <T bold style={{ fontSize: 17 }}>
                  {x.name}
                </T>
                <T style={{ fontSize: 12, color: C.muted }}>{x.subtitle}</T>
                <T style={{ fontSize: 11, color: C.gold }}>{x.meta}</T>
              </View>
              <Icon name="chevron" size={17} color={C.muted} />
            </View>
          </Tactile>
        </Reveal>
      ))}
    </View>
  );
}
export function Home() {
  const { colors: C, preferences } = useAppearance(),
    store = useStore(),
    router = useRouter();
  const profit = store.orders.reduce((n, o) => n + totals(o.lines).profit, 0);
  return (
    <Shell>
      <Reveal>
        <T style={{ color: C.muted, fontSize: 13 }}>أهلًا بكِ في NatureCare</T>
        <T bold style={{ fontSize: 31, lineHeight: 49 }}>
          كل يوم، فرصة جديدة.
        </T>
      </Reveal>
      <Reveal index={1}>
        <LinearGradient
          colors={["#143c31", "#2d6249"]}
          start={{ x: 1, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={{
            borderRadius: shapeRadius(preferences),
            padding: 23,
            marginTop: 18,
            overflow: "hidden",
          }}
        >
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              width: 190,
              height: 190,
              borderRadius: 100,
              borderWidth: 1,
              borderColor: "#ffffff13",
              left: -50,
              top: -20,
            }}
          />
          <T style={{ color: "#d5e5d6", fontSize: 13 }}>
            أرباح متوقعة · من طلبات التجربة
          </T>
          <T bold style={{ fontSize: 31, lineHeight: 60, color: "white" }}>
            {money(profit)}
          </T>
          <Row style={{ justifyContent: "space-between", marginTop: 8 }}>
            <View>
              <T style={{ fontSize: 12, color: "#d5e5d6" }}>طلباتك التجريبية</T>
              <T bold style={{ color: "white", fontSize: 22 }}>
                {store.orders.length}
              </T>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="تفاصيل أرباحي"
              onPress={() => router.push("/earnings")}
              style={{
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 14,
                backgroundColor: "#ffffff16",
                borderRadius: 14,
              }}
            >
              <T style={{ color: "white", fontSize: 13 }}>عرض التفاصيل</T>
            </Pressable>
          </Row>
        </LinearGradient>
      </Reveal>
      <View style={{ marginTop: 18 }}>
        <Button
          label="ابدئي طلبًا جديدًا"
          icon="plus"
          onPress={() => router.push("/catalog")}
        />
      </View>
      <Section
        title="اختيارات تبدأ معكِ"
        action="الأصناف"
        onPress={() => router.push("/categories")}
      />
      <Tactile label="اكتشاف المنتجات" onPress={() => router.push("/catalog")}>
        <Card>
          <Row>
            <Image
              source={covers.rose}
              style={{ width: 95, height: 105, borderRadius: 20 }}
            />
            <View style={{ flex: 1 }}>
              <Tag label="من الطبيعة إلى اختياراتك" />
              <T bold style={{ fontSize: 20, marginTop: 5 }}>
                منتجات تلهمكِ للبيع
              </T>
              <T style={{ fontSize: 12, color: C.muted }}>
                تصفّحي، قارني، وحدّدي ربحكِ.
              </T>
            </View>
          </Row>
        </Card>
      </Tactile>
      <Section title="مساحة نموّكِ" />
      <T style={{ color: C.muted, fontSize: 12, marginBottom: 12 }}>
        أمثلة على الأهداف والنقاط ومحفظة الاستثمار
      </T>
      <GrowthLinks />
    </Shell>
  );
}
export function Goals() {
  const { colors: C } = useAppearance(),
    router = useRouter(),
    [filter, setFilter] = useState("active");
  const displayed = demoGoals.filter(
    (g) => filter === "all" || g.status === filter,
  );
  return (
    <Shell title="الأهداف" back>
      <Reveal>
        <Tag label="تقدّم يستحق المتابعة" />
        <T bold style={{ fontSize: 30, lineHeight: 49, marginTop: 10 }}>
          هدف واضح.{"\n"}خطوات أقرب للإنجاز.
        </T>
        <T style={{ color: C.muted, fontSize: 13, marginTop: 8 }}>
          كل بيع مؤهل يقرّبكِ من هدفكِ وفق القواعد التي ستُعتمد.
        </T>
      </Reveal>
      <View style={{ marginTop: 20 }}>
        <Segment
          options={[
            { id: "active", label: "الجارية" },
            { id: "completed", label: "المكتملة" },
            { id: "all", label: "الكل" },
          ]}
          value={filter}
          onChange={setFilter}
        />
      </View>
      <View key={filter} style={{ gap: 14, marginTop: 20 }}>
        {displayed.map((g, i) => (
          <Reveal key={g.id} index={i}>
            <Tactile
              label={`تفاصيل ${g.name}`}
              onPress={() =>
                router.push({ pathname: "/goal/[id]", params: { id: g.id } })
              }
            >
              <Card>
                <Row style={{ justifyContent: "space-between" }}>
                  <Tag
                    label={
                      g.status === "completed"
                        ? "مكتمل في المثال"
                        : "جارٍ في المثال"
                    }
                  />
                  <Icon name="target" color={C.gold} />
                </Row>
                <Row>
                  <Image
                    source={covers[g.productId]}
                    style={{ width: 66, height: 76, borderRadius: 16 }}
                  />
                  <View style={{ flex: 1 }}>
                    <T bold style={{ fontSize: 18 }}>
                      {g.name}
                    </T>
                    <T style={{ color: C.muted, fontSize: 12 }}>{g.subtitle}</T>
                  </View>
                </Row>
                <Row style={{ justifyContent: "space-between" }}>
                  <Ring done={g.done} total={g.target} />
                  <View>
                    <T bold style={{ fontSize: 20 }}>
                      {g.done} من {g.target}
                    </T>
                    <T style={{ fontSize: 12, color: C.muted }}>
                      {g.target - g.done
                        ? `باقي ${g.target - g.done} قطع`
                        : "وصلتِ إلى الهدف في هذا المثال"}
                    </T>
                  </View>
                </Row>
                <View
                  style={{
                    height: 1,
                    backgroundColor: C.line,
                    marginVertical: 5,
                  }}
                />
                <Row style={{ justifyContent: "space-between" }}>
                  <T style={{ fontSize: 12, color: C.muted }}>
                    المكافأة التوضيحية
                  </T>
                  <T bold style={{ color: C.green }}>
                    {g.reward}
                  </T>
                </Row>
                <T style={{ fontSize: 11, color: C.muted }}>{g.period}</T>
              </Card>
            </Tactile>
          </Reveal>
        ))}
      </View>
      <DemoNotice />
    </Shell>
  );
}
export function GoalDetail() {
  const { id } = useLocalSearchParams<{ id: string }>(),
    g = demoGoals.find((g) => g.id === id),
    router = useRouter(),
    { colors: C } = useAppearance();
  return (
    <Shell title="تفاصيل الهدف" back>
      {!g ? (
        <Empty title="الهدف غير موجود" body="اختاري هدفًا من القائمة." />
      ) : (
        <>
          <Card>
            <Row style={{ justifyContent: "space-between" }}>
              <Icon name="target" size={32} />
              <Ring done={g.done} total={g.target} size={100} />
            </Row>
            <T bold style={{ fontSize: 25, lineHeight: 42 }}>
              {g.name}
            </T>
            <T style={{ color: C.muted }}>{g.subtitle}</T>
            <T bold style={{ fontSize: 20, color: C.green }}>
              المنجز {g.done} · المتبقي {g.target - g.done}
            </T>
          </Card>
          <Section title="ما الذي ستحصلين عليه؟" />
          <Card>
            <Row>
              <Icon name="star" color={C.gold} />
              <T bold style={{ fontSize: 22 }}>
                {g.reward}
              </T>
            </Row>
            <T style={{ fontSize: 13, color: C.muted }}>{g.rewardType}</T>
            <T style={{ fontSize: 12, color: C.muted }}>
              استحقاق المكافأة وتسويتها وأثر المرتجعات تُربط بالخادم بعد اعتماد
              القواعد.
            </T>
          </Card>
          <View style={{ marginTop: 20 }}>
            <Button
              label="عرض منتج الهدف"
              icon="bag"
              onPress={() =>
                router.push({
                  pathname: "/product/[id]",
                  params: { id: g.productId },
                })
              }
            />
          </View>
          <DemoNotice />
        </>
      )}
    </Shell>
  );
}
export function Segment({
  options,
  value,
  onChange,
}: {
  options: { id: string; label: string }[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { colors: C } = useAppearance();
  return (
    <View
      style={{
        flexDirection: "row-reverse",
        padding: 5,
        borderRadius: 20,
        backgroundColor: C.mint,
        gap: 5,
      }}
    >
      {options.map((x) => (
        <Pressable
          key={x.id}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === x.id }}
          aria-selected={value === x.id}
          accessibilityLabel={x.label}
          onPress={() => onChange(x.id)}
          style={{
            flex: 1,
            backgroundColor: value === x.id ? C.white : "transparent",
            borderRadius: 15,
            minHeight: 45,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 6,
          }}
        >
          <T
            bold={value === x.id}
            style={{ fontSize: 13, color: value === x.id ? C.green : C.muted }}
          >
            {x.label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
export function Points() {
  const { colors: C, preferences } = useAppearance(),
    [filter, setFilter] = useState("all");
  const balance = pointEntries
      .filter((x) => x.status === "posted")
      .reduce((n, x) => n + x.value, 0),
    pending = pointEntries
      .filter((x) => x.status === "pending")
      .reduce((n, x) => n + x.value, 0);
  const entries = pointEntries.filter(
    (x) =>
      filter === "all" ||
      (filter === "pending"
        ? x.status === "pending"
        : filter === "earned"
          ? x.value > 0 && x.status === "posted"
          : x.value < 0),
  );
  return (
    <Shell title="النقاط" back>
      <Reveal>
        <T bold style={{ fontSize: 30, lineHeight: 48 }}>
          كل نقطة، تحكي إنجازًا.
        </T>
        <LinearGradient
          colors={["#254b36", "#426749"]}
          style={{
            padding: 25,
            borderRadius: shapeRadius(preferences),
            marginTop: 18,
          }}
        >
          <Row style={{ justifyContent: "space-between" }}>
            <T style={{ color: "#e1e8d5" }}>رصيد النموذج التوضيحي</T>
            <Icon name="star" color="#e0c182" size={26} />
          </Row>
          <Row style={{ alignItems: "baseline", gap: 8 }}>
            <T bold style={{ fontSize: 48, lineHeight: 80, color: "white" }}>
              {balance}
            </T>
            <T style={{ color: "#dbe6d4" }}>نقطة</T>
          </Row>
          <T style={{ fontSize: 12, color: "#e1e8d5" }}>
            {pending} نقطة بانتظار الاستحقاق في المثال
          </T>
        </LinearGradient>
      </Reveal>
      <Section title="حركات نقاطكِ" />
      <Segment
        options={[
          { id: "all", label: "الكل" },
          { id: "earned", label: "مضافة" },
          { id: "used", label: "مستخدمة" },
          { id: "pending", label: "بانتظار" },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <View key={filter} style={{ gap: 10, marginTop: 18 }}>
        {entries.map((e, i) => (
          <Reveal key={e.id} index={i}>
            <Card>
              <Row>
                <View
                  style={{
                    width: 43,
                    height: 43,
                    borderRadius: 15,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: C.mint,
                  }}
                >
                  <Icon
                    name={
                      e.status === "pending"
                        ? "clock"
                        : e.value > 0
                          ? "plus"
                          : "minus"
                    }
                    size={20}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <T bold style={{ fontSize: 14 }}>
                    {e.name}
                  </T>
                  <T style={{ fontSize: 11, color: C.muted }}>{e.date}</T>
                </View>
                <T
                  bold
                  style={{
                    fontSize: 20,
                    color:
                      e.status === "pending"
                        ? C.muted
                        : e.value > 0
                          ? C.green
                          : C.text,
                  }}
                >
                  {e.value > 0 ? "+" : ""}
                  {e.value}
                </T>
              </Row>
            </Card>
          </Reveal>
        ))}
      </View>
      <Section title="كيف تُحتسب النقاط؟" />
      <Card>
        <T style={{ fontSize: 13, color: C.muted }}>
          تظهر النقاط المضافة والمستخدمة والمعلّقة بشكل منفصل. قواعد البيع المؤهل
          والمرتجع والاستبدال لم تُفعّل بعد؛ لا يمكن صرف نقاط فعلية من هذه
          المعاينة.
        </T>
      </Card>
      <DemoNotice />
    </Shell>
  );
}
export function Investments() {
  const { colors: C, preferences } = useAppearance(),
    [filter, setFilter] = useState("all"),
    [selected, setSelected] = useState<(typeof investments)[number] | null>(
      null,
    );
  const amount = investments.reduce((n, x) => n + x.amount, 0);
  return (
    <Shell title="الاستثمار" back>
      <Reveal>
        <Tag label="محفظة الاستثمار · نموذج واجهة" />
        <T bold style={{ fontSize: 30, lineHeight: 49, marginTop: 10 }}>
          رؤية أوضح{"\n"}لفرص النمو.
        </T>
        <LinearGradient
          colors={["#163d30", "#3c6244"]}
          style={{
            padding: 24,
            borderRadius: shapeRadius(preferences),
            marginTop: 18,
          }}
        >
          <T style={{ color: "#d8e3d1", fontSize: 13 }}>
            مبالغ المحفظة التوضيحية
          </T>
          <T bold style={{ color: "white", fontSize: 32, lineHeight: 64 }}>
            {money(amount)}
          </T>
          <Row style={{ justifyContent: "space-between", marginTop: 10 }}>
            <T style={{ color: "#d8e3d1", fontSize: 12 }}>
              {investments.length} أمثلة استثمار
            </T>
            <Tag label="لا توجد معاملة فعلية" color="#e8d3a1" />
          </Row>
        </LinearGradient>
      </Reveal>
      <Section title="استثماراتي" />
      <Segment
        options={[
          { id: "all", label: "الكل" },
          { id: "active", label: "نشطة" },
          { id: "preparing", label: "قيد الاكتمال" },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <View key={filter} style={{ gap: 14, marginTop: 18 }}>
        {investments
          .filter((i) => filter === "all" || i.status === filter)
          .map((x, i) => (
            <Reveal key={x.id} index={i}>
              <Tactile
                label={`تفاصيل ${x.name}`}
                onPress={() => setSelected(x)}
              >
                <Card>
                  <Row style={{ justifyContent: "space-between" }}>
                    <Tag
                      label={
                        x.status === "active"
                          ? "نشط في المثال"
                          : "قيد اكتمال الحصص"
                      }
                    />
                    <Icon name="invest" color={C.gold} />
                  </Row>
                  <T bold style={{ fontSize: 20 }}>
                    {x.name}
                  </T>
                  <Row style={{ justifyContent: "space-between" }}>
                    <View>
                      <T style={{ fontSize: 12, color: C.muted }}>
                        المبلغ التوضيحي
                      </T>
                      <T bold>{money(x.amount)}</T>
                    </View>
                    <View>
                      <T style={{ fontSize: 12, color: C.muted }}>
                        المدة التوضيحية
                      </T>
                      <T bold>{x.period}</T>
                    </View>
                  </Row>
                  <View
                    style={{
                      height: 7,
                      borderRadius: 4,
                      backgroundColor: C.line,
                      marginTop: 8,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        height: 7,
                        borderRadius: 4,
                        width: `${(x.shares / x.total) * 100}%`,
                        alignSelf: "flex-end",
                        backgroundColor: C.green,
                      }}
                    />
                  </View>
                  <T style={{ fontSize: 11, color: C.muted }}>
                    {x.shares} من {x.total} حصص · عرض التفاصيل
                  </T>
                </Card>
              </Tactile>
            </Reveal>
          ))}
      </View>
      <Section title="قبل أي عملية" />
      <Card>
        <Row>
          <Icon name="shield" />
          <T bold>كل شيء واضح قبل التأكيد</T>
        </Row>
        <T style={{ color: C.muted, fontSize: 13 }}>
          تعرض هذه النسخة شكل المحفظة والفرص فقط. شروط الاشتراك، احتساب الربح،
          الإيداع والسحب، والتسوية تُحدد وتُربط قبل تفعيل أي عملية.
        </T>
      </Card>
      <DemoNotice />
      <Modal
        visible={!!selected}
        transparent
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "#06140c88",
            justifyContent: "flex-end",
            alignItems: "center",
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق تفاصيل الاستثمار"
            onPress={() => setSelected(null)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={{
              width: "100%",
              maxWidth: 520,
              maxHeight: "88%",
              padding: 24,
              borderTopLeftRadius: 32,
              borderTopRightRadius: 32,
              backgroundColor: C.bg,
            }}
          >
            <ScrollView>
              {selected && (
                <>
                  <Tag label="مثال توضيحي، وليس عرضًا للاشتراك" />
                  <T
                    bold
                    style={{ fontSize: 25, lineHeight: 42, marginVertical: 15 }}
                  >
                    {selected.name}
                  </T>
                  <Card>
                    <DataRow label="المبلغ" value={money(selected.amount)} />
                    <DataRow
                      label="وحدة الحصة التوضيحية"
                      value={money(selected.unit)}
                    />
                    <DataRow label="المدة" value={selected.period} />
                    <DataRow
                      label="ربح متوقع في النموذج"
                      value={money(selected.expected)}
                    />
                  </Card>
                  <T
                    style={{ fontSize: 13, color: C.muted, marginVertical: 18 }}
                  >
                    الرقم المتوقع بيانات لاختبار تنسيق الواجهة، ولا يمثل وعدًا
                    بالربح أو استحقاقًا ماليًا. لا تتوفر في هذه النسخة عملية إيداع
                    أو سحب أو اشتراك.
                  </T>
                  <Button
                    label="العودة إلى المحفظة"
                    secondary
                    onPress={() => setSelected(null)}
                  />
                </>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Shell>
  );
}
function DataRow({ label, value }: { label: string; value: string }) {
  const { colors: C } = useAppearance();
  return (
    <Row style={{ justifyContent: "space-between", paddingVertical: 5 }}>
      <T style={{ color: C.muted, fontSize: 13 }}>{label}</T>
      <T bold style={{ fontSize: 14 }}>
        {value}
      </T>
    </Row>
  );
}
function DemoNotice() {
  const { colors: C } = useAppearance();
  return (
    <T
      style={{
        fontSize: 11,
        lineHeight: 23,
        color: C.muted,
        textAlign: "center",
        marginTop: 20,
      }}
    >
      الأرقام والتقدّم هنا أمثلة للواجهة، وليست أرصدة أو استحقاقات فعلية.
    </T>
  );
}
