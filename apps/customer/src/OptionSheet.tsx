// «اختر اللون»: which option of a product goes in the cart. Nothing is chosen for her: the button waits for a choice, and
// says what it will add. A sold-out option is shown and named, never offered.
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { Check } from "lucide-react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import type { Entry } from "./catalog";
import { arDigits, money } from "./format";
import { leaf, type ViewNode } from "./identity";
import { optionPrice, pictureOf, type OpenStore } from "./model";
import { Photo } from "./Photo";
import { Sheet } from "./Sheet";
import { PrimaryButton, T, rtlRow } from "./ui";

export function OptionSheet({ store, entry, open, close, add }: {
  store: OpenStore; entry: Entry | null; open: boolean; close: () => void; add: (product: string, option: string, from: unknown) => void;
}) {
  const theme = useUITheme();
  const [chosen, setChosen] = useState<{ of: string; id: string } | null>(null);
  const button = React.useRef<ViewNode>(null);
  if (!entry) return null;
  const { product: p, parts } = entry;
  const option = chosen?.of === p.id ? p.options.find((o) => o.id === chosen.id) : undefined;
  const name = p.option_name ?? "الخيار", price = option ? optionPrice(store, p, option) : null;
  return (
    <Sheet open={open} close={close} title={`اختر ${name}`} testID="option-sheet"
      footer={<View ref={button}><PrimaryButton testID="option-add" disabled={!option || price == null} label={option && price != null ? `أضف ${option.value} · ${money(price)}` : `اختر ${name} أولاً`}
        onPress={() => { if (option) add(p.id, option.id, button.current); }} /></View>}>
      <T size={14} color={theme.inkSoft}>{arDigits(parts.short)}</T>
      <View accessibilityRole="radiogroup" accessibilityLabel={name} style={{ gap: 8 }}>
        {p.options.map((o) => {
          const on = option?.id === o.id, cost = optionPrice(store, p, o);
          return (
            <Pressable key={o.id} disabled={!o.available || cost == null} onPress={() => setChosen({ of: p.id, id: o.id })} accessibilityRole="radio" testID={`choose-${o.id}`}
              accessibilityState={{ checked: on, disabled: !o.available }} aria-checked={on} accessibilityLabel={[o.value, cost != null ? money(cost) : null, o.available ? null : "نفد حالياً"].filter(Boolean).join("، ")}
              style={({ pressed }) => [rtlRow, { gap: 12, minHeight: 72, padding: 8, borderWidth: on ? 2 : 1, borderColor: on ? theme.brand : theme.line, backgroundColor: on ? theme.brandSoft : theme.surface,
                opacity: o.available ? (pressed ? 0.8 : 1) : 0.55, ...leaf(16) }]}>
              <Photo uri={pictureOf(p, o)} style={{ width: 54, height: 54, ...leaf(12) }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15} bold numberOfLines={2}>{o.value}</T>
                <T size={13} color={o.available ? theme.inkSoft : theme.warning}>{o.available && cost != null ? money(cost) : "نفد حالياً"}</T>
              </View>
              <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: on ? 0 : 1.5, borderColor: theme.inkSoft, backgroundColor: on ? theme.brand : "transparent", alignItems: "center", justifyContent: "center" }}>
                {on && <Check size={16} strokeWidth={3} color={theme.onBrand} />}
              </View>
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}
