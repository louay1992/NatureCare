import React, { useMemo, useRef, useState } from "react";
import { ChevronLeft, UserRound } from "lucide-react-native";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { listCell } from "../web/ListCell";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { Button, Empty, Field, Txt } from "../../design/kit";
import { formatDate, formatPhone, isolateLtr } from "../../design/format";
import { continuous, radius, space, touch } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { type Order } from "../model";
import { SyrianMobileText } from "../SyrianMobileText";
import { latestOrder } from "../storefront/activity";
import { deliveredCustomers, customerMatcher } from "../storefront/orderHistory";
import { rtlRow } from "../storefront/controls";
import { restingOffset } from "../storefront/viewMemory";
import { customersEmpty } from "../storefront/listStates";
import { ContactButtons } from "../storefront/ContactButtons";
import { OrderCard } from "./OrdersRoute";

/** Where she was in the customers list, kept by the parent while she opens a customer and comes back. The parent keeps
 *  it in a ref, not in state: the list reports its offset as she scrolls, and a state update each time re-rendered the
 *  whole shell (every tab, the top layer) about ten times a second. Read only when the list mounts (viewMemory.ts). */
export type CustomerListState = { query: string; offset: number };

export function CustomersScreen({ orders, details, openCustomer, openOrder, repeat, hideAmounts, listState, onListStateChange }: {
  orders: Order[];
  listState?: CustomerListState;
  onListStateChange?: (state: CustomerListState) => void;
  details?: string;
  openCustomer: (phone: string) => void;
  openOrder: (id: string) => void;
  repeat: (order: Order) => void;
  hideAmounts: boolean;
}) {
  const color = usePalette();
  const styles = useStyles();
  // The search is this screen's own state, started from the one she left (the parent's copy does not redraw anything).
  const [query, setLocalQuery] = useState(listState?.query ?? "");
  const listRef = useRef<FlashListRef<ReturnType<typeof deliveredCustomers>[number]> | null>(null);
  // The place to come back to, taken once at mount and used once: the parent's copy follows her scrolling (a ref it
  // passes again whenever the shell redraws for something else), so a later onLoad must never jump back to it.
  const returnTo = useRef(listState?.offset ?? 0);
  function setQuery(value: string) {
    setLocalQuery(value);
    onListStateChange?.({ query: value, offset: 0 });
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }
  const customers = useMemo(() => deliveredCustomers(orders), [orders]);
  const customer = details ? customers.find(({ phone }) => phone === details) : undefined;
  const matches = useMemo(() => customerMatcher(query), [query]);
  const matching = useMemo(() => customers.filter(({ name, phone }) => matches(name, phone)), [customers, matches]);
  // A narrow window or a large text: the call and WhatsApp buttons take their own line under the name, so the name and the
  // phone keep the row's width instead of breaking into fragments beside two 48-point buttons.
  const { width } = useWindowDimensions();
  const textScale = useTextScale();
  const stacked = width / textScale < 360;
  if (details) {
    // Opened from a link or a notice after the customer left the delivered history (a return, a refresh): say why the
    // page is empty and where to go, instead of a bare title. Back stays in the header.
    if (!customer) return <Empty title="الزبون غير متاح" body="لم يعد هذا الزبون في سجل الطلبات المسلّمة. ارجعي إلى قائمة الزبائن لاختيار غيره." />;
    const previous = latestOrder(customer.orders);
    return (
      <FlashList data={customer.orders} CellRendererComponent={listCell} keyExtractor={(order) => order.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.detail}>
            <View style={styles.profile}>
              <View style={styles.avatar}><UserRound size={25} color={color.brand} /></View>
              <View style={styles.flex}>
                <Txt kind="title" tone="onHero">{customer.name}</Txt>
                <SyrianMobileText tone="onHero" value={customer.phone} testID="customer-phone" style={{ alignSelf: "flex-end" }} />
              </View>
              <ContactButtons name={customer.name} phone={customer.phone} dark />
            </View>
            {!!customer.address && <Txt kind="small" tone="onHero" selectable>{customer.address}</Txt>}
            {previous && <Button title="اطلبي له مجدداً" small onPress={() => repeat(previous)} />}
            <Txt kind="small" tone="onHero">{customer.delivered} طلبات مسلّمة من {customer.orders.length}</Txt>
          </View>
        }
        renderItem={({ item, target }) => <OrderCard order={item} hideAmounts={hideAmounts} loadFollowup={target !== "Measurement"} open={() => openOrder(item.id)} />} />
    );
  }
  // A search that matches nobody says so and offers to clear it; the never-had-customers copy is only for an empty
  // history (listStates.ts). setQuery also forgets the remembered place and scrolls to the top.
  const empty = customersEmpty(customers.length, query);
  return (
    <View style={styles.flex}>
      <View style={styles.search}>
        <Txt kind="caption" tone="soft">{matching.length} زبون · السجل مبني على الطلبات المسلّمة</Txt>
        <Field label="بحث عن زبون" value={query} onChangeText={setQuery} placeholder="الاسم أو رقم الموبايل" />
      </View>
      <FlashList ref={listRef} data={matching} CellRendererComponent={listCell}
        onLoad={() => {
          const offset = returnTo.current;
          returnTo.current = 0;
          if (offset > 0) listRef.current?.scrollToOffset({ offset, animated: false });
        }}
        onScroll={(event) => onListStateChange?.({ query, offset: restingOffset(event.nativeEvent.contentOffset.y) })} scrollEventThrottle={100} keyExtractor={(item) => item.phone}
        contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Empty title={empty.title} body={empty.body}
          action={empty.clear ? { title: "مسح البحث", onPress: () => setQuery("") } : undefined} />}
        renderItem={({ item }) => <CustomerRow item={item} stacked={stacked} open={() => openCustomer(item.phone)} />} />
    </View>
  );
}

type Customer = ReturnType<typeof deliveredCustomers>[number];

/** One customer in the list. The card opens her orders; call and WhatsApp sit beside the opening button, not inside it, so
 *  TalkBack, VoiceOver and the browser's screen reader reach them from the list (a button's children are hidden from
 *  them). The chevron opens too but is no stop of its own. A touch anywhere that opens dips the whole card, as the order
 *  cards do: opacity 0.74, and a 0.98 shrink unless reduced motion asks for stillness. */
function CustomerRow({ item, stacked, open }: { item: Customer; stacked: boolean; open: () => void }) {
  const color = usePalette();
  const styles = useStyles();
  const reduced = useReducedMotionSetting();
  const held = useSharedValue(0);
  const dip = useAnimatedStyle(() => held.get() ? { opacity: 0.74, transform: [{ scale: reduced ? 1 : 0.98 }] } : { opacity: 1, transform: [{ scale: 1 }] });
  const contact = <ContactButtons name={item.name} phone={item.phone} />;
  return (
    <Animated.View style={[styles.customer, dip]}>
      <View style={styles.customerTop}>
        <Pressable accessibilityRole="button" accessibilityLabel={`طلبات ${item.name}`} onPress={open}
          onPressIn={() => held.set(1)} onPressOut={() => held.set(0)} style={styles.customerOpen}>
          <View style={styles.avatar}><UserRound size={22} color={color.brand} /></View>
          <View style={styles.flex}>
            <Txt kind="heading" numberOfLines={2}>{item.name}</Txt>
            <Txt kind="caption" tone="soft">{isolateLtr(formatPhone(item.phone))} · {item.delivered} مسلّمة</Txt>
            {!!item.lastDelivery && <Txt kind="caption" tone="soft">آخر تسليم {formatDate(item.lastDelivery)}</Txt>}
          </View>
        </Pressable>
        {!stacked && contact}
        <Pressable accessible={false} focusable={false} importantForAccessibility="no" aria-hidden onPress={open}
          onPressIn={() => held.set(1)} onPressOut={() => held.set(0)} hitSlop={{ top: 12, bottom: 12, left: 8 }} style={styles.chevron}>
          <ChevronLeft size={17} color={color.brand} aria-hidden />
        </Pressable>
      </View>
      {stacked && <View style={styles.contactLine}>{contact}</View>}
    </Animated.View>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  search: { paddingHorizontal: space.lg, paddingBottom: space.md },
  list: { paddingHorizontal: space.lg, paddingBottom: space.lg },
  profile: { ...rtlRow, gap: space.md },
  detail: { padding: space.lg, gap: space.md, backgroundColor: color.heroFrom, borderRadius: corners.xl, marginBottom: space.sm },
  avatar: { width: touch, height: touch, borderRadius: radius.pill, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  customer: { minHeight: touch + 15, gap: space.sm, padding: space.md, backgroundColor: color.surface,
    borderWidth: 1, borderColor: color.line, borderRadius: corners.lg, ...continuous, marginBottom: space.sm },
  customerTop: { ...rtlRow, gap: space.md },
  customerOpen: { ...rtlRow, flex: 1, minWidth: 0, gap: space.md, minHeight: touch },
  chevron: { minHeight: touch, justifyContent: "center" },
  // Under the name and the phone, from the text's edge (the avatar's width and the gap in from the right).
  contactLine: { ...rtlRow, paddingRight: touch + space.md },
}));
