import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Linking, Platform } from "react-native";
import { exchangeLink, type ExchangeNotice } from "../domain/exchangeNotice";
import { config } from "./config";
import { push } from "./push";

type Destination = ExchangeNotice & { owner: string };

// Capture warm taps during session restoration too. Claim a cold tap once,
// not once per login. Native storage persists the claim across process death.
export function useExchangeNotice(
  owner: string | undefined, ready: boolean,
  open: (target: Destination) => void,
) {
  const [pending, setPending] = useState<Destination>();
  const sequence = useRef<symbol | null>(null);
  const claiming = useRef<string | null>(null);
  const queued = useRef<ExchangeNotice | null>(null);
  const receive = useEffectEvent((notice: ExchangeNotice) => {
    if (!owner) { queued.current = notice; return; }
    if (claiming.current === notice.event) return;
    claiming.current = notice.event;
    const turn = Symbol();
    sequence.current = turn;
    void push.claimExchange(owner, "exchange:" + notice.exchange + ":" + notice.event)
      .then((ok) => {
        if (ok && sequence.current === turn) setPending({ ...notice, owner });
      }).catch(() => { /* Fail closed on storage or session errors. */ })
      .finally(() => { if (sequence.current === turn) claiming.current = null; });
  });
  useEffect(() => {
    if (Platform.OS !== "android") return;
    let live = true, warm = false;
    const listener = Linking.addEventListener("url", ({ url }) => {
      warm = true;
      const notice = exchangeLink(url, config.appOrigin);
      if (notice) receive(notice);
    });
    void Linking.getInitialURL().then((url) => {
      if (!live || warm || !url) return;
      const notice = exchangeLink(url, config.appOrigin);
      if (notice) receive(notice);
    }).catch(() => {});
    return () => { live = false; listener.remove(); };
  }, []);
  useEffect(() => {
    if (owner && queued.current) {
      const notice = queued.current;
      queued.current = null;
      receive(notice);
    }
    return () => { sequence.current = null; claiming.current = null; if (owner) queued.current = null; };
  }, [owner]);
  const deliver = useEffectEvent(open);
  useEffect(() => {
    if (!pending || (!ready && pending.owner === owner)) return;
    let live = true;
    queueMicrotask(() => {
      if (!live) return;
      setPending(undefined);
      if (pending.owner === owner) deliver(pending);
    });
    return () => { live = false; };
  }, [owner, pending, ready]);
}
