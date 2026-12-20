// The live core's transport over a supabase-js client (spec 1.4). The client is injected and typed by its shape only, so
// the kit never depends on supabase-js. Every channel is private (Broadcast from the database, never postgres_changes),
// the user's token is set before subscribe, and the Presence key, when there is one, is a role label.
import type { LiveHandlers, LiveSignal, LiveTransport, PresenceMeta } from "./core";

/** The part of a supabase-js RealtimeChannel the transport uses. */
export type ChannelLike = {
  on(type: string, filter: Record<string, unknown>, callback: (message: { payload?: unknown }) => void): unknown;
  subscribe(callback: (status: string, error?: Error) => void): unknown;
  presenceState(): Record<string, unknown[]>;
  track(meta: Record<string, unknown>): unknown;
};

/** The part of a supabase-js client the transport uses. */
export type RealtimeClientLike = {
  channel(topic: string, options: { config: Record<string, unknown> }): ChannelLike;
  removeChannel(channel: ChannelLike): unknown;
  getChannels(): unknown[];
  realtime: { setAuth(token?: string | null): unknown; disconnect(): unknown };
};

const isSignal = (value: unknown): value is LiveSignal =>
  !!value && typeof value === "object" && typeof (value as { kind?: unknown }).kind === "string";

export function createSupabaseTransport(client: RealtimeClientLike, { event = "changed" }: { event?: string } = {}): LiveTransport<ChannelLike> {
  const left = new WeakSet<ChannelLike>();
  return {
    join(topic: string, handlers: LiveHandlers, options?: { presence?: { key: string } }) {
      const key = options?.presence?.key;
      const config: Record<string, unknown> = key ? { private: true, presence: { key } } : { private: true };
      const channel = client.channel(topic, { config });
      channel.on("broadcast", { event }, (message) => {
        if (isSignal(message?.payload)) handlers.signal(message.payload);
      });
      if (key) channel.on("presence", { event: "sync" }, () => handlers.presence(channel.presenceState()));
      // The private join must carry the user's token; a channel left meanwhile is never subscribed.
      Promise.resolve(client.realtime.setAuth()).then(
        () => {
          if (!left.has(channel)) channel.subscribe((status, error) => handlers.status(status, error));
        },
        (error: unknown) => {
          if (!left.has(channel)) handlers.status("CHANNEL_ERROR", error);
        },
      );
      return channel;
    },
    leave(channel: ChannelLike) {
      left.add(channel);
      // removeChannel stops the library's own rejoin timer; the socket closes once no channel is left.
      Promise.resolve(client.removeChannel(channel))
        .catch(() => undefined)
        .then(() => {
          if (client.getChannels().length === 0) client.realtime.disconnect();
        });
    },
    track(channel: ChannelLike, meta: PresenceMeta) {
      Promise.resolve(channel.track({ ...meta })).catch(() => undefined);
    },
    disconnect() {
      client.realtime.disconnect();
    },
  };
}
