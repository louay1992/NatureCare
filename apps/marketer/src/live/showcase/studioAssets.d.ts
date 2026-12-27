// build/studio.cjs writes both assets during Metro setup, after a clean install.
declare module "*/.naturecare/studio-theme.js" {
  const theme: { css: string; icons: Record<string, string> };
  export default theme;
}
declare module "*/.naturecare/studio-native.js" {
  const source: string;
  export default source;
}
declare module "*/studio/editor.js" {
  type Controller = typeof import("./studioController");
  function mount(
    root: ShadowRoot,
    input: Awaited<ReturnType<Controller["readEditor"]>>,
    actions: ReturnType<Controller["callbacks"]>,
    theme: { css: string; icons: Record<string, string> },
  ): { dispose(): void; back(): void };
  export default mount;
}
