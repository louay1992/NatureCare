import React from "react";
import { Keyboard, Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from "react-native";
import { normalizeSyrianMobileInput, validateSyrianMobile } from "../../../../supabase/functions/_shared/syrian-mobile.ts";
import { FocusGlow } from "../FocusGlow";
import { useUITheme } from "../theme";
import {
  Action,
  Brand,
  disabledSurface,
  Icon,
  Label,
  Line,
  Notice,
  Reveal,
  Waves,
  amount,
  between,
  money,
  row,
  wrap,
} from "./Elements";
import { isBill, isCash, phoneLabel, quoteFor, type Home, type Service, type Quote } from "./model";
import type { SoundHandler } from "../sound";

const networks = ["syriatel", "mtn"] as const;
const types = [
  ["", "شحن رصيد", "مسبق الدفع", "phone"],
  ["_bill", "تسديد فاتورة", "لاحق الدفع", "bill"],
  ["_cash", "كاش", "محفظة", "wallet"],
] as const;
export type Draft = {
  net: (typeof networks)[number] | null;
  kind: (typeof types)[number][0] | null;
  phone: string;
  version: string;
};
export const empty: Draft = { net: null, kind: null, phone: "", version: "" };
export const selected = (d: Draft): Service | null => (d.net && d.kind !== null ? `${d.net}${d.kind}` : null);
export const serviceName = (s: Service) =>
  (isBill(s) ? "تسديد فاتورة " : isCash(s) ? "كاش " : "شحن رصيد ") + (s.startsWith("mtn") ? "MTN" : "سيرياتيل");
export const face = (s: Service) => (isBill(s) ? "مبلغ التسديد" : isCash(s) ? "مبلغ التحويل" : "مبلغ الشحن");
const formatted = (phone: string) => phone.replace(/^(\d{4})(\d{3})(\d{3})$/, "$1 $2 $3");
const billHelp = "سيُسدّد المبلغ المختار فقط، دون استعلام عن كامل الفاتورة.";
export function details(home: Home, d: Draft) {
  const s = selected(d),
    tariff = home.tariffs.find((t) => t.service === s && t.version === d.version);
  return { s, tariff, quote: s ? quoteFor(home, s, d.version, d.phone) : null };
}
export function Composer({
  home,
  d,
  change,
  hidden,
  toggle,
  journal,
  sound,
  refresh,
}: {
  home: Home;
  d: Draft;
  change: (v: Draft) => void;
  hidden: boolean;
  toggle: () => void;
  journal: () => void;
  refresh: () => void;
  sound: SoundHandler;
}) {
  const t = useUITheme(),
    { width, fontScale } = useWindowDimensions(),
    cramped = width / ((t.textScale ?? 1) * fontScale) < 310;
  const { s, tariff } = details(home, d),
    networkReady = home.tariffs.some((x) => d.net && x.service.startsWith(d.net)),
    phoneReady = !!s && home.tariffs.some((x) => x.service === s),
    valid = phoneReady && validateSyrianMobile(d.phone).valid,
    invalid = phoneReady && !!d.phone && !valid,
    current = !networkReady ? 1 : !phoneReady ? 2 : !valid ? 3 : 4,
    c = home.custody;
  const [focused, focus] = React.useState(false);
  const step = (number: number, title: string, hint?: string) => {
    const locked = number > current;
    const active = number === current;
    return (
      <View style={between}>
        <View style={row}>
          <View
            style={{
              minWidth: 26,
              minHeight: 26,
              borderRadius: 16,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: locked ? disabledSurface : active ? (t.brandFill ?? t.brand) : t.brandSoft,
            }}
          >
            <Label bold center size={13} color={locked ? t.inkSoft : active ? t.onBrand : t.brand}>
              {number}
            </Label>
          </View>
          <Label bold size={16} color={locked ? t.inkSoft : active ? t.brand : t.ink}>
            {title}
          </Label>
        </View>
        {!!hint && (
          <Label color={number === 3 && invalid ? t.danger : t.inkSoft} size={12}>
            {hint}
          </Label>
        )}
      </View>
    );
  };
  const pick = (next: Draft) => {
    Keyboard.dismiss();
    sound("step_next");
    change({ ...next, version: "" });
  };
  const choice = (
    key: string,
    title: string,
    picked: boolean,
    state: "locked" | "unavailable" | "ready",
    press: () => void,
    child: React.ReactNode,
  ) => {
    const disabled = state !== "ready";
    return (
      <Pressable
        key={key}
        testID={"telecom-" + key}
        accessibilityRole="radio"
        accessibilityLabel={title}
        accessibilityState={{ checked: picked, disabled }}
        aria-checked={picked}
        disabled={disabled}
        onPress={() => {
          if (!picked) press();
        }}
        style={({ pressed }) => ({
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          flexGrow: 1,
          flexBasis: cramped ? "45%" : "25%",
          minHeight: 56,
          paddingHorizontal: 6,
          paddingVertical: 10,
          borderRadius: 15,
          backgroundColor: disabled ? disabledSurface : picked ? t.brandSoft : t.surface,
          borderWidth: picked ? 1.6 : 1,
          borderColor: picked ? t.brand : t.frame ?? t.line,
          opacity: pressed ? 0.72 : 1,
        })}
      >
        {child}
        {state === "unavailable" && (
          <Label color={t.inkSoft} size={11}>
            غير متاحة
          </Label>
        )}
        {picked && (
          <Reveal
            mode="pop"
            style={{
              position: "absolute",
              top: 4,
              left: 4,
              backgroundColor: t.brandFill ?? t.brand,
              borderRadius: 12,
              padding: 2,
            }}
          >
            <Icon name="check" color={t.onBrand} size={13} />
          </Reveal>
        )}
      </Pressable>
    );
  };
  return (
    <>
      <View style={{ backgroundColor: t.heroFrom, borderRadius: 21, overflow: "hidden" }}>
        <Waves />
        <View style={[between, { padding: 14, minHeight: 100 }]}>
          <View style={{ flexGrow: 1 }}>
            <View style={row}>
              <Icon name="wallet" color={t.onHero} />
              <Label size={14} color={t.onHero}>
                {c ? "المطلوب للشركة" : "الرصيد المتاح"}
              </Label>
              <Pressable
                accessibilityRole="button"
                hitSlop={8}
                accessibilityLabel={hidden ? "إظهار الرصيد" : "إخفاء الرصيد"}
                onPress={toggle}
                style={({ pressed }) => ({ padding: 5, opacity: pressed ? 0.66 : 1 })}
              >
                <Icon name={hidden ? "hide" : "eye"} color={t.onHero} />
              </Pressable>
            </View>
            <Label bold color={t.onHero} size={26}>
              {hidden ? "••••" : money(home.available)}
            </Label>
            {home.held > 0 && (
              <Label color={t.onHero} size={13}>
                قيد المتابعة · {hidden ? "••••" : money(home.held)}
              </Label>
            )}
          </View>
          <View style={{ borderRightWidth: 1, borderRightColor: t.inkSoft, paddingRight: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="سجل العمليات"
              onPress={journal}
              style={({ pressed }) => ({
                minHeight: 50,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 6,
                gap: 5,
                opacity: pressed ? 0.66 : 1,
              })}
            >
              <Icon name="history" color={t.onHero} />
              <Label bold color={t.onHero} size={13}>
                سجل العمليات
              </Label>
            </Pressable>
          </View>
        </View>
      </View>
      {!home.tariffs.length ? (
        <>
          <Notice text="خدمات الاتصالات غير متوفرة حالياً. يمكن متابعة العمليات السابقة من السجل." />
          <Action title="تحديث الباقات" kind="secondary" press={refresh} />
        </>
      ) : (
        <>
          {step(1, networkReady ? "مزوّد الخدمة" : c ? "اختر مزوّد الخدمة أولاً" : "اختاري مزوّد الخدمة أولاً")}
          <View style={wrap}>
            {networks.map((net) => {
              const title = net === "mtn" ? "MTN" : "سيرياتيل";
              return choice(
                "net-" + net,
                title,
                networkReady && d.net === net,
                home.tariffs.some((x) => x.service.startsWith(net)) ? "ready" : "unavailable",
                () => pick({ ...d, net, kind: null }),
                <View style={row}>
                  <Brand service={net} />
                  <Label bold color={t.brand}>
                    {title}
                  </Label>
                </View>,
              );
            })}
          </View>
          {step(2, current === 2 ? (c ? "اختر نوع الخدمة" : "اختاري نوع الخدمة") : "نوع الخدمة")}
          <View style={wrap}>
            {types.map(([kind, title, sub, icon]) => {
              const available = networkReady && home.tariffs.some((x) => x.service === d.net + kind);
              const picked = available && d.kind === kind;
              return choice(
                "kind" + (kind || "_credit"),
                title + " · " + sub,
                picked,
                !networkReady ? "locked" : available ? "ready" : "unavailable",
                () => pick({ ...d, kind }),
                <>
                  <Icon name={icon} color={available ? t.brand : t.inkSoft} size={23} />
                  <Label bold center color={!available ? t.inkSoft : picked ? t.brand : t.ink}>
                    {title}
                  </Label>
                  <Label center size={12} color={t.inkSoft}>
                    {sub}
                  </Label>
                </>,
              );
            })}
          </View>
          {step(3, s ? phoneLabel(s) : "رقم الموبايل", !phoneReady ? undefined : valid ? "صيغة الرقم صحيحة" : "09 أو ‎+963")}
          <FocusGlow testID="telecom-phone-glow" active={phoneReady && focused} radius={15}>
            <View
              style={[
                row,
                {
                  paddingHorizontal: 14,
                  backgroundColor: phoneReady ? t.window ?? t.surface : disabledSurface,
                  borderWidth: 1,
                  borderColor: !phoneReady ? t.line : focused ? t.brand : invalid ? t.danger : (t.fieldLine ?? t.inkSoft),
                  borderRadius: 15,
                },
              ]}
            >
              <Icon name="phone" color={t.inkSoft} />
              <TextInput
                testID="telecom-phone"
                accessibilityLabel={s ? phoneLabel(s) : "رقم الموبايل"}
                editable={phoneReady}
                focusable={phoneReady}
                aria-disabled={!phoneReady}
                accessibilityState={{ disabled: !phoneReady }}
                keyboardType="phone-pad"
                autoComplete="off"
                maxLength={32}
                placeholder="09•• ••• •••"
                placeholderTextColor={t.inkSoft}
                value={phoneReady && focused ? d.phone : formatted(d.phone)}
                onFocus={() => focus(true)}
                onBlur={() => focus(false)}
                onChangeText={(phone) => {
                  const next = normalizeSyrianMobileInput(phone);
                  if (phoneReady && next !== d.phone) change({ ...d, phone: next, version: "" });
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  width: "100%",
                  fontSize: 19 * (t.textScale ?? 1),
                  minHeight: 52,
                  fontFamily: t.font.bold,
                  color: phoneReady ? t.ink : t.inkSoft,
                  outlineWidth: 0,
                  outlineStyle: "solid",
                  textAlign: "left",
                  writingDirection: "ltr",
                }}
              />
            </View>
          </FocusGlow>
          {phoneReady && s && (
            <Label color={t.inkSoft} size={13}>
              {isBill(s)
                ? billHelp
                : isCash(s)
                  ? "يجب أن تكون المحفظة فعّالة على الشبكة المختارة."
                  : "للخطوط مسبقة الدفع فقط. للخط لاحق الدفع استخدم خدمة تسديد الفاتورة."}
            </Label>
          )}
          {step(4, s ? face(s) : "المبلغ", "بالليرة السورية")}
          {phoneReady && s && (
            <Reveal key={s} style={wrap}>
              {[...home.tariffs, ...(home.unavailable ?? []).map((x) => ({ ...x, version: null }))]
                .filter((x) => x.service === s)
                .sort((a, b) => a.amount - b.amount)
                .map((x) => {
                  if (x.version === null)
                    return (
                      <View key={x.amount} accessible accessibilityState={{ disabled: true }} style={{ padding: 8 }}>
                        <Label center color={t.inkSoft}>
                          {amount(x.amount)}
                        </Label>
                        <Label center color={t.inkSoft} size={12}>
                          غير متوفر
                        </Label>
                      </View>
                    );
                  const active = x === tariff;
                  return (
                    <Action
                      key={x.version}
                      small
                      flex
                      disabled={!valid}
                      active={active}
                      kind={active ? "primary" : "bare"}
                      title={amount(x.amount)}
                      id={"telecom-amount-" + x.amount}
                      press={() => {
                        Keyboard.dismiss();
                        if (valid && !active) {
                          sound("tap");
                          change({ ...d, version: x.version });
                        }
                      }}
                    />
                  );
                })}
            </Reveal>
          )}
          {s && !phoneReady && <Notice text="هذه الخدمة غير متاحة حالياً على الشبكة المختارة." />}
        </>
      )}
    </>
  );
}
export function Total({ home, d, hidden, review }: { home: Home; d: Draft; hidden: boolean; review: (q: Quote) => void }) {
  const { tariff, quote } = details(home, d),
    t = useUITheme(),
    c = home.custody;
  if (!home.tariffs.length) return null;
  return (
    <View style={{ gap: 9, padding: 14, borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.window ?? t.surface }}>
      {tariff && (
        <Reveal key={tariff.version} style={between}>
          <View>
            <Label bold>{c ? "يُضاف إلى العهدة" : "إجمالي الحجز"}</Label>
            <Label color={t.inkSoft} size={12}>
              يشمل فرق السعر {money(tariff.price - tariff.amount)}
            </Label>
          </View>
          <Label bold size={20}>
            {money(tariff.price)}
          </Label>
        </Reveal>
      )}
      {tariff && !c && tariff.price > home.available && (
        <Notice text={hidden ? "الرصيد غير كافٍ" : "ينقصك " + money(tariff.price - home.available)} />
      )}
      <Action
        title="مراجعة العملية"
        icon="arrow"
        id="telecom-review"
        disabled={!quote}
        press={() => {
          if (quote) review(quote);
        }}
      />
    </View>
  );
}
export function Review({
  q,
  previousPrice,
  hidden,
  edit,
  submit,
  bottom,
}: {
  q: Quote;
  previousPrice?: number;
  hidden: boolean;
  edit: () => void;
  submit: () => void;
  bottom: number;
}) {
  const t = useUITheme(),
    c = q.custody;
  return (
    <Modal transparent visible animationType="none" onRequestClose={edit} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: t.scrim, justifyContent: "flex-end", alignItems: "center" }}>
        <Reveal
          mode="sheet"
          style={{
            width: "100%",
            maxWidth: 620,
            maxHeight: "94%",
            backgroundColor: t.window ?? t.surface,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            overflow: "hidden",
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 18, paddingBottom: bottom + 15, gap: 14 }}
          >
            <View style={between}>
              <Label bold size={20}>
                مراجعة العملية
              </Label>
              <Action title="إغلاق" icon="cross" kind="round" press={edit} />
            </View>
            <View style={[row, { padding: 15, borderRadius: 18, backgroundColor: t.surfaceAlt }]}>
              <Brand service={q.service} size={42} />
              <View style={{ flex: 1 }}>
                <Label bold>{serviceName(q.service)}</Label>
                <Label bold ltr size={20}>
                  {"\u2066" + formatted(q.phone) + "\u2069"}
                </Label>
              </View>
            </View>
            {previousPrice !== undefined && (
              <Notice text={"تغيّر الإجمالي من " + money(previousPrice) + " إلى " + money(q.price) + ". لم يُرسل الطلب."} />
            )}
            <Line label={face(q.service)} value={money(q.amount)} />
            <Line label="فرق السعر" value={money(q.price - q.amount)} />
            <View style={{ borderTopWidth: 1, borderColor: t.line, borderStyle: "dashed" }} />
            <Line strong label={c ? "الإجمالي المضاف للعهدة" : "إجمالي الحجز"} value={money(q.price)} />
            {c && <Line label="المطلوب قبل الإضافة" value={hidden ? "••••" : money(q.available)} />}
            <Line
              label={c ? "المطلوب بعد الإضافة" : "المتاح بعد الحجز"}
              value={hidden ? "••••" : money(q.available + (c ? q.price : -q.price))}
            />
            <View style={{ padding: 13, borderRadius: 16, backgroundColor: t.surfaceAlt }}>
              <Label size={13} color={t.inkSoft}>
                {isBill(q.service) ? billHelp + " " : ""}
                {c
                  ? "يضاف الإجمالي إلى المبلغ المطلوب منك للشركة مرة واحدة، ويُعكس عند الرفض أو الاسترداد."
                  : "يُثبّت الخصم عند النجاح ويُلغى الحجز عند الرفض."}
              </Label>
            </View>
            <Action
              id={previousPrice !== undefined ? "telecom-reprice" : "telecom-confirm"}
              title={
                previousPrice !== undefined ? "مراجعة السعر الجديد" : (c ? "تأكيد وإضافة " : "تأكيد وحجز ") + money(q.price)
              }
              icon="shield"
              press={submit}
            />
            <Action title="تعديل البيانات" kind="bare" press={edit} />
          </ScrollView>
        </Reveal>
      </View>
    </Modal>
  );
}
