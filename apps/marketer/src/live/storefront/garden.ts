// The achievement garden's honest maths: which plant is bloomed, which one grows and how far, and what changed since
// the marketer last looked. Pure functions, no React; the drawing lives in gardenArt.ts and ClubGarden.tsx.
//
// One plant per club tier, in tier order. A tier she has reached is a bloomed flower. The tier she is earning grows
// with her progress inside it (seed → sprout → stem → leaves → bud) and blooms the moment she reaches it. Tiers after
// it wait as faint silhouettes.
import { formatQty } from "../../design/format.ts";

export type GardenTier = { id: number; title: string; threshold: number; benefits: string };
export type PlantStatus = "bloomed" | "growing" | "ghost";
export type GardenStage = "seed" | "sprout" | "stem" | "leaves" | "bud" | "flower";
export type GardenPlant = {
  tier: GardenTier;
  index: number;
  status: PlantStatus;
  /** True for the highest tier she has reached: her level now. */
  current: boolean;
  /** 0..1 inside this tier for the growing plant, 1 when bloomed, 0 for a silhouette. */
  progress: number;
  /** The plant's drawing parameter: 0..BLOOM_AT grows the plant to a full bud, BLOOM_AT..1 opens the flower. */
  life: number;
  /** Points still needed to reach this tier (0 once reached). */
  remaining: number;
};
export type GardenEvent =
  | { kind: "first" | "same" }
  | { kind: "gain" | "loss"; delta: number }
  | { kind: "tierUp" | "tierDown"; delta: number; tier: GardenTier };

/** Life at which the bud is fully swollen; the flower only opens beyond it, i.e. once the tier is truly reached. */
export const BLOOM_AT = 0.8;
/** Progress inside a tier from which the bud carries a soft gold glow: the next tier is near. */
export const NEAR_AT = 0.8;

const clamp01 = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0);

export function sortTiers(tiers: readonly GardenTier[] | undefined) {
  return [...(tiers ?? [])]
    .filter((t) => Number.isFinite(t.threshold))
    .sort((a, b) => a.threshold - b.threshold || a.id - b.id);
}

/** How many tiers the points reach. */
export function reachedCount(points: number, tiers: readonly GardenTier[]) {
  return sortTiers(tiers).filter((t) => t.threshold <= points).length;
}

export function gardenPlants(points: number, tiers: readonly GardenTier[] | undefined): GardenPlant[] {
  const sorted = sortTiers(tiers);
  const value = Number.isFinite(points) ? points : 0;
  const growing = sorted.findIndex((t) => t.threshold > value);
  const reached = growing === -1 ? sorted.length : growing;
  return sorted.map((tier, index) => {
    if (index < reached)
      return { tier, index, status: "bloomed", current: index === reached - 1, progress: 1, life: 1, remaining: 0 };
    const remaining = Math.max(0, Math.ceil(tier.threshold - value));
    if (index === growing) {
      const floor = index > 0 ? sorted[index - 1].threshold : Math.min(0, tier.threshold);
      const span = tier.threshold - floor;
      const progress = span > 0 ? Math.min(clamp01((value - floor) / span), 0.999) : 0;
      return { tier, index, status: "growing", current: false, progress, life: progress * BLOOM_AT, remaining };
    }
    return { tier, index, status: "ghost", current: false, progress: 0, life: 0, remaining };
  });
}

/** The visible stage of a plant at a given life. Thresholds match the drawing in gardenArt.ts. */
export function stageOf(life: number): GardenStage {
  if (!(life > 0)) return "seed";
  if (life < 0.08) return "sprout";
  if (life < 0.18) return "stem";
  if (life < 0.5) return "leaves";
  if (life < 1) return "bud";
  return "flower";
}
/** Stage of the growing plant for a progress (0..1) inside its tier; 1 means the tier is reached. */
export const progressStage = (progress: number) => stageOf(progress >= 1 ? 1 : clamp01(progress) * BLOOM_AT);

/** What changed between the points she last saw and the points now. */
export function gardenEvent(previous: number | null | undefined, next: number, tiers: readonly GardenTier[] | undefined): GardenEvent {
  if (previous == null || !Number.isFinite(previous)) return { kind: "first" };
  if (!Number.isFinite(next) || previous === next) return { kind: "same" };
  const sorted = sortTiers(tiers);
  const before = reachedCount(previous, sorted), after = reachedCount(next, sorted);
  const delta = next - previous;
  if (after > before) return { kind: "tierUp", delta, tier: sorted[after - 1] };
  if (after < before) return { kind: "tierDown", delta, tier: sorted[before - 1] };
  return { kind: delta > 0 ? "gain" : "loss", delta };
}

/** «نقطة» with the Arabic count rules, digits in Latin as everywhere in the app. */
export function pointsWord(n: number) {
  const v = Math.abs(Math.round(Number.isFinite(n) ? n : 0));
  if (v === 1) return "نقطة واحدة";
  if (v === 2) return "نقطتان";
  const rest = v % 100;
  return `${formatQty(v)} ${rest >= 3 && rest <= 10 ? "نقاط" : "نقطة"}`;
}

export const percent = (progress: number) => Math.floor(clamp01(progress) * 100);

/** One spoken summary of the garden for screen readers. */
export function gardenSummary(plants: GardenPlant[], fallbackProgress: number, personalTarget = false) {
  if (personalTarget || !plants.length)
    return `حديقة إنجازك: ${percent(fallbackProgress)}% ${personalTarget ? "من هدفك الحالي" : "نحو المستوى التالي"}`;
  const current = plants.find((p) => p.current);
  const growing = plants.find((p) => p.status === "growing");
  if (!growing) return `حديقة إنجازك: أزهرت كل المستويات، أنتِ في ${current?.tier.title ?? plants[plants.length - 1].tier.title}`;
  return `حديقة إنجازك: المستوى ${current?.tier.title ?? "بداية"}، ${percent(growing.progress)}% نحو ${growing.tier.title}، باقي ${pointsWord(growing.remaining)}`;
}

/** The short status under a plant and in its sheet. */
export function plantStatus(plant: GardenPlant) {
  if (plant.status === "bloomed") return plant.current ? "مستواكِ الحالي" : "مكتمل";
  if (plant.status === "growing") return `تنمو الآن · باقي ${pointsWord(plant.remaining)}`;
  return `القادم · عند ${pointsWord(plant.tier.threshold)}`;
}
export function plantLabel(plant: GardenPlant) {
  return `${plant.tier.title}، ${plantStatus(plant).replace(" · ", "، ")}`;
}

/** How a step moves through time. "linear" when the geometry already carries the easing (the bloom), so the two
 * never compound into a snap. */
export type StepCurve = "out" | "inOut" | "linear";
/** Life over time for one plant: start at `from`, then each step moves to `to`, beginning `at` ms after the start. */
export type PlantScript = {
  from: number;
  steps: { at: number; to: number; ms: number; curve?: StepCurve }[];
  /** Continue from wherever the plant is now (a change while she is on the screen) instead of jumping to `from`. */
  retarget?: boolean;
  /** When a water drop starts falling onto this plant. */
  drop?: number;
  /** One gentle sway (points gained) or droop (points lowered). */
  sway?: { at: number; kind: "gain" | "loss" };
  /** When gold pollen bursts from the flower that just opened. */
  burst?: number;
};
export const GARDEN_TIMING = {
  arrive: 820, dropAt: 480, fall: 380, splash: 320, grow: 560, bloom: 720, bloomStagger: 140, burstAfter: 280,
  burst: 1000, sprout: 300, sway: 400, swayDamping: 0.65, loss: 480, droop: 600, glow: 200, climb: 300,
} as const;
/** A duration-based spring keeps moving for about 1.5 × its perceptual duration (Reanimated's withSpring docs). */
export const SWAY_SETTLE = Math.round(GARDEN_TIMING.sway * 1.5);
export type GardenChange = { at: number; ms: number; curve: StepCurve };
export type GardenTimeline = {
  event: GardenEvent;
  scripts: PlantScript[];
  celebrate: { at: number; tier: GardenTier } | null;
  before: GardenPlant[];
  after: GardenPlant[];
  arrive: boolean;
  /** When and how the change itself moves (the trail follows it exactly). */
  change: GardenChange | null;
};

/** The motion of every plant for one screen arrival (`arrive`) and/or one change of points, and when to celebrate. */
export function gardenScripts(previous: number | null, points: number, tiers: readonly GardenTier[] | undefined, arrive: boolean): GardenTimeline {
  const T = GARDEN_TIMING;
  const event = gardenEvent(previous, points, tiers);
  const changed = event.kind !== "first" && event.kind !== "same";
  const before = gardenPlants(changed ? previous! : points, tiers);
  const after = gardenPlants(points, tiers);
  const scripts: PlantScript[] = before.map((plant) => {
    const grows = arrive && plant.status === "growing" && plant.life > 0;
    return { from: grows ? 0 : plant.life, steps: grows ? [{ at: 0, to: plant.life, ms: T.arrive }] : [], retarget: !arrive };
  });
  let celebrate: GardenTimeline["celebrate"] = null, change: GardenChange | null = null;
  if (event.kind === "first" || event.kind === "same") return { event, scripts, celebrate, before, after, arrive, change };
  const growingBefore = before.findIndex((p) => p.status === "growing");
  const growingAfter = after.findIndex((p) => p.status === "growing");
  if (event.kind === "gain" || event.kind === "tierUp") {
    const dropAt = arrive ? T.dropAt : 0, land = dropAt + T.fall;
    change = { at: land, ms: T.grow, curve: "out" };
    const newTier = event.kind === "tierUp" ? event.tier.id : null;
    // One drop per visit: a change while she watches continues the plant without a second drop.
    if (growingBefore >= 0 && arrive) scripts[growingBefore].drop = dropAt;
    let opened = 0;
    for (let i = 0; i < after.length; i++) {
      const plant = after[i];
      if (plant.life === before[i].life) continue;
      if (newTier == null) {
        scripts[i].steps.push({ at: land, to: plant.life, ms: T.grow });
        scripts[i].sway = { at: land, kind: "gain" };
      } else if (plant.status === "bloomed") {
        const at = land + opened++ * T.bloomStagger;
        // Linear time: the petal geometry eases the opening itself.
        scripts[i].steps.push({ at, to: 1, ms: T.bloom, curve: "linear" });
        if (plant.tier.id === newTier) { scripts[i].burst = at + T.burstAfter; celebrate = { at: at + T.burstAfter, tier: plant.tier }; }
      } else scripts[i].steps.push({ at: land + T.sprout + opened * T.bloomStagger, to: plant.life, ms: T.grow });
    }
  } else {
    const at = arrive ? T.arrive + 120 : 0;
    change = { at, ms: T.loss, curve: "inOut" };
    after.forEach((plant, i) => {
      if (plant.life !== before[i].life) scripts[i].steps.push({ at, to: plant.life, ms: T.loss, curve: "inOut" });
    });
    const droop = growingAfter >= 0 ? growingAfter : growingBefore;
    if (droop >= 0) scripts[droop].sway = { at, kind: "loss" };
  }
  return { event, scripts, celebrate, before, after, arrive, change };
}

/** A tier up that has not been celebrated yet (she left mid-animation, or the points changed again before the bloom)
 * is carried into the next timeline; one already celebrated is never celebrated twice. */
export function carryCelebration(timeline: GardenTimeline, pending: GardenTier | null, fired: ReadonlySet<number>): GardenTimeline {
  const scripts = timeline.scripts.map((s) => ({ ...s }));
  let celebrate = timeline.celebrate;
  if (celebrate && fired.has(celebrate.tier.id)) {
    const i = timeline.after.findIndex((p) => p.tier.id === celebrate!.tier.id);
    if (i >= 0) delete scripts[i].burst;
    celebrate = null;
  }
  if (!celebrate && pending && !fired.has(pending.id)) {
    const i = timeline.after.findIndex((p) => p.tier.id === pending.id && p.status === "bloomed");
    if (i >= 0) {
      const bloom = scripts[i].steps.find((step) => step.to === 1);
      const at = bloom ? bloom.at + GARDEN_TIMING.burstAfter : 0;
      scripts[i].burst = at;
      celebrate = { at, tier: pending };
    }
  }
  return { ...timeline, scripts, celebrate };
}

/** When the last movement of a timeline ends: the moment the new points count as seen. */
export function timelineEnd(timeline: GardenTimeline) {
  const T = GARDEN_TIMING;
  let end = timeline.arrive && timeline.after.length > 1 ? T.arrive : 0;
  if (timeline.change) end = Math.max(end, timeline.change.at + timeline.change.ms);
  for (const s of timeline.scripts) {
    for (const step of s.steps) end = Math.max(end, step.at + step.ms);
    if (s.drop != null) end = Math.max(end, s.drop + T.fall + T.splash);
    if (s.burst != null) end = Math.max(end, s.burst + T.burst);
    if (s.sway) end = Math.max(end, s.sway.at + (s.sway.kind === "gain" ? SWAY_SETTLE : T.droop));
  }
  return end;
}

/** The plant's `life` as timed segments (wait, then move to `to` over `ms`). A change that arrives before the plant has
 * reached the script's start (a refresh during the arrival) uses the first wait to finish the climb instead of
 * freezing, and a linear step (the bloom) runs linear only from BLOOM_AT, where the petal geometry takes the easing
 * over; below it, the bud still swells on the ease-out. */
export type LifeSegment = { wait: number; to: number; ms: number; curve: StepCurve };
export function lifeSegments(script: PlantScript, current: number): LifeSegment[] {
  const out: LifeSegment[] = [];
  let clock = 0, value = script.retarget ? current : script.from;
  const first = script.steps[0];
  if (script.retarget && first && first.at > 0 && value < script.from - 0.001) {
    const ms = Math.min(first.at, GARDEN_TIMING.climb);
    out.push({ wait: 0, to: script.from, ms, curve: "out" });
    clock = ms;
    value = script.from;
  }
  for (const step of script.steps) {
    let wait = Math.max(0, step.at - clock);
    const curve = step.curve ?? "out";
    if (curve === "linear" && value < BLOOM_AT && step.to > BLOOM_AT) {
      const head = Math.round(step.ms * (BLOOM_AT - value) / (step.to - value));
      out.push({ wait, to: BLOOM_AT, ms: head, curve: "out" });
      out.push({ wait: 0, to: step.to, ms: step.ms - head, curve: "linear" });
      wait = 0;
    } else out.push({ wait, to: step.to, ms: step.ms, curve });
    clock = step.at + step.ms;
    value = step.to;
  }
  return out;
}

/** The sentence above the garden, from the growing plant's stage. */
export function gardenHeadline(plants: GardenPlant[]) {
  const growing = plants.find((p) => p.status === "growing");
  if (!growing) return plants.length ? "أزهرت حديقتك كاملة" : "بداية تنمو معكِ";
  const name = growing.tier.title;
  const stage = progressStage(growing.progress);
  if (stage === "seed") return `بذرة ${name} في التربة`;
  if (stage === "sprout" || stage === "stem") return `${name} تنبت`;
  if (stage === "leaves") return `${name} تكبر`;
  return growing.progress >= NEAR_AT ? `برعم ${name} على وشك التفتح` : `برعم ${name} يتكوّن`;
}
