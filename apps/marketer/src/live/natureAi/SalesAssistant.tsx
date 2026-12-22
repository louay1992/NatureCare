import { server } from "../api";
import React, { useEffect, useRef, useState, useEffectEvent } from "react";
import { ActivityIndicator, AppState, Modal, Platform, ScrollView, View } from "react-native";
import { KeyboardRoom, ToastLayer } from "@naturecare/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Card, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import type { Catalog, Order } from "../model";
import type { Sales } from "../sales";
import { openNatureAiLab, resolveWorkspace } from "./index";
import { Manual } from "./Manual";
import { SalesDesk } from "./SalesDesk";
import { Face, type Plan } from "./Companion";

export type Launch = { day?: string; product?: string; order?: string };
export type Props = {
  owner: string;
  dayStamp: string;
  openGoal: (id?: string) => void;
  name: string;
  catalog: Catalog;
  orders: Pick<Order, "id" | "order_no" | "status">[];
  context: Launch;
  pendingCount: number;
  canPersonal: boolean;
  canDesign: (product: string) => boolean;
  visit: (
    to: "wallet" | "pickups" | "personal" | "plus" | "orders" | "watches" | "actions" | "contacts" | "ads",
  ) => void;
  viewOrder: (id: string) => void;
  viewProduct: (id: string) => void;
  openPricing: (mode: "help" | "quick" | "manual" | "uniform", proposal?:import("../storefront/guidedPricing").ReviewProposal) => void;
  design: (id: string) => void;
  sales: Sales;
  supervisor: boolean;
  reduced: boolean;
  hidden: boolean;
  offline: boolean;
  onClose: () => void;
  openCart: () => void;
  openProducts: () => void;
};
export type Lab = ReturnType<typeof openNatureAiLab>;

export default function SalesAssistant(props: Props) {
  const { owner, catalog, supervisor, offline, onClose } = props;
  const [gate, setGate] = useState<"opening" | "consent" | "ready" | "closed">("opening");
  const [plan, setPlan] = useState<Plan>("zahra");
  const [attempt, setAttempt] = useState(0);
  const lab = useRef<Lab | null>(null);
  const [conversation, offerChat] = useState(false);
  const [granting, setGranting] = useState(false);
  const [active, setActive] = useState<Lab>();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const c = usePalette();
  const insets = useSafeAreaInsets();
  const dismiss = useEffectEvent(onClose);
  useEffect(() => {
    const abort = new AbortController();
    const exit = () => {
      abort.abort();
      lab.current?.close();
      lab.current = null;
    };
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        exit();
        dismiss();
      }
    });
    async function start() {
      setGate("opening");
      if (offline) throw Error("offline");
      const workspace = await resolveWorkspace(
        owner,
        supervisor ? "supervisor" : "marketer",
        catalog.team_id,
        abort.signal,
      );
      if (abort.signal.aborted) return;
      const session = openNatureAiLab(
        () => (abort.signal.aborted ? null : workspace),
        () => !abort.signal.aborted,
      );
      lab.current = session;
      const access = await session.eligibility();
      if (abort.signal.aborted) return;
      if (!access.ok || !access.sales || !access.plan) throw Error("disabled");
      offerChat(!!access.conversation);
      setPlan(access.plan);
      setActive(session);
      setGate(access.consent ? "ready" : "consent");
    }
    void start().catch(() => {
      if (!abort.signal.aborted) setGate("closed");
    });
    return () => {
      exit();
      sub.remove();
    };
  }, [owner, supervisor, catalog.team_id, offline, attempt]);
  async function grant() {
    const instance = lab.current;
    if (!instance || granting) return;
    setGranting(true);
    try {
      const answer = await instance.permission("consent", "assistant");
      if (!answer.ok || !answer.consent) throw Error();
      const access = await instance.eligibility();
      if (!access.ok || !access.sales || access.plan !== plan || !access.consent) throw Error();
      if (lab.current === instance) {
        offerChat(!!access.conversation);
        setGate("ready");
      }
    } catch {
      if (lab.current === instance) setGate("closed");
    } finally {
      setGranting(false);
    }
  }
  return (
    <Modal animationType={props.reduced ? "none" : "fade"} visible transparent onRequestClose={onClose}>
      <KeyboardRoom
        reveal
        style={{
          flex: 1,
          justifyContent: "flex-end",
          alignItems: "center",
          paddingTop: insets.top + 10,
          backgroundColor: c.scrim,
        }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View
          accessibilityViewIsModal
          style={{
            width: "100%",
            maxWidth: 580,
            height: "100%",
            paddingBottom: insets.bottom,
            borderTopLeftRadius: 30,
            borderTopRightRadius: 30,
            backgroundColor: c.ivory,
            overflow: "hidden",
          }}
        >
          <View
            style={{
              flexDirection: "row-reverse",
              alignItems: "center",
              paddingHorizontal: 16,
              paddingVertical: 9,
              gap: 8,
              backgroundColor: c.surface,
            }}
          >
            {(gate === "ready" || gate === "consent") && <Face plan={plan} />}
            <View style={{ flex: 1 }}>
              <Txt tone="brand">NatureCare AI</Txt>
              <Txt kind="small" tone="soft">
                {gate === "ready" || gate === "consent"
                  ? plan === "zahra"
                    ? "اسألي زَهرة · مجانية"
                    : server.production
                      ? "اسألي وَردة · للمشرفة"
                      : "اسألي وَردة · اشتراك"
                  : server.production
                    ? "مساعدتك بالبيع والمتابعة"
                    : "معاينة خاصة"}
              </Txt>
            </View>
            <Button variant="ghost" title="إغلاق" onPress={onClose} />
          </View>
          {gate === "ready" && active && !offline ? (
            <SalesDesk
              key={JSON.stringify([owner, catalog.team_id, supervisor, props.hidden])}
              scroll={scroll}
              conversation={conversation}
              {...props}
              lab={active}
              plan={plan}
              toTop={() => scroll.current?.scrollTo({ y: 0, animated: false })}
              unavailable={() => setGate("closed")}
            />
          ) : (
            <ScrollView
              ref={scroll}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 48 }}
            >
              {gate === "opening" && (
                <ActivityIndicator color={c.brand} accessibilityLabel="عم تحقّق من الحساب" />
              )}
              {gate === "closed" && (
                <>
                  <Txt>
                    {offline
                      ? "ما في اتصال. المسودة المحفوظة بترجع بعد التحقق."
                      : "المساعدة مو متاحة هلّق. فيكي تكمّلي البيع بنفسك أو تعيدي التحقّق."}
                  </Txt>
                  {offline && (
                    <>
                      <Txt>صندوق الإرسال بحاجة اتصال للتأكد من النتيجة. ما تعيدي الطلب قبل المراجعة.</Txt>
                      <Button title="افتحي صندوق الإرسال" onPress={() => props.visit("orders")} />
                    </>
                  )}
                  <Manual {...props} />
                  <Button
                    title="إعادة التحقّق"
                    variant="secondary"
                    disabled={offline}
                    onPress={() => setAttempt((n) => n + 1)}
                  />
                </>
              )}
              {gate === "consent" && (
                <Card style={{ gap: 12 }}>
                  <Txt kind="heading">قبل ما نبلّش</Txt>
                  <Txt>
                    {server.production
                      ? "اسأليني عن المنتجات أو ابعتي رسالة الزبونة بلا معلومات شخصية."
                      : "تجربة ببيانات وهمية فقط."}{" "}
                    المحادثة مؤقتة. بشتغل عالجهاز، وما ببعت نص لمزوّد إلا بموافقة إضافية منك. منراجع المنتجات
                    والكميات والمنطقة مع نظام البيع.
                  </Txt>
                  <Txt>
                    الموافقة لمدة ٢٤ ساعة. منحفظ مسودّة الشراء عالجهاز وإيصال استخدام بالخادم، ومنتحقق من رمز
                    المنطقة عند المراجعة. فيكي تسحبي الموافقة من السجل. المتابعة اختيارية وبتستخدم سجلات
                    حسابك. ما رح ابعت رسالة أو ثبّت طلب عنك.
                  </Txt>
                  <Button title="موافقة على المساعدة" loading={granting} onPress={() => void grant()} />
                  <Button title="بكمّل لحالي" variant="ghost" onPress={() => setGate("closed")} />
                </Card>
              )}
            </ScrollView>
          )}
        </View>
        <ToastLayer />
      </KeyboardRoom>
    </Modal>
  );
}
