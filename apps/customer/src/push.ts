// Notifications on the phones: not yet (native push for customers is a later step of phase 4). The store's web build has
// push.web.ts; here nothing is offered, so the consent card and the «طلباتي» row stay hidden.
import { PushError, PUSH_WORDS, type PushApi } from "./pushSupport";

export const push: PushApi = {
  support: () => "unsupported",
  status: async () => ({ support: "unsupported", available: false, permission: "unavailable", subscribed: false, platform: "android", standalone: true }),
  enable: () => Promise.reject(new PushError("unsupported", PUSH_WORDS.unsupported)),
  disable: async () => undefined,
  chat: async () => undefined,
  forget: async () => undefined,
  later: () => false,
  putOff: () => undefined,
  listen: () => () => undefined,
};
