// Load this adapter only when an authorized tester opens the lab. No Plus or checkout entry in phase one.
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";
import { client, server } from "../api";
import { vault, vaultIsEphemeral } from "../vault";
import { createNatureAiClient, type Workspace } from "./client";

// current() reads the live workspace (team/store UUIDs, not referral codes). Close on any workspace change.
export function openNatureAiLab(current: () => Workspace | null, online: () => boolean) {
  const workspace = current();
  const platform = Platform.OS;
  if (!workspace || server.production || !["android", "ios", "web"].includes(platform)) throw Error("lab_only");
  const accountId = workspace.accountId;
  const assistant = createNatureAiClient({
    workspace, current, online, vault, ephemeral: vaultIsEphemeral,
    origin: server.url, platform: platform as "web" | "android" | "ios",
    appVersion: Constants.expoConfig?.version ?? "",
    async invoke(body, signal) {
      const { data: { session } } = await client.auth.getSession();
      if (!session || session.user.id !== accountId || signal.aborted) throw Error("stale_workspace");
      const { data, error } = await client.functions.invoke("nature-ai", {
        body, signal, timeout: 15000, headers: { Authorization: "Bearer " + session.access_token },
      });
      if (error) {
        // Only a definitive server not_found can permit an explicit same-id retry.
        const response = error.context;
        if (response?.status === 404 && typeof response.json === "function") {
          const problem = await response.json().catch(() => null);
          if (problem?.ok === false && problem.code === "not_found") return { ok: false, code: "not_found" };
        }
        return { ok: false, code: "unavailable" };
      }
      if (!data || typeof data.ok !== "boolean") throw Error("invalid_reply");
      return data;
    },
  });
  assistant.setActive(AppState.currentState === "active");
  const state = AppState.addEventListener("change", (value) => assistant.setActive(value === "active"));
  const { data: auth } = client.auth.onAuthStateChange((_event, session) => {
    if (session?.user.id !== accountId) assistant.close();
  });
  return {
    ...assistant,
    close() {
      assistant.close();
      state.remove();
      auth.subscription.unsubscribe();
    },
  };
}
