// Back for the kit's own layers (the place picker, the celebration, a tooltip) in an app that runs in the browser.
//
// On Android a Modal's onRequestClose answers the system Back; in the browser it only answers Escape. An app that keeps
// Back in the browser history (the marketer web: apps/marketer/src/live/web/history.ts) provides its hook once, at
// load, before anything renders, and every kit layer then closes with the browser's Back, the Android back gesture and
// the iOS edge swipe, newest first. Without a provider (the phones, the captain app, previews) nothing happens.
//
// The provider must be set before the first render and never changed, so the hook below always calls the same hook.
export type LayerBackHook = (active: boolean, onBack: () => boolean | void) => void;

const none: LayerBackHook = () => undefined;
let provided: LayerBackHook = none;

/** Called once by the app, at load (module scope), on the web only. */
export function provideLayerBack(hook: LayerBackHook) {
  provided = hook;
}

/** While `active`, the browser's Back runs `onBack` before the layers opened earlier. Returning false passes it on. */
export function useLayerBack(active: boolean, onBack: () => boolean | void) {
  provided(active, onBack);
}
