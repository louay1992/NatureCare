// The product's downloads (owner's brief, 7 December 2026): one state per file, shared by the card deck and the
// full-screen viewer, so a download started on the card keeps showing its progress in the viewer and back.
import { useCallback, useEffect, useRef, useState } from "react";
import { Linking, Platform } from "react-native";
import { useToast } from "@naturecare/ui";
import { progressRatio, type DownloadPhase } from "@naturecare/ui/src/download";
import type { Media } from "./media";
import { savedOriginal } from "../imageCache/runtime";
import { downloadUrl, mediaFileName, savedKind } from "./mediaFile";
import { saveToDevice, SaveError, type SaveOutcome } from "./saveToDevice";

export type SaveState = { phase: DownloadPhase; progress: number | null; finish?: () => Promise<SaveOutcome> };
const IDLE: SaveState = { phase: "idle", progress: null };
/** How long the check stays before the arrow returns, and the red dash before it calms down. */
const DONE_MS = 2400, FAILED_MS = 6000;

export const savedWhat = (kind: "image" | "video") => (kind === "video" ? "الفيديو" : "الصورة");

export function useMediaSaves(productName: string, media: readonly Media[]) {
  const toast = useToast();
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    const pending = timers.current;
    return () => { live.current = false; pending.forEach(clearTimeout); pending.clear(); };
  }, []);

  const put = useCallback((key: string, state: SaveState, resetAfter?: number) => {
    if (!live.current) return;
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    setStates((all) => ({ ...all, [key]: state }));
    if (resetAfter) {
      timers.current.set(key, setTimeout(() => {
        timers.current.delete(key);
        if (live.current) setStates((all) => ({ ...all, [key]: IDLE }));
      }, resetAfter));
    }
  }, []);

  const settle = useCallback((key: string, outcome: SaveOutcome, kind: "image" | "video") => {
    if (outcome.kind === "ready") { put(key, { phase: "ready", progress: 1, finish: outcome.finish }); return; }
    if (outcome.kind === "cancelled") { put(key, IDLE); return; }
    put(key, { phase: "done", progress: 1 }, DONE_MS);
    const video = kind === "video";
    toast.show({
      meaning: "done",
      title: outcome.where === "downloads" ? (video ? "نزل الفيديو في التنزيلات" : "نزلت الصورة في التنزيلات") : (video ? "حُفظ الفيديو في صورك" : "حُفظت الصورة في صورك"),
      durationMs: 2600,
    });
  }, [put, toast]);

  const fail = useCallback((key: string, error: unknown, kind: "image" | "video") => {
    put(key, { phase: "failed", progress: null }, FAILED_MS);
    const what = savedWhat(kind);
    const reason = error instanceof SaveError ? error.reason : "network";
    if (reason === "permission") {
      toast.show({
        meaning: "attention", title: `لا يمكن حفظ ${what} دون إذن إضافة الصور`, message: "اسمحي للتطبيق بإضافة الصور من الإعدادات، ثم اضغطي زر التحميل.",
        action: Platform.OS === "web" ? undefined : { label: "الإعدادات", onPress: () => void Linking.openSettings().catch(() => {}) },
      });
    } else if (reason === "storage") {
      toast.show({ meaning: "problem", title: `تعذّر حفظ ${what} على الجهاز`, message: "تأكّدي من وجود مساحة كافية، ثم اضغطي زر التحميل مجددًا." });
    } else {
      toast.show({ meaning: "problem", title: `تعذّر تحميل ${what}`, message: "تحقّقي من الاتصال، ثم اضغطي زر التحميل مجددًا." });
    }
  }, [put, toast]);

  const save = useCallback(async (index: number) => {
    const item = media[index];
    if (!item) return;
    const key = downloadUrl(item);
    const kind = savedKind(item);
    const current = states[key] ?? IDLE;
    if (current.phase === "downloading") return;
    if (current.phase === "ready" && current.finish) {
      try { settle(key, await current.finish(), kind); } catch (error) { fail(key, error, kind); }
      return;
    }
    put(key, { phase: "downloading", progress: null });
    // Progress events can come hundreds of times a second: the button redraws on each whole percent at most.
    let shown = -1;
    try {
      const outcome = await saveToDevice({
        cached: kind === "image" ? await savedOriginal(key) : undefined,
        url: key, kind, name: mediaFileName(productName, index, key, kind),
        onProgress: (written, total) => {
          const ratio = progressRatio(written, total);
          const step = ratio == null ? -2 : Math.floor(ratio * 100);
          if (step === shown) return;
          shown = step;
          put(key, { phase: "downloading", progress: ratio });
        },
      });
      settle(key, outcome, kind);
    } catch (error) {
      fail(key, error, kind);
    }
  }, [media, states, productName, put, settle, fail]);

  const stateOf = useCallback((index: number): SaveState => {
    const item = media[index];
    return (item && states[downloadUrl(item)]) || IDLE;
  }, [media, states]);

  return { stateOf, save };
}
