import React from "react";
import {
  Text,
  TextInput,
  View,
  Pressable,
  StyleSheet,
  type TextInputProps,
} from "react-native";
export const green = "#164f42",
  ink = "#12362e",
  muted = "#526d63",
  gold = "#e4ba79";
export function Label({
  children,
  big = false,
  dim = false,
  light = false,
}: {
  children: React.ReactNode;
  big?: boolean;
  dim?: boolean;
  light?: boolean;
}) {
  return (
    <Text
      style={{
        fontFamily: big ? "ArabicBold" : "Arabic",
        fontSize: big ? 21 : 15,
        lineHeight: big ? 36 : 26,
        textAlign: "right",
        color: light ? "#fff" : dim ? muted : ink,
      }}
    >
      {children}
    </Text>
  );
}
export function Action({
  title,
  onPress,
  sub = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  sub?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.btn,
        sub && s.sub,
        { opacity: disabled ? 0.45 : pressed ? 0.73 : 1 },
      ]}
    >
      <Text
        style={{
          fontFamily: "ArabicBold",
          textAlign: "center",
          color: sub ? green : "white",
          fontSize: 14,
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Input({ title, ...props }: TextInputProps & { title: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Label>{title}</Label>
      <TextInput
        {...props}
        accessibilityLabel={title}
        placeholderTextColor="#7f918b"
        style={[
          s.input,
          props.multiline && { minHeight: 76, textAlignVertical: "top" },
        ]}
      />
    </View>
  );
}
export function Card({ children }: { children: React.ReactNode }) {
  return <View style={s.card}>{children}</View>;
}
export const s = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderColor: "#dce6df",
    borderWidth: 1,
    backgroundColor: "white",
    padding: 16,
    gap: 10,
  },
  btn: {
    borderRadius: 13,
    backgroundColor: green,
    paddingHorizontal: 13,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  sub: { backgroundColor: "#eaf2ec" },
  input: {
    backgroundColor: "#fbfcf8",
    borderColor: "#c6d6cb",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: ink,
    fontFamily: "Arabic",
    textAlign: "right",
  },
  row: {
    flexDirection: "row-reverse",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  section: { paddingHorizontal: 16, paddingVertical: 14, gap: 12 },
  hero: { padding: 20, borderRadius: 24, backgroundColor: green, gap: 6 },
});
