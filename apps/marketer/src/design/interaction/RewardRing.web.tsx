import { Asset } from "expo-asset";
import { jasmineSource } from "../JasmineIcon";
import { rewardProgress } from "./values";
export function RewardRing({ have, want }: { have: number; want: number }) {
  const result = rewardProgress(have, want, true);
  if (!result) return null;
  const { earned, label, ratio, percent } = result;
  const angle = 2 * Math.PI * ratio;
  return (
    <div
      className="goal107"
      role="progressbar"
      aria-label="تقدّم مكافأتي"
      aria-valuemin={0}
      aria-valuemax={want}
      aria-valuenow={earned}
      aria-valuetext={label}
    >
      <svg viewBox="0 0 84 84" aria-hidden="true">
        <circle className="disc107" cx="42" cy="42" r="30" />
        <circle className="trail107" cx="42" cy="42" r="36" />
        <circle
          className="arc107"
          cx="42"
          cy="42"
          r="36"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 * (1 - ratio)}
        />
        {ratio > 0 && <circle className="point107" cx={42 + 36 * Math.sin(angle)} cy={42 - 36 * Math.cos(angle)} r="4.7" />}
      </svg>
      <span aria-hidden="true">
        <img alt="" width={27} height={27} src={Asset.fromModule(jasmineSource("gift")).uri} />
        {percent}%
      </span>
    </div>
  );
}
