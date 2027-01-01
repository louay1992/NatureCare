// Android shows a window of its own while the app starts: the closed flower of the opening. It stays until a page of the app stands under it.
import * as SplashScreen from "expo-splash-screen";

void SplashScreen.preventAutoHideAsync().catch(() => {});
export const liftFirstWindow = () => { void SplashScreen.hideAsync().catch(() => {}); };
