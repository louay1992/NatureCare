// No polling. Daily suggestions first require a current local opt-in and server permission.
import Constants from "expo-constants";
import { AppState, Platform } from "react-native";
import { client, server } from "../api";
import { vault, vaultIsEphemeral } from "../vault";
import { createNatureAiClient, type Workspace } from "./client";

export function disabledPlatform() {
  return (
    server.production &&
    (Platform.OS !== "web" ||
      typeof location === "undefined" ||
      location.origin !== "https://web.nature-care.net")
  );
}

export async function resolveWorkspace(
  accountId: string,
  role: Workspace["role"],
  teamId: string | undefined,
  signal: AbortSignal,
) {
  if (disabledPlatform()) throw Error("lab_only");
  const {
    data: { session },
  } = await client.auth.getSession();
  if (!session || session.user.id !== accountId || signal.aborted) throw Error("stale_workspace");
  const { data, error } = await client.functions.invoke("nature-ai", {
    body: {
      action: "workspace",
      scope: {
        role,
        platform: Platform.OS,
        appVersion: Constants.expoConfig?.version,
        ...(teamId ? { teamId } : {}),
      },
    },
    headers: { Authorization: "Bearer " + session.access_token },
    signal,
    timeout: 15000,
  });
  if (
    error ||
    signal.aborted ||
    !data?.ok ||
    (server.production && (data.privateAccess !== true || data.storeId !== accountId)) ||
    data.role !== role ||
    !data.teamId ||
    !data.storeId ||
    (teamId && data.teamId !== teamId)
  )
    throw Error("lab_closed");
  const workspace: Workspace = {
    accountId,
    role,
    view: "personal",
    teamId: data.teamId,
    storeId: data.storeId,
  };
  return workspace;
}

// current() reads the live workspace (team/store UUIDs, not referral codes). Close on any workspace change.
export function openNatureAiLab(current: () => Workspace | null, online: () => boolean) {
  const workspace = current();
  const platform = Platform.OS;
  if (!workspace || disabledPlatform() || !["android", "ios", "web"].includes(platform))
    throw Error("lab_only");
  const accountId = workspace.accountId;
  const assistant = createNatureAiClient({
    workspace,
    current,
    online,
    vault,
    ephemeral: vaultIsEphemeral,
    origin: server.url,
    platform: platform as "web" | "android" | "ios",
    appVersion: Constants.expoConfig?.version ?? "",
    async invoke(body, signal) {
      const {
        data: { session },
      } = await client.auth.getSession();
      if (!session || session.user.id !== accountId || signal.aborted) throw Error("stale_workspace");
      if (server.production && (body.action === "eligibility" || (body.action === "conversation" || body.action === "orderReview"))) {
        const controller = new AbortController();
        const abort = () => controller.abort();
        signal.addEventListener("abort", abort, { once: true });
        const timeout = setTimeout(abort, 15000);
        try {
          const reply = await fetch("https://web.nature-care.net/api/nature-ai-chat", {
            method: "POST",
            signal: controller.signal,
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + session.access_token,
              apikey: server.key,
            },
            body: JSON.stringify(body),
            cache: "no-store",
          });
          const payload = await reply.json();
          if (typeof payload?.ok === "boolean" && (reply.ok || (body.action === "conversation" || body.action === "orderReview")))
            return payload;
        } catch {
          if (signal.aborted) throw Error("stale_workspace");
        } finally {
          clearTimeout(timeout);
          signal.removeEventListener("abort", abort);
        }
        // Unavailable gateway: eligibility can still read local permission. Never retry a paid question.
        if ((body.action === "conversation" || body.action === "orderReview")) return { ok: false, code: "unavailable" };
      }
      const { data, error } = await client.functions.invoke("nature-ai", {
        body,
        signal,
        timeout: 15000,
        headers: { Authorization: "Bearer " + session.access_token },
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
