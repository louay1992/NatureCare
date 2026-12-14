// «معرض الزبائن» on the server (migration 20261215110000): her store and draft, saved and published by revision.
import { rpc } from "../api";
import type { ShowcaseDraft, ShowcaseState, ShowcaseSummary } from "@naturecare/ui";

export const openShowcase = () => rpc<ShowcaseState>("showcase_open");
export const saveShowcase = (draft: ShowcaseDraft, revision: number) =>
  rpc<ShowcaseState>("showcase_save", { p_draft: draft, p_revision: revision });
export const publishShowcase = (revision: number) =>
  rpc<{ state: ShowcaseState; summary: ShowcaseSummary }>("showcase_publish", { p_revision: revision });
export const setShowcaseStatus = (status: "active" | "paused") => rpc<ShowcaseState>("showcase_set_status", { p_status: status });
