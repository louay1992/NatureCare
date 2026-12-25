// The customer app's own look, on top of the shared kit (docs/customer-identity.ar.md): «الورقة», a leaf. The company's
// green and gold stay as they are; what is new is one shape and a few roles that every screen takes from here.
//
//   leaf(r)   the shape: three round corners and one small one at the bottom left, where a leaf meets its stem. Pictures,
//             buttons, sheets' marks and the seller's bubble all wear it; nothing else in the app is a plain rectangle.
//   60/30/10  white and the pale surface; the deep green for what acts; gold only for an offer that is real.
import type { ComponentRef } from "react";
import { Platform, type View, type ViewStyle } from "react-native";
import type { UITheme } from "@naturecare/ui/src/theme";

export const leaf = (r: number): ViewStyle => ({ borderRadius: r, borderBottomLeftRadius: Math.max(3, Math.round(r / 3)) });
/** The same leaf turned to the other side: the customer's own bubble, a tag on the right edge. */
export const leafRight = (r: number): ViewStyle => ({ borderRadius: r, borderBottomRightRadius: Math.max(3, Math.round(r / 3)) });

/** Radii by role. */
export const round = { picture: 18, button: 14, field: 16, panel: 20, sheet: 26, mark: 22 } as const;
export const gap = { inline: 8, card: 12, block: 16, section: 28 } as const;

/** Type roles (px at the normal text size). Nothing a customer must read is under 12. */
export const type = { title: 22, section: 18, body: 15, name: 14, note: 13, small: 12, price: 17, priceLarge: 26 } as const;

// The Arabic face has no Latin letters: on the web a Latin name falls to the system's sans serif beside it.
const LATIN = ', system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';
const face = (name: string) => (Platform.OS === "web" ? `${name}${LATIN}` : name);
export const latinFace = Platform.OS === "web" ? LATIN.slice(2) : undefined;
export const wordmark = face("Wordmark");

export const customerTheme: Partial<UITheme> = {
  surface: "#ffffff", surfaceAlt: "#f2f5ec", line: "#e3e9db",
  font: { regular: face("Arabic"), bold: face("ArabicBold"),
    // For the Latin letters of a bold line, which fall to the system's face; the page forbids thickening the Arabic one.
    boldWeight: Platform.OS === "web" ? "700" : undefined },
};

/** The bottom bar's height without the phone's own inset, and what a scrolling page leaves free above it. */
export const BAR = 62;
export const underBar = (inset: number) => BAR + inset + 24;

/** A segmented choice in the leaf's shape. */
export const segments = { track: leaf(round.button + 4), pill: leaf(round.button) };

/** Motion by role (docs/customer-identity.ar.md, the motion map). The curves are the kit's (motion.ts). */
export const motion = { press: 120, state: 180, sheet: 260, sheetOut: 200, screen: 300, petal: 460 } as const;

/** A view on screen, as a ref holds it. */
export type ViewNode = ComponentRef<typeof View>;
