import { Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import * as Crypto from "expo-crypto";
import { orderLink } from "../domain/orderNotice";
import { saysAgain } from "../domain/ring";
import { config } from "./config";
import { vault } from "./vault";
import { client } from "./api";
import { native } from "./native";
import { ring } from "./ring";
interface Device {
  id: string;
  secret: string;
  token?: string;
  binding?: string;
  owner?: string;
  pendingUnbind?: boolean;
}
async function device() {
  let d = await vault.get<Device>("device");
  if (!d) {
    const old = await native?.pushState();
    d = {
      id: old?.id || Crypto.randomUUID(),
      secret: old?.secret || Array.from(await Crypto.getRandomBytesAsync(32), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(""),
      ...(old?.id ? { token: old.token, binding: old.binding, owner: old.owner, pendingUnbind: old.pendingUnbind } : {}),
    };
    await vault.set("device", d);
  }
  return d;
}
async function action(kind: "bind" | "sync" | "unbind" | "test", d: Device) {
  const session = (await client.auth.getSession()).data.session;
  const response = await fetch(
    config.supabaseUrl + "/functions/v1/native-device",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: config.supabaseAnonKey,
        Authorization:
          "Bearer " + (session?.access_token || config.supabaseAnonKey),
      },
      body: JSON.stringify({
        action: kind,
        installation_id: d.id,
        secret: d.secret,
        app_scope: "captain",
        fcm_token: d.token || "",
      }),
    },
  );
  const result = await response.json();
  if (!response.ok || !result.ok)
    throw Error(result.error || "تعذّر ربط إشعارات الجهاز");
  return result;
}
function payload(raw: any) {
  const v = raw?.data?.data || raw?.data || raw;
  return v?.app_scope ? v : raw?.remoteMessage?.data || v;
}
export async function acceptedPush(raw: unknown) {
  if (await vault.get("logged-out")) return null;
  const p = payload(raw),
    d = await vault.get<Device>("device");
  const owner = (await client.auth.getSession()).data.session?.user.id;
  return d?.owner === owner &&
    d?.binding &&
    p?.app_scope === "captain" &&
    p.binding_id === d.binding
    ? p
    : null;
}
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      // Android's authenticated native receiver presents even when JS is stopped.
      const ok = Platform.OS !== "android" && !!(await acceptedPush(n.request.content.data));
      return {
        shouldShowBanner: ok,
        shouldShowList: ok,
        shouldPlaySound: ok,
        shouldSetBadge: false,
      };
    },
  });
}
let enabling: Promise<boolean> | undefined, said = 0, heard = false;
export const push = {
  /** He came back to the open app. */
  async again() {
    if (ring.supported && saysAgain(said, Date.now(), heard)) await push.enable(false);
  },
  async enable(prompt = true) {
    if (enabling) return enabling;
    enabling = push.bind(prompt).finally(() => { enabling = undefined; });
    return enabling;
  },
  async bind(prompt: boolean) {
    if (await vault.get("logged-out")) throw Error("سجل الدخول أولًا");
    if (Platform.OS !== "android")
      throw Error("إشعارات الجهاز تحتاج نسخة Android");
    if (config.preview)
      throw Error("إشعارات FCM تختبر على حزمة الكابتن الأصلية");
    if (!config.firebaseConfigured)
      throw Error("يلزم تضمين إعداد Firebase في بناء Android");
    if (!native) throw Error("خدمة إشعارات Android غير مضمنة في التطبيق");
    const ticket = await native.pushState();
    await Notifications.setNotificationChannelAsync("delivery_updates", {
      name: "طلبات التوصيل",
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 150, 250],
      lightColor: "#2563eb",
    });
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && prompt)
      permission = await Notifications.requestPermissionsAsync();
    if (!permission.granted) throw Error("فعّل الإشعارات من إعدادات الجهاز");
    let d = await device();
    if (!await native.flushPush()) throw Error("تعذّر مزامنة إشعارات الجهاز؛ أعد المحاولة عند الاتصال");
    if (d.pendingUnbind) {
      await action("unbind", d);
      d = { ...d, pendingUnbind: false };
      await vault.set("device", d);
    }
    const owner = (await client.auth.getSession()).data.session?.user.id;
    if (!owner) throw Error("سجل الدخول أولًا");
    const token = await Notifications.getDevicePushTokenAsync();
    d = { ...d, token: String(token.data) };
    const result = await action("bind", d);
    if (!result.saved || result.account_id !== owner || !result.binding_id)
      throw Error("لم يحفظ ربط الجهاز للحساب الحالي");
    // Recheck identity after the network operation, before accepting a binding.
    if (
      (await vault.get("logged-out")) ||
      (await client.auth.getSession()).data.session?.user.id !== owner
    )
      throw Error("تغير الحساب أثناء ربط الجهاز");
    await native.savePushBinding(d.id, d.secret, d.token || "", owner, result.binding_id, ticket.generation);
    await vault.set("device", {
      ...d,
      owner,
      binding: result.binding_id,
      pendingUnbind: false,
    });
    // From here on a fast order rings on this phone instead of arriving as an ordinary notice. A server that does not know the ring yet
    // refuses, and nothing changes; it is asked again later (again).
    if (ring.supported) heard = await client.rpc("captain_enable_ring", { p_installation: d.id, p_binding: result.binding_id }).then(({ data }) => data === true, () => false);
    said = Date.now();
    return true;
  },
  async unbind() {
    await native?.clearPushBinding();
    const d = await vault.get<Device>("device");
    if (!d) return;
    const pending = {
      ...d,
      owner: undefined,
      binding: undefined,
      pendingUnbind: true,
    };
    await vault.set("device", pending);
    if (Platform.OS !== "web")
      await Notifications.dismissAllNotificationsAsync();
    try {
      await action("unbind", pending);
      await vault.set("device", { ...pending, pendingUnbind: false });
    } catch {
      /* Retry before binding another account. */
    }
  },
  async claimExchange(owner: string, tag: string) {
    const d = await vault.get<Device>("device");
    if (!d?.binding || d.pendingUnbind || d.owner !== owner || await vault.get("logged-out")) return false;
    if ((await client.auth.getSession()).data.session?.user.id !== owner) return false;
    return !!(await native?.claimExchangeNotice?.(tag, owner, d.binding));
  },
  async diagnostics() {
    const d = await vault.get<Device>("device");
    const permission =
      Platform.OS === "web" ? null : await Notifications.getPermissionsAsync();
    return {
      permission: permission?.status || "غير متاح في المعاينة",
      canAsk: permission?.canAskAgain,
      bound: !!d?.binding,
      configured: config.firebaseConfigured,
      preview: config.preview,
      lastReceivedAt: (await native?.pushState())?.lastReceivedAt || 0,
    };
  },
  async test() {
    const d = await device();
    if (!d.binding) throw Error("فعّل الإشعارات أولًا");
    await action("test", d);
  },
  listen(onOrder: (id: string) => void, onRefresh: () => void) {
    if (Platform.OS === "web") return () => {};
    // The native Firebase service synchronizes rotated tokens through WorkManager,
    // including while the JS runtime is stopped.
    const received = Notifications.addNotificationReceivedListener((n) => {
      void acceptedPush(n.request.content.data).then((p) => {
        if (p) onRefresh();
      });
    });
    let live = true;
    const open = async (data: unknown) => {
      const p = await acceptedPush(data);
      if (!p || !live) return;
      const id = orderLink(p.url, config.appOrigin, config.quickPreview);
      if (id) onOrder(id);
      else onRefresh();
    };
    const tapped = Notifications.addNotificationResponseReceivedListener(
      (r) => void open(r.notification.request.content.data),
    );
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r) void open(r.notification.request.content.data);
    });
    return () => {
      live = false;
      received.remove();
      tapped.remove();
    };
  },
};
