// The preview's scene gallery for the Plus portal (owner's brief 1.2 §10: a gallery in development and preview builds
// only). The preview bar lives above the shell, the portal inside it, so a scene asked for in the bar reaches the
// portal through this small channel. Nothing here is stored or sent, and production builds never subscribe.
import { SCENES, type SceneId } from "../../../../../packages/naturecare-ui/src/portal.ts";

/** Every scene by its name in the gallery, in the engine's order. */
export const sceneLabels: Record<SceneId, string> = {
  "hop.single": "قفزة",
  "hop.double": "قفزتان",
  "flip.somersault": "شقلبة",
  "flip.roll": "دحرجة",
  "spin.turn": "دورة",
  "dance.sway": "تمايل",
  "dance.bounce": "رقصة النطّ",
  "tour.arc": "جولة بقوس",
  "tour.steps": "جولة بخطوات",
  "greet.bow": "انحناءة",
  "greet.nod": "إيماءة",
  "fetch.walk": "إعادة الكلمة",
};

export const galleryScenes: readonly SceneId[] = SCENES;

/** The gallery's throws (owner, 6 December 2026: «مسكه ورميه»): the flower thrown from its place toward the side with
 * more room, gently or hard, so the whole story after it can be judged without throwing it by hand. */
export type TossKind = "soft" | "hard";
export const tossLabels: Record<TossKind, string> = { soft: "رمية خفيفة", hard: "رمية قوية" };
export const galleryTosses: readonly TossKind[] = ["soft", "hard"];

const listeners = new Set<(id: SceneId) => void>();

/** Asks the portal on screen to play a scene now (ignored when no portal is listening). */
export function playPortalScene(id: SceneId) {
  listeners.forEach((listener) => listener(id));
}

/** The portal listens while it is mounted; the returned function stops it. */
export function onPortalScene(listener: (id: SceneId) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const tossListeners = new Set<(kind: TossKind) => void>();

/** Asks the portal on screen to throw the flower now (ignored when no portal is listening). */
export function playPortalToss(kind: TossKind) {
  tossListeners.forEach((listener) => listener(kind));
}

export function onPortalToss(listener: (kind: TossKind) => void) {
  tossListeners.add(listener);
  return () => { tossListeners.delete(listener); };
}
