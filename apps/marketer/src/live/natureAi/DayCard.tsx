import React, { useEffect, useState } from "react";
import { AppState, View } from "react-native";
import { Button, Card, Txt } from "../../design/kit";
import { productIndex } from "../storefront/options";
import { Face, type Plan } from "./Companion";
import { openNatureAiLab, resolveWorkspace } from "./index";
import { optInKey, readDay, requested } from "./initiativeService";
import { prioritiesFor, type Step } from "./initiative";
import type { Lab, Props } from "./SalesAssistant";

type DayProps = Pick<Props, "owner" | "supervisor" | "catalog"> & {
  stamp: string;
  focus?: string;
  productFocus: boolean;
  review: (tag: string) => void;
};
type Suggestion = { step: Step; plan: Plan; revision: number; stamp: string; session: Lab };
export default function DayCard({
  owner,
  supervisor,
  catalog,
  stamp,
  focus,
  productFocus,
  review,
}: DayProps) {
  const [item, set] = useState<Suggestion>();
  const [working, wait] = useState(false);
  const [active, foreground] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      foreground(state === "active");
      if (state !== "active") set(undefined);
    });
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    const { signal } = abort;
    let live: Lab | undefined, expiry: ReturnType<typeof setTimeout> | undefined;
    const drop = () => {
      live?.close();
      if (!signal.aborted) set(undefined);
    };
    async function check() {
      set(undefined);
      wait(false);
      if (!(await requested(optInKey(owner, supervisor, catalog.team_id))) || signal.aborted) return;
      const space = await resolveWorkspace(
        owner,
        supervisor ? "supervisor" : "marketer",
        catalog.team_id,
        signal,
      );
      if (signal.aborted) return;
      const session = openNatureAiLab(
        () => (signal.aborted ? null : space),
        () => !signal.aborted,
      );
      live = session;
      const a = await session.eligibility();
      if (signal.aborted || !a.ok || !a.sales || !a.plan || !a.consent || !a.reminder) return drop();
      const feed = await readDay(session, a.plan, "home", { scan: !focus || productFocus, focus }, signal);
      if (signal.aborted) return;
      const step = prioritiesFor(feed, productIndex(catalog), Date.now(), true)[0];
      if (!step) return drop();
      const end = step.event.kind === "offer" && step.event.end ? Date.parse(step.event.end) : Infinity;
      // Expire only. Never start a poll or auto-open a sheet.
      expiry = setTimeout(
        drop,
        Math.max(0, Math.min(120000, Date.parse(feed.until) - Date.now(), end - Date.now())),
      );
      set({ step, plan: a.plan, revision: feed.revision, stamp, session });
    }
    const timer = setTimeout(() => void check().catch(drop), 200);
    return () => {
      abort.abort();
      clearTimeout(timer);
      clearTimeout(expiry);
      live?.close();
    };
  }, [owner, supervisor, catalog, stamp, active, focus, productFocus]);
  if (!active || !item || item.stamp !== stamp) return null;
  const { step, plan, session, revision } = item;
  async function defer() {
    wait(true);
    try {
      await readDay(session, plan, "later", {
        tag: step.event.tag,
        revision,
        scan: ["price", "offer"].includes(step.event.kind),
      });
    } catch {
      /* A stale suggestion is discarded, never queued for a later write. */
    } finally {
      set((current) => (current?.session === session ? undefined : current));
      wait(false);
    }
  }
  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Face plan={plan} />
        <View style={{ flex: 1 }}>
          <Txt tone="brand">{plan === "zahra" ? "زَهرة" : "وَردة"} · خطوة اليوم</Txt>
          <Txt kind="heading">{step.title}</Txt>
        </View>
      </View>
      <Txt>{step.why}</Txt>
      {step.event.kind === "order" && (
        <Txt kind="small">
          من {new Date(step.event.at).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" })} · بتوقيت دمشق
        </Txt>
      )}
      <Button
        testID="ai-day-card"
        title={step.next}
        disabled={working}
        onPress={() => review(step.event.tag)}
      />
      <Button title="ذكّريني بعد ساعة" disabled={working} variant="ghost" onPress={() => void defer()} />
    </Card>
  );
}
