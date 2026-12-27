import React, { useEffect, useState } from "react";
import { Sprout, Trophy, Users } from "lucide-react-native";
import Animated from "react-native-reanimated";
import { useReducedMotionSetting } from "../../design/motion";
import { useSound } from "../../sound/SoundProvider";
import { space } from "../../design/tokens";
import type { ViewLayout } from "../gallery/GalleryParts";
import { PLUS_MOTION } from "../plus/motion";
import { SceneTabs } from "./PlusScene";
import type { TabItem } from "../plus/PlusTabs";
import { vault } from "../vault";
import { GoalGalleryWaiting } from "./GoalGalleryWaiting";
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

// The outer Plus tab owns the first entrance. Only changes among these three peer destinations fade here.
const sourceIn = { animationName: { from: { opacity: 0.88 }, to: { opacity: 1 } }, animationDuration: PLUS_MOTION.sectionContent, animationTimingFunction: "ease-out" } as const;
function GoalSourcePane({ source, children }: { source: GoalSource; children: React.ReactNode }) {
  const [first] = useState(source);
  const [changed, setChanged] = useState(false);
  const reduced = useReducedMotionSetting();
  if (!changed && source !== first) setChanged(true);
  return <Animated.View key={source} style={[{ gap: space.md }, changed && !reduced && sourceIn]}>{children}</Animated.View>;
}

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
      if (!active || copies.has(owner)) return;
      const next = raw && goalSources.includes(raw.source) && (raw.layout === "cards" || raw.layout === "list") && raw.focus &&
        typeof raw.focus === "object" ? raw : initial;
      // Reopening this tab must not briefly show the default tab and the loading panel.
      copies.set(owner, next);
      setSaved(next);
    }, () => { if (active && !copies.has(owner)) setSaved(initial); });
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
      <SceneTabs label="أنواع الأهداف" icons items={tabs} value={active} onChange={(source) => {
        if (source !== active) sound("tab");
        setChoice({ source, at: target?.at });
        remember({ ...(saved ?? initial), source });
      }} />
      {!saved ? <GoalGalleryWaiting testID="goals-preferences-wait" label="جارٍ تحضير قسم الأهداف" /> : <GoalSourcePane source={active}>
        {render(active, {
          layout: saved.layout,
          focus: focused?.goalId ?? saved.focus[active],
          onFocus: (id) => {
            if (focused) setChoice({ source: active, at: target?.at });
            remember({ ...saved, focus: { ...saved.focus, [active]: id } });
          },
          onLayoutChange: (layout) => remember({ ...saved, layout }),
        }, focused?.goalId)}
      </GoalSourcePane>}
    </>
  );
}
