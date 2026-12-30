// What stands on the whole screen while the app is shut (the approved design, 29 December 2026): it opens, it stopped, the phone has been
// without a connection too long. The green leaf says it with its colour, the flower with what stands in its heart, and there is one useful act.
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DayFlower, L, LeafButton, LeafScreen, Note, PageFrameProvider, PaleFlower, Waiting, WordMark, useDew, useLetters, type Frame } from "@naturecare/ui";
import { cardTime } from "../domain/model";
import { stopOf, type StopCard, type StopGate } from "../domain/entry";
import type { Subscription } from "../domain/types";

/** The room of a page that stands outside the house of the bar: only the phone's own edges. */
export function EdgeFrame({ back, backLabel, children }: { back?: () => void; backLabel?: string; children: React.ReactNode }) {
  const { top, bottom } = useSafeAreaInsets();
  const frame = React.useMemo<Frame>(() => ({ top, bottom, root: false, bar: false, back, backLabel }), [top, bottom, back, backLabel]);
  return <PageFrameProvider value={frame}>{children}</PageFrameProvider>;
}

/** The name over a screen of the leaf, and its large words. */
export function Moment({ picture, title, text, children, foot, tone, testID, titleTestID }: {
  picture: React.ReactNode; title: string; text?: string; children?: React.ReactNode; foot?: React.ReactNode; tone?: React.ComponentProps<typeof LeafScreen>["tone"]; testID?: string; titleTestID?: string;
}) {
  return (
    <LeafScreen testID={testID} tone={tone} top={<WordMark size={25} style={{ marginTop: 6 }} />} foot={foot}>
      {picture}
      <Words title={title} text={text} testID={titleTestID} />
      {children}
    </LeafScreen>
  );
}
function Words({ title, text, testID }: { title: string; text?: string; testID?: string }) {
  const dew = useDew(), letters = useLetters();
  return (
    <View style={{ alignItems: "center", gap: 4, marginTop: 18, maxWidth: 380 }}>
      <L accessibilityRole="header" center size={Math.min(33, 38 / letters)} weight={800} color="#FFFFFF">{title}</L>
      {!!text && <L testID={testID} accessibilityLiveRegion="polite" center size={17} color={dew.soft}>{text}</L>}
    </View>
  );
}

/** His day is on its way: the leaves of the flower open one after the other while it comes. Never a fixed wait: it stands only while there is nothing to show. */
export function Boot() {
  const [n, setN] = useState(0), dew = useDew();
  useEffect(() => {
    const timer = setInterval(() => setN((was) => (was >= 20 ? was : was + 1)), 220);
    return () => clearInterval(timer);
  }, []);
  const slow = n >= 20;
  return (
    <EdgeFrame>
      <Moment testID="captain-boot" titleTestID="session-checking" picture={<DayFlower lit={Math.min(24, 2 + Math.floor(n * 1.2))} size={206} />} title="نحضّر جولتك"
        text={slow ? "الشبكة بطيئة، وما زلنا نحاول." : "نجلب طلباتك وآخر تعديلاتها."}>
        <View style={{ height: 34, justifyContent: "flex-end" }}>{slow && <Waiting color={dew.soft} />}</View>
      </Moment>
    </EdgeFrame>
  );
}

/** Why nothing can be done now, and the one thing that helps. */
export function StopScreen({ card, busy, checked, onAct, onLeave }: { card: StopCard; busy: boolean; /** The last look that changed nothing. */ checked?: number; onAct: () => void; onLeave?: () => void }) {
  return (
    <EdgeFrame>
      <Moment testID={"stop-" + card.key} tone={card.tone} picture={<PaleFlower icon={card.icon} size={168} onLeaf />} title={card.title} text={card.text}
        foot={<>
          <LeafButton testID="stop-act" kind="ivory" label={busy ? "نتحقّق" : card.act} busy={busy} onPress={onAct} />
          {!!onLeave && <LeafButton testID="stop-leave" kind="text" ink="#FFFFFF" label="الخروج من هذا الحساب" disabled={busy} onPress={onLeave} />}
        </>}>
        {!!card.when && <L center size={17} weight={600} color="#FFFFFF" style={{ marginTop: 6 }}>{card.when}</L>}
        {!!checked && !busy && <Note testID="stop-same" icon="info" title="ما زال الوضع كما هو" style={{ alignSelf: "stretch", marginTop: 18 }}>{"فحصنا " + cardTime(new Date(checked).toISOString()) + "."}</Note>}
      </Moment>
    </EdgeFrame>
  );
}

/** The door of the app while it is shut. A look at the server keeps the card where it is; only what the look finds changes it. */
export function Doorway({ stopped, gate, kept, refresh, onEnter, onLeave }: {
  stopped: Subscription | null; gate: StopGate | null; kept: boolean; refresh: () => Promise<unknown>;
  /** To the sign-in, once his session has ended. */ onEnter: () => void; onLeave: () => void;
}) {
  const shown = stopped || (gate && gate !== "checking") ? stopOf({ stopped, gate, kept }) : null;
  const [last, setLast] = useState<StopCard | null>(shown), [busy, setBusy] = useState(false), [checked, setChecked] = useState<{ key: string; at: number }>();
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  if (shown && (shown.key !== last?.key || shown.title !== last?.title || shown.when !== last?.when)) setLast(shown);
  const card = shown ?? (busy ? last : null);
  if (!card) return <Boot />;
  const look = async () => {
    setBusy(true);
    await refresh();
    if (!alive.current) return;
    setBusy(false);
    setChecked({ key: card.key, at: Date.now() });
  };
  return <StopScreen card={card} busy={busy} checked={checked?.key === card.key ? checked.at : undefined} onAct={() => (card.enter ? onEnter() : void look())} onLeave={card.enter ? undefined : onLeave} />;
}
