// «ثبّت NatureCare»: a small invite on the home after something useful, and one sheet that shows the way this browser
// really has (installWay.ts). It says nothing of notifications: those are asked for on their own, after an order.
import React, { useState } from "react";
import { Image, View } from "react-native";
import { Check, Compass, Copy, Smartphone } from "lucide-react-native";
import { AddToHomeGlyph, InstallHero, InstallSteps, MenuGlyph, MoreGlyph, ShareGlyph } from "@naturecare/ui/src/InstallGuide";
import { useUITheme } from "@naturecare/ui/src/theme";
import { leaf, round } from "./identity";
import type { InstallApi } from "./install";
import { stepsFor, type StepKey } from "./installWay";
import { Sheet } from "./Sheet";
import { Column, Press, PrimaryButton, T, rtlRow } from "./ui";

const ICON = { uri: "/icons/icon-192.png" };
const small = <Image source={ICON} style={{ width: 28, height: 28, borderRadius: 7 }} accessibilityIgnoresInvertColors />;

/** Some in-app browsers refuse the clipboard: a selected field is copied the old way there. */
async function copy(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the old way */ }
  try {
    const field = document.createElement("textarea");
    field.value = text; field.setAttribute("readonly", ""); field.style.position = "fixed"; field.style.opacity = "0";
    document.body.appendChild(field); field.select();
    const done = document.execCommand("copy");
    field.remove();
    return done;
  } catch { return false; }
}

export function InstallSheet({ open, close, install, address }: { open: boolean; close: () => void; install: InstallApi; /** The store's public address, to open it in the real browser. */ address: string }) {
  const theme = useUITheme();
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const { way } = install;
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent, touch = typeof navigator === "undefined" ? 0 : navigator.maxTouchPoints ?? 0;
  const glyphs: Record<StepKey, React.ReactNode> = { more: <MoreGlyph size={22} />, share: <ShareGlyph size={22} />, add: <AddToHomeGlyph size={22} />, menu: <MenuGlyph size={22} />, open: small,
    copy: <Copy size={20} color={theme.brand} />, browser: <Compass size={20} color={theme.brand} /> };
  const steps = stepsFor(way, ua, touch).map((s) => ({ text: s.text, testID: `install-${s.key}`, glyph: glyphs[s.key] }));
  const add = async () => { setAsking(true); const yes = await install.ask(); setAsking(false); if (yes) close(); };
  const footer = way === "ask" ? <PrimaryButton label={asking ? "ننتظر جوابك في المتصفح…" : "تثبيت"} onPress={() => void add()} disabled={asking} testID="install-now" />
    : way === "inside" ? <PrimaryButton label={copied ? "نُسخ الرابط" : "انسخ رابط المعرض"} icon={copied ? <Check size={18} color={theme.onBrand} /> : <Copy size={18} color={theme.onBrand} />} testID="install-copy"
      onPress={() => void copy(address).then(setCopied)} /> : undefined;
  return (
    <Sheet open={open} close={close} title="ثبّت NatureCare" testID="install-sheet" footer={footer}>
      <View style={{ gap: 16, paddingBottom: 8 }}>
        <InstallHero icon={ICON} name="NatureCare" />
        <T size={15} color={theme.inkSoft} center>{way === "done" ? "NatureCare على شاشة هاتفك." : "معرضك وسلتك وطلباتك من أيقونة على شاشتك، بلا متجر تطبيقات."}</T>
        {way === "inside" && <T size={14} testID="install-inside">أنت داخل تطبيق آخر، ولا يمكن التثبيت من هنا. سلة الزائر تبقى في هذا التطبيق، وبعد الدخول تجدها في أي متصفح.</T>}
        {steps.length > 0 && <InstallSteps steps={steps} testID="install-steps" />}
        {way === "inside" && <T size={14} selectable center color={theme.inkSoft} style={{ writingDirection: "ltr" }} testID="install-address">{address}</T>}
        {way === "ios" && <T size={13} color={theme.inkSoft} testID="install-apart">التطبيق المثبّت منفصل عن المتصفح: ادخل فيه برقم هاتفك مرة واحدة لتجد سلتك وطلباتك.</T>}
      </View>
    </Sheet>
  );
}

/** One line on the home with «تثبيت» and «لاحقاً». */
export function InstallInvite({ open, later }: { open: () => void; later: () => void }) {
  const theme = useUITheme();
  return (
    <Column>
      <View testID="install-invite" style={{ padding: 12, gap: 4, backgroundColor: theme.surfaceAlt, ...leaf(round.panel) }}>
        <View style={[rtlRow, { gap: 12 }]}>
          <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: theme.brandSoft, ...leaf(14) }}><Smartphone size={22} color={theme.brand} /></View>
          <View style={{ flex: 1, minWidth: 0 }}><T size={15} bold>NatureCare على شاشة هاتفك</T><T size={13} color={theme.inkSoft}>تعود إلى معرضك بلمسة واحدة.</T></View>
        </View>
        <View style={[rtlRow, { gap: 8, justifyContent: "flex-end" }]}>
          <Press onPress={later} label="لاحقاً" testID="install-later" style={{ paddingHorizontal: 16 }}><T size={14} bold color={theme.inkSoft}>لاحقاً</T></Press>
          <Press onPress={open} label="تثبيت NatureCare" testID="install-open" style={{ paddingHorizontal: 20, backgroundColor: theme.brand, ...leaf(round.button) }}><T size={14} bold color={theme.onBrand}>تثبيت</T></Press>
        </View>
      </View>
    </Column>
  );
}
