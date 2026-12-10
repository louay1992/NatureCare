import React, { useEffect, useState } from "react";
import { Sprout, Trophy, Users } from "lucide-react-native";
import { GallerySkeleton, type ViewLayout } from "../gallery/GalleryParts";
import { useSound } from "../../sound/SoundProvider";
import { space } from "../../design/tokens";
import { PlusTabs, type TabItem } from "../plus/PlusTabs";
import { vault } from "../vault";
import { goalSources, type GoalSource } from "./goalViews";

const tabs: TabItem<GoalSource>[] = [
  { key: "company", label: "أهداف الشركة التنافسية", icon: Trophy },
  { key: "team", label: "أهداف الفريق التعاونية", icon: Users },
  { key: "personal", label: "أهدافي الخاصة", icon: Sprout },
];

export type GoalBrowse = { layout: ViewLayout; focus?: string; onFocus: (id: string) => void; onLayoutChange: (layout: ViewLayout) => void };
type Saved = { source: GoalSource; layout: ViewLayout; focus: Partial<Record<GoalSource, string>> };
const initial: Saved = { source: "company", layout: "cards", focus: {} };
const copies = new Map<string, Saved>();
const writes = new Map<string, Promise<unknown>>();
const keyFor = (owner: string) => "plus.goals.browse." + owner;

export function forgetGoalsBrowse(owner: string) {
  copies.delete(owner);
  const previous = writes.get(owner) ?? Promise.resolve();
  void previous.then(() => vault.remove(keyFor(owner))).catch(() => {});
}

export function GoalsHome({ owner, target, render }: {
  owner: string;
  target?: { source: GoalSource; goalId?: string; at: number };
  render: (source: GoalSource, browse: GoalBrowse, id?: string) => React.ReactNode;
}) {
  const [saved, setSaved] = useState<Saved | undefined>(() => copies.get(owner));
  const [choice, setChoice] = useState<{ source: GoalSource; at?: number }>();
  const sound = useSound();

  useEffect(() => {
    if (copies.has(owner)) return;
    let active = true;
    void vault.get<Saved>(keyFor(owner)).then((raw) => {
      if (!active) return;
      const next = raw && goalSources.includes(raw.source) && (raw.layout === "cards" || raw.layout === "list") && raw.focus &&
        typeof raw.focus === "object" ? raw : initial;
      setSaved(next);
    }, () => { if (active) setSaved(initial); });
    return () => { active = false; };
  }, [owner]);

  const focused = target && choice?.at !== target.at ? target : undefined;
  const active = focused?.source ?? choice?.source ?? saved?.source ?? "company";
  function remember(next: Saved) {
    setSaved(next);
    copies.set(owner, next);
    const previous = writes.get(owner) ?? Promise.resolve();
    const write = previous.then(() => vault.set(keyFor(owner), next)).catch(() => {});
    writes.set(owner, write);
    void write.then(() => { if (writes.get(owner) === write) writes.delete(owner); });
  }

  return (
    <>
      <PlusTabs label="أنواع الأهداف" multiline items={tabs} value={active} onChange={(source) => {
        if (source !== active) sound("tab");
        setChoice({ source, at: target?.at });
        remember({ ...(saved ?? initial), source });
      }} />
      {!saved ? <GallerySkeleton bleed={space.lg} testID="goals-preferences-wait" embedded /> : <React.Fragment key={active}>
        {render(active, {
          layout: saved.layout,
          focus: focused?.goalId ?? saved.focus[active],
          onFocus: (id) => {
            if (focused) setChoice({ source: active, at: target?.at });
            remember({ ...saved, focus: { ...saved.focus, [active]: id } });
          },
          onLayoutChange: (layout) => remember({ ...saved, layout }),
        }, focused?.goalId)}
      </React.Fragment>}
    </>
  );
}
