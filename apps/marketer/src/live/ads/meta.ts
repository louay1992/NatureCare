// The marketer app's calls to the ads-meta-connect Edge Function. Connecting never opens a browser, a custom tab or a
// web view: Meta's consent opens inside the official Facebook app (metaApp.ts), the app hands the user token to the server
// for discovery and, with separate approval, a single access check. Only the server verifies it with Meta and keeps the public list of Pages and Instagram accounts it found.
import { client } from "../api";

export type MetaAsset = {
  key: string; platform: "facebook" | "instagram"; name: string; pictureUrl?: string;
  /** On an Instagram account: the key of the Facebook Page it is linked to, when that Page is in the same consent. */
  pageKey?: string;
};
export type MetaAttemptStatus = "pending" | "ready" | "cancelled" | "expired" | "failed";
export type MetaStatus = { status: MetaAttemptStatus; assets: MetaAsset[]; error?: string };
export type MetaPageStatus = "verified" | "pending" | "awaiting_meta" | "verification";
export type MetaLink = { pageId: string; status: MetaPageStatus };
export type MetaAvailability = { automaticAccess?: boolean; available: boolean; app: boolean };
export type MetaAppStart = { automaticAccess?: boolean; attemptId: string; appId: string; clientToken: string; permissions: string[] };

const endpoint = "ads-meta-connect";
export const metaUnavailable = "تعذّر الربط مع Meta. جرّبي مرة ثانية أو أضيفي الصفحة بالرابط.";

/** A refused call, with the function's Arabic message and the rest of its answer (what it still did). */
export class MetaRefusal extends Error {
  answer: Record<string, unknown>;
  constructor(message: string, answer: Record<string, unknown>) {
    super(message);
    this.answer = answer;
  }
}

async function request<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  const { data, error } = await client.functions.invoke<T>(endpoint, { body, signal, timeout: body.action === "request_page_access" ? 45_000 : 20_000 });
  if (error || !data) {
    // The function answers with an Arabic message the marketer can act on (for example a draft that is gone).
    const context = (error as { context?: Response } | null)?.context;
    const answer: unknown = context && typeof context.json === "function" ? await context.clone().json().catch(() => null) : null;
    const value = answer && typeof answer === "object" && !Array.isArray(answer) ? answer as Record<string, unknown> : {};
    throw new MetaRefusal(typeof value.error === "string" && value.error ? value.error : metaUnavailable, value);
  }
  return data;
}

export async function metaAvailability(): Promise<MetaAvailability> {
  try {
    const reply = await request<{ automaticAccess?: boolean; available?: boolean; app?: boolean }>({ action: "availability" });
    return { automaticAccess: reply.automaticAccess === true, available: reply.available === true, app: reply.available === true && reply.app === true };
  } catch {
    return { available: false, app: false };
  }
}

/** Opens an attempt bound to her and, from the campaign wizard, to her own draft. */
export async function startAppConnect(draftId: string | null): Promise<MetaAppStart> {
  const reply = await request<Partial<MetaAppStart>>({ action: "start", surface: "meta_app", ...(draftId ? { draftId } : {}) });
  if (typeof reply.attemptId !== "string" || typeof reply.appId !== "string" || typeof reply.clientToken !== "string"
    || !Array.isArray(reply.permissions)) throw new Error(metaUnavailable);
  return reply as MetaAppStart;
}

/** Hands the Facebook app's answer to the server. A repeated delivery returns the stored result, never a second check. */
export function finishAppConnect(attemptId: string, answer: { result: "token"; accessToken: string } | { result: "cancelled" }): Promise<MetaStatus> {
  return request<MetaStatus>({ action: "app_finish", attemptId, ...answer });
}

export async function metaStatus(attemptId: string): Promise<MetaStatus> {
  return request<MetaStatus>({ action: "status", attemptId });
}

/** Saves a Page alone, or a Page with the Instagram account linked to it, from one confirmation. */
export async function linkMetaAssets(attemptId: string, keys: string[], activating = false): Promise<{ pages: (MetaLink & { key: string })[]; problem?: string }> {
  const saved = (pages: unknown): pages is (MetaLink & { key: string })[] => Array.isArray(pages) && pages.every((page) =>
    page && typeof page === "object" && keys.includes(page.key) && typeof page.pageId === "string" && typeof page.status === "string");
  let reply: { pages?: unknown };
  try {
    reply = await request<{ pages?: unknown }>({ action: "connect", attemptId, keys, ...(activating ? { deferVerification: true } : {}) });
  } catch (problem) {
    // The Page was saved and its Instagram account was not: the Page stays, with the reason for the account.
    const pages = problem instanceof MetaRefusal ? problem.answer.pages : undefined;
    if (saved(pages) && pages.length > 0 && pages.length < keys.length) return { pages, problem: (problem as Error).message };
    throw problem;
  }
  if (!saved(reply.pages) || reply.pages.length !== keys.length) throw new Error(metaUnavailable);
  return { pages: reply.pages };
}

export function recheckMetaPage(pageId: string): Promise<MetaLink & { companyVerified?: boolean }> {
  return request({ action: "recheck", pageId });
}

export async function cancelMetaAttempt(attemptId: string): Promise<void> {
  await request({ action: "cancel", attemptId }).catch(() => undefined);
}

export async function activatePage(pageId: string, accessToken: string) {
  const reply = await request<{ pageId: string; state: string }>({
    action: "request_page_access", pageId, accessToken, consent: "agency_advertise_v1",
  });
  return reply.pageId === pageId ? reply.state : "unknown";
}

export function refreshPageAccess(pageId: string) {
  return request({ action: "refresh_page_access", pageId });
}
