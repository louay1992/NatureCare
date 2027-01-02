import { parkedGallery, parkedProps } from "./storefront/galleryVisibility";
import React, { memo, useEffect, useRef, type ReactNode } from "react";
import {useJasmine} from "../design/Theme";
import { Animated, Platform, View } from "react-native";
import { ScreenTransition, type TransitionKind } from "@naturecare/ui";
import { SkeletonActive } from "@naturecare/ui/src/Skeleton";

const native = Platform.OS !== "web";

/** A tab's screen. It stays mounted while hidden, so its scroll, filters and search survive moving around, but it is not
 *  re-rendered while it stays hidden: a change in the app's root (a category chosen, the cart, a sheet) no longer
 *  re-renders every hidden tab (about 1,700 components; performance review, 6 December 2026). It renders once on the way
 *  out (so it can say it is no longer on screen) and again, with everything current, when it shows.
 *
 *  Each time it shows again it enters the way she moved (development plan §8), on the phone as in the browser: a fade
 *  from another tab, from the right when a screen over it closed (Back, in right-to-left), from the left when it opens
 *  deeper (the products' entry into its full list). The tab on screen at launch has no entrance. `enter` and `delay` (a
 *  screen still leaving over it: layerMotion's paneUncovered) are read when it shows and kept until it hides, so a change
 *  elsewhere never replays it. */
export const TabPane = memo(function TabPane({ shown, enter, delay = 0, children, gallery }: { shown: boolean; gallery?: boolean; enter?: TransitionKind | null; delay?: number; children: ReactNode }) {
  const jasmine=useJasmine();
  const turn = useRef({ shown, count: 0, kind: "fade" as TransitionKind | null, delay: 0 });
  if (shown && !turn.current.shown) turn.current = { shown, count: turn.current.count + 1, kind: enter ?? null, delay: enter ? delay : 0 };
  else if (!shown && turn.current.shown) turn.current = { ...turn.current, shown };
  const { count, kind, delay: wait } = turn.current;
  // On the phone the entrance starts from an effect, one frame after the pane is drawn, and the pane last ended fully
  // shown: without a veil that first frame would flash the whole screen before it fades in. The veil drops while the
  // pane is hidden (nothing to see) and lifts in the same batch as the entrance starts.
  // Android already hides the tab through display. Do not retain a second,
  // potentially transparent native layer after a quick switch or background.
  const veil = useRef(new Animated.Value(shown || Platform.OS === "android" ? 1 : 0)).current;
  useEffect(() => { if (native && Platform.OS !== "android") veil.setValue(shown ? 1 : 0); }, [shown, veil]);
  const pane = <ScreenTransition kind={kind ?? "fade"} transitionKey={count} initial={false} delay={wait}
    duration={!kind ? 0 : kind === "fade" || kind === "reveal" ? (jasmine ? 216 : 174) : kind === "leanBack" ? 220 : 240}>{children}</ScreenTransition>;
  // A hidden tab's loading templates stop their shimmer (SkeletonActive) so nothing animates off screen.
  const visited = useRef(shown);
  if (shown) visited.current = true;
  if ((gallery || !native) && !visited.current) return null;
  return <SkeletonActive.Provider value={shown}><View testID={shown ? "sales-active" : "sales-parked"} {...(!shown && (gallery || !native) && parkedProps)}
    style={shown ? { flex: 1 } : (gallery || !native) ? parkedGallery : { display: "none" }}>
    {/* No entrance (the browser already animated a swipe back): a zero-length one, so the view is never remounted. */}
    {native ? <Animated.View style={{ flex: 1, opacity: veil }}>{pane}</Animated.View> : pane}
  </View></SkeletonActive.Provider>;
}, (previous, next) => !previous.shown && !next.shown);
