import React from "react";
import { View, ActivityIndicator } from "react-native";
import { Stack, usePathname } from "expo-router";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppearanceProvider, useAppearance } from "../theme/AppearanceProvider";
import { Provider, useStore } from "../state/store";
import { Welcome } from "../components/screens";
import { useReducedMotion } from "../components/motion";
function Routes() {
  const s = useStore(),
    path = usePathname(),
    reduce = useReducedMotion();
  const appearance = useAppearance();
  if (!s.ready || !appearance.ready)
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator color="#145945" />
      </View>
    );
  if (!s.entered && path !== "/join") return <Welcome />;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: reduce ? "none" : "fade_from_bottom",
        contentStyle: { backgroundColor: appearance.colors.canvas },
      }}
    />
  );
}
function AppearanceStatus() {
  const { colors } = useAppearance();
  return <StatusBar style={colors.darkMode ? "light" : "dark"} />;
}
export default function Layout() {
  const [loaded, error] = useFonts({
    Arabic: require("../../assets/fonts/Arabic-Regular.ttf"),
    ArabicBold: require("../../assets/fonts/Arabic-Bold.ttf"),
  });
  if (!loaded && !error)
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator color="#145945" />
      </View>
    );
  return (
    <SafeAreaProvider>
      <AppearanceProvider>
        <AppearanceStatus />
        <Provider>
          <Routes />
        </Provider>
      </AppearanceProvider>
    </SafeAreaProvider>
  );
}
