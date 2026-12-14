import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, FlatList, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Send } from "lucide-react-native";
import { Banner, Button, Field, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { useReducedMotionSetting } from "../../design/motion";
import { rpc, ServerError } from "../api";
import { damascusDay } from "./calendar";
import { Sheet, rtlRow } from "./controls";
import { noticeTime } from "./noticePresentation";

type Message = { id: string; at: string; body: string; mine: boolean; read: boolean };
type Page = { thread: string; name: string; messages: Message[] };
type SendAttempt = { body: string; key: string };
const viewabilityConfig = { minimumViewTime: 450, itemVisiblePercentThreshold: 40 };

/** The server infers a marketer from her session. Only a supervisor supplies a team/member pair.
 * Keep history and drafts in memory for the lifetime of this sheet only. */
export function TeamChat({ team, member, thread, close }: {
  team?: string; member?: string; thread?: string; close: () => void;
}) {
  const palette = usePalette();
  const corners = useCorners();
  const reduced = useReducedMotionSetting();
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState(false);
  const [page, setPage] = useState<Page>();
  const list = useRef<FlatList<Message>>(null);
  const state = useRef({ thread, active: true, more: true, seen: new Set<string>(), attempt: undefined as SendAttempt | undefined,
    pending: undefined as Promise<Page> | undefined, latest: undefined as string | undefined });
  const visible = useCallback(({ viewableItems }: { viewableItems: { item: Message }[] }) => {
    for (const { item } of viewableItems) if (!item.mine && !item.read && state.current.active) state.current.seen.add(item.id);
  }, []);
  const sync = useCallback(async (before?: string, send?: SendAttempt) => {
    const s = state.current;
    if (send && s.pending) await s.pending.catch(() => {});
    if (!s.active || s.pending || (before && !s.more)) return false;
    const seen = [...s.seen].slice(0, 50);
    try {
      s.pending = rpc<Page>("team_conversation", {
        p_team: team ?? null, p_member: member ?? null, p_thread: s.thread ?? null,
        p_seen: seen, p_before: before ?? null, p_body: send?.body ?? null, p_key: send?.key ?? null,
      });
      const result = await s.pending;
      if (!s.active) return false;
      seen.forEach((id) => s.seen.delete(id));
      s.thread = result.thread;
      // If the latest page no longer overlaps older history, page from this answer instead of skipping messages.
      const reset = !before && !result.messages.some((m) => m.id === s.latest);
      if (before || reset) s.more = result.messages.length === 50;
      if (!before) s.latest = result.messages[0]?.id;
      setOlder(s.more);
      setPage((previous) => {
        if (!previous || reset) return result;
        const fresh = new Set(result.messages.map((m) => m.id));
        const others = previous.messages.filter((m) => !fresh.has(m.id));
        return { ...result, messages: before ? [...others, ...result.messages] : [...result.messages, ...others] };
      });
      setProblem("");
      return true;
    } catch (e) {
      if (e instanceof ServerError && !e.connection && (!send || e.message.includes("المحادثة غير متاحة"))) {
        setPage(undefined);
        s.seen.clear();
        s.latest = undefined;
      }
      setProblem(e instanceof Error ? e.message : "تعذّر تحديث المحادثة.");
      return false;
    } finally {
      s.pending = undefined;
    }
  }, [team, member]);
  useEffect(() => {
    const s = state.current;
    s.active = AppState.currentState !== "background";
    void sync();
    const listener = AppState.addEventListener("change", (status) => {
      s.active = status === "active";
      if (s.active) void sync();
    });
    const timer = setInterval(() => { if (s.active && s.thread) void sync(); }, 6000);
    return () => { s.active = false; clearInterval(timer); listener.remove(); };
  }, [sync]);
  const submit = async () => {
    const s = state.current;
    const body = draft.trim();
    if (!body || sending || !s.thread) return;
    if (s.attempt?.body !== body) s.attempt = { key: randomUUID(), body };
    setSending(true);
    if (await sync(undefined, s.attempt)) {
      s.attempt = undefined;
      setDraft("");
      list.current?.scrollToOffset({ offset: 0, animated: !reduced });
    } else setProblem((p) => p || "لم يتأكد الإرسال. اضغطي إرسال للمحاولة مجدداً.");
    setSending(false);
  };
  const rows = page?.messages ?? [];
  return <Sheet title={page?.name || "محادثة الفريق"} expanded selfScrolling onClose={close} busy={sending}
    footer={<View style={{ gap: space.xs }}>
      {!!problem && <Banner tone="warning" message={problem} action={{ title: "تحديث", onPress: () => void sync() }} />}
      {!!page && <View style={[rtlRow, { gap: space.sm }]}>
        <View style={{ flex: 1 }}>
          <Field label="رسالتكِ" hideLabel placeholder="اكتبي رسالة…" maxLength={1000} value={draft}
            editable={!sending} onChangeText={setDraft} testID="team-chat-body" />
        </View>
        <Button small title="إرسال" icon={Send} onPress={() => void submit()} disabled={!draft.trim()} loading={sending} testID="team-chat-send" />
      </View>}
    </View>}>
    <FlatList ref={list} data={rows} inverted={!!rows.length} keyExtractor={(item) => item.id}
      keyboardShouldPersistTaps="handled" style={{ flex: 1 }} contentContainerStyle={{ padding: space.md }}
      onViewableItemsChanged={visible} viewabilityConfig={viewabilityConfig}
      ListEmptyComponent={<Txt tone="soft">{page ? "ابدئي المحادثة برسالة." : problem ? "المحادثة غير متاحة حالياً." : "جارٍ فتح المحادثة…"}</Txt>}
      ListFooterComponent={older && rows.length ? <Button title="رسائل أقدم" variant="ghost" onPress={() => void sync(rows[rows.length - 1].id)} /> : undefined}
      renderItem={({ item, index }) => {
        const previous = rows[index + 1], next = rows[index - 1];
        const day = damascusDay(new Date(item.at));
        const first = !previous || day !== damascusDay(new Date(previous.at));
        const grouped = next && next.mine === item.mine && day === damascusDay(new Date(next.at));
        return <View>
          {first && <Txt kind="caption" tone="soft" style={{ textAlign: "center", marginVertical: space.md }}>{day}</Txt>}
          <View style={{ alignSelf: item.mine ? "flex-end" : "flex-start", maxWidth: "86%", marginBottom: grouped ? 4 : 18,
            backgroundColor: item.mine ? palette.brand : palette.surfaceAlt, padding: space.md, borderRadius: corners.md }}>
            <Txt selectable tone={item.mine ? "onBrand" : "ink"}>{item.body}</Txt>
            <Txt kind="caption" tone={item.mine ? "onBrand" : "soft"}>
              {noticeTime(item.at)}{item.mine ? item.read ? " · قُرئت" : " · أُرسلت" : ""}
            </Txt>
          </View>
        </View>;
      }} />
  </Sheet>;
}
