import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { X, type LucideIcon } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles } from "../../design/Theme";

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

export function Sheet({ title, children, onClose, busy = false }: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const styles = useStyles();
  return (
    <Modal animationType="none" transparent onRequestClose={() => { if (!busy) onClose(); }}>
      <View style={styles.scrim} accessibilityViewIsModal>
        <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="إغلاق النافذة" disabled={busy} onPress={onClose} />
        <SafeAreaView edges={["bottom"]} style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Txt kind="title" accessibilityRole="header" style={styles.flex}>{title}</Txt>
            <IconButton icon={X} label="إغلاق" disabled={busy} onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
            {children}
          </ScrollView>
        </SafeAreaView>
      </View>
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
