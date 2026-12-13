// The marketer web export resolves App.tsx's import of SupervisorApp to this file (metro.config.js): the supervisor app
// is built for Android only, and its screens stay out of the browser bundle. App.tsx renders it only in the supervisor
// build, so on the web this is never drawn.
import type { ReactNode } from "react";


export function SupervisorApp(_props: { owner: string;  logout: () => void; leader: (hidden: boolean) => ReactNode }): null {
  return null;
}

export function SupervisorWaiting(): null { return null; }
