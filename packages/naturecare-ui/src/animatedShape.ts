// A drawn shape (react-native-svg) whose numbers move. In a browser the animated wrapper hands every component `collapsable={false}`, which is for
// a native view: a shape puts it on its element, and the page complains of a false that is not an attribute. It is taken off on the way.
import { createElement, type ComponentType } from "react";
import { Animated, Platform } from "react-native";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any shape, with its own props
export function animatedShape<T extends ComponentType<any>>(Shape: T) {
  if (Platform.OS !== "web") return Animated.createAnimatedComponent(Shape);
  const Bare = ({ collapsable: _native, ...props }: { collapsable?: boolean }) => createElement(Shape, props as never);
  return Animated.createAnimatedComponent(Bare as unknown as T);
}
