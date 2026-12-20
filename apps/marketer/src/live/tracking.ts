import { appVariant } from "./variant";
import { requireOptionalNativeModule } from "expo";
import { Linking, Platform } from "react-native";
import { client } from "./api";
import { vault } from "./vault";
import { trackingDestination, type NotificationDestination } from "./storefront/notificationDestination";
import type { AppearanceOptions } from "../design/appearance";
import { schemes } from "../design/palettes";
import type { OrderTracking } from "./storefront/orderTracking";

type NativeTracking = {
  bind(owner: string, binding: string): void;
  configure(enabled: boolean, showProfit: boolean, notes: boolean, palette: string, reduced: boolean): void;
  clear(): void;
  sync(binding: string, rows: string, asOf: string): void;
  pinWidget(): Promise<boolean>;
  addListener(name: "onTrackingUpdate", fn: (event?: { kind?: string }) => void): { remove(): void };
  /** Present in builds whose push receiver understands the silent `access_revoked` signal (MarketerPushService). */
  accessSignal?(): boolean;
};
const native = Platform.OS === "android" ? requireOptionalNativeModule<NativeTracking>("MarketerTracking") : null;
type DeviceBinding = { id: string; owner?: string; binding?: string };
let generation = 0;
let notePreference = false;
let configuration: [boolean,boolean,boolean,string,boolean] | undefined;
let noteWrites = Promise.resolve();
// The link that launched the app (a notification tapped from a cold start) is opened once per run: the listener is set
// up again when the shell's handlers change (a wallet lock turned on), and must not reopen the same destination.
let launchRead = false;
async function configureNotes() {
  const epoch = generation; const d = await vault.get<DeviceBinding>("device");
  if (epoch !== generation || !d?.binding || !d.owner || (await client.auth.getSession()).data.session?.user.id !== d.owner) return;
  await client.rpc("marketer_enable_tracking_notes", {p_installation:d.id,p_binding:d.binding,p_enabled:notePreference});
}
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
    if (configuration) native.configure(...configuration);
    // This explicit, authenticated capability keeps older APKs on the system-notification path.
    await client.rpc("marketer_enable_live_updates", { p_installation: d.id, p_binding: d.binding, p_enabled: true });
    // This build shows no notification for the silent `access_revoked` signal, so the server may send it here
    // (20261220093000_marketer_access_revoked_push.sql). Older builds are never sent it: they would show an empty one.
    if (appVariant === "marketer" && native.accessSignal?.() === true)
      await client.rpc("marketer_enable_access_signal", { p_installation: d.id, p_binding: d.binding }).then(() => {}, () => {});
    await configureNotes();
  },
  configure(enabled: boolean, showProfit: boolean, notes: boolean, appearance: AppearanceOptions, reduced: boolean) {
    const p = schemes[appearance.theme].palette;
    configuration = [enabled,showProfit,notes,JSON.stringify({from:p.heroFrom,to:p.heroTo,ink:p.onHero,muted:p.heroMuted,accent:p.heroAccent}),reduced];
    native?.configure(...configuration);
    notePreference = enabled && notes;
    if (native) noteWrites = noteWrites.catch(() => {}).then(configureNotes).catch(() => {});
  },
  clear(options?: { preservePreferences?: boolean }) {
    generation++;
    if (!options?.preservePreferences) { notePreference = false; configuration = undefined; }
    native?.clear();
  },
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
  /** `revoked`: the receiver got a silent `access_revoked` signal for this binding (it checked the binding first). */
  listen(open: (target: NotificationDestination) => void, refresh: () => void, revoked?: () => void) {
    if (!native) return () => {};
    let active = true;
    const handle = async (url: string) => {
      const target = trackingDestination(url, appVariant);
      if (!target) return;
      const d = await vault.get<DeviceBinding>("device");
      const owner = (await client.auth.getSession()).data.session?.user.id;
      if (active && owner && d?.owner === owner && d.binding === target.binding) open(target.destination);
    };
    const link = Linking.addEventListener("url", (event) => void handle(event.url).catch(() => {}));
    const received = native.addListener("onTrackingUpdate", (event) => {
      if (!active) return;
      if (event?.kind === "access_revoked") revoked?.();
      else refresh();
    });
    if (!launchRead) {
      launchRead = true;
      void Linking.getInitialURL().then((url) => { if (url) return handle(url); }).catch(() => {});
    }
    return () => { active = false; link.remove(); received.remove(); };
  },
};
