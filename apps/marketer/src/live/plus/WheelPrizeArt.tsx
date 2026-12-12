import React, { useId } from "react";
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from "react-native-svg";

// Miniatures share the metal, enamel and edge colours with the dial. All paths
// are in a 40x40 box so the same illustration can sit in the legend or receipt.
export const metals = {
  edge: "#7A4016", copper: "#BE6F27", gold: "#F4B847", light: "#FFE6A0", glint: "#FFFBE3",
  mint: "#66F1C1", teal: "#019D84", pine: "#074638", shadow: "#062A2B",
  rose: "#FF6768", cherry: "#AE214D", lilac: "#EBB5FF", purple: "#6A35C8", snow: "#FFFFFF",
};
const m = metals;
type Emblem = { kind: string; role?: string | null; prize_id?: string; choice_pending?: boolean };

export function WheelPrizeArt({ prize, size = 36 }: { prize: Emblem; size?: number }) {
  const id = `emblem${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return <Svg width={size} height={size} viewBox="0 0 40 40" accessible={false}>
    <Enamel id={id} />
    <PrizeMiniature id={id} prize={prize} />
  </Svg>;
}

export function Enamel({ id }: { id: string }) {
  return <Defs>
    <LinearGradient id={id + "foil"} x1="18%" y1="0%" x2="82%" y2="100%">
      <Stop offset="0" stopColor={m.copper} /><Stop offset=".18" stopColor={m.light} />
      <Stop offset=".31" stopColor={m.glint} /><Stop offset=".49" stopColor={m.gold} />
      <Stop offset=".69" stopColor={m.copper} /><Stop offset=".9" stopColor={m.light} />
      <Stop offset="1" stopColor={m.gold} />
    </LinearGradient>
    {([["sun", m.glint, m.gold, m.copper], ["jade", m.mint, m.teal, m.pine],
       ["berry", "#FFE0BB", m.rose, m.cherry], ["plum", m.lilac, "#AF73FE", m.purple]] as const).map(([name, a, b, c]) =>
      <LinearGradient key={name} id={id + name} x1="22%" y1="0%" x2="67%" y2="100%">
        <Stop offset="0" stopColor={a} /><Stop offset=".48" stopColor={b} /><Stop offset="1" stopColor={c} />
      </LinearGradient>)}
  </Defs>;
}

export function PrizeMiniature({ id, prize }: { id: string; prize: Emblem }) {
  const paint = (name: string) => `url(#${id}${name})`;
  const gold = paint("foil");
  const ruby = paint("berry");
  const jade = paint("jade");
  const plum = paint("plum");
  const sun = paint("sun");
  const ink = m.shadow;
  const highlight = m.glint;
  const face = () => {
    if (prize.role === "grand" && !prize.prize_id) return <>
      <Path d="M7 29 3 11 13 17 20 5 27 17 37 11 33 29Z" fill={gold} />
      <Path d="M7 29H33V34H7Z" fill={sun} />
      <Path d="M20 13 25 20 20 27 15 20Z" fill={ruby} stroke={m.edge} />
      <Path d="M8 18 11 24 M32 18 29 24" stroke={highlight} />
      {[[4, 10], [20, 5], [36, 10]].map(([x, y]) => <Circle key={x} cx={x} cy={y} r={2.6} fill={sun} />)}
    </>;
    if ((prize.role === "choice" && (!prize.prize_id || prize.choice_pending)) || prize.kind === "gift_min") {
      const box = prize.role === "choice" && (!prize.prize_id || prize.choice_pending) ? plum : ruby;
      return <>
        <Path d="M6 16H34V32Q34 36 30 36H10Q6 36 6 32Z" fill={box} />
        <Path d="M20 13C-6 13 15-9 20 12C25-9 46 13 20 13Z" fill={gold} />
        <Path d="M20 13 13 8M20 13 27 8" stroke={m.edge} />
        <Path d="M4 13H36V21H4Z" fill={box} />
        <Path d="M16.5 13H23.5V36H16.5Z" fill={gold} stroke={m.edge} strokeWidth={1} />
        <Path d="M7 15H14 M10 25V31" stroke={highlight} opacity={.75} />
      </>;
    }
    if (prize.kind === "cash") return <>
      <G transform="rotate(-10 20 20)">
        <Path d="M3 8H36V29H3Z" fill={sun} />
        <Path d="M3 12H36V33H3Z" fill={jade} />
        <Path d="M7 19Q10 19 10 16H29Q29 19 32 19V26Q29 26 29 29H10Q10 26 7 26Z" fill={m.mint} stroke={m.pine} strokeWidth={1.2} />
        <Circle cx={19.5} cy={22.5} r={6.6} fill={sun} stroke={m.pine} />
        <Path d="M19.5 18.5 22 22.5 19.5 26.5 17 22.5Z" fill={m.edge} stroke="none" />
      </G>
    </>;
    if (prize.kind === "points") return <>
      <Circle cx={20} cy={21} r={16.5} fill={gold} />
      <Circle cx={20} cy={21} r={12.9} fill={sun} stroke={m.edge} strokeWidth={1.2} />
      <Path d="M20 11 23 17 30 18 25 23 26 30 20 26 14 30 15 23 10 18 17 17Z" fill={highlight} stroke={m.edge} strokeWidth={1.25} />
      <Path d="M29 5 35 11M9 32 13 35" stroke={m.glint} />
    </>;
    if (prize.kind === "delivery_min") return <>
      <Path d="M23 14H31L37 22V30H21Z" fill={ruby} />
      <Path d="M27 17H30L34 23H27Z" fill={m.snow} strokeWidth={1.2} />
      <Path d="M5 8H24V30H5Z" fill={sun} />
      <Path d="M2 14H13M1 19H10M4 24H8" stroke={ink} strokeWidth={2.6} />
      {[11, 30].map(x => <Circle key={x} cx={x} cy={30} r={4.2} fill={m.snow} strokeWidth={3} />)}
    </>;
    if (prize.kind === "product_delivery") return <>
      <Path d="M7 9 9 34H31L33 9Z" fill={jade} />
      <Path d="M13 13V10A7 7 0 0 1 27 10V13" stroke={m.edge} strokeWidth={4} fill="none" />
      <Path d="M13 13V10A7 7 0 0 1 27 10V13" stroke={m.light} strokeWidth={2.3} fill="none" />
      <Path d="M17 27Q12 19 26 17Q29 29 17 27M16 30 22 22" fill={gold} stroke={m.pine} strokeWidth={1.3} />
    </>;
    if (prize.kind === "product_credit") return <>
      <Path d="M4 9H36V16C30 16 30 25 36 25V32H4V25C10 25 10 16 4 16Z" fill={plum} />
      <Path d="M20 12 26 20 20 28 14 20Z" fill={gold} />
      <Path d="M9 12H12 M28 28H31" stroke={m.snow} />
    </>;
    return <G transform="rotate(-12 20 20)">
      <Path d="M4 9Q4 5 8 5H24L37 20 24 35H8Q4 35 4 31Z" fill={prize.kind === "invoice_percent" ? ruby : jade} />
      <Circle cx={29} cy={20} r={2.5} fill={highlight} />
      {prize.kind === "invoice_percent" ? <>
        <Path d="M10 27 21 13" stroke={highlight} strokeWidth={3} />
        <Circle cx={11} cy={14} r={2.7} fill={highlight} stroke="none" />
        <Circle cx={20} cy={26} r={2.7} fill={highlight} stroke="none" />
      </> : <Path d="M10 20H22" stroke={highlight} strokeWidth={4.5} />}
    </G>;
  };
  return <G stroke={ink} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round">{face()}</G>;
}
