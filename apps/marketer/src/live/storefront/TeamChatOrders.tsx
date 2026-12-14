import React, { useEffect, useRef, useState } from "react";
import { FlatList, Keyboard, View } from "react-native";
import { ArrowRight, Package, Paperclip, Search } from "lucide-react-native";
import { ScreenTransition } from "@naturecare/ui";
import { Banner, Button, Field, Skeleton, Txt } from "../../design/kit";
import { formatDate, isolateLtr } from "../../design/format";
import { useCorners, usePalette } from "../../design/Theme";
import { font, space } from "../../design/tokens";
import { orderStatusLabel } from "../model";
import { rpc } from "../api";
import { IconButton, rtlRow } from "./controls";
import type { ChatOrder, ChatOrderRef, OrderPanel } from "./chatModel";

type Props = {
  team?: string; member?: string; thread: string; panel: OrderPanel;
  attach: (order: ChatOrderRef) => void; back: () => void;
};

export function TeamChatOrders({ team, member, thread, panel, attach, back }: Props) {
  const c = usePalette();
  const corners = useCorners();
  const [query, setQuery] = useState("");
  const [retry, setRetry] = useState(0);
  const [cursor, setCursor] = useState<string>();
  const [result, setResult] = useState<ChatOrder[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState("");
  const list = useRef<FlatList<ChatOrder>>(null);
  const order = panel.mode === "detail" ? panel.id : null;
  useEffect(() => {
    const stop = new AbortController();
    const timer = setTimeout(() => {
      void rpc<ChatOrder[]>("team_chat_orders", {
        p_team: team ?? null, p_member: member ?? null, p_thread: thread, p_query: query.trim(),
        p_before: cursor ?? null, p_order: order,
      }, stop.signal).then(rows => {
        if (stop.signal.aborted) return;
        setMore(rows.length === 15 && !order);
        setResult(old => cursor ? [...old, ...rows] : rows);
        setLoading(false);
      }).catch(() => {
        if (stop.signal.aborted) return;
        setProblem("تعذّر جلب الطلبات. تحقّقي من الاتصال وإتاحة المحادثة.");
        setLoading(false);
      });
    }, query && !cursor ? 300 : 0);
    return () => { clearTimeout(timer); stop.abort(); };
  }, [team, member, thread, order, query, retry, cursor]);

  return <ScreenTransition kind="forward" style={{ paddingHorizontal: space.lg, gap: space.sm }}>
    <View style={[rtlRow, { gap: space.xs }]}>
      <IconButton label="عودة للمحادثة" icon={ArrowRight} onPress={back} />
      {order ? <Txt style={{ flex: 1 }}>تفاصيل الطلب الآن</Txt> :
        <View style={{ flex: 1 }}>
          <Field label="رقم الطلب أو اسم الزبون" placeholder="رقم الطلب أو اسم الزبون" hideLabel maxLength={80}
            value={query} icon={Search} autoCorrect={false} returnKeyType="search" testID="chat-order-query"
            onChangeText={value => {
              if (value === query) return;
              list.current?.scrollToOffset({ offset: 0, animated: false });
              setResult([]); setMore(false); setProblem(""); setLoading(true); setQuery(value); setCursor(undefined);
            }} />
        </View>}
    </View>
    <FlatList ref={list} data={result} keyExtractor={item => item.id} style={{ flex: 1 }}
      contentContainerStyle={{ gap: space.sm, paddingBottom: space.lg }}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      ListEmptyComponent={loading || problem ? undefined : <Txt tone="soft">{order
        ? "لم يعد هذا الطلب متاحاً في المحادثة." : query.trim() ? "لا نتائج. جرّبي رقم الطلب كاملاً أو جزءاً من الاسم." : "لا طلبات لهذه العضوية بعد."}</Txt>}
      ListFooterComponent={problem ? <Banner tone="warning" message={problem}
        action={{ title: "إعادة المحاولة", onPress: () => { setProblem(""); setLoading(true); setRetry(n => n + 1); } }} /> :
        loading ? <View style={{ gap: space.sm }}><Txt accessibilityLiveRegion="polite" tone="soft">جارٍ جلب الطلبات…</Txt>
          <Skeleton height={92} /><Skeleton height={92} /></View> :
        more ? <Button title="طلبات أقدم" variant="ghost" onPress={() => {
          setMore(false); setLoading(true); setCursor(result[result.length - 1].id);
        }} /> : undefined}
      renderItem={({ item }) => <View style={{ padding: space.md, borderRadius: corners.lg, backgroundColor: c.surfaceAlt, gap: space.sm }}>
        <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
          <Package color={c.brand} size={19} aria-hidden />
          <Txt style={{ fontFamily: font.bold }}>طلب {isolateLtr("#" + item.no)}</Txt>
          <Txt tone="brand" kind="small">{orderStatusLabel(item.status)}</Txt>
        </View>
        <Txt>{item.customer}</Txt>
        <Txt kind="caption" tone="soft">{formatDate(item.at)}</Txt>
        {item.items.map((row, i) => <Txt key={i} kind="small">
          {row.name} × {row.qty}{row.returned ? " · أُعيد " + row.returned : ""}
        </Txt>)}
        <Button small title={order ? "مناقشة هذا الطلب" : "إرفاق الطلب"} icon={Paperclip}
          testID={"chat-attach-" + item.no} onPress={() => { Keyboard.dismiss(); attach(item); }} />
      </View>} />
  </ScreenTransition>;
}
