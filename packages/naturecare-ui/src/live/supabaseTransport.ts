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

/** A room's place on a shared channel: supabase-js keeps one channel per topic, so rooms on the same topic share it. */
export type ChannelMember = { readonly topic: string; handlers: LiveHandlers; entry: ChannelEntry; left: boolean };

type ChannelEntry = {
  topic: string;
  channel: ChannelLike | null;
  members: Set<ChannelMember>;
  status: [string, unknown] | null;
  dead: boolean;
  retired: boolean;
  gone: Promise<void>;
  done: () => void;
};

const ENDED = new Set(["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]);

export function createSupabaseTransport(client: RealtimeClientLike, { event = "changed" }: { event?: string } = {}): LiveTransport<ChannelMember> {
  // The open (or opening) channel of each topic, and the last one still being removed: client.channel(topic) returns
  // the channel already open on that topic, so a fresh one is asked for only once the old one is gone, and a channel
  // that has failed is never subscribed a second time.
  const open = new Map<string, ChannelEntry>();
  const leaving = new Map<string, ChannelEntry>();
  // The socket close this transport started, until it finishes: realtime-js skips connect() while the socket is closing,
  // so a channel subscribed meanwhile would sit in the send buffer until its 10 s join timeout. Joins wait for the close.
  let closing: Promise<void> | null = null;
  // A second disconnect() is answered at once while the first close runs, so the wait covers both.
  const closeSocket = () => {
    const closed: Promise<void> = Promise.all([closing, Promise.resolve(client.realtime.disconnect()).catch(() => undefined)])
      .then(() => { if (closing === closed) closing = null; });
    closing = closed;
  };

  const fanOut = (entry: ChannelEntry, call: (member: ChannelMember) => void) => {
    for (const member of [...entry.members]) if (!member.left) call(member);
  };
  const markDead = (entry: ChannelEntry) => {
    entry.dead = true;
    if (open.get(entry.topic) === entry) open.delete(entry.topic);
    leaving.set(entry.topic, entry);
  };
  const report = (entry: ChannelEntry, status: string, error?: unknown) => {
    if (entry.retired || entry.dead) return;
    entry.status = [status, error];
    if (ENDED.has(status)) markDead(entry);
    fanOut(entry, (member) => member.handlers.status(status, error));
  };

  function connect(entry: ChannelEntry, presenceKey: string | undefined) {
    if (entry.retired) return;
    const config: Record<string, unknown> = presenceKey ? { private: true, presence: { key: presenceKey } } : { private: true };
    const channel = client.channel(entry.topic, { config });
    entry.channel = channel;
    channel.on("broadcast", { event }, (message) => {
      const payload = message?.payload;
      if (isSignal(payload) && !entry.dead) fanOut(entry, (member) => member.handlers.signal(payload));
    });
    if (presenceKey) {
      channel.on("presence", { event: "sync" }, () => {
        if (!entry.dead) fanOut(entry, (member) => member.handlers.presence(channel.presenceState()));
      });
    }
    // The private join must carry the user's token; a channel left meanwhile is never subscribed.
    // It also waits for a socket close still in progress, so the join opens a fresh socket instead of timing out.
    Promise.resolve(closing)
      .then(() => client.realtime.setAuth())
      .then(
        () => {
          if (!entry.retired) channel.subscribe((status, error) => report(entry, status, error));
        },
        (error: unknown) => report(entry, "CHANNEL_ERROR", error),
      );
  }

  function retire(entry: ChannelEntry) {
    entry.retired = true;
    if (open.get(entry.topic) === entry) open.delete(entry.topic);
    leaving.set(entry.topic, entry);
    const finish = () => {
      if (leaving.get(entry.topic) === entry) leaving.delete(entry.topic);
      // The socket closes once no channel is left and no room is waiting for one.
      if (open.size === 0 && client.getChannels().length === 0) closeSocket();
      entry.done();
    };
    if (!entry.channel) return finish();
    // removeChannel stops the library's own rejoin timer.
    Promise.resolve(client.removeChannel(entry.channel)).catch(() => undefined).then(finish);
  }

  return {
    join(topic: string, handlers: LiveHandlers, options?: { presence?: { key: string } }) {
      let entry = open.get(topic);
      if (!entry) {
        let done = () => {};
        const gone = new Promise<void>((resolve) => { done = resolve; });
        const created: ChannelEntry = { topic, channel: null, members: new Set(), status: null, dead: false, retired: false, gone, done };
        entry = created;
        open.set(topic, created);
        const key = options?.presence?.key;
        const before = leaving.get(topic);
        if (before) void before.gone.then(() => connect(created, key));
        else connect(created, key);
      }
      const member: ChannelMember = { topic, handlers, entry, left: false };
      entry.members.add(member);
      // A room joining a channel already live hears where it stands, never a second subscribe.
      const known = entry.status;
      if (known) {
        const joined = entry;
        queueMicrotask(() => {
          if (member.left || joined.dead) return;
          handlers.status(known[0], known[1]);
          if (joined.channel && options?.presence) handlers.presence(joined.channel.presenceState());
        });
      }
      return member;
    },
    leave(member: ChannelMember) {
      if (member.left) return;
      member.left = true;
      const entry = member.entry;
      entry.members.delete(member);
      if (entry.members.size === 0 && !entry.retired) retire(entry);
    },
    track(member: ChannelMember, meta: PresenceMeta) {
      if (member.left || !member.entry.channel) return;
      Promise.resolve(member.entry.channel.track({ ...meta })).catch(() => undefined);
    },
    disconnect() {
      closeSocket();
    },
  };
}
