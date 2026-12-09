import React from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { SuccessCheck } from "./SuccessCheck";
import { Row, Txt } from "./kit";
import { space } from "./tokens";
import { themedStyles } from "./Theme";

export function Receipt({ title, number, rows, children, mark }: {
  title: string; number: string | number; rows: React.ComponentProps<typeof Row>[];
  children?: React.ReactNode;
  /** Replaces the drawn check at the top (the animated icon family's paid receipt). */
  mark?: React.ReactNode;
}) {
  const styles = useStyles();
  return <Animated.View entering={FadeInDown.duration(700).reduceMotion(ReduceMotion.System)} style={styles.paper}>
    <View style={styles.heading}>
      {mark ?? <SuccessCheck size={32} />}
      <Txt kind="heading" accessibilityRole="header">{title}</Txt>
      <Txt kind="title" tone="brand" selectable numeric>{String(number)}</Txt>
    </View>
    <View style={styles.perforation} />
    {rows.map((row) => <Row key={row.label} selectable numeric {...row} />)}
    {children}
  </Animated.View>;
}
const useStyles = themedStyles((color, corners) => StyleSheet.create({
  paper: { backgroundColor: color.surface, padding: space.xl, gap: space.md, borderWidth: 1,
    borderColor: color.lineStrong, borderRadius: corners.lg, borderCurve: "continuous", overflow: "hidden" },
  heading: { alignItems: "center", gap: space.sm },
  perforation: { borderTopWidth: 1, borderStyle: "dashed", borderColor: color.lineStrong, marginVertical: space.sm },
}));
