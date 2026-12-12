import { rpc } from "../api";

export type Winner = {
  name: string | null;
  rank: number;
  grade: number;
  opportunities: number;
  spins: number;
  paid: number;
  mine: boolean;
  awards: {label:string; count:number}[];
};
export type WheelBoard = {
  podium: Winner[]; rows: Winner[]; total:number; offset:number; limit:number;
  me: Winner | null; ended:boolean; share_first_name: boolean;
};

export const leaderboard = (p_campaign:string,p_offset:number,signal:AbortSignal) =>
  rpc<WheelBoard>("marketer_wheel_leaderboard",{p_campaign,p_offset},signal);
export const setWheelVisibility = (p_visible:boolean) =>
  rpc<boolean>("marketer_wheel_visibility",{p_visible});

export function raceHint(me:Winner|null,leader:Winner|undefined,ceiling:number,ended:boolean) {
  if (!me) return ended ? "ما عندكِ تدويرات مسجّلة بهالحملة." : "دوّري القرص لأول مرة لتدخلي الترتيب.";
  if (me.rank===1) return ended || me.opportunities>=ceiling
    ? "أنتِ بالمركز الأول، مبروك هالإنجاز!" : "أنتِ بالصدارة! كل فرصة جديدة تعزّز مركزكِ.";
  if (!leader || ended) return "توقّف اكتساب الفرص لهذه الحملة.";
  const gap = leader.opportunities - me.opportunities;
  const amount = gap===1 ? "فرصة واحدة" : gap===2 ? "فرصتان" : gap<=10 ? gap+" فرص" : gap+" فرصة";
  return amount+" لتشاركي المركز الأول!";
}
