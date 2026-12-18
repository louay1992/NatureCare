import React, { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { authSubtitle } from "./salesPlatform";

type FormModule = typeof import("./RegisterScreen");
type Props = React.ComponentProps<FormModule["RegisterScreen"]>;
let ready: FormModule | undefined;
let loading: Promise<FormModule> | undefined;

// Start during the card turn. Keep a single in-flight request, with retry on a lost connection.
function load() {
  loading ??= import("./RegisterScreen").then(value => {
    ready = value;
    return value;
  }).finally(() => { loading = undefined; });
  return loading;
}
export function prepareRegistration() {
  if (!ready) void load().catch(() => undefined);
}

export function RegisterScreen(props: Props) {
  const [form, setForm] = useState(ready);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (form || failed) return;
    let live = true;
    void load().then(value => { if (live) setForm(value); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [form, failed]);
  if (form) return <form.RegisterScreen {...props} />;
  return <AuthFrame publicAuth title="إنشاء حساب" subtitle={authSubtitle}
      lead={failed ? "تعذّر تحميل النموذج. تحقّقي من الاتصال ثم أعيدي المحاولة." : "جارٍ فتح النموذج…"}>
    {failed ? <AuthLink publicAuth title="إعادة المحاولة" onPress={() => setFailed(false)} /> : <ActivityIndicator />}
    <AuthLink publicAuth title="العودة لتسجيل الدخول" onPress={props.onBack} />
  </AuthFrame>;
}
