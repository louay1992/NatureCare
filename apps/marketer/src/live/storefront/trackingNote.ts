// What «تفضيلات العرض ← متابعة التوصيل» says in the browser, where the lock-screen card and the delivery widget cannot
// run (the phones keep their switches). It names the Android app only to someone who can install it: an Android
// browser. Elsewhere it says only that the card works outside the app on the phone, and that here the status shows on
// the order's card. Free of React Native so it can be tested alone.
import { mentionsAndroidApp } from "../ads/connectFlow.ts";

export function trackingNoteBody(userAgent: string | undefined): string {
  return mentionsAndroidApp(userAgent)
    ? "البطاقة المباشرة على شاشة القفل وويجيت التوصيل متاحتان في تطبيق NatureCare على أندرويد، لأنهما تعملان خارج التطبيق. هنا تتابعين كل طلب من بطاقته:"
    : "البطاقة المباشرة على شاشة القفل وويجيت التوصيل تعملان خارج التطبيق على الهاتف، فلا تظهران في المتصفح. هنا تتابعين كل طلب من بطاقته:";
}
