import React from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Svg, Defs, LinearGradient, Stop, Path, Rect, Circle } from "react-native-svg";
import { useReduceMotion } from "@naturecare/ui";

// Original 48-unit paths, colour stops, timing and particle trajectories of the approved slider.
const fill = StyleSheet.absoluteFill;
const transform = (scale: number, rotate = 0, translateY = 0) => ({
  transform: [{ translateY }, { scale }, { rotate: `${rotate}deg` as const }],
});
const flame = {
  animationName: {
    from: { transform: [{ skewX: "5deg" }, { scaleX: 0.96 }, { scaleY: 1.08 }] },
    "50%": { transform: [{ skewX: "-4deg" }, { scaleX: 1.04 }, { scaleY: 0.92 }] },
    to: { transform: [{ skewX: "-6deg" }, { scaleX: 0.94 }, { scaleY: 1.05 }] },
  },
  animationDuration: 470,
  animationIterationCount: 5,
  animationDirection: "alternate",
  transformOrigin: "50% 90%",
} as const;
const ember = {
  animationName: { from: transform(0.86), to: transform(1.09) },
  animationDuration: 240,
  animationIterationCount: 9,
  animationDirection: "alternate",
  transformOrigin: "50% 95%",
} as const;
const beam = {
  animationName: { from: transform(1), "27%": transform(1, -17), "57%": transform(1, 11), "80%": transform(1, -4), to: transform(1) },
  animationDuration: 1050,
  transformOrigin: "50% 23%",
} as const;
const shake = {
  animationName: { from: transform(1), "20%": transform(1, -9), "44%": transform(1, 8), "74%": transform(1, -3), to: transform(1) },
  animationDuration: 650,
  animationDelay: 220,
} as const;
const heart = {
  animationName: { from: transform(1), "21%": transform(1.15), "43%": transform(1), "65%": transform(1.15), to: transform(1) },
  animationDuration: 1050,
} as const;
const frame = { width: "100%", height: "100%", viewBox: "0 0 48 48" } as const;
function Art({ index, still, id }: { index: number; still: boolean; id: string }) {
  const ref = "url(#" + id + ")";
  const gradient = (start: string, end: string, mid?: string) => (
    <Defs>
      <LinearGradient id={id} x2="28%" y2="100%">
        <Stop offset="0" stopColor={start} />
        <Stop offset={mid ? ".52" : "0"} stopColor={mid ?? start} />
        <Stop offset="1" stopColor={end} />
      </LinearGradient>
    </Defs>
  );
  if (index === 4) return <>
    <Svg {...frame}>
      <Rect x={7} y={7} width={32} height={35} rx={8} fill="#b995ed"/>
      <Rect x={10} y={10} width={26} height={28} rx={6} fill="#fff"/>
      <Path d="M15 17h12M15 23h6" stroke="#b995ed" strokeLinecap="round" strokeWidth={3}/>
    </Svg>
    <Animated.View style={[fill,!still&&{animationName:{
      from:{transform:[{translateX:4},{translateY:-4},{rotate:"15deg"}]},
      "40%":{transform:[{translateX:-3},{translateY:3},{rotate:"-8deg"}]},
      "80%":{transform:[{translateX:2},{translateY:-2},{rotate:"4deg"}]},
      to:transform(1)},animationDuration:650}]}>
      <Svg {...frame}><Path fill="#7449b3" d="M17 33l2-8L36 8q2-2 4 0l3 3q2 2 0 4L26 32Z"/><Path d="M34 11l6 6" stroke="#e9c2ff" strokeWidth={3}/></Svg>
    </Animated.View>
  </>;
  if (index === 1)
    return (
      <Animated.View style={[fill, !still && flame]}>
        <Svg {...frame}>
          {gradient("#ffac27", "#ec3820", "#ff5c1f")}
          <Path
            fill={ref}
            d="M21 1C35 9 29 16 34 19Q37 17 37 12C50 32 37 46 23 46 11 46 1 36 7 22Q9 17 12 15C11 20 14 22 15 22 14 14 25 12 21 1Z"
          />
        </Svg>
        <Animated.View style={[fill, !still && ember]}>
          <Svg {...frame}>
            <Path fill="#ffbe24" d="M26 14C28 25 14 25 15 32L12 29C9 42 21 46 26 45 39 42 36 30 32 27L31 31C29 27 32 23 26 14Z" />
            <Path fill="#fff5a8" d="M24 28Q24 33 28 36C33 44 19 49 18 40Q17 35 24 28Z" />
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  if (index === 2)
    return (
      <>
        <Svg {...frame}>
          <Path stroke="#087859" strokeLinecap="round" d="M24 6v33M14 41h20" strokeWidth="4" />
        </Svg>
        <Animated.View style={[fill, !still && beam]}>
          <Svg {...frame}>
            {gradient("#3fd29c", "#008962")}
            <Path d="M7 14L24 10L41 14" stroke="#0c906d" fill="none" strokeWidth="3.8" strokeLinecap="round" />
            <Path d="M1 27L8 14l7 13M33 27l7-13 7 13" fill="none" stroke="#229877" strokeLinejoin="round" strokeWidth="1.85" />
            <Path d="M0 26h16c-1 10-15 10-16 0M32 26h16c-1 10-15 10-16 0" fill={ref} />
            <Circle cx="24" cy="10" r="4" fill="#f7c253" />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            fill,
            !still && {
              animationName: { from: transform(0), "65%": transform(1.2), to: transform(1) },
              animationDuration: 490,
              animationDelay: 530,
              animationFillMode: "both",
            },
          ]}
        >
          <Svg {...frame}>
            <Circle cx="24" cy="27" r="10" fill="#f8fff8" />
            <Circle cx="24" cy="27" r="8.5" fill="#079969" />
            <Path d="m20 27 3 3 5-6" fill="none" stroke="white" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" />
          </Svg>
        </Animated.View>
      </>
    );
  if (index === 3)
    return (
      <Animated.View style={[fill, !still && shake]}>
        <Svg {...frame}>
          {gradient("#ffd463", "#ff9617")}
          <Path d="M19 7Q24-1 29 7L46 36Q49 43 41 43H7Q-1 43 2 36Z" fill={ref} stroke="#da7116" strokeWidth="1.4" />
          <Path fill="none" d="M19 12 7 33" stroke="#fff8b6" strokeLinecap="round" strokeWidth="2.5" />
        </Svg>
        <Animated.View
          style={[
            fill,
            !still && {
              animationName: { from: transform(1), "40%": transform(1, 0, -3), to: transform(1) },
              animationDuration: 580,
              animationDelay: 300,
            },
          ]}
        >
          <Svg {...frame}>
            <Path fill="#75360e" d="M21 17q0-4 3-4t3 4l-1 10q-.2 2-2 2t-2-2Z" />
            <Circle fill="#75360e" cx="24" cy="35" r="2.9" />
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  return (
    <Animated.View style={[fill, !still && heart]}>
      <Svg {...frame}>
        {gradient("#78c9ff", "#3876d2")}
        <Path fill={ref} d="M24 43C21 40 4 29 4 16 4 4 18 2 24 13 30 2 44 4 44 16 44 29 27 40 24 43Z" />
        <Path d="M11 17q1-5 6-5" fill="none" stroke="#fff9" strokeWidth="3.1" strokeLinecap="round" />
        <Path fill="none" d="M11 24h7l3-6 5 12 3-6h8" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
}

function Burst({ index, color }: { index: number; color: string }) {
  const ring = (delay: number, ms: number, scale: number) => (
    <Animated.View
      style={[
        fill,
        {
          borderRadius: 32,
          borderWidth: 1.5,
          borderColor: color,
          opacity: 0,
          animationName: { from: { opacity: 0, ...transform(0.85) }, "18%": { opacity: 0.64 }, to: { opacity: 0, ...transform(scale) } },
          animationDuration: ms,
          animationDelay: delay + 175,
        },
      ]}
    />
  );
  const fire = index === 1,
    warning = index === 3;
  return (
    <View style={fill}>
      {ring(index === 2 ? 730 : 0, fire ? 820 : 750, fire ? 1.58 : 1.45)}
      {(index === 0 || warning) && ring(warning ? 370 : 450, 810, 1.43)}
      {Array.from({ length: [0, 14, 2, 6, 0][index] }, (_, k) => {
        const side = k % 2 ? -1 : 1,
          angle = warning ? 20 * (Math.floor(k / 2) - 1) : 0;
        const x = side * (fire ? 21 + 9 * (k % 4) : 25),
          y = fire ? ((k % 3) - 1) * 12 : warning ? angle * 0.48 : -5;
        const at = (dx: number, dy: number, s: number, r: number) => ({
          transform: [{ translateX: dx }, { translateY: dy }, { scale: s }, { rotate: `${r}deg` as const }],
        });
        const star = !warning && (!fire || k % 3 === 0),
          size = star ? 10 : 5;
        const ink = fire ? ["#ff8336", "#ffb318", "#f66520"][k % 3] : color;
        return (
          <Animated.View
            key={k}
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              margin: -size / 2,
              width: warning ? 3 : size,
              height: warning ? 9 : size,
              borderRadius: 6,
              backgroundColor: star ? "transparent" : ink,
              opacity: 0,
              animationName: {
                from: { opacity: 0, ...at(8 * side, 4, 0.5, 0) },
                "16%": { opacity: 1 },
                "47%": { opacity: 0.94, ...at(x, y, 1, warning ? 90 + angle * side : 60) },
                to: { opacity: 0, ...at(x * 1.14, y - (warning ? 0 : 18), 0.25, 115) },
              },
              animationDelay: 175 + (fire ? 54 * k : warning ? 120 : 580),
              animationDuration: fire ? 740 + 80 * (k % 4) : warning ? 570 : 820,
              animationTimingFunction: "ease-out",
            }}
          >
            {star && (
              <Svg width={size} height={size} viewBox="0 0 10 10">
                <Path fill={ink} d="M5 0L6.4 3.6 10 5 6.4 6.4 5 10 3.6 6.4 0 5 3.6 3.6Z" />
              </Svg>
            )}
          </Animated.View>
        );
      })}
    </View>
  );
}
export const ProfitArt = React.memo(function ProfitArt({ index, color, size }: { index: number; color: string; size: number }) {
  const still = useReduceMotion(),
    id = "profit" + React.useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <>
      <Animated.View
        style={[
          { width: size, height: size },
          !still && {
            animationName: { from: { opacity: 0, ...transform(0.42) }, "66%": { opacity: 1, ...transform(1.13) }, to: transform(1) },
            animationDuration: 430,
          },
        ]}
      >
        <Art index={index} still={still} id={id} />
      </Animated.View>
      {!still && <Burst index={index} color={color} />}
    </>
  );
});
