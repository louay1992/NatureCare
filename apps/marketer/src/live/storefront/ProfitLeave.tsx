import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, Keyboard, Modal, Pressable, ScrollView, StyleSheet, View, Platform } from "react-native";
import { Bookmark, ArrowLeft, X } from "lucide-react-native";
import { ToastLayer, useReduceMotion } from "@naturecare/ui";
import { useProfitPalette } from "./profitPalette";
import { Txt } from "../../design/kit";
import { font } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { useWebBack } from "../web/history";
import type { ItemDesk } from "../pricing/itemChoice";
import { rtlRow } from "./controls";

type Props = {
  item: ItemDesk;
  dirty: boolean;
  name: string;
  amount: number | null;
  reason: string;
  source?: string | null;
  commit: () => Promise<boolean>;
  inCart: boolean;
};
export function ProfitLeave({ item, dirty, name, amount, reason, source, commit, inCart }: Props) {
  const { guard: guardRef, busy, pref } = item,
    c = useProfitPalette(),
    still = useReduceMotion();
  const [asked, ask] = useState(false),
    next = useRef<null | (() => void)>(null);
  function stay() {
    if (!busy) {
      next.current = null;
      ask(false);
    }
  }
  useWebBack(asked, stay);
  useLayoutEffect(() => {
    if (!dirty && !busy) {
      guardRef.current = null;
      return;
    }
    const intercept = (go: () => void) => {
      if (!busy && !asked) {
        Keyboard.dismiss();
        next.current = go;
        ask(true);
      }
      return true;
    };
    guardRef.current = intercept;
    return () => {
      if (guardRef.current === intercept) guardRef.current = null;
    };
  }, [guardRef, busy, asked, dirty]);
  useEffect(() => {
    if (!dirty || Platform.OS !== "web" || typeof window === "undefined") return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const lock = useRef(false);
  async function finish(keep: boolean) {
    if (busy || lock.current || !next.current) return;
    lock.current = true;
    try {
      if (keep && !(await commit())) return;
      const go = next.current;
      if (!go) return;
      guardRef.current = null;
      next.current = null;
      ask(false);
      go();
    } finally {
      lock.current = false;
    }
  }
  if (!asked) return null;
  const plan = (s?: string | null) =>
    s === "custom" ? "مخصّص" : s === "zero" ? "بلا ربح" : s != null ? (["بيع سريع", "متوازن", "ربح أعلى"][Number(s)] ?? "") : "";
  function cell(label: string, value: number | null | undefined, key?: string | null, fresh = false) {
    return (
      <View style={{ flex: 1, alignItems: "center" }}>
        <Txt tone="soft" kind="caption" style={{ color: c.inkSoft }}>
          {label}
        </Txt>
        <Txt numeric style={{ fontFamily: font.bold, fontSize: 17, lineHeight: 29, color: fresh ? c.success : c.ink }}>
          {value == null ? "—" : formatMoney(value).replace(/\s*ل\.س$/, "")}
        </Txt>
        <Txt tone="soft" kind="caption" style={{ color: c.inkSoft }}>
          {plan(key)}
        </Txt>
      </View>
    );
  }
  return (
    <Modal visible transparent animationType={still ? "none" : "fade"} onRequestClose={stay}>
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(16,40,43,0.42)",
          ...(Platform.OS === "web" ? ({ backdropFilter: "blur(5px)", WebkitBackdropFilter: "blur(5px)" } as object) : null),
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <Pressable
          style={({ pressed }) => [StyleSheet.absoluteFill, pressed && { backgroundColor: "rgba(0,0,0,.03)" }]}
          accessible={false}
          onPress={stay}
        />
        <View
          testID="profit-leave"
          accessibilityViewIsModal
          style={{ width: "90%", maxWidth: 375, maxHeight: "90%", backgroundColor: c.surface, borderRadius: 24, overflow: "hidden" }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 11, gap: 9 }}
          >
            <View style={[rtlRow, { justifyContent: "space-between" }]}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 16,
                  backgroundColor: c.successSoft,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Bookmark size={23} color={c.success} />
              </View>
              <Pressable
                disabled={busy}
                onPress={stay}
                accessibilityRole="button"
                accessibilityLabel="إغلاق"
                style={({ pressed }) => [styles.close, pressed && { opacity: 0.6 }]}
              >
                <X size={20} color={c.inkSoft} />
              </Pressable>
            </View>
            <Txt accessibilityRole="header" style={{ fontFamily: font.bold, fontSize: 21, lineHeight: 34, color: c.ink }}>
              ربحكِ الجديد غير محفوظ
            </Txt>
            <Txt tone="soft" kind="small" style={{ color: c.inkSoft, lineHeight: 24 }}>
              {reason ||
                (inCart
                  ? "سعر الطلب موجود في السلّة. هل تحفظين الربح الجديد لزبائنكِ أيضاً؟"
                  : "تغيّر ربح القطعة في «" + name + "». هل تحفظينه لزبائنكِ قبل الخروج؟")}
            </Txt>
            <View style={[rtlRow, { backgroundColor: c.ivory, paddingVertical: 15, borderRadius: 15, marginVertical: 6 }]}>
              {cell("المحفوظ", pref?.[0], pref?.[4])}
              <ArrowLeft size={20} color={c.inkSoft} />
              {cell("الجديد", amount, source, true)}
            </View>
            {!!item.problem && (
              <Txt kind="small" tone="danger" accessibilityRole="alert">
                {item.problem}
              </Txt>
            )}
            {!reason && (
              <Pressable
                testID="profit-save-exit"
                accessibilityRole="button"
                accessibilityState={{ busy: !!busy }}
                disabled={busy}
                onPress={() => void finish(true)}
                style={({ pressed }) => [
                  rtlRow,
                  {
                    justifyContent: "center",
                    gap: 6,
                    minHeight: 48,
                    borderRadius: 14,
                    opacity: pressed ? 0.82 : 1,
                    backgroundColor: c.nav,
                  },
                ]}
              >
                {busy ? <ActivityIndicator color="white" /> : <Bookmark size={19} color="white" />}
                <Txt kind="small" style={{ color: "white", fontFamily: font.bold }}>
                  حفظ الربح والخروج
                </Txt>
              </Pressable>
            )}
            <Pressable
              testID="profit-stay"
              accessibilityRole="button"
              disabled={busy}
              onPress={stay}
              style={({ pressed }) => ({
                alignItems: "center",
                justifyContent: "center",
                minHeight: 44,
                borderRadius: 14,
                opacity: pressed ? 0.82 : 1,
                backgroundColor: c.track,
              })}
            >
              <Txt kind="small" style={{ color: c.brand, fontFamily: font.bold }}>
                {amount == null ? "راجعي المبلغ" : pref?.[1] ? "العودة للتثبيت" : "متابعة التعديل"}
              </Txt>
            </Pressable>
            <Pressable
              testID="profit-discard"
              disabled={busy}
              accessibilityRole="button"
              onPress={() => void finish(false)}
              style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", alignItems: "center", opacity: pressed ? 0.65 : 1 })}
            >
              <Txt tone="soft" kind="small" style={{ fontFamily: font.bold, color: c.inkSoft }}>
                الخروج دون حفظ
              </Txt>
            </Pressable>
          </ScrollView>
        </View>
      </View>
      <ToastLayer />
    </Modal>
  );
}
const styles = StyleSheet.create({ close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" } });
