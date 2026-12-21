import React, { useEffect, useState } from "react";
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { usePalette } from "../../design/Theme";
import { Txt } from "../../design/kit";

const petals = [
  require("./art/leaf0.webp"),
  require("./art/leaf1.webp"),
  require("./art/leaf2.webp"),
  require("./art/leaf3.webp"),
  require("./art/leaf4.webp"),
  require("./art/leaf5.webp"),
  require("./art/leaf6.webp"),
  require("./art/leaf7.webp"),
];
const characters = {
  zahra: {
    name: "زَهرة",
    body: require("./art/z-body.webp"),
    head: require("./art/z-head.webp"),
    hand: require("./art/z-hand.webp"),
    blink: require("./art/z-blink.webp"),
    face: require("./art/z-face.webp"),
    neck: "49.1% 54.8%",
    elbow: "61.1% 64.7%",
  },
  warda: {
    name: "وَردة",
    body: require("./art/r-body.webp"),
    head: require("./art/r-head.webp"),
    hand: require("./art/r-hand.webp"),
    blink: require("./art/r-blink.webp"),
    face: require("./art/r-face.webp"),
    neck: "51.9% 54.8%",
    elbow: "39.6% 66.4%",
  },
};
export type Plan = keyof typeof characters;
export function Face({ plan }: { plan: Plan }) {
  return <Image source={characters[plan].face} style={{ width: 48, height: 48 }} accessible={false} />;
}
const layer = { ...StyleSheet.absoluteFill, width: "100%" as const, height: "100%" as const };
type Mood = "hello" | "clarify" | "working" | "done";
export function Flower({ plan, reduced, mood, size }: { plan: Plan; reduced: boolean; mood: Mood; size: number }) {
  const rig = characters[plan];
  const [replay, setReplay] = useState(0);
  const [phase] = useState(() => new Animated.Value(0));
  const opening = mood === "hello";
  useEffect(() => {
    phase.stopAnimation();
    phase.setValue(reduced ? 1 : 0);
    if (reduced) return;
    const move = Animated.timing(phase, {
      toValue: 1,
      duration: opening ? 1850 : 1100,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== "web",
      isInteraction: false,
    });
    const animation = mood === "working" ? Animated.loop(move) : move;
    animation.start();
    return () => animation.stop();
  }, [phase, mood, reduced, opening, replay]);
  const turn = (outputRange: number[]) =>
    phase.interpolate({
      inputRange: outputRange.map((_, i) => i / (outputRange.length - 1)),
      outputRange: outputRange.map((n) => (plan === "warda" ? -n : n) + "deg"),
    });
  const head = mood === "clarify" ? [0, -6, -3, -5] : mood === "done" ? [0, 6, -3, 3, 0] : [0, 0, -3, 4, 0];
  return (
    <Pressable
      disabled={reduced}
      onPress={() => setReplay((n) => n + 1)}
      accessibilityRole="button"
      accessibilityLabel={rig.name + (reduced ? "" : "، أعيدي الحركة")}
      style={({ pressed }) => ({ width: size, height: size, alignSelf: "center", opacity: pressed ? 0.78 : 1 })}
    >
      {opening &&
        !reduced &&
        petals.map((asset, i) => (
          <Animated.Image
            key={i}
            source={asset}
            style={[
              layer,
              {
                opacity: phase.interpolate({
                  inputRange: [0, 0.02 + i * 0.02, 0.17 + i * 0.02, 0.38, 0.56, 1],
                  outputRange: [0, 0, 1, 1, 0, 0],
                }),
                transform: [
                  {
                    scale: phase.interpolate({
                      inputRange: [0, 0.21 + i * 0.02, 0.57, 1],
                      outputRange: [0.3, 0.77, 1.08, 1.08],
                    }),
                  },
                ],
              },
            ]}
          />
        ))}
      <Animated.View
        style={[
          layer,
          !reduced && opening
            ? {
                opacity: phase.interpolate({ inputRange: [0, 0.29, 0.47, 1], outputRange: [0, 0, 1, 1] }),
                transform: [
                  {
                    scale: phase.interpolate({
                      inputRange: [0, 0.31, 0.52, 0.67, 1],
                      outputRange: [0.65, 0.65, 1.04, 1, 1],
                    }),
                  },
                ],
              }
            : {},
        ]}
      >
        <Image source={rig.body} style={layer} />
        <Animated.View
          style={[layer, { transformOrigin: rig.neck, transform: reduced ? [] : [{ rotate: turn(head) }] }]}
        >
          <Image source={rig.head} style={layer} />
          {!reduced && (
            <Animated.Image
              source={rig.blink}
              style={[
                layer,
                {
                  opacity: phase.interpolate({
                    inputRange: [0, 0.71, 0.74, 0.78, 0.8, 1],
                    outputRange: [0, 0, 1, 1, 0, 0],
                  }),
                },
              ]}
            />
          )}
        </Animated.View>
        <Animated.Image
          source={rig.hand}
          style={[
            layer,
            {
              transformOrigin: rig.elbow,
              transform: reduced
                ? []
                : [
                    {
                      rotate: turn(
                        opening ? [0, 0, 0, 0, -14, 9, -12, 6, 0] : mood === "done" ? [0, -12, 5, 0] : [0, -4, 0],
                      ),
                    },
                  ],
            },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

export function Companion({
  plan,
  mood,
  supervisor,
  reduced,
  name,
}: {
  plan: Plan;
  mood: Mood;
  supervisor: boolean;
  reduced: boolean;
  name: string;
}) {
  const c = usePalette();
  const hello = mood === "hello";
  const subtitle = supervisor ? "شو منجهّز لزبوناتك اليوم؟" : "شو منشتغل سوا اليوم؟";
  return (
    <LinearGradient
      colors={[plan === "warda" ? c.goldSoft : c.brandSoft, c.surface]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0.7 }}
      style={{
        borderRadius: 26,
        overflow: "hidden",
        padding: hello ? 12 : 8,
        flexDirection: "row-reverse",
        alignItems: "center",
        gap: 6,
      }}
    >
      <View
        style={{
          position: "absolute",
          width: 160,
          height: 160,
          borderWidth: 1,
          borderColor: c.gold,
          borderRadius: 90,
          opacity: 0.38,
          right: -35,
          top: -36,
        }}
      />
      <Flower plan={plan} mood={mood} reduced={reduced} size={hello ? 138 : 68} />
      <View style={{ flex: 1, paddingHorizontal: 4, gap: 4 }}>
        <Txt kind={hello ? "heading" : "body"} tone="brand">
          {hello
            ? "أهلين" + (name ? " " + name.trim().split(" ")[0] : "") + "، أنا " + characters[plan].name + "!"
            : mood === "working"
              ? "لحظة، عم راجع التفاصيل…"
              : mood === "done"
                ? "هيك صار الحساب، منراجعه سوا؟"
                : "خلّينا نتأكّد من التفاصيل"}
        </Txt>
        <Txt kind="small" tone="soft">
          {hello ? subtitle : supervisor ? "بيعك الشخصي فقط" : "مسودّة خاصة فيكي"}
        </Txt>
      </View>
    </LinearGradient>
  );
}
