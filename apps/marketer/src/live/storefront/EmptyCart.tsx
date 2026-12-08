// The empty cart (owner's brief, 7 December 2026, after the «Empty Cart» example of a reference reel): the drawing, then
// the title and its line, then one button, in that order down the screen. The kit's EmptyCartScene rolls a NatureCare
// cart in and settles it on its wheels in about half a second; the words and the button are there from the first frame.
// «تصفّحي المنتجات» returns her to where she was browsing (the category or search she left), or opens the products tab.
// After the last line was removed the «تراجع» of the removal stays above the scene while it is offered.
import React from "react";
import { ShoppingBag } from "lucide-react-native";
import { ScrollView, StyleSheet, View } from "react-native";
import { EmptyCartScene } from "@naturecare/ui/src/EmptyCartScene";
import { useReduceMotion } from "@naturecare/ui";
import { Banner, Button, Txt } from "../../design/kit";
import { space } from "../../design/tokens";

export function EmptyCart({ browse, undo, undoError, play }: {
  browse: () => void;
  /** The removal of the last line can still be undone. */
  undo?: () => void;
  undoError?: string;
  /** Changes when the last line is removed here, so the cart rolls in again. */
  play: number;
}) {
  const reduced = useReduceMotion();
  return (
    // A short screen (a phone turned) scrolls instead of letting the centred column spill over the «تراجع» banner.
    <ScrollView style={styles.fill} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled" testID="cart-empty">
      {!!undo && <Banner tone="info" message="أُزيل المنتج من السلة." action={{ title: "تراجع", onPress: undo }} />}
      {!!undoError && <Banner tone="warning" message={undoError} />}
      <View style={styles.center}>
        <EmptyCartScene play={play} reduced={reduced} />
        <View style={styles.words}>
          <Txt kind="title" accessibilityRole="header" accessibilityLiveRegion={play ? "polite" : "none"} style={styles.text}>سلتك فاضية</Txt>
          <Txt tone="soft" style={styles.text}>اختاري المنتجات اللي بدك تضيفيها لطلبك.</Txt>
        </View>
        <Button icon={ShoppingBag} title="تصفّحي المنتجات" onPress={browse} style={styles.button} testID="cart-empty-browse" />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { flexGrow: 1, padding: space.md, gap: space.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: space.md, paddingHorizontal: space.lg, paddingBottom: space.xxl },
  words: { gap: space.xs, alignItems: "center", maxWidth: 340 },
  text: { textAlign: "center" },
  button: { alignSelf: "stretch", maxWidth: 360, width: "100%" },
});
