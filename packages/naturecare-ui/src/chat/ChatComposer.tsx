// Where a message is written, for both sides. What it carries (a product, the words it answers) sits above the field and
// can be taken off; a suggestion only fills the field, and nothing leaves without a press on «إرسال». The field grows to
// five lines. Enter sends where there is a real keyboard; on a phone it is a new line, as everywhere on that phone.
import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, Pressable, ScrollView, TextInput, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { T, rtlRow, useType } from "../internal";
import { duration, pressTo } from "../motion";
import { useReduceMotion, useUITheme } from "../theme";
import { ProductNote, QuoteNote } from "./ProductNote";
import type { ChatWords } from "./ChatThread";
import { MAX_BODY, type ChatProduct, type ChatQuote } from "./thread";

const web = Platform.OS === "web";
const LINE = 24, MOST = LINE * 5 + 22;
export type ChatDraft = { body: string; product: ChatProduct | null; reply: ChatQuote | null };
export const emptyDraft: ChatDraft = { body: "", product: null, reply: null };
export const isEmptyDraft = (d: ChatDraft) => !d.body.trim() && !d.product;

export function ChatComposer({ draft, change, send, peer, words, suggestions = [], placeholder, notice, sendLabel = "إرسال", disabled, tools, under, focusOn }: {
  draft: ChatDraft; change: (draft: ChatDraft) => void; send: () => void; peer: string; words: ChatWords;
  suggestions?: string[]; placeholder?: string; /** A line above the field: what pressing send will do now. */ notice?: ReactNode; sendLabel?: string; disabled?: boolean;
  /** Beside the field (the seller's «أضف منتجاً»). */ tools?: ReactNode; /** Under the draft's product (which option she means). */ under?: ReactNode;
  /** Changes when the field should take the keyboard (a reply was chosen). */ focusOn?: number;
}) {
  const theme = useUITheme();
  const { px } = useType();
  const reduced = useReduceMotion();
  const field = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const [scale] = useState(() => new Animated.Value(1));
  const ready = !disabled && !isEmptyDraft(draft) && draft.body.trim().length <= MAX_BODY;
  const left = MAX_BODY - draft.body.length;
  // The browser's field does not grow by itself.
  useLayoutEffect(() => {
    if (!web) return;
    const el = field.current as unknown as HTMLTextAreaElement | null;
    if (!el?.style) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(MOST, Math.max(48, el.scrollHeight))}px`;
  }, [draft.body]);
  useEffect(() => { if (focusOn) field.current?.focus(); }, [focusOn]);
  const press = () => { if (!ready) return; send(); field.current?.focus(); };
  return (
    <View style={{ backgroundColor: theme.surface, borderTopWidth: 1, borderTopColor: theme.line, paddingTop: 8, paddingBottom: 8 }} testID="chat-composer">
      <View style={{ width: "100%", maxWidth: 760, alignSelf: "center", gap: 8 }}>
        {(!!draft.reply || !!draft.product || !!notice) && <View style={{ paddingHorizontal: 12, gap: 8 }}>
          {!!notice && (typeof notice === "string" ? <T size={13} color={theme.inkSoft} accessibilityLiveRegion="polite" testID="chat-notice">{notice}</T> : notice)}
          {!!draft.reply && <QuoteNote who={draft.reply.mine ? "رد على رسالتك" : `رد على ${peer}`} words={draft.reply.body || draft.reply.product || "منتج"} remove={() => change({ ...draft, reply: null })} testID="draft-reply" />}
          {!!draft.product && <ProductNote product={draft.product} money={words.money} digits={words.name ?? words.digits} remove={() => change({ ...draft, product: null })} testID="draft-product" />}
          {!!draft.product && under}
        </View>}
        {suggestions.length > 0 && !draft.body && <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" testID="chat-suggestions" accessibilityLabel="أسئلة جاهزة تعبّئ الحقل"
          // The row starts at the right edge, as it is read.
          style={web ? { direction: "rtl" } as never : undefined} contentContainerStyle={{ flexDirection: web ? "row" : "row-reverse", flexGrow: 1, gap: 8, paddingHorizontal: 12 }}>
          {suggestions.map((s) => <Pressable key={s} onPress={() => { change({ ...draft, body: s }); field.current?.focus(); }} accessibilityRole="button" accessibilityHint="يعبّئ الحقل ولا يرسل"
            style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.line, backgroundColor: pressed ? theme.surfaceAlt : theme.surface })}>
            <T size={14} color={theme.brand}>{s}</T></Pressable>)}
        </ScrollView>}
        <View style={[rtlRow, { alignItems: "flex-end", gap: 8, paddingHorizontal: 12 }]}>
          {tools}
          <TextInput ref={field} testID="chat-field" multiline value={draft.body} onChangeText={(body) => change({ ...draft, body })} maxLength={MAX_BODY + 200}
            placeholder={placeholder ?? `${words.her ? "اكتبي" : "اكتب"} إلى ${peer}`} placeholderTextColor={theme.inkSoft} accessibilityLabel={`رسالة إلى ${peer}`}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} numberOfLines={1}
            onKeyPress={(e) => {
              const key = e.nativeEvent as unknown as { key: string; shiftKey?: boolean; isComposing?: boolean };
              if (web && key.key === "Enter" && !key.shiftKey && !key.isComposing && window.matchMedia("(hover: hover) and (pointer: fine)").matches) { e.preventDefault?.(); press(); }
            }}
            style={{ flex: 1, minWidth: 0, minHeight: 48, maxHeight: MOST, paddingHorizontal: 14, paddingVertical: 11, borderRadius: theme.radius.lg, borderWidth: focused ? 2 : 1, borderColor: focused ? theme.brand : theme.line,
              backgroundColor: theme.surfaceAlt, color: theme.ink, fontSize: Math.max(16, px(16)), lineHeight: LINE, fontFamily: theme.font.regular, textAlign: "right", writingDirection: "rtl", ...(web ? { outlineStyle: "none", resize: "none", overflow: "auto" } as object : {}) }} />
          <Pressable onPress={press} disabled={!ready} accessibilityRole="button" accessibilityLabel={sendLabel} accessibilityState={{ disabled: !ready }} testID="chat-send"
            {...(web ? { onMouseDown: (e: { preventDefault(): void }) => e.preventDefault() } as object : {})}
            onPressIn={() => pressTo(scale, 0.94, duration.press, reduced)} onPressOut={() => pressTo(scale, 1, duration.feedback, reduced)}>
            <Animated.View style={{ width: 48, height: 48, borderRadius: theme.radius.lg, borderBottomLeftRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: ready ? theme.brand : theme.surfaceAlt, transform: [{ scale }] }}>
              <Svg width={22} height={22} viewBox="0 0 24 24" aria-hidden><Path d="M20 4 L3 11 L10 14 L13 21 Z M10 14 L20 4" stroke={ready ? theme.onBrand : theme.inkSoft} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" transform="translate(24 0) scale(-1 1)" /></Svg>
            </Animated.View>
          </Pressable>
        </View>
        {left < 100 && <T size={12} color={left < 0 ? theme.danger : theme.inkSoft} accessibilityLiveRegion="polite" style={{ paddingHorizontal: 16 }}>{left < 0 ? `أطول من المسموح بـ ${words.digits(String(-left))} حرفاً` : `بقي ${words.digits(String(left))} حرفاً`}</T>}
      </View>
    </View>
  );
}
