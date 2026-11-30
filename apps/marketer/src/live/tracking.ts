import { requireOptionalNativeModule } from "expo";
import { Linking, Platform } from "react-native";
import { client } from "./api";
import { vault } from "./vault";
import { trackingDestination, type NotificationDestination } from "./storefront/notificationDestination";
import type { OrderTracking } from "./storefront/orderTracking";

type NativeTracking = {
  bind(owner: string, binding: string): void;
  configure(enabled: boolean, showProfit: boolean): void;
  clear(): void;
  sync(binding: string, rows: string, asOf: string): void;
  pinWidget(): Promise<boolean>;
  addListener(name: "onTrackingUpdate", fn: () => void): { remove(): void };
};
const native = Platform.OS === "android" ? requireOptionalNativeModule<NativeTracking>("MarketerTracking") : null;
type DeviceBinding = { id: string; owner?: string; binding?: string };
let generation = 0;
export const trackingSupported = !!native;

export const tracking = {
  async restore() {
    if (!native) return;
    const epoch = generation;
    const owner = (await client.auth.getSession()).data.session?.user.id;
    const d = await vault.get<DeviceBinding>("device");
    if (epoch !== generation) return;
    if (!owner || !d?.binding || d.owner !== owner) { native.clear(); return; }
    if ((await client.auth.getSession()).data.session?.user.id !== owner || epoch !== generation) return;
    native.bind(owner,d.binding);
    // This explicit, authenticated capability keeps older APKs on the system-notification path.
    await client.rpc("marketer_enable_live_updates", { p_installation: d.id, p_binding: d.binding, p_enabled: true });
  },
  configure(enabled: boolean, showProfit: boolean) { native?.configure(enabled,showProfit); },
  clear() { generation++; native?.clear(); },
  async sync(owner: string, rows: OrderTracking[], asOf: string) {
    if (!native) return;
    const epoch = generation;
    const d = await vault.get<DeviceBinding>("device");
    if (d?.owner === owner && d.binding && (await client.auth.getSession()).data.session?.user.id === owner && epoch === generation)
      native.sync(d.binding,JSON.stringify(rows),asOf);
  },
  async pinWidget() {
    if (!native || !await native.pinWidget()) throw Error("أضيفي ويجيت متابعة NatureCare من قائمة الويجيت في الهاتف.");
  },
  listen(open: (target: NotificationDestination) => void, refresh: () => void) {
    if (!native) return () => {};
    let active = true;
    const handle = async (url: string) => {
      const target = trackingDestination(url);
      if (!target) return;
      const d = await vault.get<DeviceBinding>("device");
      const owner = (await client.auth.getSession()).data.session?.user.id;
      if (active && owner && d?.owner === owner && d.binding === target.binding) open(target.destination);
    };
    const link = Linking.addEventListener("url", (event) => void handle(event.url).catch(() => {}));
    const received = native.addListener("onTrackingUpdate", () => { if (active) refresh(); });
    void Linking.getInitialURL().then((url) => { if (url) return handle(url); }).catch(() => {});
    return () => { active = false; link.remove(); received.remove(); };
  },
};
