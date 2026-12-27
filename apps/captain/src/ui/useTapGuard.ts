import { useEffect, useRef } from "react";
import { AppState, Platform, type GestureResponderEvent, type ViewProps } from "react-native";

// In a browser TouchEvent the page coordinates live on the individual touch,
// not on the outer event. React Native also exposes them on the wrapper.
export function touchPoint(e: GestureResponderEvent) {
  const ne = e.nativeEvent;
  const point = ne.touches?.[0] ?? ne.changedTouches?.[0] ?? ne;
  return Number.isFinite(point.pageX) && Number.isFinite(point.pageY)
    ? { x: point.pageX, y: point.pageY }
    : null;
}

// Do not classify a scroll, a cancelled gesture, or a swipe that returns to the
// start as a tap. Keyboard activations must not depend on a previous pointer.
export function useTapGuard() {
  const origin = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const pending = useRef<(()=>void)|null>(null);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const cancel = () => {
    dragged.current=true;pending.current=null;
    if(timer.current)clearTimeout(timer.current);
    timer.current=null;
  };
  useEffect(()=>{
    const sub=AppState.addEventListener("change",state=>{if(state!=="active")cancel()});
    return ()=>{sub.remove();cancel()};
  },[]);
  const hold=(action:()=>void)=>{if(!dragged.current)pending.current=action};
  const release=()=>{
    const action=pending.current;
    if(!action||dragged.current)return;
    cancel();
    timer.current=setTimeout(()=>{timer.current=null;action()},64);
  };
  const begin = (x: number, y: number) => {
    cancel();
    origin.current = { x, y };
    dragged.current = false;
  };
  const track = (x: number, y: number) => {
    const at = origin.current;
    if (at && Math.hypot(x - at.x, y - at.y) > 8) cancel();
  };
  const touch = (e: GestureResponderEvent, first = false) => {
    const p = touchPoint(e);
    if (!p || e.nativeEvent.touches?.length > 1) return cancel();
    if (first) begin(p.x,p.y);
    else track(p.x,p.y);
  };
  const events: ViewProps = {
    onPointerDown: (e) => begin(e.nativeEvent.pageX, e.nativeEvent.pageY),
    onPointerMove: (e) => {
      if (e.nativeEvent.buttons) track(e.nativeEvent.pageX, e.nativeEvent.pageY);
    },
    onPointerUp: (e) => {
      track(e.nativeEvent.pageX, e.nativeEvent.pageY);
      if(e.nativeEvent.pointerType==="mouse")release();
    },
    onPointerCancel: cancel,
    onTouchStart: (e) => touch(e,true),
    onTouchMove: (e) => touch(e),
    onTouchEnd: (e) => {
      touch(e);
      if(pending.current && Platform.OS==="web" && e.cancelable)e.preventDefault();
      release();
    },
    onTouchCancel: cancel,
  };
  function isTap(e: GestureResponderEvent) {
    if(pending.current||timer.current)return false;
    const point = touchPoint(e);
    if (!point || (!point.x && !point.y)) return true;
    track(point.x,point.y);
    return !dragged.current;
  }
  return { events, isTap, hold, moved: () => dragged.current||!!pending.current };
}
