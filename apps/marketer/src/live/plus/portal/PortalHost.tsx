// The Plus portal in the app (owner's brief 1.2): its memory on this phone, when it shows, and what it announces. The
// shell places it over the four main tabs and draws the flight into Plus; this host decides the rest, so a touch, the
// keyboard or a new event re-render only this small part, never the shell and its tabs.
//
// Visibility (the engine's portalVisibility): shown on «الرئيسية», «المنتجات», «طلباتي» and «حسابي»; hidden on every
// other screen (order entry, the cart, checkout, a product, Plus itself), under the notifications centre, a sheet, a
// toast at the bottom, and while the keyboard is open; quiet (still, no scene) for 2.5 s after any touch on the content,
// so scrolling and typing are never accompanied.
import type { AnchorController } from "./anchors";
import { dockLayout, homeMessageFits } from "./jasmineDock";
import React, { useSyncExternalStore, createContext, useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { TeamDock, type DockProps } from "../../storefront/TeamDockEntry";
import { teamLayout } from "../../storefront/teamAccess";
import { useSound } from "../../../sound/SoundProvider";
import { AccessibilityInfo, Keyboard, Platform, useWindowDimensions } from "react-native";
import {
  boundsOf, restingPoint, DEFAULT_SPOT, PORTAL_FRAME, PORTAL_MOTION, portalVisibility, spotOnSide, type PortalSpot, type PortalSurface, type Rect, type SceneId, type Size,
} from "@naturecare/ui";
import { useReducedMotionSetting } from "../../../design/motion";
import { useTextScale } from "../../../design/Theme";
import { portalIntro } from "../../../design/webLayout";
import { useImpact } from "../../../design/Feedback";
import { vault } from "../../vault";
import type { Notice } from "../../storefront/activity";
import type { Programme } from "../../programme";
import type { PlusTarget } from "../place";
import { DEFAULT_MEMORY, portalKey, readMemory, withJasmineSpot, withSeen, type PortalMemory } from "./memory";
import { portalCapsule } from "./events";
import { PlusPortal, type PortalHandle, type PortalWord } from "./PlusPortal";
import { onPortalScene, onPortalToss } from "../../preview/portalScenes";
import { useCartFlying } from "../../storefront/cartFlight";

/** The room the four main lists leave for the resting mark (portalInset), read by their scroll containers. */
export const PortalInset = createContext({ top: 0, bottom: 0 });
export const usePortalInset = () => useContext(PortalInset);

/** How long a capsule stays beside the mark before it counts as announced (a tap announces it at once). */
const CAPSULE_SHOWN = 7000;
/** How long the first-time introduction stays in view before it counts as answered (a touch on the page answers it at
 * once: it is a passing word beside the flower, never something she has to deal with first), and whether its bubble has
 * room beside the flower. The web: 6 s, and not drawn on a screen narrower than 360 px or with the larger text (it would
 * cover a heading, an amount or a badge; it still counts as answered after its time). The phones: 9 s at every width
 * (design/webLayout.ts portalIntro). */

/** The portal's memory for this account on this phone: read once (the mark waits for it, so it never jumps from the
 * default place to hers), written in order, and a failed write reported once so the shell can say so. */
export function usePortalMemory(owner: string) {
  const key = portalKey(owner);
  const [state, setState] = useState<{ key: string; memory: PortalMemory; ready: boolean }>({ key, memory: DEFAULT_MEMORY, ready: false });
  const [failed, setFailed] = useState(0);
  const writes = useRef(Promise.resolve());
  const latest = useRef(state.memory);
  useEffect(() => {
    let live = true;
    void vault.get<unknown>(key).then(readMemory, () => DEFAULT_MEMORY).then((memory) => {
      if (!live) return;
      latest.current = memory;
      setState({ key, memory, ready: true });
    });
    return () => { live = false; };
  }, [key]);
  const update = useCallback((change: (memory: PortalMemory) => PortalMemory) => {
    const next = change(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setState((current) => ({ ...current, memory: next }));
    const write = writes.current.then(() => vault.set(key, next));
    writes.current = write.catch(() => {});
    write.catch(() => setFailed((n) => n + 1));
  }, [key]);
  /** Writes what she has now once more (the toast's «إعادة المحاولة»). */
  const retry = useCallback(() => {
    const now = latest.current;
    const write = writes.current.then(() => vault.set(key, now));
    writes.current = write.catch(() => {});
    write.catch(() => setFailed((n) => n + 1));
  }, [key]);
  const memory = state.key === key ? state.memory : DEFAULT_MEMORY;
  return { memory, ready: state.key === key && state.ready, update, failed, retry };
}

export type PortalHostHandle = {
  /** A touch on the content: quiet for a moment. */
  touched(): void;
  /** Where Plus closes back to (the logo at its kept place, in the area's coordinates). */
  restRect(): Rect | null;
  /** The preview's scene gallery. */
  play(id: SceneId): void;
};

export const PortalHost = React.forwardRef<PortalHostHandle, {
  dock?: DockProps;
  anchors: AnchorController;
  area: Size | null;
  /** Parts of the area the mark rests clear of (the products entry's taller brand bar, in the area's coordinates). */
  reserved?: readonly Rect[];
  surface: PortalSurface;
  overlay: boolean;
  masked: boolean;
  memory: PortalMemory;
  ready: boolean;
  update: (change: (memory: PortalMemory) => PortalMemory) => void;
  notices: readonly Notice[] | null | undefined;
  programme: Pick<Programme, "available" | "target"> | null | undefined;
  /** Opens Plus from the mark's rectangle (the area's coordinates), at a destination when an event asked for one; `word`
   * is where «PLUS» is drawn at that moment (a tap mid-scene), so the flight starts from it. */
  open: (origin: Rect, target: PlusTarget | null, notice: string | null, word?: PortalWord) => void;
}>(function PortalHost({ anchors, dock, area, reserved = NO_ZONES, surface, overlay, masked: covered, memory, ready, update, notices, programme, open }, ref) {
  const reduced = useReducedMotionSetting();
  const impact = useImpact();
  const sound = useSound();
  const portal = useRef<PortalHandle>(null);
  const [keyboard, setKeyboard] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const quietTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const anchor = useSyncExternalStore(anchors.subscribe, anchors.current, anchors.current);
  // Its row has scrolled away: the flower and the team mark leave with it (a flower she moved herself stays).
  const gone = !!anchor?.away, moved = !!(anchor && memory.jasmineSpots?.[anchor.page]);
  const masked = covered || (gone && !moved);
  // A header dock sits directly over actions such as the team picker and the eye.
  // Keep the flower interactive there. Save its one-time messages for the home rail.
  // Only crossing the edge changes the snapshot. The animation itself
  // remains on the scroll timeline, without React rendering every frame.
  const messageFits = () => !anchor || (anchor.page === "home" &&
    (moved || homeMessageFits(anchor, area?.height ?? 0, anchor.flow?.sc?.scrollTop ?? anchors.homeY(), PORTAL_FRAME.logo)));
  const messageRoom = useSyncExternalStore(anchors.subscribeScroll, messageFits, messageFits);
  const introPending = ready && !memory.intro && messageRoom;
  // What a touch on the page needs to know (kept in a ref so the handle stays stable): it answers the introduction
  // only while the introduction is really on screen beside the mark.
  const live = useRef({ introShown: false, update });

  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setKeyboard(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setKeyboard(false));
    return () => { shown.remove(); hidden.remove(); clearTimeout(quietTimer.current); };
  }, []);

  // The preview's scene gallery and its throws (preview builds only; «تقليل الحركة» still wins there).
  useEffect(() => (process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" ? onPortalScene((id) => { if (!reduced) portal.current?.play(id); }) : undefined), [reduced]);
  useEffect(() => (process.env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" ? onPortalToss((kind) => { if (!reduced) portal.current?.toss(kind); }) : undefined), [reduced]);
  // The web build (the browser journeys and their recordings only; the app ships on Android) can call a scene by name,
  // so a journey films each one and grabs the flower in the middle of it. Harmless: it only plays what the mark plays.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const host = window as unknown as { __ncPortalScene?: (id: SceneId) => void; __ncPortalToss?: (kind: "soft" | "hard") => void };
    host.__ncPortalScene = (id) => { if (!reduced) portal.current?.play(id); };
    host.__ncPortalToss = (kind) => { if (!reduced) portal.current?.toss(kind); };
    return () => { delete host.__ncPortalScene; delete host.__ncPortalToss; };
  }, [reduced]);

  useImperativeHandle(ref, () => ({
    touched() {
      if (live.current.introShown) live.current.update((m) => (m.intro ? m : { ...m, intro: true }));
      clearTimeout(quietTimer.current);
      setInteracting(true);
      quietTimer.current = setTimeout(() => setInteracting(false), PORTAL_MOTION.quietAfter);
    },
    restRect: () => portal.current?.restRect() ?? null,
    play: (id) => portal.current?.play(id),
  }), []);

  // The cart's flight is over the tabs too: the mark steps aside while it is on (read here, not passed from Shell, so a
  // flight never re-renders the app's root).
  const flying = useCartFlying();
  const visibility = ready ? portalVisibility({ surface, keyboard, overlay: overlay || flying, locked: false, interacting }) : "hidden";
  useEffect(() => { live.current = { introShown: introPending && visibility === "shown" && !masked, update }; });
  const loose = anchor ? memory.jasmineSpots?.[anchor.page] : undefined;
  const spot = anchor ? loose ?? DEFAULT_SPOT : memory.spot ?? DEFAULT_SPOT;

  // One real event at a time, announced once: it counts as announced after it has been beside the visible mark for a
  // while, or when she taps it. Nothing is announced before the first-time introduction is answered.
  const [now] = useState(() => Date.now());
  const capsule = useMemo(() => (messageRoom && memory.intro ? portalCapsule({ notices, programme, seen: memory.seen, now }) : null), [messageRoom, memory.intro, memory.seen, notices, programme, now]);
  const capsuleKey = capsule?.key;
  useEffect(() => {
    if (!capsuleKey || visibility !== "shown" || masked) return;
    const timer = setTimeout(() => update((m) => withSeen(m, capsuleKey)), CAPSULE_SHOWN);
    return () => clearTimeout(timer);
  }, [capsuleKey, visibility, masked, update]);

  // Its time adds up across tabs and screens (a tab switch hides the mark for a moment): it is shown once, for a few
  // seconds in all, never again from the start on every screen.
  const introSeen = useRef(0);
  const { width: screenWidth } = useWindowDimensions();
  const textScale = useTextScale();
  const intro = portalIntro(screenWidth, textScale, Platform.OS);
  useEffect(() => {
    if (!introPending || visibility !== "shown" || masked) return;
    const started = Date.now();
    const timer = setTimeout(() => update((m) => (m.intro ? m : { ...m, intro: true })), Math.max(0, intro.shownMs - introSeen.current));
    return () => { clearTimeout(timer); introSeen.current += Date.now() - started; };
  }, [introPending, visibility, masked, update, intro.shownMs]);
  const introRoom = intro.room;
  const [expanded, setExpanded] = useState(false);
  const [moving, setMoving] = useState(false);
  const side = dock?.preference.side;
  const layout = useMemo(() => area && side
    ? anchor ? dockLayout(anchor,area.width,area.height) : teamLayout(area, side, restingPoint(spot, boundsOf(area), reserved), reserved)
    : null, [area, side, spot, reserved, anchor]);
  const zones = useMemo(() => layout ? [...reserved, layout.zone] : reserved, [layout, reserved]);

  const moveBy = useCallback((action: "left" | "right" | "reset") => {
    if (anchor) update(m => withJasmineSpot(m, anchor.page, action === "reset" ? null :
      { fx: action === "left" ? 0 : 1, fy: m.jasmineSpots?.[anchor.page]?.fy ?? 0.55 }));
    else update((m) => ({ ...m, spot: action === "reset" ? null : spotOnSide(m.spot ?? DEFAULT_SPOT, action) }));
    AccessibilityInfo.announceForAccessibility(action === "reset" ? "عاد الشعار إلى موضعه الافتراضي" : action === "left" ? "نُقل الشعار إلى اليسار" : "نُقل الشعار إلى اليمين");
  }, [update, anchor]);

  return (
    <>
    <PlusPortal ref={portal} surface={surface} area={area} dock={anchor} seated={!!anchor && !loose} blocked={expanded}
      visibility={expanded ? (anchor ? "quiet" : "hidden") : visibility} masked={masked}
      personality={memory.personality} reduced={reduced} spot={spot} reserved={zones} besideInset={layout?.besideInset} onMoving={dock ? setMoving : undefined}
      capsule={capsule ? {
        key: capsule.key, label: capsule.label,
        onPress: () => {
          update((m) => withSeen(m, capsule.key));
          const origin = portal.current?.restRect();
          if (origin) open(origin, capsule.target, capsule.notice);
        },
      } : null}
      intro={introPending && introRoom ? {
        onEnter: () => {
          update((m) => ({ ...m, intro: true }));
          const origin = portal.current?.restRect();
          if (origin) open(origin, null, null);
        },
        onLater: () => update((m) => ({ ...m, intro: true })),
      } : null}
      dragHint={!memory.hint} onDragHintShown={() => update((m) => ({ ...m, hint: true }))}
      onOpen={(origin, word) => {
        if (!memory.intro) update((m) => ({ ...m, intro: true }));
        open(origin, null, null, word);
      }}
      onMove={(next: PortalSpot, reset) => update(m => anchor
        ? withJasmineSpot(m, anchor.page, reset ? null : next)
        : { ...m, spot: next })}
      onLift={() => impact()}
      onBeat={(strong) => impact(strong)}
      onSound={(id, strength) => sound(id, { intensity: strength })}
      onMoveBy={moveBy} />
    {dock && area && layout && (!moving || !!anchor) && visibility !== "hidden" && !covered && !gone &&
      <TeamDock rowFlow={anchor?.flow} free={!!anchor} key={dock.preference.mode + side + area.width + ":" + area.height}
        {...dock} width={area.width} layout={layout} onExpand={setExpanded} />}
    </>
  );
});

/** No reserved zone by default: the order button and the navigation bar sit below the area, the top bar above it. */
const NO_ZONES: readonly Rect[] = [];
