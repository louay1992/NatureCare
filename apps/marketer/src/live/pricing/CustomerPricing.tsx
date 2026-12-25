// «أسعار زبائني» in her own gallery: two ways in under the banner and one line that says where her prices stand. The line,
// and the price line of a product's page, are in CustomerStatus; the windows they open are in CustomerWindow.
import React from "react";
import { StyleSheet, View } from "react-native";
import { BookMarked, Sparkles } from "lucide-react-native";
import { Txt } from "../../design/kit";
import { themedStyles } from "../../design/Theme";
import { font, radius, space, touch } from "../../design/tokens";
import type { Catalog } from "../model";
import { rtlRow } from "../storefront/controls";
import { Tool } from "../storefront/PricingTool";
import type { Group } from "./priceGroups.ts";
import type { Start } from "./PricingRoom";
import type { Origin } from "./Window";

export type CustomerStart = Start | Exclude<Group, "priced">;
export type OpenPricing = (start: CustomerStart, origin?: Origin) => void;
/** Every answer of the server moves the saved profits the rest of the app shows. */
export type Profits = (saved: Record<string, number>) => void;

const status = () => import("./CustomerStatus");
const CustomerStatus = React.lazy(() => status().then(m => ({ default: m.CustomerStatus })));
const SavedLine = React.lazy(() => status().then(m => ({ default: m.SavedLine })));
const waiting = <View style={{ minHeight: touch }} />;

export const CustomerPricing = React.memo(function CustomerPricing({ supervisor, ...line }: {
  owner: string; catalog: Catalog; supervisor: boolean; offline: boolean; onOpen: OpenPricing; onProfits: Profits;
}) {
  const styles = useStyles(), { onOpen } = line;
  return (
    <View testID="customer-pricing" style={styles.box}>
      <Txt accessibilityRole="header" style={styles.bold}>أسعار زبائني</Txt>
      <View style={styles.tools}>
        <Tool testID="customer-help" icon={Sparkles} title="ساعدني بالتسعير" label="ساعدني بتسعير منتجات زبائني" tone="solid" onPress={at => onOpen("desk", at)} />
        <Tool testID="customer-templates" icon={BookMarked} title="قوالبي" label="قوالبي، قوالب أسعار زبائني" onPress={at => onOpen("library", at)} />
      </View>
      <React.Suspense fallback={waiting}><CustomerStatus {...line} /></React.Suspense>
      {supervisor && <Txt kind="caption" tone="soft">لزبائنكِ الشخصيين فقط. أسعار المسوّقات من «فريقي».</Txt>}
    </View>
  );
});

/** Her saved profit for this piece, read-only: the amount, its pin, and the way to change it. */
export const SavedPrice = (props: { owner: string; sku: string; max: number; deal: boolean; onOpen: OpenPricing; onProfits: Profits }) =>
  <React.Suspense fallback={waiting}><SavedLine {...props} /></React.Suspense>;

const useStyles = themedStyles(c => StyleSheet.create({
  box: { backgroundColor: c.surface, paddingHorizontal: space.md, paddingTop: space.sm, paddingBottom: space.xs, gap: space.xs, borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
  tools: { ...rtlRow, gap: space.sm },
  bold: { fontFamily: font.bold },
}));
