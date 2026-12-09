// Web build: where the browser cannot hand a picture to another app (desktop browsers, some in-app browsers, or a share
// that failed), the picture opens here to be kept and sent by hand. On iPhone and iPad it is kept from a long press on the
// picture itself (a download link would open a viewer with no way back in the home-screen app); elsewhere «تنزيل الصورة»
// downloads it. The text that goes with it is shown as selectable text and can be copied; where the browser refuses the
// copy, the text is selected for her to copy from the browser's own menu. The picture is a real <img>, so the browser's
// own menu works.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Copy, Download, Hand } from "lucide-react-native";
import { Button, Txt } from "../../design/kit";
import { EASE_OUT, motionDuration, useReducedMotionSetting } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { continuous, radius, space } from "../../design/tokens";
import { Sheet, rtlRow, useSheetClose } from "../storefront/controls";
import { saveMode, type ShareNavigator } from "./webShare";

const nav = (): ShareNavigator => (typeof navigator === "undefined" ? {} : navigator);

/** «تم»: the sheet leaves the way it came (its own exit), instead of vanishing with its parent. */
function DoneButton() {
  const close = useSheetClose();
  return <Button title="تم" variant="ghost" onPress={close} testID="image-save-done" />;
}

/** Downloads a File through a temporary link (the browsers that have downloads). */
export function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function ImageSaveSheet({ file, label, message, reason, onClose }: {
  file: File;
  /** What the picture shows, for the screen reader («بطاقة منتج كريم مرطّب»). */
  label: string;
  /** The text that goes with the picture, offered for copying. */
  message?: string;
  /** Why the picture opened here instead of the share sheet. */
  reason?: string;
  onClose: () => void;
}) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const mode = saveMode(nav());
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  const [downloaded, setDownloaded] = useState(false);
  const [copied, setCopied] = useState<"" | "done" | "failed">("");
  const messageBox = useRef<React.ComponentRef<typeof View>>(null);
  // The confirmation stays on the button for a moment, then it can be pressed again.
  useEffect(() => { if (!downloaded) return; const t = setTimeout(() => setDownloaded(false), 2500); return () => clearTimeout(t); }, [downloaded]);
  useEffect(() => { if (copied !== "done") return; const t = setTimeout(() => setCopied(""), 2500); return () => clearTimeout(t); }, [copied]);
  // The picture settles in under the title as the sheet rises (a short fade and lift; still with reduced motion).
  const shown = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (!reduced) shown.set(withTiming(1, { duration: motionDuration.reveal, easing: EASE_OUT })); }, [reduced, shown]);
  const enter = useAnimatedStyle(() => ({ opacity: shown.get(), transform: [{ translateY: (1 - shown.get()) * 10 }, { scale: 0.97 + shown.get() * 0.03 }] }));
  /** The copy was refused (Safari without permission, an in-app browser): the message is selected and brought into
   *  view, so a long press (or the keyboard's copy) takes it from there. */
  const copyFailed = () => {
    setCopied("failed");
    const node = messageBox.current as unknown as HTMLElement | null;
    if (!node || typeof window === "undefined") return;
    try {
      // Centred: the scroll area runs under the sheet's buttons, so "nearest" could leave it behind them.
      node.scrollIntoView?.({ block: "center", behavior: reduced ? "auto" : "smooth" });
      window.getSelection()?.selectAllChildren(node);
    } catch { /* the line above the message still says what to do */ }
  };
  const copy = () => {
    const clipboard = nav().clipboard;
    if (!message || !clipboard) { copyFailed(); return; }
    clipboard.writeText(message).then(() => setCopied("done"), copyFailed);
  };
  if (Platform.OS !== "web") return null;
  const footer = (
    <View style={{ gap: space.sm }}>
      {mode === "download" && <Button title={downloaded ? "نُزّلت الصورة" : "تنزيل الصورة"} icon={Download} completed={downloaded}
        onPress={() => { downloadFile(file); setDownloaded(true); }} testID="image-save-download" />}
      {!!message && <Button title={copied === "done" ? "نُسخت الرسالة" : "نسخ الرسالة"} icon={Copy} variant="secondary" completed={copied === "done"}
        onPress={copy} testID="image-save-copy" />}
      <DoneButton />
    </View>
  );
  return (
    <Sheet title="حفظ الصورة" onClose={onClose} footer={footer}>
      {!!reason && <Txt kind="small" tone="soft">{reason}</Txt>}
      <Animated.View style={[styles.frame, { backgroundColor: c.surfaceAlt, borderColor: c.line }, enter]} testID="image-save-picture">
        {React.createElement("img", {
          src: url, alt: label, draggable: true,
          style: { display: "block", width: "100%", height: "auto", maxHeight: "52vh", objectFit: "contain", borderRadius: radius.md,
            WebkitTouchCallout: "default", WebkitUserSelect: "auto", userSelect: "auto", touchAction: "manipulation" },
        })}
      </Animated.View>
      <View style={[styles.hint, { backgroundColor: c.brandSoft }]}>
        {mode === "longPress" ? <Hand size={20} color={c.brand} /> : <Download size={20} color={c.brand} />}
        <Txt kind="small" style={styles.hintText} testID="image-save-hint">
          {mode === "longPress"
            ? "اضغطي مطوّلاً على الصورة ثم اختاري حفظها في الصور، وأرسليها بعد ذلك من واتساب أو أي تطبيق."
            : "نزّلي الصورة ثم أرسليها من واتساب أو أي تطبيق."}
        </Txt>
      </View>
      {!!message && (
        <View style={{ gap: space.xs }}>
          <Txt kind="small" tone="soft">الرسالة المرافقة</Txt>
          {copied === "failed" && <Txt kind="small" tone="danger" accessibilityLiveRegion="polite" testID="image-save-copy-failed">
            تعذّر النسخ. حدّدنا الرسالة هنا، فاضغطي عليها مطوّلاً واختاري «نسخ».</Txt>}
          <View ref={messageBox} style={[styles.message, { backgroundColor: c.surfaceAlt, borderColor: copied === "failed" ? c.brand : c.line }]}
            testID="image-save-message">
            <Txt selectable style={styles.messageText}>{message}</Txt>
          </View>
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.lg, ...continuous, borderWidth: 1, padding: space.sm, alignItems: "center", overflow: "hidden" },
  hint: { ...rtlRow, gap: space.sm, alignItems: "center", padding: space.md, borderRadius: radius.md, ...continuous },
  hintText: { flex: 1, minWidth: 0 },
  message: { padding: space.md, borderRadius: radius.md, ...continuous, borderWidth: 1 },
  messageText: { userSelect: "text" } as never,
});
