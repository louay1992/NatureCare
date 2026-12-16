// The front door, for a visit without a store's link: what NatureCare is in a line, and a field for the code a seller
// gives out (the same code that is in her link and her QR code).
import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from "react-native";
import { AnimatedLogo } from "@naturecare/ui/src/AnimatedLogo";
import { useUITheme } from "@naturecare/ui/src/theme";
import { Column, PrimaryButton, T } from "../ui";

export function HomeScreen({ openStore, unknown }: { openStore: (code: string) => void; unknown?: boolean }) {
  const theme = useUITheme();
  const [code, setCode] = useState("");
  const clean = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const valid = /^[A-Z0-9]{5,12}$/.test(clean);
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingVertical: 32 }} testID="home">
        <Column style={{ maxWidth: 460, gap: 20, alignItems: "stretch" }}>
          <View style={{ alignItems: "center", gap: 12 }}>
            <AnimatedLogo size={96} />
            <T size={24} bold center accessibilityRole="header" style={{ fontFamily: theme.font.bold }}>NatureCare</T>
            <T size={15} center color={theme.inkSoft}>
              {unknown ? "لم نتعرّف إلى هذا الرابط. افتح الرابط كما وصلك، أو اكتب رمز المعرض." : "منتجات طبيعية تختارها لك مسوّقتك. افتح الرابط الذي أرسلته لك، أو اكتب رمز معرضها."}
            </T>
          </View>
          <View style={{ gap: 8 }}>
            <T size={14} bold nativeID="code-label">رمز المعرض</T>
            <TextInput value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={14} testID="home-code"
              accessibilityLabelledBy="code-label" accessibilityLabel="رمز المعرض" placeholder="مثل SARA25" placeholderTextColor={theme.inkSoft}
              onSubmitEditing={() => valid && openStore(clean)} returnKeyType="go"
              style={{ minHeight: 52, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 16,
                fontSize: 18, letterSpacing: 2, textAlign: "center", color: theme.ink }} />
            {!!code && !valid && <T size={13} color={theme.inkSoft}>الرمز من 5 إلى 12 حرفاً ورقماً لاتينياً.</T>}
          </View>
          <PrimaryButton label="افتح المعرض" onPress={() => openStore(clean)} disabled={!valid} testID="home-open" />
        </Column>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
