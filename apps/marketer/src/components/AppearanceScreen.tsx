import React, { useEffect, useState } from "react";
import {
  View,
  Pressable,
  Modal,
  ScrollView,
  Animated,
  Platform,
} from "react-native";
import { useAppearance } from "../theme/AppearanceProvider";
import {
  defaults,
  preferenceDiff,
  textScale,
  shapeRadius,
  palette,
  type Preferences,
} from "../theme/preferences";
import { Shell, T, Card, Row, Icon, Button, Section, Tag } from "./ui";
import { useReducedMotion, Reveal } from "./motion";
const labels = {
  mode: "نمط العرض",
  accent: "اللون الرئيسي",
  textSize: "حجم الخط",
  shape: "شكل العناصر",
  motion: "الحركة",
};
const names: Record<string, string> = {
  light: "فاتح",
  dark: "داكن",
  system: "حسب النظام",
  emerald: "زمردي",
  forest: "غابة",
  jade: "يشمي",
  normal: "قياسي",
  large: "مريح",
  larger: "كبير",
  soft: "ناعم",
  round: "دائري",
  crisp: "واضح",
  reduced: "حركة مخففة",
};
export default function AppearanceScreen() {
  const appearance = useAppearance(),
    { colors: C, saved, setPreview } = appearance,
    [draft, setDraft] = useState(saved),
    [review, setReview] = useState(false),
    [saving, setSaving] = useState(false),
    [message, setMessage] = useState(""),
    [error, setError] = useState("");
  const changes = preferenceDiff(saved, draft);
  useEffect(() => {
    setPreview(draft);
    return () => setPreview(null);
  }, [draft, setPreview]);
  const change = <K extends keyof Preferences>(
    key: K,
    value: Preferences[K],
  ) => {
    setMessage("");
    setDraft((p) => ({ ...p, [key]: value }));
  };
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await appearance.apply(draft);
      setReview(false);
      setMessage("حُفظ مظهرك على هذا الجهاز");
    } catch {
      setError("تعذر حفظ المظهر. بقيت التغييرات للمراجعة؛ حاولي مجددًا.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Shell
      title="المظهر والتفضيلات"
      back
      footer={
        changes.length ? (
          <View style={{ gap: 10 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <T bold style={{ fontSize: 13 }}>
                {changes.length} تغييرات غير محفوظة
              </T>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="تجاهل تغييرات المظهر"
                onPress={() => {
                  setDraft(saved);
                  setMessage("تمت استعادة مظهرك المحفوظ");
                }}
                style={{ minHeight: 44, justifyContent: "center" }}
              >
                <T style={{ fontSize: 13, color: C.muted }}>تجاهل</T>
              </Pressable>
            </Row>
            <Button
              label="مراجعة التغييرات"
              icon="check"
              onPress={() => setReview(true)}
            />
          </View>
        ) : undefined
      }
    >
      <Reveal>
        <T bold style={{ fontSize: 29, lineHeight: 47 }}>
          مساحتكِ، على ذوقكِ.
        </T>
        <T style={{ fontSize: 13, color: C.muted, marginTop: 8 }}>
          شاهدي التغيير مباشرة. يُطبّق نهائيًا عند الحفظ، ومغادرة الصفحة تلغي
          المعاينة المؤقتة.
        </T>
        <ThemePreview value={draft} />
      </Reveal>
      <Section title="نمط العرض" />
      <Choices
        options={["light", "dark", "system"]}
        selected={draft.mode}
        onChange={(v) => change("mode", v as Preferences["mode"])}
      />
      <Section title="لون من الطبيعة" />
      <Row style={{ justifyContent: "space-between" }}>
        {(["emerald", "forest", "jade"] as const).map((accent) => (
          <Pressable
            key={accent}
            accessibilityRole="radio"
            accessibilityLabel={names[accent]}
            accessibilityState={{ checked: draft.accent === accent }}
            aria-checked={draft.accent === accent}
            onPress={() => change("accent", accent)}
            style={{
              flex: 1,
              minHeight: 86,
              borderWidth: draft.accent === accent ? 2 : 1,
              borderColor: draft.accent === accent ? C.green : C.line,
              borderRadius: 20,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: C.white,
              gap: 6,
            }}
          >
            <View
              style={{
                width: 29,
                height: 29,
                borderRadius: 15,
                backgroundColor: palette({ ...draft, accent, mode: "light" })
                  .primary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {draft.accent === accent && (
                <Icon name="check" color="white" size={16} />
              )}
            </View>
            <T style={{ fontSize: 12 }}>{names[accent]}</T>
          </Pressable>
        ))}
      </Row>
      <Section title="حجم الخط" />
      <Choices
        options={["normal", "large", "larger"]}
        selected={draft.textSize}
        onChange={(v) => change("textSize", v as Preferences["textSize"])}
      />
      <Section title="شكل العناصر" />
      <Choices
        options={["soft", "round", "crisp"]}
        selected={draft.shape}
        onChange={(v) => change("shape", v as Preferences["shape"])}
      />
      <Section title="الحركة" />
      <Choices
        options={["system", "reduced"]}
        selected={draft.motion}
        onChange={(v) => change("motion", v as Preferences["motion"])}
      />
      <T style={{ color: C.muted, fontSize: 12, marginTop: 12 }}>
        إعداد تقليل الحركة في جهازكِ يبقى محترمًا في الحالتين.
      </T>
      <View style={{ marginTop: 20 }}>
        <Button
          label="استعادة المظهر الافتراضي"
          secondary
          onPress={() => {
            setDraft(defaults);
            setMessage("تمت معاينة المظهر الافتراضي؛ راجعيه قبل الحفظ.");
          }}
        />
      </View>
      {!!message && (
        <T
          accessibilityLiveRegion="polite"
          style={{ marginTop: 15, color: C.green }}
        >
          {message}
        </T>
      )}
      <Modal
        visible={review}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!saving) setReview(false);
        }}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "#07170d99",
            justifyContent: "center",
            alignItems: "center",
            padding: 18,
          }}
        >
          <View
            style={{
              width: "100%",
              maxWidth: 460,
              maxHeight: "86%",
              backgroundColor: C.bg,
              borderRadius: 28,
              padding: 22,
            }}
          >
            <ScrollView>
              <Tag label="قبل اعتماد المظهر" />
              <T bold style={{ fontSize: 24, marginVertical: 16 }}>
                راجعي تغييراتكِ
              </T>
              <Card>
                {changes.map((key) => (
                  <View key={key} style={{ paddingVertical: 8 }}>
                    <T bold style={{ fontSize: 14 }}>
                      {labels[key]}
                    </T>
                    <T style={{ fontSize: 13, color: C.muted }}>
                      {names[saved[key]]} · يصبح {names[draft[key]]}
                    </T>
                  </View>
                ))}
              </Card>
              {!!error && (
                <T
                  accessibilityRole="alert"
                  style={{ color: C.red, marginTop: 12 }}
                >
                  {error}
                </T>
              )}
              <View style={{ gap: 10, marginTop: 20 }}>
                <Button
                  label={saving ? "جارٍ حفظ المظهر…" : "حفظ المظهر"}
                  disabled={saving}
                  onPress={() => {
                    void save();
                  }}
                  icon="check"
                />
                <Button
                  label="متابعة التعديل"
                  secondary
                  disabled={saving}
                  onPress={() => setReview(false)}
                />
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Shell>
  );
}
function Choices({
  options,
  selected,
  onChange,
}: {
  options: string[];
  selected: string;
  onChange: (value: string) => void;
}) {
  const { colors: C } = useAppearance();
  return (
    <View style={{ flexDirection: "row-reverse", gap: 8 }}>
      {options.map((x) => (
        <Pressable
          key={x}
          accessibilityRole="radio"
          accessibilityLabel={names[x]}
          accessibilityState={{ checked: x === selected }}
          aria-checked={x === selected}
          onPress={() => onChange(x)}
          style={{
            flex: 1,
            minHeight: 52,
            padding: 8,
            borderRadius: 16,
            borderWidth: x === selected ? 2 : 1,
            borderColor: x === selected ? C.green : C.line,
            backgroundColor: x === selected ? C.mint : C.white,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <T bold={x === selected} style={{ fontSize: 13 }}>
            {names[x]}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
function ThemePreview({ value }: { value: Preferences }) {
  const { colors: C } = useAppearance(),
    reduce = useReducedMotion(),
    [ripple] = useState(() => new Animated.Value(1));
  useEffect(() => {
    ripple.setValue(reduce ? 1 : 0);
    const a = Animated.timing(ripple, {
      toValue: 1,
      duration: reduce ? 0 : 420,
      useNativeDriver: Platform.OS !== "web",
    });
    a.start();
    return () => a.stop();
  }, [value.mode, ripple, reduce]);
  return (
    <View
      style={{
        backgroundColor: C.mint,
        borderRadius: shapeRadius(value),
        padding: 18,
        marginTop: 22,
        borderWidth: 1,
        borderColor: C.line,
        overflow: "hidden",
      }}
    >
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          right: 16,
          top: 16,
          width: 45,
          height: 45,
          borderRadius: 23,
          backgroundColor: C.green,
          opacity: ripple.interpolate({
            inputRange: [0, 0.75, 1],
            outputRange: [0.12, 0.05, 0],
          }),
          transform: [
            {
              scale: ripple.interpolate({
                inputRange: [0, 1],
                outputRange: [0.1, 12],
              }),
            },
          ],
        }}
      />
      <Row style={{ justifyContent: "space-between" }}>
        <Tag label="معاينة مباشرة" />
        <Icon name={C.darkMode ? "moon" : "sun"} size={22} />
      </Row>
      <T bold style={{ fontSize: 21, marginTop: 10 }}>
        هكذا تبدو مساحتكِ
      </T>
      <T style={{ fontSize: 13, color: C.muted }}>
        نص واضح، أزرار مريحة، وهوية تشبهكِ.
      </T>
      <View
        style={{
          backgroundColor: C.white,
          borderRadius: shapeRadius(value) - 5,
          padding: 14,
          marginTop: 14,
        }}
      >
        <Row style={{ justifyContent: "space-between" }}>
          <T bold style={{ fontSize: 14 }}>
            ماء الورد الطبيعي
          </T>
          <Icon name="leaf" />
        </Row>
        <T style={{ fontSize: 12, color: C.muted }}>
          55,000 ل.س · قبل إضافة الربح
        </T>
      </View>
      <View
        style={{
          backgroundColor: C.primary,
          borderRadius: shapeRadius(value) - 6,
          padding: 10,
          marginTop: 12,
          alignItems: "center",
        }}
      >
        <T bold style={{ color: "white", fontSize: 14 }}>
          مثال على الزر الرئيسي
        </T>
      </View>
      <T style={{ fontSize: 11, color: C.muted, marginTop: 8 }}>
        حجم النص {Math.round(textScale(value) * 100)}%، مع احترام تكبير النظام.
      </T>
    </View>
  );
}
