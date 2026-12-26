// The front door, for a visit without a store's link: what NatureCare is in a line, and a field for the code a seller
// gives out (the same code that is in her link and her QR code).
import React, { useEffect, useState } from "react";
import { Animated, KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from "react-native";
import { AnimatedLogo } from "@naturecare/ui/src/AnimatedLogo";
import { useUITheme } from "@naturecare/ui/src/theme";
import { duration } from "@naturecare/ui/src/motion";
import { useArrival } from "@naturecare/ui/src/useArrival";
import { storeTitle } from "../format";
import { Column, PrimaryButton, T } from "../ui";

// The front door's brand moment plays on its first showing in the session (the JavaScript module's lifetime): the logo
// assembles and the content rises right behind it. Later returns (Back from a store, a wrong code) show it in place.
let doorSeen = false;

/** Between the icon's tap and her store: the logo, for the moment it takes to know which store is hers. */
export function Launching() {
  return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} testID="launching" accessibilityLabel="نفتح معرضك"><AnimatedLogo size={96} mode="wait" label="" once="customer-launch" /></View>;
}

export function HomeScreen({ openStore, unknown, openOrders, last }: { openStore: (code: string) => void; unknown?: boolean;
  /** The store this device opened last, to go back to it without its code. */ last?: { code: string; name: string } | null;
  /** «طلباتي», for someone signed in on this device. */
  openOrders?: () => void }) {
  const theme = useUITheme();
  const [code, setCode] = useState("");
  const clean = code.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const valid = /^[A-Z0-9]{5,12}$/.test(clean);
  const [arrives] = useState(() => !doorSeen);
  useEffect(() => { doorSeen = true; }, []);
  // Title, words, field and button: 120 ms after the logo starts, 45 ms apart, ready long before the logo settles.
  const [title, words, field, button] = [0, 1, 2, 3].map((i) => useArrival(120 + i * duration.stagger, 8, arrives)); // eslint-disable-line react-hooks/rules-of-hooks
  return (
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingVertical: 32 }} testID="home">
        <Column style={{ maxWidth: 460, gap: 20, alignItems: "stretch" }}>
          <View style={{ alignItems: "center", gap: 12 }}>
            <AnimatedLogo size={96} label="" intro={arrives} />
            <Animated.View style={title}>
              <T size={24} bold center accessibilityRole="header" style={{ fontFamily: theme.font.bold }}>NatureCare</T>
            </Animated.View>
            <Animated.View style={words}>
              <T size={15} center color={theme.inkSoft}>
                {unknown ? "لم نتعرّف إلى هذا الرابط. افتح الرابط كما وصلك، أو اكتب رمز المعرض." : "منتجات طبيعية تختارها لك مسوّقتك. افتح الرابط الذي أرسلته لك، أو اكتب رمز معرضها."}
              </T>
            </Animated.View>
          </View>
          <Animated.View style={[{ gap: 8 }, field]}>
            <T size={14} bold nativeID="code-label">رمز المعرض</T>
            <TextInput value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={14} testID="home-code"
              accessibilityLabelledBy="code-label" accessibilityLabel="رمز المعرض" placeholder="مثل SARA25" placeholderTextColor={theme.inkSoft}
              onSubmitEditing={() => valid && openStore(clean)} returnKeyType="go"
              style={{ minHeight: 52, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.line, backgroundColor: theme.surface, paddingHorizontal: 16,
                fontSize: 18, letterSpacing: 2, textAlign: "center", color: theme.ink }} />
            {!!code && !valid && <T size={13} color={theme.inkSoft}>الرمز من 5 إلى 12 حرفاً ورقماً لاتينياً.</T>}
          </Animated.View>
          <Animated.View style={button}>
            <PrimaryButton label="افتح المعرض" onPress={() => openStore(clean)} disabled={!valid} testID="home-open" />
          </Animated.View>
          {last && <PrimaryButton tone="soft" label={`العودة إلى ${storeTitle(last.name)}`} onPress={() => openStore(last.code)} testID="home-last" />}
          {openOrders && <PrimaryButton tone="soft" label="طلباتي" onPress={openOrders} testID="home-orders" />}
        </Column>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
