// The animated icon family («متحرّك وتفاعلي») and the selection layer that keeps «كلاسيكي» exactly as it was.
// Framework guide for new icons: see BrandIcon.tsx (selection), runtime.tsx (style, visits, entrance memory, app state),
// tokens.ts (timing), glyphs.ts (drawing), parts.tsx (layers and timing helpers), signals.ts (real events).
export { BrandIcon, type BrandIconName, type BrandIconProps, type ClassicIcon } from "./BrandIcon";
export { GearIcon } from "./GearIcon";
export { BellGlyph, bellLabel, useBell, useBellBeat } from "./BellIcon";
export { BagGlyph, bagBeat, useBag, type BagImpact, type OrderSend } from "./BagIcon";
export { EyeGlyph, EyeDemo } from "./EyeIcon";
export { IconBadge, type BadgeBeat } from "./IconBadge";
export { IconRuntime, useAppActive, useEntrance, useFirstVisible, useIconMotion, useIconStyle, useSignal, useVisit } from "./runtime";
export { bagHints, preferenceSaves, pushStatus, resetIconSignals } from "./signals";
export { entranceMemory, visitTracker } from "./memory";
export { iconTiming, staggerDelay } from "./tokens";
export { badgeText } from "./badge";
export { bellMode, type BellMode } from "./bell";
// Phase 2: products, tab bar and preview tools.
export { ArrowGlyph, clearExit } from "./ProductIcons";
export { OrderPlusGlyph, orderPress, useTabMotion, type TabName } from "./TabIcons";
export { catalogueSight, createListPlace, flightTarget, productTiming, restoreFavorite, tabPlay } from "./products";
export { bagTarget, favoriteHints, flightClock, tabBarTop } from "./signals-products";
