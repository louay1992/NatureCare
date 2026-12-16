import React, { useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { CircleCheck, Eye, EyeOff, History, Phone, ReceiptText, RefreshCw, ShieldCheck, Wallet, Zap } from "lucide-react-native";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Row, Txt } from "../../design/kit";
import { formatAmount, formatMoney, formatPhone } from "../../design/format";
import { font, space, touch } from "../../design/tokens";
import { useFeedback } from "../../design/Feedback";
import { useCorners, usePalette, useTextScale } from "../../design/Theme";
import { MotionIcon } from "../../design/MotionIcon";
import { EASE_OUT, motionDuration, useReducedMotionSetting } from "../../design/motion";
import { SyrianMobileField } from "../SyrianMobileField";
import { validateSyrianMobile } from "../syrianMobile";
import { IconButton, rtlRow, Sheet } from "../storefront/controls";
import { isBill, lineHint, isCash, phoneLabel, quoteFor, services, serviceCodes, type Home, type Quote, type Service } from "./model";

const wrap = { ...rtlRow, flexWrap: "wrap", gap: space.sm } as const;
const bold = { fontFamily: font.bold } as const;

export function Brand({ service }: { service: Service }) {
  const source = service.startsWith("mtn") ? require("../../../assets/telecom/mtn.webp") : require("../../../assets/telecom/syriatel.png");
  return <Image source={source} style={{ width: 38, height: 32, borderRadius: 6 }} contentFit="contain" accessible={false} />;
}

type WalletProps = { home: Home; hidden: boolean; toggle: () => void; history: () => void; refresh: () => void };
function Balance({ home, hidden, toggle, history, refresh }: WalletProps) {
  const color = usePalette();
  return <Card tone="brand" style={{ backgroundColor: color.heroFrom, padding: space.md }}>
    <View style={[wrap, { justifyContent: "space-between" }]}>
      <View style={{ flexGrow: 1 }}>
        <View style={rtlRow}>
          <Wallet size={19} color={color.heroAccent} />
          <Txt kind="small" tone="onHero" style={{ marginHorizontal: space.xs }}>الرصيد المتاح</Txt>
          <IconButton slim dark label={hidden ? "إظهار الرصيد" : "إخفاء الرصيد"} icon={hidden ? Eye : EyeOff} onPress={toggle} />
          <View style={{ width: space.sm }} /><IconButton slim dark icon={RefreshCw} label="تحديث الرصيد والباقات" onPress={refresh} />
        </View>
        <Txt kind="heading" numeric tone="onHero">{hidden ? "••••" : formatMoney(home.available)}</Txt>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="سجل العمليات" onPress={history}
        style={{ alignItems: "center", justifyContent: "center", minHeight: touch, padding: space.xs, gap: space.xs }}>
        {({ pressed }) => <>
          <MotionIcon pressed={pressed} icon={History} color={color.heroAccent} size={23} />
          <Txt tone="onHero" kind="small" style={bold}>سجل العمليات</Txt>
        </>}
      </Pressable>
    </View>
    {home.held > 0 && <Txt tone="onHero" kind="small" numeric>محجوز للاتصالات · {hidden ? "••••" : formatMoney(home.held)}</Txt>}
  </Card>;
}

function Services({ home, selected, select }: { home: Home; selected: Service; select: (s: Service) => void }) {
  const color = usePalette();
  const corners = useCorners();
  const tick = useFeedback();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 180 + 170 * useTextScale() * fontScale;
  const reduced = useReducedMotionSetting();
  return <View style={wrap}>
    {serviceCodes.map(service => {
      const disabled = !home.tariffs.some(t => t.service === service);
      const active = service === selected && !disabled;
      return <Pressable key={service} accessibilityRole="radio" accessibilityLabel={services[service]}
        accessibilityState={{ checked: active, disabled }} aria-checked={active && !disabled} disabled={disabled} testID={"telecom-" + service}
        onPress={() => { if (!active) tick(); select(service); }}
        style={({ pressed }) => [{ ...rtlRow, flexBasis: "46%", flexGrow: 1, minHeight: 62, padding: space.sm, gap: space.xs,
          backgroundColor: pressed || active ? color.brandSoft : color.surface,
          borderRadius: corners.md, borderColor: active ? color.brand : color.lineStrong, borderWidth: 1 }]}>
        <Brand service={service} />
        <View style={{ flex: 1 }}>
          <Txt kind="small" tone={active ? "brand" : "ink"} style={bold}>{services[service]}</Txt>
          {disabled && <Txt kind="caption" tone="soft">غير متاحة</Txt>}
        </View>
        {active && <Animated.View entering={reduced ? undefined : ZoomIn.duration(motionDuration.feedback)}
          style={narrow ? { position: "absolute", left: space.xs, top: space.xs } : undefined}>
          <CircleCheck color={color.brand} size={narrow ? 13 : 16} />
        </Animated.View>}
      </Pressable>;
    })}
  </View>;
}

function Summary({ quote, hidden }: { quote: Pick<Quote, "amount" | "price" | "available" | "service">; hidden: boolean }) {
  const low = quote.available < quote.price;
  return <>
    <Row label={isCash(quote.service) ? "يصل إلى المحفظة" : isBill(quote.service) ? "مبلغ تسديد الفاتورة" : "يصل إلى الخط"} value={formatMoney(quote.amount)} numeric />
    <Row label="المبلغ المقتطع" value={formatMoney(quote.price)} tone="brand" strong numeric />
    {low ? <Banner tone="danger" message={hidden ? "الرصيد المتاح لا يكفي." : "ينقصك " + formatMoney(quote.price - quote.available)} />
      : <Row label="المتاح بعد الحجز" value={hidden ? "••••" : formatMoney(quote.available - quote.price)} numeric />}
  </>;
}

export type Draft = { service: Service; version: string; phone: string };
export function Composer(props: WalletProps & { draft: Draft; change: (d: Draft) => void; review: (q: Quote) => void }) {
  const { home, hidden, draft, change, review } = props;
  const { service, version, phone } = draft;
  const [expanded, setExpanded] = useState(false);
  const reduced = useReducedMotionSetting();
  const color = usePalette();
  const valid = validateSyrianMobile(phone).valid;
  const amounts = home.tariffs.filter(t => t.service === service);
  const { width, fontScale } = useWindowDimensions();
  const textScale = useTextScale() * fontScale;
  const fit = !expanded && width >= 90 + 300 * textScale && amounts.slice(0, 4).every(t => t.amount < 1000000);
  const selected = amounts.find(t => t.version === version);
  const quote = quoteFor(home, service, version, phone);
  return <>
    <Balance {...props} />
    <Card style={{ padding: space.md, gap: space.sm }}>
      <Txt style={bold}>اختاري الخدمة</Txt>
      <Services home={home} selected={service} select={s => {
        if (service !== s) { setExpanded(false); change({ ...draft, service: s, version: "" }); }
      }} />
      {!home.tariffs.length ? <Banner message="لا توجد باقات متاحة الآن. يمكنك متابعة التحويلات السابقة من السجل." /> : <>
        {!isCash(service) && <Txt kind="small" tone="brand" accessibilityLiveRegion="polite">{lineHint(service)}</Txt>}
        <SyrianMobileField label={phoneLabel(service)} value={phone} onChangeText={value => change({ ...draft, phone: value })}
          testID="telecom-phone" icon={Phone} glow returnKeyType="done" autoComplete="off" placeholder="09•• ••• •••"
          hint={valid ? "صيغة الرقم صحيحة" : "أدخلي رقماً يبدأ بـ ‎09 أو ‎+963"} />
        <Txt style={bold}>اختاري المبلغ بالليرة السورية</Txt>
        <View style={[wrap, { gap: space.xs }]}>
          {amounts.slice(0, expanded ? undefined : 4).map(t =>
            <Chip grow={fit} key={t.version} testID={"telecom-amount-" + t.amount} radio title={formatAmount(t.amount)} active={t.version === version}
              onPress={() => change({ ...draft, version: t.version })} />)}
          {!expanded && amounts.length > 4 && <Chip grow={fit} title="أخرى" active={false} onPress={() => setExpanded(true)} />}
        </View>
        {!amounts.length && <Banner message="هذه الخدمة غير متاحة. اختاري خدمة أخرى." />}
      </>}
    </Card>
    {selected && <Animated.View key={version} entering={reduced ? undefined : FadeInDown.duration(motionDuration.reveal).easing(EASE_OUT)}>
      <Card style={{ padding: space.md, gap: space.xs }}>
        <View style={wrap}><ReceiptText size={19} color={color.brand} /><Txt style={bold}>ملخص العملية</Txt></View>
        <Row label="الخدمة" value={services[service]} />
        {valid && <Row label={phoneLabel(service)} value={formatPhone(validateSyrianMobile(phone).local!)} ltr />}
        <Summary quote={{ ...selected, available: home.available }} hidden={hidden} />
      </Card>
    </Animated.View>}
    {!!home.tariffs.length && <Button testID="telecom-review" title="مراجعة التحويل" icon={Zap} disabled={!quote}
      onPress={() => { if (quote) review(quote); }} />}
  </>;
}

export function Review({ quote, hidden, edit, submit }: {
  quote: Quote; hidden: boolean; edit: () => void; submit: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const color = usePalette();
  return <>
    <Card>
      <Txt kind="heading">مراجعة التحويل</Txt>
      <View style={wrap}><Brand service={quote.service} /><Txt style={bold}>{services[quote.service]}</Txt></View>
      <Row label={phoneLabel(quote.service)} value={formatPhone(quote.phone)} ltr strong />
      <Summary quote={quote} hidden={hidden} />
      <Banner message={lineHint(quote.service) || "راجعي رقم المحفظة والشبكة قبل الإرسال."} />
    </Card>
    <Button title="متابعة التأكيد" icon={ShieldCheck} onPress={() => setConfirm(true)} />
    <Button title="تعديل البيانات" variant="secondary" onPress={edit} />
    {confirm && <Sheet title="تأكيد التحويل" onClose={() => setConfirm(false)}
      footer={<Button testID="telecom-confirm" title="تأكيد وحجز المبلغ" icon={ShieldCheck} onPress={submit} />}>
      <View style={{ alignItems: "center", gap: space.sm }}>
        <ShieldCheck size={30} color={color.brand} />
        <Txt kind="title" numeric tone="brand">{formatMoney(quote.price)}</Txt>
        <View style={[wrap, { justifyContent: "center" }]}>
          <Txt>{services[quote.service]}</Txt>
          <Txt numeric style={{ writingDirection: "ltr", ...bold }}>{formatPhone(quote.phone)}</Txt>
        </View>
        {isBill(quote.service) && <Txt kind="small">سيُسدّد المبلغ المختار فقط، ولا يُستعلم عن كامل الفاتورة.</Txt>}
        <Txt kind="small" tone="soft">سيُحجز هذا المبلغ من رصيدك. يُثبّت الخصم عند النجاح ويُفكّ الحجز عند الرفض.</Txt>
      </View>
    </Sheet>}
  </>;
}
