import type { SceneArt } from "./core";
export * from "./core";
export type OccasionId =
  | "ramadan" | "eid_fitr" | "eid_adha" | "liberation_day" | "mawlid" | "christmas" | "easter" | "hijri_new_year"
  | "new_year" | "mothers_day" | "founding" | "spring" | "membership";
export declare const SCENE_ART: Readonly<Record<OccasionId, SceneArt>>;
export declare const HANDOFF: Readonly<Partial<Record<OccasionId, OccasionId>>>;
