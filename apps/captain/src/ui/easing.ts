// The two Reanimated curves used across the captain's motion (Emil Kowalski's set, as in the marketer app): a strong
// ease out for anything entering or leaving, an ease in-out for something that moves or resizes while on screen.
import { Easing } from "react-native-reanimated";

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
