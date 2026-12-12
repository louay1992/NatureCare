import React, { useId } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Defs, G, Path, RadialGradient, Stop } from "react-native-svg";
import { formatQty } from "../../design/format";
import { usePalette } from "../../design/Theme";
import { Enamel, metals as m, PrizeMiniature } from "./WheelPrizeArt";
import type { WheelPrize, Season } from "./rewardWheel";
import type { wheelSectors } from "./wheelSectors";

export type WheelSeason = Season;
type Wedge = ReturnType<typeof wheelSectors<WheelPrize>>[number];
const frame = { width: "100%", height: "100%", viewBox: "0 0 360 360" } as const;
const labels = { cash: "رصيد", points: "نقاط", delivery_min: "توصيل", gift_min: "هدية", product_delivery: "منتج", invoice_percent: "نسبة", product_amount: "خصم", product_credit: "قسيمة" };
const colors = {
  emerald: ["#048462", "#025341", m.snow],
  vanilla: ["#FFFDF4", "#F8E0A4", m.pine],
  ruby: ["#BE3659", "#8F214F", m.snow],
  peach: ["#FFF4DC", "#FFB698", "#522234"],
  iris: ["#7854BD", "#483187", m.snow],
  mint: ["#EDFFF3", "#93E4D4", m.pine],
  marine: ["#117495", "#12436F", m.snow],
  lilac: ["#FFF5FF", "#DCC3F8", "#482A62"],
  trophy: ["#FFF5B0", "#FFC44C", "#493006"],
  indigo: ["#464083", "#21204D", m.snow],
  ice: ["#F8FFFF", "#ACDBFF", "#153654"],
  peacock: ["#007B7C", "#005160", m.snow],
};
const seasonTones = {
  classic: ["emerald", "vanilla", "ruby", "mint", "iris", "peach", "marine", "lilac"],
  ramadan: ["indigo", "vanilla", "peacock", "lilac", "iris", "mint", "marine", "vanilla"],
  eid: ["ruby", "vanilla", "iris", "mint", "peacock", "peach", "emerald", "lilac"],
  winter: ["marine", "ice", "iris", "lilac", "indigo", "mint", "peacock", "vanilla"],
} as const;

function polar(radius: number, degrees: number) {
  const radians = degrees * Math.PI / 180;
  return { x: 180 + radius * Math.sin(radians), y: 180 - radius * Math.cos(radians) };
}
function tone(s: Wedge, season: WheelSeason) {
  const list = seasonTones[season];
  return colors[s.prize.role === "grand" ? "trophy" : s.prize.role === "choice" ? "iris" : list[s.rank % list.length]];
}
function usePaintId() {
  return "bloom" + useId().replace(/[^a-zA-Z0-9]/g, "");
}

export const WheelRim = React.memo(function WheelRim() {
  const c = usePalette();
  const id = usePaintId();
  const metal = `url(#${id}foil)`;
  return <Svg {...frame}>
    <Enamel id={id} />
    <Defs>
      <RadialGradient id={id + "pearl"} cx="44%" cy="40%" rx="54%" ry="54%">
        <Stop offset="0" stopColor={m.snow} /><Stop offset=".55" stopColor={m.glint} />
        <Stop offset=".8" stopColor={m.light} /><Stop offset="1" stopColor={m.copper} />
      </RadialGradient>
    </Defs>
    <Circle cx="180" cy="184" r="174" fill={m.shadow} opacity={.23} />
    <Circle cx="180" cy="182" r="173" fill={m.edge} />
    <Circle cx="180" cy="179" r="173" fill={metal} stroke={m.glint} strokeWidth={1.2} />
    <Circle cx="180" cy="180" r="168" fill={c.heroFrom} stroke={m.edge} strokeWidth={1.5} />
    <Circle cx="180" cy="180" r="165.5" fill="none" stroke={metal} strokeWidth={.85} />
    <Circle cx="180" cy="180" r="154" fill={metal} stroke={m.glint} strokeWidth={1.2} />
    {Array.from({ length: 32 }, (_, index) => {
      const p = polar(160, index * 11.25);
      const q = polar(160, index * 11.25 + 5.625);
      return <G key={index}>
        <Circle cx={p.x} cy={p.y} r={4} fill={`url(#${id}pearl)`} />
        <Circle cx={q.x} cy={q.y} r={1.65} fill={m.gold} />
      </G>;
    })}
  </Svg>;
});

const FACE = 150;

export const WheelFace = React.memo(function WheelFace({ slices, season, hidden, unit }: {
  slices: readonly Wedge[]; season: WheelSeason; hidden: boolean; unit: number;
}) {
  const id = usePaintId();
  const c = usePalette();
  // An inscribed disc keeps the drawings upright rather than making her turn her
  // phone for the bottom labels. At narrow angles the full legend carries the text.
  const tiles = slices.map(s => {
    const { prize, start, end, mid, room } = s;
    const pos = polar(99, mid);
    const name = prize.role === "grand" ? "الكبرى" : prize.role === "choice" ? "اختاري" : labels[prize.kind];
    const short = prize.role === "choice" || hidden && prize.kind !== "points" ||
      ["delivery_min", "gift_min", "product_delivery"].includes(prize.kind);
    const value = short ? "" : formatQty(prize.value) + (prize.kind === "invoice_percent" ? "٪" : "");
    const full = room >= 34;
    const labeled = room >= 26 && unit * room >= 18;
    const showValue = full && value && value.length <= (room > 40 ? 9 : 7);
    const size = !labeled ? room * 1.32 : full ? room * .90 : room * .88;
    const a = polar(FACE, start);
    const b = polar(FACE, end);
    const d = `M180 180 L${a.x} ${a.y} A150 150 0 ${s.sweep > 180 ? 1 : 0} 1 ${b.x} ${b.y}Z`;
    const top = pos.y - (showValue ? .92 * room : labeled ? .78 * room : size / 2);
    return { ...s, name, d, pos, size, labeled, value: showValue ? value : "", top, tones: tone(s, season) };
  });

  return <>
    <Svg {...frame}>
      <Enamel id={id} />
      <Defs>
        {tiles.map(({ rank, tones }) => <RadialGradient key={rank} id={id + "s" + rank} gradientUnits="userSpaceOnUse" cx="180" cy="180" rx="150" ry="150">
          <Stop offset="0" stopColor={tones[1]} /><Stop offset=".27" stopColor={tones[1]} />
          <Stop offset=".65" stopColor={tones[0]} /><Stop offset=".95" stopColor={tones[1]} />
          <Stop offset="1" stopColor={tones[1]} />
        </RadialGradient>)}
      </Defs>
      <Circle cx="180" cy="180" r={FACE} fill={c.heroFrom} />
      {!tiles.length && <G stroke={m.light} strokeWidth={1.3} fill="none">
        {Array.from({ length: 16 }, (_, i) =>
          <Path key={i} d="M180 153Q144 104 180 43Q216 104 180 153Z"
            opacity={.22} transform={`rotate(${i * 22.5} 180 180)`} />)}
        <Circle cx={180} cy={180} r={127} opacity={.4} />
        <Path d="M67 243H293L269 281H91Z" fill={m.shadow} />
        <Path d="M166 86H194V107H166ZM171 86V78A9 9 0 1 1 189 78V86" strokeWidth={3.4} />
        <Circle cx={180} cy={96} r={2} fill={m.light} />
      </G>}
      {tiles.map(({ prize, rank, d, sweep }) => {
        const fill = `url(#${id}s${rank})`;
        return tiles.length === 1 ? <Circle key={prize.id} cx="180" cy="180" r={FACE} fill={fill} /> :
          <Path key={prize.id} d={d} fill={fill} stroke={m.light} strokeWidth={Math.min(1.1, sweep * .18)} />;
      })}
      {tiles.length===1 && <G fill="none" stroke={m.light} strokeWidth={1.4}>
        {[0,1].map(i=><G key={i} opacity={0.83} transform={i ? "translate(360 0) scale(-1 1)" : undefined}>
          <Path d="M133 277Q42 221 82 118"/>
          {Array.from({length:7},(_,k)=><Path key={k} d="M70 166Q36 150 58 127Q60 149 70 166Q64 137 91 130Q91 151 70 166" transform={`rotate(${20-k*13} 180 180)`} fill={m.light} strokeWidth={0} />)}
        </G>)}
        <Path d="M116 263H244M134 271H226" opacity={.6}/>
      </G>}
      <Circle cx="180" cy="180" r="149" fill="none" stroke={m.edge} opacity={.35} strokeWidth={2} />
      <Circle cx="180" cy="180" r="145" fill="none" stroke={m.glint} opacity={.52} strokeWidth={1.1} />
      {tiles.map(({ prize, pos, top, size }) => size >= 8 && <G key={prize.id}
        transform={`translate(${pos.x - size / 2} ${top}) scale(${size / 40})`}>
        <PrizeMiniature prize={prize} id={id} />
      </G>)}
    </Svg>
    {tiles.length===1 && <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label,{
      position:"absolute", left:100*unit, width:160*unit, top:269*unit,
      fontSize:17*unit,lineHeight:28*unit,color:tiles[0].tones[2],
    }]}>مضمونة 100٪</Text>}
    {!tiles.length && <Text allowFontScaling={false} testID="reward-wheel-empty"
      numberOfLines={1} adjustsFontSizeToFit style={[s.label, {
        position: "absolute", top: 247 * unit, left: 92 * unit, width: 176 * unit,
        fontSize: 16 * unit, lineHeight: 28 * unit, color: m.glint,
      }]}>لا جوائز متاحة حالياً</Text>}
    {/* SVG text cannot shape the Arabic runs reliably on Android. These native
        labels share the same square coordinates and the same rotating layer. */}
    {tiles.map(({ prize, pos, name, value, tones, labeled, room, top, size }) => {
      if (!labeled) return null;
      const w = room * 1.62 * unit;
      const font = Math.min(room * .43, 18) * unit;
      return <View key={prize.id} testID={`reward-wheel-label-${prize.id}`} style={[s.text, {
        left: pos.x * unit - w / 2, width: w, top: (top + size - 1.8) * unit,
      }]}>
        <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label, {
          color: tones[2], fontSize: font, lineHeight: font * 1.26,
        }]}>{name}</Text>
        {!!value && <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label, {
          color: tones[2], fontSize: Math.min(font * .85, w / (value.length * .58)), lineHeight: font * 1.01,
        }]}>{value}</Text>}
      </View>;
    })}
  </>;
});

/** A brief glint on the arc below the pin. It never changes the displayed odds. */
export const WheelGlint = React.memo(function WheelGlint({ sweep }: { sweep: number }) {
  const a = polar(148, -sweep / 2);
  const b = polar(148, sweep / 2);
  return <Svg {...frame}>
    {sweep < 360 ? <Path d={`M${a.x} ${a.y}A148 148 0 ${sweep > 180 ? 1 : 0} 1 ${b.x} ${b.y}`}
      stroke={m.snow} fill="none" strokeWidth={4} /> :
      <Circle cx="180" cy="180" r="148" fill="none" strokeWidth={4} stroke={m.snow} />}
    {[-1, 1].map(side => <G key={side} transform={`translate(${180 + side * 29} 22)`}>
      <Path d="M0 -10Q1 -1 8 0Q1 1 0 10Q-1 1 -8 0Q-1 -1 0 -10Z" fill={m.snow} stroke={m.gold} strokeWidth={.7} />
    </G>)}
  </Svg>;
});

export const WheelHub = React.memo(function WheelHub() {
  const id = usePaintId();
  const metal = `url(#${id}foil)`;
  return <Svg width="100%" height="100%" viewBox="0 0 92 92">
    <Enamel id={id} />
    <Circle cx={46} cy={48} r={44} fill={m.shadow} opacity={.32} />
    <Circle cx={46} cy={46} r={42} fill={metal} stroke={m.edge} strokeWidth={1.75} />
    <Circle cx={46} cy={46} r={37} fill={m.pine} stroke={m.glint} strokeWidth={1.2} />
    <Circle cx={46} cy={46} r={33.5} fill={m.glint} stroke={metal} strokeWidth={2.5} />
  </Svg>;
});

export const WheelPin = React.memo(function WheelPin() {
  const id = usePaintId();
  return <Svg width="100%" height="100%" viewBox="0 0 44 48">
    <Enamel id={id} />
    <Path d="M4 21A18 18 0 1 1 40 21Q39 27 22 47Q5 27 4 21Z" fill={m.shadow} opacity={.26} />
    <Path d="M5 18A17 17 0 1 1 39 18Q39 25 22 44Q5 25 5 18Z" fill={`url(#${id}foil)`} stroke={m.edge} strokeWidth={1.5} />
    <Path d="M9 18A13 13 0 1 1 35 18Q35 23 22 38Q9 23 9 18Z" fill={`url(#${id}berry)`} stroke={m.glint} strokeWidth={1.3} />
    <Path d="M22 8 24.5 15.5 32 18 24.5 20.5 22 29 19.5 20.5 12 18 19.5 15.5Z" fill={m.glint} />
  </Svg>;
});

const s = StyleSheet.create({
  text: { position: "absolute" },
  label: { fontFamily: "ArabicBold", textAlign: "center", writingDirection: "rtl", includeFontPadding: false },
});
