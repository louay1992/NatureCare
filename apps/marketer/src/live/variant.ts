// Which app this build is: the marketer's (default) or «مشرفة NatureCare» (build/supervisor-config.cjs). Expo inlines
// EXPO_PUBLIC_* values only when read by this exact name.
export const appVariant: "marketer" | "supervisor" = process.env.EXPO_PUBLIC_APP_VARIANT === "supervisor" ? "supervisor" : "marketer";
export const supervisorApp = appVariant === "supervisor";
