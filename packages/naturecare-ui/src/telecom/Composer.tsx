import React from "react";
import { Keyboard, Modal, Pressable, ScrollView, TextInput, View, useWindowDimensions } from "react-native";
import { normalizeSyrianMobileInput, validateSyrianMobile } from "../../../../supabase/functions/_shared/syrian-mobile.ts";
import { useUITheme } from "../theme";
import { Action, Brand, Icon, Label, Line, Notice, Reveal, Waves, amount, between, money, row, wrap } from "./Elements";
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
    valid = validateSyrianMobile(d.phone).valid,
    c = home.custody;
  const [focused, focus] = React.useState(false);
  const pick = (next: Draft) => {
    Keyboard.dismiss();
    sound("step_next");
    change({ ...next, version: "" });
  };
  const choice = (
    key: string,
    title: string,
    picked: boolean,
    disabled: boolean,
    press: () => void,
    child: React.ReactNode,
  ) => (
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
        backgroundColor: picked ? t.brandSoft : t.surface,
        borderWidth: picked ? 1.6 : 1,
        borderColor: picked ? t.brand : t.line,
        opacity: disabled ? 0.5 : pressed ? 0.72 : 1,
      })}
    >
      {child}
      {disabled && (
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
          <Notice text="لا توجد باقات متاحة الآن. يمكن متابعة العمليات السابقة من السجل." />
          <Action title="تحديث الباقات" kind="secondary" press={refresh} />
        </>
      ) : (
        <>
          <Label bold size={16}>
            شبكة الموبايل
          </Label>
          <View style={wrap}>
            {networks.map((net) => {
              const title = net === "mtn" ? "MTN" : "سيرياتيل";
              return choice(
                "net-" + net,
                title,
                d.net === net,
                !home.tariffs.some((x) => x.service.startsWith(net)),
                () => pick({ ...d, net }),
                <View style={row}>
                  <Brand service={net} />
                  <Label bold color={t.brand}>
                    {title}
                  </Label>
                </View>,
              );
            })}
          </View>
          <Label bold size={16}>
            نوع الخدمة
          </Label>
          <View style={wrap}>
            {types.map(([kind, title, sub, icon]) =>
              choice(
                "kind" + (kind || "_credit"),
                title + " · " + sub,
                d.kind === kind,
                !home.tariffs.some(
                  (x) => (!d.net || x.service.startsWith(d.net)) && x.service.replace(/^(mtn|syriatel)/, "") === kind,
                ),
                () => pick({ ...d, kind }),
                <>
                  <Icon name={icon} color={t.brand} size={23} />
                  <Label bold center color={d.kind === kind ? t.brand : t.ink}>
                    {title}
                  </Label>
                  <Label center size={12} color={t.inkSoft}>
                    {sub}
                  </Label>
                </>,
              ),
            )}
          </View>
          <View style={between}>
            <Label bold size={16}>
              {s ? phoneLabel(s) : "رقم الموبايل"}
            </Label>
            <Label color={d.phone && !valid ? t.danger : t.inkSoft} size={12}>
              {valid ? "صيغة الرقم صحيحة" : "09 أو ‎+963"}
            </Label>
          </View>
          <View
            style={[
              row,
              {
                paddingHorizontal: 14,
                backgroundColor: t.surface,
                borderWidth: 1,
                borderColor: focused ? t.brand : d.phone && !valid ? t.danger : (t.fieldLine ?? t.inkSoft),
                borderRadius: 15,
              },
            ]}
          >
            <Icon name="phone" color={t.inkSoft} />
            <TextInput
              testID="telecom-phone"
              accessibilityLabel={s ? phoneLabel(s) : "رقم الموبايل"}
              keyboardType="phone-pad"
              autoComplete="off"
              maxLength={32}
              placeholder="09•• ••• •••"
              placeholderTextColor={t.inkSoft}
              value={focused ? d.phone : formatted(d.phone)}
              onFocus={() => focus(true)}
              onBlur={() => focus(false)}
              onChangeText={(phone) => change({ ...d, phone: normalizeSyrianMobileInput(phone) })}
              style={{
                flex: 1,
                minWidth: 0,
                width: "100%",
                fontSize: 19 * (t.textScale ?? 1),
                minHeight: 52,
                fontFamily: t.font.bold,
                color: t.ink,
                textAlign: "left",
                writingDirection: "ltr",
              }}
            />
          </View>
          {s && (
            <Label color={t.inkSoft} size={13}>
              {isBill(s)
                ? billHelp
                : isCash(s)
                  ? "يجب أن تكون المحفظة فعّالة على الشبكة المختارة."
                  : "للخطوط مسبقة الدفع فقط. للخط لاحق الدفع استخدم خدمة تسديد الفاتورة."}
            </Label>
          )}
          <View style={between}>
            <Label bold size={16}>
              {s ? face(s) : "المبلغ"}
            </Label>
            <Label size={12} color={t.inkSoft}>
              بالليرة السورية
            </Label>
          </View>
          {!s ? (
            <Label color={t.inkSoft}>{c ? "اختر" : "اختاري"} الشبكة والخدمة لعرض الفئات المتاحة.</Label>
          ) : (
            <Reveal key={s} style={wrap}>
              {home.tariffs
                .filter((x) => x.service === s)
                .map((x) => {
                  const active = x === tariff;
                  return (
                    <Action
                      key={x.version}
                      small
                      flex
                      active={active}
                      kind={active ? "primary" : "bare"}
                      title={amount(x.amount)}
                      id={"telecom-amount-" + x.amount}
                      press={() => {
                        Keyboard.dismiss();
                        if (!active) {
                          sound("tap");
                          change({ ...d, version: x.version });
                        }
                      }}
                    />
                  );
                })}
            </Reveal>
          )}
          {s && !home.tariffs.some((x) => x.service === s) && (
            <Notice text="هذه الخدمة غير متاحة حالياً على الشبكة المختارة." />
          )}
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
    <View style={{ gap: 9, padding: 14, borderTopWidth: 1, borderTopColor: t.line, backgroundColor: t.surface }}>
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
            backgroundColor: t.surface,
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
