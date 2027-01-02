// Nothing on a page jumps (flow.web.ts). On the phone the parts that move do it themselves; this layer is the browser's.
import type { View } from "react-native";

type Node = React.ComponentRef<typeof View> | null;
/** Watches what stands on a page, from now until what it gives back is called. */
export const flow = (_node: Node, _sheet?: boolean): (() => void) | undefined => undefined;
/** For a part that moves what is in it by itself: it is one thing for the page. */
export const own: object = {};
/** A part that is on a way of its own just now, and a line of a list that glides by itself (Glide.tsx). */
export const moving: object = {}, line: object = {}, gliding: object = {};
/** Lines that an area folds over: until they stand the page is left alone. */
export const folds: object = {};
/** The buttons at the foot of a window: they stay where they are while it gets taller. */
export const footOf: object = {};
/** Whether the page moves its parts here. */
export const flows = false;
