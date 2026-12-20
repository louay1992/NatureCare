// One private Realtime room for a screen (spec 1.4): team chat (`team:<room>`), the seller's Express receipt
// (`seller:<id>`), and later customer chat and groups. The room logic is the shared root core (live-core.js); this hook
// only runs it in React: it follows the app state (background leaves after a 15 s grace), keeps the latest callbacks
// without writing refs during render, and hands back the state, the peers and the room's own calls.
//
// The transport (createSupabaseTransport(client)) and the network source are injected, so the kit depends on neither
// supabase-js nor NetInfo. `topic` null (a closed sheet, a signed-out user) means no room at all.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { liveCore, systemClock } from "./core";
import type { LiveNetwork, LiveSignal, LiveState, LiveTransport, Peer, ReadContext, ReadReason, ReadResult, Room } from "./core";

export type LiveChannelOptions = {
  /** The transport over the app's client; null while there is none (signed out): no room. */
  transport: LiveTransport<any> | null;
  /** Read what changed: `context.after` is the last room sequence applied (null: the full page). */
  catchUp: (reason: ReadReason, context: ReadContext) => Promise<ReadResult | void> | ReadResult | void;
  /** Return false to ignore a signal (a screen that shows one order filters the others). */
  onSignal?: (payload: LiveSignal) => boolean | void;
  onPresence?: (peers: Peer[]) => void;
  onTopic?: (topic: string) => void;
  network?: LiveNetwork | null;
  /** false for a family whose revision is not a room sequence (the seller topic). */
  ordered?: boolean;
  fallbackMs?: number;
  safetyMs?: number;
  /** The poll period against a server that does not know the room yet (legacy). */
  legacyMs?: number;
  /** The Presence key: a role label (marketer, supervisor), never an account id. */
  presence?: { key: string } | null;
};

export type LiveChannel = {
  state: LiveState;
  peers: Peer[];
  /** A keystroke (true) or send, blur (false): two Presence events per burst. */
  typing: (on: boolean) => void;
  /** The host applied a page of this room up to seq. */
  seen: (seq: number) => void;
  /** His own send or read mark returned seq: its echo is not read again. */
  expect: (seq: number) => void;
  /** His own write starts: signal reads wait until the returned release (call it after expect and seen). */
  hold: () => () => void;
  /** Read now (pull to refresh), coalesced with the other catch-ups. */
  refresh: () => void;
  /** That peer's message arrived: her typing dots go at once. */
  peerSpoke: (key: string) => void;
};

const noop = () => {};
const foregrounded = (state: string | null | undefined) => state == null || state === "active";

export function useLiveChannel(
  topic: string | null,
  options: LiveChannelOptions,
): LiveChannel {
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });
  const roomRef = useRef<Room | null>(null);
  const [state, setState] = useState<LiveState>("off");
  const [peers, setPeers] = useState<Peer[]>([]);
  const { transport, ordered = true, fallbackMs, safetyMs, legacyMs } = options;
  const presenceKey = options.presence?.key ?? null;

  useEffect(() => {
    if (!transport) return undefined;
    const room = liveCore.createRoom({
      clock: systemClock,
      transport,
      network: latest.current.network ?? null,
      catchUp: (reason, context) => latest.current.catchUp(reason, context),
      onSignal: (payload) => latest.current.onSignal?.(payload),
      onState: setState,
      onPresence: (list) => {
        setPeers(list);
        latest.current.onPresence?.(list);
      },
      onTopic: (next) => latest.current.onTopic?.(next),
      ordered,
      fallbackMs,
      safetyMs,
      legacyMs,
      presence: presenceKey ? { key: presenceKey } : null,
    });
    roomRef.current = room;
    room.foreground(foregrounded(AppState.currentState));
    const subscription = AppState.addEventListener("change", (next) => room.foreground(foregrounded(next)));
    room.start(topic);
    return () => {
      subscription.remove();
      room.dispose();
      if (roomRef.current === room) roomRef.current = null;
    };
  }, [transport, topic, ordered, fallbackMs, safetyMs, legacyMs, presenceKey]);

  const typing = useCallback((on: boolean) => roomRef.current?.typing(on), []);
  const seen = useCallback((seq: number) => roomRef.current?.seen(seq), []);
  const expect = useCallback((seq: number) => roomRef.current?.expect(seq), []);
  const hold = useCallback(() => roomRef.current?.hold() ?? noop, []);
  const refresh = useCallback(() => roomRef.current?.refresh(), []);
  const peerSpoke = useCallback((key: string) => roomRef.current?.peerSpoke(key), []);
  return { state, peers, typing, seen, expect, hold, refresh, peerSpoke };
}
