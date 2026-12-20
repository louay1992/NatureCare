import React, { useEffect, useState, useSyncExternalStore } from "react";
import { View } from "react-native";
import { Button, Card, Txt } from "../../design/kit";
import { FlexSwitch } from "../../design/FlexSwitch";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { clearPictures, configure, getCounts, getOptions, refreshSpace, subscribe, subscribeCounts } from "./runtime";

const settings = [
  [
    "enabled",
    "التخزين الذكي للصور",
    "احتفظي بصور الكتالوج على هذا الجهاز لتفتحيها مجدداً دون تنزيلها. عند إيقافه تبقى النسخ السابقة حتى تمسحيها.",
  ],
  ["saver", "توفير البيانات", "نعرض المصغّرات أثناء التصفّح ونوقف التحميل المسبق. تُحمّل الصورة الأصلية عند فتحها أو تكبيرها أو حفظها."],
  ["wifiOnly", "تحسين البطاقات عبر Wi-Fi فقط", "على بيانات الهاتف تبقى البطاقات خفيفة. تُحمّل الصورة المفتوحة بدقّتها الأصلية حتى على بيانات الهاتف."],
] as const;
const amount = (bytes: number) =>
  bytes > 0 && bytes < 100000 ? "أقل من ٠٫١ م.ب" : (bytes / 1e6).toLocaleString("ar", { maximumFractionDigits: 1 }) + " م.ب";

export function ImageSettings() {
  const color = usePalette();
  const prefs = useSyncExternalStore(subscribe, getOptions, getOptions);
  const counts = useSyncExternalStore(subscribeCounts, getCounts, getCounts);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    void refreshSpace();
  }, []);
  async function apply(fn: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      await fn();
      setMessage(success);
      setConfirm(false);
    } catch {
      setMessage("تعذّر تنفيذ العملية. تحقّقي من مساحة الجهاز وصلاحيات التخزين وحاولي مجدداً.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Txt kind="heading" accessibilityRole="header">
        التخزين وتوفير البيانات
      </Txt>
      <Txt tone="soft" kind="small">
        تخصّ هذه الخيارات عرض صور الكتالوج العامة على هذا الجهاز. يبقى الحفظ والمشاركة بالجودة الأصلية.
      </Txt>
      {prefs &&
        settings.map(([id, label, help]) => (
          <View key={id} style={{ ...rtlRow, minHeight: 48, gap: space.md }}>
            <View style={{ flex: 1 }}>
              <Txt>{label}</Txt>
              <Txt tone="soft" kind="caption">
                {help}
              </Txt>
            </View>
            <FlexSwitch
              value={prefs[id]}
              disabled={busy}
              accessibilityLabel={label + "، " + help}
              accessibilityState={{ disabled: busy, checked: prefs[id] }}
              trackColor={{ true: color.brand, false: color.lineStrong }}
              onValueChange={(value) => void apply(() => configure({ ...prefs, [id]: value }), "حُفظ الإعداد على هذا الجهاز.")}
            />
          </View>
        ))}
      <Txt kind="small">
        المساحة المستخدمة {amount(counts.used)} من {amount(counts.limit)}
      </Txt>
      <Txt kind="caption" tone="soft">
        منذ فتح التطبيق أو آخر مسح، قرأنا من الجهاز {amount(counts.saved)} في {counts.hits} قراءة.
      </Txt>
      {confirm ? (
        <>
          <Txt>تمسحين النسخ المؤقتة فقط؟ ستُحمّل مجدداً عند الحاجة. ستبقى سلّتك وجلسة الدخول وصور المعرض كما هي.</Txt>
          <Button
            title="تأكيد مسح الصور المؤقتة"
            disabled={busy}
            onPress={() => void apply(clearPictures, "تمّ مسح الصور المؤقتة.")}
          />
          <Button title="إلغاء" variant="ghost" disabled={busy} onPress={() => setConfirm(false)} />
        </>
      ) : (
        <Button
          title="مسح الصور المؤقتة"
          variant="secondary"
          disabled={busy}
          onPress={() => {
            setConfirm(true);
            setMessage("");
          }}
        />
      )}
      {!!message && (
        <Txt accessibilityLiveRegion="polite" kind="small">
          {message}
        </Txt>
      )}
    </Card>
  );
}
