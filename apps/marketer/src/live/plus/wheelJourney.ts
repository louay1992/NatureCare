// The server is authoritative. This projection never manufactures or spends a spin.
export function wheelJourney(w: {
  progress?: number; threshold?: number; granted?: number; used?: number; spins: number;
  bloom?: { max_spins:number; guarantee_at:number } | null;
}) {
  const step = Number(w.threshold ?? 0);
  const total = Math.max(0, Number(w.progress ?? 0));
  const max = w.bloom?.max_spins ?? 1;
  const earned = step > 0 ? Math.min(max, Math.floor(Math.round(total * 100) / Math.round(step * 100))) : 0;
  const target = Math.min(max, earned + 1);
  const missing = Math.max(0, Math.round((target * step - total) * 100) / 100);
  const done = Math.max(0, Math.round((step - missing) * 100) / 100);
  const used = w.used ?? 0;
  const guarantee = w.bloom?.guarantee_at ?? 0;
  return { step, total, earned, target, done, missing, max, used, guarantee, fraction: step > 0 ? done / step : 0,
    held: !!w.bloom && (w.granted ?? 0) > Math.max(used, earned),
    guaranteeNext: !!guarantee && used + 1 === guarantee && w.spins > 0 };
}
export function wheelOdds(prizes: { weight?:number; remaining:number }[]) {
  const weights = prizes.map(p => Math.max(0, Number(p.weight ?? p.remaining)));
  const total = weights.reduce((a,b)=>a+b,0);
  return weights.map(x => total > 0 ? 100*x/total : 0);
}

// Project in hundredths, matching the server's 10,000-unit category draw.
export function turnShares({grand,choice}:{grand:number;choice:number}) {
  const ordinary=10000-Math.round(grand*100)-Math.round(choice*100);
  return {grand,choice,ordinary:ordinary/100,guaranteed:ordinary===0};
}
