import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import { readable } from "../domain/server-words";
import type { Release } from "../domain/updates";
import { checkApk, installPreparedApk, prepareApk } from "./updates";
import { config } from "./config";

const interval = 15 * 60_000;
const identify = (r: Release) => r.versionCode + ":" + r.sha256;

export function useUpdates(canAutoDownload: boolean, autoDownload: boolean) {
  const supported = Platform.OS === "android" && !config.preview;
  const [release, setRelease] = useState<Release | null>(null);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState<{ key: string; file: string }>();
  const [problem, setProblem] = useState("");
  const [failed, setFailed] = useState<"" | "download" | "install">("");
  // The last search did not reach the list of releases: what he has may not be the newest.
  const [unread, setUnread] = useState(false);
  const checks = useRef<Promise<Release | null> | null>(null);
  const downloadFlight = useRef<Promise<void> | null>(null);
  const installFlight = useRef(false);
  const automaticDownload = useRef<AbortController | null>(null);
  const lastAutomatic = useRef<{ key: string; at: number } | undefined>(
    undefined,
  );

  const check = useCallback(async () => {
    if (!supported) return null;
    if (checks.current) return checks.current;
    const task = checkApk();
    checks.current = task;
    setChecking(true);
    try {
      const result = await task;
      setRelease(result);
      setUnread(false);
      return result;
    } catch (error) {
      setUnread(true);
      throw error;
    } finally {
      checks.current = null;
      setChecking(false);
    }
  }, [supported]);
  useEffect(() => {
    if (!supported) return;
    const checkQuietly = () => {
      if (AppState.currentState === "active") void check().catch(() => {});
    };
    void Promise.resolve().then(check).catch(() => {});
    const timer = setInterval(checkQuietly, interval);
    const subscription = AppState.addEventListener("change", checkQuietly);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [supported, check]);

  const download = useCallback(
    async (target: Release, signal?: AbortSignal) => {
      if (downloadFlight.current) return downloadFlight.current;
      setProgress(0);
      setProblem("");
      setDownloading(true);
      const task = prepareApk(target, setProgress, signal)
        .then((file) => setReady({ key: identify(target), file }))
        .catch((error: Error) => {
          if (signal?.aborted) return;
          setFailed("download");
          setProblem(readable(error.message ?? "") || "تعذّر تنزيل التحديث");
        })
        .finally(() => {
          downloadFlight.current = null;
          setDownloading(false);
        });
      downloadFlight.current = task;
      return task;
    },
    [],
  );
  const isReady = Boolean(release && ready?.key === identify(release));
  useEffect(() => {
    if (!canAutoDownload || !supported || !autoDownload || !release || isReady)
      return;
    let active = true;
    const attempt = (state: Awaited<ReturnType<typeof NetInfo.fetch>>) => {
      if (!active) return;
      const wifi =
        state.type === "wifi" &&
        state.isConnected &&
        state.isInternetReachable !== false &&
        !state.details?.isConnectionExpensive;
      if (!wifi) {
        automaticDownload.current?.abort();
        return;
      }
      if (AppState.currentState !== "active") return;
      const key = identify(release);
      const last = lastAutomatic.current;
      if (
        downloadFlight.current ||
        (last?.key === key && Date.now() - last.at < interval)
      )
        return;
      lastAutomatic.current = { key, at: Date.now() };
      const controller = new AbortController();
      automaticDownload.current = controller;
      void download(release, controller.signal).finally(() => {
        if (automaticDownload.current === controller)
          automaticDownload.current = null;
        if (controller.signal.aborted && lastAutomatic.current?.key === key)
          lastAutomatic.current = undefined;
      });
    };
    const unlisten = NetInfo.addEventListener(attempt);
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active")
        void NetInfo.fetch()
          .then(attempt)
          .catch(() => {});
    });
    return () => {
      active = false;
      unlisten();
      app.remove();
    };
  }, [canAutoDownload, supported, autoDownload, release, isReady, download]);
  useEffect(() => {
    if (!canAutoDownload || !autoDownload) automaticDownload.current?.abort();
  }, [canAutoDownload, autoDownload]);

  const install = async () => {
    if (
      !release ||
      !ready ||
      ready.key !== identify(release) ||
      installFlight.current
    )
      return;
    installFlight.current = true;
    setInstalling(true);
    setProblem("");
    try {
      await installPreparedApk(ready.file, release);
    } catch (error) {
      setFailed("install");
      setProblem(readable((error as Error).message ?? "") || "تعذّر فتح مثبّت التحديث");
      setReady(undefined);
    } finally {
      installFlight.current = false;
      setInstalling(false);
    }
  };
  return {
    supported,
    release,
    checking,
    downloading,
    installing,
    progress,
    isReady,
    problem,
    failed,
    unread,
    check,
    download,
    install,
  };
}
