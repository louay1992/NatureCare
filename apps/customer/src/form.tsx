// The form's field, for signing in and confirming an order: labelled, and it says what is wrong under it.
import React from "react";
import { TextInput, View, type TextInputProps } from "react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import { T } from "./ui";

export function Field({ label, value, onChange, error, hint, testID, ...input }: {
  label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string; testID?: string;
} & Omit<TextInputProps, "value" | "onChangeText" | "onChange">) {
  const theme = useUITheme();
  const id = `${testID ?? label}-label`;
  return (
    <View style={{ gap: 6 }}>
      <T size={14} bold nativeID={id}>{label}</T>
      <TextInput value={value} onChangeText={onChange} accessibilityLabel={label} accessibilityLabelledBy={id} testID={testID}
        placeholderTextColor={theme.inkSoft} aria-invalid={!!error}
        {...input}
        style={[{ minHeight: 50, borderRadius: theme.radius.md, borderWidth: error ? 2 : 1, borderColor: error ? theme.danger : theme.fieldLine ?? theme.inkSoft,
          backgroundColor: theme.surface, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: theme.ink, textAlign: "right",
          fontFamily: theme.font.regular }, input.style]} />
      {error ? <T size={13} color={theme.danger} accessibilityLiveRegion="polite" testID={testID && `${testID}-error`}>{error}</T>
        : hint ? <T size={12} color={theme.inkSoft}>{hint}</T> : null}
    </View>
  );
}
