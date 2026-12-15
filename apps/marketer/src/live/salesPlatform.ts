import Constants from "expo-constants";
import { Platform } from "react-native";
import { supervisorApp } from "./variant";

export const sharedSalesWeb = Platform.OS === "web" && !supervisorApp && Constants.expoConfig?.extra?.sharedSalesWeb === true;
export const authSubtitle = sharedSalesWeb ? "للمسوّقات ومشرفات الفرق" : supervisorApp ? "تطبيق مشرفات الفرق" : "تطبيق المسوّقات";
