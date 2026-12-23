// One choice from a list read from the server, as a form field and a bottom sheet (owner's auth brief, 7 December 2026:
// the sign-up's «المحافظة»). The field is as wide as the form, says «اختاري المحافظة» with an opening chevron, and
// lights with the shared focus glow while it is the active control. A tap opens an Arabic sheet: a fixed search box
// at the top, the number of items, and every item the source offers in its order (or the Arabic alphabet), scrollable
// to the last one with the keyboard open. The search finds part of a name, ignoring diacritics and the forms of alef
// (choice.ts); when nothing matches it says so and offers to clear the search. The glow moves to the search box when
// she types in it. A pick marks the row with ✓, holds a moment so she sees it, then the sheet goes down and the name
// lands in the field; the value is the item's id, so the form submits exactly what the source named. Reopening shows
// the current choice marked and scrolled into view. Closing (✕, the scrim, Android back) changes nothing and returns
// to the field. Reduced motion: the sheet appears and goes without sliding, the glow is a still frame.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, ActivityIndicator, Animated, FlatList, Keyboard, Modal, Platform, Pressable, TextInput, View, findNodeHandle,
  StyleSheet, useWindowDimensions } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { landRun } from "./readableFade";
import { choiceName, choiceOrder, filterChoices, type ChoiceItem } from "./choice.ts";
import { FocusGlow } from "./FocusGlow";
import { KeyboardRoom } from "./KeyboardRoom";
import { T, rtlRow, touch, useType } from "./internal";
import { ease, native } from "./motion";
import { resultsLabel } from "./place";
import { useReduceMotion, useUITheme } from "./theme";

export type ChoiceLabels = {
  /** The field's caption, above it. */
  label: string;
  /** In the field before anything is chosen, and the sheet's title. */
  placeholder: string;
  /** The search box's placeholder. */
  search: string;
  /** The number of items, under the title («14 محافظة»). */
  count: (n: number) => string;
  /** While the list loads, in the field. */
  loading: string;
  noResults: string;
};

export type ChoiceFieldProps = {
  labels: ChoiceLabels;
  /** null while the list loads; the field is disabled until it arrives. */
  items: readonly ChoiceItem[] | null;
  /** True when the source gives its own order; otherwise the list is sorted the Arabic way. */
  ordered?: boolean;
  value: string;
  onChange: (id: string, name: string) => void;
  error?: string;
  /** No list to choose from (it failed, or it is empty): the field is disabled and `notice` says why under it. */
  disabled?: boolean;
  notice?: React.ReactNode;
  /** The field's own height and corners, to match the form's text fields. */
  minHeight?: number;
  radius?: number;
  bottomInset?: number;
  testID?: string;
  ref?: React.Ref<{ open: () => void }>;
};

const ROW = 56;
/** The pause on the ✓ before the sheet goes down, in ms (the brief's 180–260 ms confirmation). */
export const choiceTiming = { confirm: 200, rise: 260, close: 200 } as const;

const Glyph = ({ color, size = 20, weight = 2, children }: { color: string; size?: number; weight?: number; children: React.ReactNode }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={weight} strokeLinecap="round" strokeLinejoin="round">{children}</Svg>
);
const DownGlyph = ({ color }: { color: string }) => <Glyph color={color}><Path d="m6 9 6 6 6-6" /></Glyph>;
const SearchGlyph = ({ color }: { color: string }) => <Glyph color={color}><Path d="m21 21-4.34-4.34" /><Circle cx={11} cy={11} r={8} /></Glyph>;
const CloseGlyph = ({ color, size = 22 }: { color: string; size?: number }) => <Glyph color={color} size={size} weight={2.2}><Path d="M18 6 6 18" /><Path d="m6 6 12 12" /></Glyph>;
const CheckGlyph = ({ color }: { color: string }) => <Glyph color={color} size={22} weight={2.6}><Path d="M20 6 9 17l-5-5" /></Glyph>;

export function ChoiceField({ labels, items, ordered = true, value, onChange, error, disabled = false, notice, minHeight = touch + 12, radius, bottomInset = 0,
  testID, ref }: ChoiceFieldProps) {
  const theme = useUITheme();
  const corner = radius ?? theme.radius.md;
  const [open, setOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [pressed, setPressed] = useState(false);
  const field = useRef<React.ComponentRef<typeof Pressable>>(null);
  const list = useMemo(() => (items ? choiceOrder(items, ordered) : null), [items, ordered]);
  const name = choiceName(list, value);
  const loading = !list && !disabled;
  const blocked = disabled || loading;
  const show = () => { if (blocked) return; Keyboard.dismiss(); setOpen(true); };
  React.useImperativeHandle(ref, () => ({ open: show }));
  const closed = () => {
    setOpen(false);
    setSearching(false);
    // Back to the field for a screen reader, as for a finger.
    if (Platform.OS === "web" || !field.current) return;
    const node = findNodeHandle(field.current as never);
    if (node) setTimeout(() => AccessibilityInfo.setAccessibilityFocus(node), 80);
  };
  const edge = error ? theme.danger : theme.fieldLine ?? theme.inkSoft;
  return (
    <View style={{ gap: 4 }} testID={testID}>
      <T size={13} color={theme.inkSoft}>{labels.label}</T>
      <FocusGlow active={(open && !searching) || pressed} radius={corner}>
        <Pressable ref={field} accessibilityRole="button" accessibilityLabel={labels.label} accessibilityHint={name ? undefined : labels.placeholder}
          accessibilityValue={{ text: name || (loading ? labels.loading : labels.placeholder) }} accessibilityState={{ disabled: blocked, expanded: open }}
          disabled={blocked} onPress={show} onPressIn={() => setPressed(true)} onPressOut={() => setPressed(false)}
          style={({ pressed: down }) => ({ ...rtlRow, minHeight, paddingHorizontal: 14, gap: 8, borderWidth: 2, borderColor: open ? theme.brand : edge, borderRadius: corner,
            backgroundColor: down ? theme.surfaceAlt : theme.surface, opacity: disabled ? 0.6 : 1 })}>
          <View style={{ flex: 1, minWidth: 0, paddingVertical: 10 }}>
            {name ? <T size={16} bold numberOfLines={1}>{name}</T>
              : <T size={16} color={theme.inkSoft} numberOfLines={1}>{loading ? labels.loading : labels.placeholder}</T>}
          </View>
          {loading ? <ActivityIndicator size="small" color={theme.inkSoft} /> : <DownGlyph color={theme.inkSoft} />}
        </Pressable>
      </FocusGlow>
      {!!error && <T size={13} color={theme.danger} accessibilityRole="alert" accessibilityLiveRegion="polite">{error}</T>}
      {notice}
      {open && list && <ChoiceSheet labels={labels} list={list} value={value} bottomInset={bottomInset} onSearching={setSearching}
        onClose={closed} onPick={(item) => onChange(item.id, item.name)} />}
    </View>
  );
}

function ChoiceSheet({ labels, list, value, bottomInset, onSearching, onClose, onPick }: {
  labels: ChoiceLabels; list: ChoiceItem[]; value: string; bottomInset: number; onSearching: (on: boolean) => void; onClose: () => void; onPick: (item: ChoiceItem) => void;
}) {
  const theme = useUITheme();
  const { px } = useType();
  const reduced = useReduceMotion();
  const { height } = useWindowDimensions();
  const [query, setQuery] = useState("");
  const [focused, setFocused] = useState(false);
  const [chosen, setChosen] = useState(value);
  const [leaving, setLeaving] = useState(false);
  const closing = useRef(false);
  const rise = useRef(new Animated.Value(0)).current;
  const shown = useMemo(() => filterChoices(list, query), [list, query]);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const listRef = useRef<FlatList<ChoiceItem>>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    const settle = landRun(Animated.timing(rise, { toValue: 1, duration: reduced ? 1 : choiceTiming.rise, easing: ease.out, useNativeDriver: native }),
      () => { if (!closing.current) rise.setValue(1); }, choiceTiming.rise);
    return () => { clearTimeout(timer.current); settle(); };
  }, [rise, reduced]);
  useEffect(() => { onSearching(focused); }, [focused, onSearching]);
  // Reopened with a choice: the list starts at it, so she sees her governorate marked without scrolling for it.
  const start = Math.max(0, list.findIndex((item) => item.id === value));
  const close = (then?: () => void) => {
    if (leaving) return;
    closing.current = true;
    setLeaving(true);
    Keyboard.dismiss();
    // Her pick is delivered with the sheet's end, whether or not the phone reports it.
    landRun(Animated.timing(rise, { toValue: 0, duration: reduced ? 1 : choiceTiming.close, easing: ease.out, useNativeDriver: native }), () => {
      then?.();
      onClose();
    }, choiceTiming.close);
  };
  const pick = (item: ChoiceItem) => {
    if (leaving) return;
    setChosen(item.id);
    // The ✓ lands first; the value goes into the form as the sheet goes down.
    timer.current = setTimeout(() => close(() => onPick(item)), reduced ? 60 : choiceTiming.confirm);
  };
  const clear = () => { setQuery(""); input.current?.focus(); };
  const lift = rise.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : height * 0.6, 0] });
  const count = query ? resultsLabel(shown.length, 0) : labels.count(list.length);
  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => close()}>
      {/* KeyboardRoom: on the web it also leaves room for the on-screen keyboard, so the search box and the list sit on
          it instead of under it (iPhone Safari does not shrink the page). */}
      <KeyboardRoom behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end", alignItems: "center" }}>
        <Animated.View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, opacity: rise }}>
          <Pressable style={{ flex: 1, backgroundColor: theme.scrim }} accessibilityRole="button" accessibilityLabel="إغلاق القائمة" onPress={() => close()} />
        </Animated.View>
        <Animated.View accessibilityViewIsModal aria-modal style={{ width: "100%", maxWidth: 580, maxHeight: "86%", minHeight: Math.min(height * 0.6, 520),
          backgroundColor: theme.surface, borderTopLeftRadius: theme.radius.xl ?? theme.radius.lg, borderTopRightRadius: theme.radius.xl ?? theme.radius.lg,
          opacity: reduced ? rise : 1, transform: [{ translateY: lift }] }}>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ width: 40, height: 5, borderRadius: 3, alignSelf: "center", marginTop: 10, backgroundColor: theme.line }} />
          <View style={{ ...rtlRow, justifyContent: "space-between", paddingRight: 20, paddingLeft: 10, paddingTop: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={21} bold accessibilityRole="header">{labels.placeholder}</T>
              <T size={13} color={theme.inkSoft} accessibilityLiveRegion="polite">{count}</T>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={() => close()} hitSlop={4}
              style={({ pressed }) => ({ width: touch + 4, height: touch + 4, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? theme.surfaceAlt : "transparent" })}>
              <CloseGlyph color={theme.ink} />
            </Pressable>
          </View>
          <FocusGlow active={focused} radius={theme.radius.md} style={{ marginHorizontal: 16, marginTop: 8, marginBottom: 10 }}>
            <View style={{ ...rtlRow, minHeight: 52, borderWidth: 2, borderColor: focused ? theme.brand : theme.fieldLine ?? theme.inkSoft,
              borderRadius: theme.radius.md, paddingHorizontal: 13, gap: 10, backgroundColor: theme.surface }}>
              <SearchGlyph color={theme.inkSoft} />
              <TextInput ref={input} value={query} onChangeText={setQuery} placeholder={labels.search} placeholderTextColor={theme.inkSoft} accessibilityLabel={labels.search}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} returnKeyType="search" autoCorrect={false} autoCapitalize="none" maxLength={40}
                selectionColor={theme.brand} maxFontSizeMultiplier={1.4}
                style={[{ flex: 1, minWidth: 0, paddingVertical: 10, color: theme.ink, fontSize: px(16), fontFamily: theme.font.regular, textAlign: "right", writingDirection: "rtl" },
                  Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]} />
              {!!query && <Pressable accessibilityRole="button" accessibilityLabel="مسح البحث" onPress={clear} hitSlop={10}
                style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? theme.line : theme.surfaceAlt })}>
                <CloseGlyph color={theme.inkSoft} size={16} />
              </Pressable>}
            </View>
          </FocusGlow>
          <FlatList ref={listRef} data={shown} keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled" keyboardDismissMode="none"
            initialScrollIndex={query ? undefined : Math.max(0, Math.min(start - 2, list.length - 1))} getItemLayout={(_, index) => ({ length: ROW, offset: ROW * index, index })}
            contentContainerStyle={{ paddingBottom: 20 + bottomInset, paddingHorizontal: 8, flexGrow: 1 }}
            ListEmptyComponent={<View style={{ alignItems: "center", paddingVertical: 32, gap: 12 }}>
              <T size={16} bold center>{labels.noResults}</T>
              <Pressable accessibilityRole="button" onPress={clear} style={({ pressed }) => ({ minHeight: touch, paddingHorizontal: 20, borderRadius: 24, justifyContent: "center",
                backgroundColor: pressed ? theme.brandSoft : theme.surfaceAlt })}>
                <T size={15} bold color={theme.brand}>مسح البحث</T>
              </Pressable>
            </View>}
            renderItem={({ item, index }) => {
              const on = item.id === chosen;
              // A hairline between names, inside the row so every row keeps its height (getItemLayout); none around
              // the chosen row, whose tint already sets it apart, and none under the last.
              const rule = index < shown.length - 1 && !on && shown[index + 1]?.id !== chosen;
              return (
                <Pressable accessibilityRole="button" accessibilityLabel={item.name} accessibilityState={{ selected: on }} aria-selected={on} onPress={() => pick(item)}
                  style={({ pressed }) => ({ ...rtlRow, height: ROW, paddingHorizontal: 14, gap: 10, borderRadius: theme.radius.md,
                    backgroundColor: on ? theme.brandSoft : pressed ? theme.surfaceAlt : "transparent" })}>
                  <T size={16} bold={on} color={on ? theme.brand : theme.ink} numberOfLines={1} style={{ flex: 1 }}>{item.name}</T>
                  <View style={{ width: 24, alignItems: "center" }}>{on && <CheckGlyph color={theme.brand} />}</View>
                  {rule && <View pointerEvents="none" style={{ position: "absolute", bottom: 0, left: 14, right: 14, height: StyleSheet.hairlineWidth, backgroundColor: theme.line }} />}
                </Pressable>
              );
            }} />
        </Animated.View>
      </KeyboardRoom>
    </Modal>
  );
}

