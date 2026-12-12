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

// Both outcomes are mutually exclusive. Compare the same integer units as the draw.
export function wheelChanceStep(rates: {grand:number;choice:number}[] | undefined, used:number) {
  if (!rates?.[used] || !rates[used+1]) return null;
  const totals=rates.map(r=>Math.round(r.grand*100)+Math.round(r.choice*100));
  if (totals[used+1]<=totals[used]) return null;
  const everyTurn=totals.every((n,i)=>i===0||n>totals[i-1]);
  const options=everyTurn ? rates : rates.slice(used,used+2);
  const grand=options.some(r=>r.grand>0), choice=options.some(r=>r.choice>0);
  const prize=grand && choice ? "الفوز بالجائزة الكبرى أو اختيار هديتكِ بنفسكِ"
    : grand ? "الفوز بالجائزة الكبرى" : "اختيار هديتكِ بنفسكِ";
  return {
    message:(everyTurn?"مع كل دورة مجانية":"في الدورة المجانية التالية")+"، تزيد فرصتكِ في "+prize+"!",
    current:totals[used]/100, next:totals[used+1]/100,
  };
}
