// «المحفوظات»: what she marked with ♡ in this store, the newest first. The list is this device's own and says so.
import React from "react";
import { View } from "react-native";
import { Heart } from "lucide-react-native";
import { useUITheme } from "@naturecare/ui/src/theme";
import { catalogOf, type Entry } from "../catalog";
import { leaf, round } from "../identity";
import type { MarksApi } from "../marks";
import type { OpenStore } from "../model";
import type { CardActions } from "../ProductCard";
import { LongGrid } from "../ProductGrid";
import { ScrollPage } from "../scroll";
import { ListRow } from "../StoreHeader";
import { Column, PrimaryButton, T } from "../ui";
import type { CartApi } from "../useCart";
import { useInCart } from "../useShelfActions";

export function SavedScreen({ store, marks, cart, actions, back, shop, restore }: {
  openCart?: () => void; area?: import("../area").AreaApi; openArea?: () => void; store: OpenStore; marks: MarksApi; cart: CartApi; actions: CardActions; back: () => void; shop: () => void; restore: boolean;
}) {
  const theme = useUITheme();
  const inCart = useInCart(cart);
  const { byId } = catalogOf(store.products);
  // A product withdrawn from the store waits in her list unseen, and shows again when it returns.
  const entries = marks.saved.map((id) => byId.get(id)).filter((e): e is Entry => !!e);
  return (
    <ScrollPage place={`${store.store.code}|saved`} restore={restore} testID="saved">
      <ListRow title="المحفوظات" count={entries.length || undefined} back={back} />
      {entries.length ? <Column><T size={13} color={theme.inkSoft} style={{ paddingBottom: 10 }}>محفوظة على هذا الجهاز فقط.</T></Column> : null}
      {entries.length ? <LongGrid store={store} entries={entries} actions={actions} inCart={inCart} saved={marks.isSaved} />
        : marks.ready ? <Column style={{ maxWidth: 480, alignItems: "center", gap: 12, paddingTop: 48 }}>
          <View testID="saved-empty" style={{ width: 72, height: 72, alignItems: "center", justifyContent: "center", backgroundColor: theme.surfaceAlt, ...leaf(round.mark) }}><Heart size={30} color={theme.brand} /></View>
          <T size={18} bold center>لا منتجات محفوظة بعد</T>
          <T size={15} center color={theme.inkSoft}>اضغط القلب على أي منتج ليبقى هنا وتعود إليه وقت تشاء.</T>
          <PrimaryButton label="تصفّح المعرض" onPress={shop} />
        </Column> : null}
    </ScrollPage>
  );
}
