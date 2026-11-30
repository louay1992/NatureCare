import React, { useCallback, useEffect, useRef, useState } from "react";
import { Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronDown, X, type LucideIcon } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";
import { KeyboardFocus } from "../../design/KeyboardFocus";

export const rtlRow = { flexDirection: "row-reverse", alignItems: "center" } as const;

export function IconButton({ icon, label, onPress, selected, disabled, dark, filled, visual }: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  dark?: boolean;
  filled?: boolean;
  visual?: React.ReactNode;
}) {
  const color = usePalette();
  const styles = useStyles();
  const ink = dark ? color.onHero : selected ? color.brand : color.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.icon,
        dark ? styles.iconDark : selected ? styles.iconSelected : styles.iconLight,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      {({ pressed }) => visual ?? <MotionIcon icon={icon} size={20} strokeWidth={1.8} color={ink} pressed={pressed}
        selected={selected} fill={filled ? ink : "none"} />}
    </Pressable>
  );
}

export function Sheet({ title, children, onClose, busy = false, expanded = false }: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  expanded?: boolean;
}) {
  const styles = useStyles();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reveal = useCallback(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (Platform.OS === "web" || !Keyboard.isVisible()) return;
      const input = TextInput.State.currentlyFocusedInput();
      if (input) scroll.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, true);
    }, 160);
  }, []);
  useEffect(() => {
    const listener = Keyboard.addListener("keyboardDidShow", () => { setKeyboardOpen(true); reveal(); });
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboardOpen(false));
    return () => { listener.remove(); hidden.remove(); clearTimeout(timer.current); };
  }, [reveal]);
  const close = () => { if (!busy) { Keyboard.dismiss(); onClose(); } };
  return (
    <Modal animationType="none" transparent onRequestClose={close}>
      <KeyboardAvoidingView style={styles.scrim} behavior={Platform.OS === "ios" ? "padding" : "height"} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="إغلاق النافذة" disabled={busy} onPress={close} />
        <SafeAreaView edges={["bottom"]} style={[styles.sheet, expanded && { height: "92%", maxHeight: "94%" }]}>
          <View style={styles.sheetHeader}>
            <Txt kind="title" accessibilityRole="header" style={styles.flex}>{title}</Txt>
            {keyboardOpen && <IconButton icon={ChevronDown} label="إخفاء لوحة المفاتيح" onPress={() => Keyboard.dismiss()} />}
            <IconButton icon={X} label="إغلاق" disabled={busy} onPress={close} />
          </View>
          <KeyboardFocus.Provider value={reveal}>
            <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="none"
              contentContainerStyle={styles.sheetContent} style={{ flexShrink: 1 }}>
              {children}
            </ScrollView>
          </KeyboardFocus.Provider>
        </SafeAreaView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  icon: { width: touch, height: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  iconLight: { backgroundColor: color.surface },
  iconSelected: { backgroundColor: color.brandSoft },
  iconDark: { backgroundColor: "rgba(255,255,255,0.14)" },
  dimmed: { opacity: 0.55 },
  scrim: { flex: 1, justifyContent: "flex-end", alignItems: "center", backgroundColor: color.scrim },
  sheet: { width: "100%", maxWidth: 580, maxHeight: "90%", backgroundColor: color.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  sheetHeader: { ...rtlRow, padding: space.lg, paddingBottom: space.sm, gap: space.md },
  sheetContent: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
}));
