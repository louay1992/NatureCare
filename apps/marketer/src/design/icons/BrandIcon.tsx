// The selection layer between the two icon styles (owner's brief §2, §12). A call site keeps its current icon as
// `classic`, exactly as it rendered it before ({ lucide } for a plain lucide icon, or { draw } returning the drawn icon
// or the MotionIcon it used), and names the animated icon of the same meaning. «كلاسيكي» renders `classic` untouched: the same
// component, size, colour, stroke and press motion. «متحرّك وتفاعلي» renders the family's icon in the same box.
// The two share the data and the action; only the drawing and its motion differ.
//
//   <BrandIcon name="settings" classic={{ draw: () => <MotionIcon icon={Settings} size={20} strokeWidth={1.8} color={ink} pressed={pressed} /> }}
//     size={20} color={palette.brand} pressed={pressed} visit={`home:${visit}`} delay={staggerDelay(0)} saves recall />
//
// Phase 2 adds a name: draw its parts in glyphs.ts, write its glyph (a *Icon.tsx with its event → state → motion →
// settle map in a comment), add its options below and a case in AnimatedBrandIcon. Until a name has a glyph, calls with
// it keep showing `classic` in both styles.
import React from "react";
import type { LucideIcon } from "lucide-react-native";
import { usePalette } from "../Theme";
import { GearIcon } from "./GearIcon";
import { EyeGlyph } from "./EyeIcon";
import { useIconStyle } from "./runtime";
// Account and preference icons (brief §8, phase 2): their names, options and glyphs live in account-brand.tsx.
import { AccountBrandIcon, isAccountIcon, type AccountIconOptions } from "./account-brand";
import { ProductBrandIcon, isProductIcon, type ProductIconOptions } from "./ProductBrandIcons";

export type ClassicIcon = { lucide: LucideIcon } | { draw: () => React.ReactNode };

type Shared = {
  /** The current icon, rendered as it is in «كلاسيكي». */
  classic: ClassicIcon;
  size?: number;
  /** The ink of the animated icon (a palette token). A lucide `classic` gets it too, with `strokeWidth` and `fill`. */
  color: string;
  strokeWidth?: number;
  fill?: string;
  pressed?: boolean;
  /** Its place's visit ("home:3"): the entrance plays once per real visit. Omit for no entrance. */
  visit?: string;
  /** Its delay in a group entering together (staggerDelay from tokens.ts). */
  delay?: number;
  /** The colour behind the icon (drawn under slashes and marks). Defaults to the surface. */
  halo?: string;
  testID?: string;
};
export type GearOptions = { name: "settings"; saves?: boolean; recall?: boolean; adjusts?: boolean; demo?: number };
export type EyeOptions = { name: "eye"; closed: boolean };
export type BrandIconProps = Shared & (GearOptions | EyeOptions | AccountIconOptions | ProductIconOptions);
export type BrandIconName = BrandIconProps["name"];

export function BrandIcon(props: BrandIconProps) {
  const style = useIconStyle();
  if (style === "animated") return <AnimatedBrandIcon {...props} />;
  return <ClassicRender {...props} />;
}

function ClassicRender({ classic, size = 20, color, strokeWidth, fill }: BrandIconProps) {
  if ("lucide" in classic) {
    const Icon = classic.lucide;
    return <Icon size={size} color={color} strokeWidth={strokeWidth} fill={fill} aria-hidden />;
  }
  return <>{classic.draw()}</>;
}

function AnimatedBrandIcon(props: BrandIconProps) {
  const palette = usePalette();
  const halo = props.halo ?? palette.surface;
  // Account and preference icons (phase 2).
  if (isAccountIcon(props)) return <AccountBrandIcon {...props} halo={halo} />;
  // Phase 2, products, tab bar and preview tools: ProductBrandIcons.tsx.
  if (isProductIcon(props)) return <ProductBrandIcon {...props} halo={halo} />;
  switch (props.name) {
    case "settings":
      return <GearIcon size={props.size} color={props.color} pressed={props.pressed} visit={props.visit} delay={props.delay}
        saves={props.saves} recall={props.recall} adjusts={props.adjusts} demo={props.demo} testID={props.testID ?? "brand-icon-settings"} />;
    case "eye":
      return <EyeGlyph closed={props.closed} size={props.size} color={props.color} halo={halo} delay={props.delay} testID={props.testID ?? "brand-icon-eye"} />;
  }
}
