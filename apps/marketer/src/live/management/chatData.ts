import { rpc } from "../api";
import type { SalesIdentity } from "./scopeData";

export type SalesMessage = { id: string; mine: boolean; body: string; at: string; read: boolean };
export type SalesThread = {
  teamId: string;
  teamName: string;
  peerId: string;
  name: string;
  role: SalesIdentity["role"];
  last: SalesMessage | null;
  unread: number;
};
export type SalesInbox = { threads: SalesThread[]; unread: number };
export type SalesThreadPage = { period: string; teamName: string; rows: SalesMessage[]; next: string | null };

export const loadSalesInbox = (signal?: AbortSignal) =>
  rpc<SalesInbox>("sales_chat_inbox", {}, signal);

// Each page is chronological, including the older page prepended at the top of a thread.
export const loadSalesThread = (teamId: string, peerId: string, before?: string | null, signal?: AbortSignal) =>
  rpc<SalesThreadPage>("sales_chat_thread", { p_team: teamId, p_peer: peerId, p_before: before ?? null }, signal);

// Keep the same request id when retrying an unacknowledged send.
export const sendSalesMessage = (teamId: string, peerId: string, body: string, requestId: string, period?: string) =>
  rpc<SalesMessage>("sales_chat_send", { p_team: teamId, p_peer: peerId, p_body: body, p_request: requestId, p_period: period ?? null });

export const markSalesRead = (teamId: string, peerId: string, through: string) =>
  rpc<number>("sales_chat_read", { p_team: teamId, p_peer: peerId, p_through: through });
