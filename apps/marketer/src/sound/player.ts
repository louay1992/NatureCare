// The UI sounds' entry: playerImpl.ts (expo-audio and the map of 148 rendered files) is loaded on its own, so on the web
// it is a chunk of its own outside the first bundle (its budget, scripts/build-marketer-web.cjs). The provider asks for it
// a moment after the screen settles (preloadSounds); a sound asked for before it has arrived starts the load and is
// skipped rather than played late. On the phones the import resolves at once from the app's own bundle.
import type { SoundId, SoundOptions, SoundStyle } from "@naturecare/ui";

type Impl = typeof import("./playerImpl");
let impl: Impl | undefined;
let loading: Promise<Impl> | undefined;
function load() {
  loading ??= import("./playerImpl").then((module) => (impl = module));
  return loading;
}

export function playSound(style: SoundStyle, id: SoundId, options?: SoundOptions) {
  if (impl) impl.playSound(style, id, options);
  else void load().catch(() => { loading = undefined; });
}

/** Loads the player, then the light touches of the chosen personality ahead of the first tap. */
export function preloadSounds(style: SoundStyle, ids: SoundId[]) {
  void load().then((module) => module.preloadSounds(style, ids)).catch(() => { loading = undefined; });
}

/** Frees every player (the personality changed, or the level turned them off). */
export function releaseSounds() {
  impl?.releaseSounds();
}
