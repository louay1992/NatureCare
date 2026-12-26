import AsyncStorage from "@react-native-async-storage/async-storage";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import * as FS from "expo-file-system/legacy";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  film,
  displayed,
  type Film,
  type App,
  type Seen,
  type Metric,
} from "./policy";

export type IntroClient = Pick<SupabaseClient, "rpc" | "storage">;
const key = (app: App) => "naturecare.intro.v1." + app;
const folder = (app: App) => FS.documentDirectory + "nc-intro-" + app + "/";
const location = (app: App, f: Film) => folder(app) + f.digest + ".mp4";
async function read<T>(k: string, fallback: T): Promise<T> {
  try {
    return JSON.parse((await AsyncStorage.getItem(k)) ?? "null") ?? fallback;
  } catch {
    return fallback;
  }
}
export const historyFor = (app: App) => read<Seen>(key(app) + ".seen", {});
export const markSeen = async (app: App, f: Film) => {
  if (!f.trial)
    await AsyncStorage.setItem(
      key(app) + ".seen",
      JSON.stringify(displayed(f, await historyFor(app))),
    );
};
export async function metric(
  client: IntroClient,
  app: App,
  f: Film,
  kind: Metric,
) {
  try {
    if (f.trial) return;
    const k = key(app) + ".device";
    let device = await AsyncStorage.getItem(k);
    if (!device) {
      device = randomUUID();
      await AsyncStorage.setItem(k, device);
    }
    await client.rpc("intro_count", {
      p_app: app,
      p_digest: f.digest,
      p_device: device,
      p_kind: kind,
    });
  } catch {
    /* Telemetry must not delay the app. */
  }
}
export async function manifest(client: IntroClient, app: App) {
  const k = key(app) + ".manifest";
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 1700);
  try {
    const { data, error } = await client
      .rpc("intro_manifest", { p_app: app })
      .abortSignal(abort.signal);
    if (error) throw error;
    const item = film(data);
    if (!item) {
      await AsyncStorage.removeItem(k);
      await FS.deleteAsync(folder(app), { idempotent: true }).catch(() => {});
    } else if (!item.trial) await AsyncStorage.setItem(k, JSON.stringify(item));
    return { item, offline: false };
  } catch {
    const cached = film(await read(k, null));
    return { item: cached && !cached.trial ? cached : null, offline: true };
  } finally {
    clearTimeout(timeout);
  }
}
async function valid(uri: string, f: Film) {
  try {
    const file = new File(uri);
    return (
      file.exists &&
      file.size === f.bytes &&
      (await file.digest("SHA-256")).toLowerCase() === f.digest
    );
  } catch {
    return false;
  }
}
export async function local(app: App, f: Film) {
  const uri = location(app, f);
  return (await valid(uri, f)) ? uri : null;
}

const jobs = new Map<string, Promise<string>>();
export function prepare(
  client: IntroClient,
  app: App,
  item: Film,
  progress: (value: number) => void,
) {
  const uri = location(app, item);
  const running = jobs.get(uri);
  if (running) return running;
  const promise = save(client, app, item, progress)
    .then(
      (url) => {
        void metric(client, app, item, "download");
        return url;
      },
      (error) => {
        void metric(client, app, item, "download_failed");
        throw error;
      },
    )
    .finally(() => jobs.delete(uri));
  jobs.set(uri, promise);
  return promise;
}
async function save(
  client: IntroClient,
  app: App,
  item: Film,
  progress: (value: number) => void,
) {
  if (!FS.documentDirectory) throw Error("Storage unavailable");
  const uri = location(app, item),
    part = uri + ".part";
  if (!(await FS.getInfoAsync(folder(app))).exists)
    await FS.makeDirectoryAsync(folder(app), { intermediates: true });
  const { data, error } = await client.storage
    .from("app-intros")
    .createSignedUrl(item.digest + ".mp4", 900);
  if (error || !data?.signedUrl) throw Error("Unavailable");
  const url = data.signedUrl;
  if (
    !url.startsWith("https://") &&
    !/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2):/.test(url)
  )
    throw Error("Invalid origin");
  for (let attempt = 0; attempt < 2; attempt++) {
    const before = await FS.getInfoAsync(part);
    const offset =
      before.exists && before.size > 0 && before.size < item.bytes
        ? before.size
        : 0;
    if (!offset && before.exists)
      await FS.deleteAsync(part, { idempotent: true });
    const task = FS.createDownloadResumable(
      url,
      part,
      {},
      (p) => {
        if (p.totalBytesWritten > item.bytes) {
          void task.cancelAsync().catch(() => {});
          return;
        }
        progress(p.totalBytesWritten / item.bytes);
      },
      offset ? String(offset) : undefined,
    );
    const timeout = setTimeout(() => {
      void task.cancelAsync().catch(() => {});
    }, 120000);
    let ok = false;
    try {
      const reply = await (offset ? task.resumeAsync() : task.downloadAsync());
      ok = reply?.status === (offset ? 206 : 200) && (await valid(part, item));
    } catch (error) {
      if (!attempt && !offset) throw error;
    } finally {
      clearTimeout(timeout);
    }
    if (ok) {
      if (item.until <= Date.now()) throw Error("Expired");
      if ((await FS.getInfoAsync(uri)).exists)
        await FS.deleteAsync(uri, { idempotent: true });
      await FS.moveAsync({ from: part, to: uri });
      if (!item.trial) {
        const names = await FS.readDirectoryAsync(folder(app)).catch(() => []);
        for (const name of names)
          if (
            /^[a-f0-9]{64}\.mp4(\.part)?$/.test(name) &&
            folder(app) + name !== uri
          )
            await FS.deleteAsync(folder(app) + name, {
              idempotent: true,
            }).catch(() => {});
      }
      return uri;
    }
    await FS.deleteAsync(part, { idempotent: true });
    if (!offset) break;
  }
  throw Error("Video verification failed");
}
