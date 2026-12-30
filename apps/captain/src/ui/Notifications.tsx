// «الإشعارات»: a page of its own. What he has not seen stands first, on blue; one touch opens what it is about, and when he comes back it stands
// with those he saw.
import React, { useState } from "react";
import { useWindowDimensions } from "react-native";
import { L, LeafButton, Note, PageScroll, PageTool, PaperPage, Row, Rows, Section, useLetters, type PageRefresh } from "@naturecare/ui";
import { noticeGroup, noticeGroups, noticeIcon, noticeLine, noticeSplit, noticeUnread, noticeWay, type NoticeGroup, type NoticeWay } from "../domain/notices";
import { inOurWords } from "../domain/server-words";
import { money } from "../domain/model";
import type { RoundUpdate } from "../domain/round-updates";
import { ago } from "../domain/stand";
import type { Notice, Snapshot } from "../domain/types";
import { ChipRun } from "./ChipRun";
import { Empty } from "./primitives";

const PAGE = 24;
/** The words of a change in his round, as the rest of the app says them. */
const plain = (label: string) => label.replace(/^#(\d+) · /, "الطلب $1، ").replace(/ · /g, "، ").replace(/#(\d+)/g, "$1");

export function NotificationsPage({ data, changes = [], hideAmounts = true, now, locked, off, can, onRead, onOpen, onReach, onTurnOn, refresh }: {
  data: Snapshot;
  /** What changed in his round while the app was open. */ changes?: RoundUpdate[]; hideAmounts?: boolean; now: number;
  /** Nothing can be marked now (no connection, something runs). */ locked: boolean;
  /** This phone does not let the app notify him. */ off: boolean;
  can: { exchanges: boolean; peers: boolean; stock: boolean; deposits: boolean; incentives: boolean };
  onRead: (ids: string[]) => Promise<void>; onOpen: (way: NoticeWay, notice?: Notice) => void;
  /** «وصول الإشعارات»: why they do not come. */ onReach: () => void; onTurnOn: () => void;
  refresh?: PageRefresh;
}) {
  const [part, setPart] = useState<"all" | NoticeGroup>("all"), [limit, setLimit] = useState(PAGE), [error, setError] = useState("");
  const me = data.captain.email, all = data.notifications, parts = noticeGroups(all), chosen = parts.some((p) => p.key === part) ? part : "all";
  const shown = all.filter((n) => chosen === "all" || noticeGroup(n.kind) === chosen), page = shown.slice(0, limit);
  // What was new when he came stays among the new ones while he stands here; its colour alone says that he has seen it.
  const [kept, setKept] = useState<readonly string[]>([]), { fresh, seen, stood } = noticeSplit(page, kept, me), unread = all.filter((n) => noticeUnread(n, me));
  if (stood !== kept) setKept(stood);
  const read = (ids: string[]) => {
    if (locked || !ids.length) return;
    setError("");
    void onRead(ids).catch((e: Error) => setError(e.message));
  };
  const readAll = () => read(unread.map((n) => n.id));
  // The words stand beside the name of the page; on a narrow phone with large letters their mark does, and says them.
  const tight = useWindowDimensions().width / useLetters() < 275;
  const line = (n: Notice) => {
    const isNew = noticeUnread(n, me), way = noticeWay(n, can), level = n.level === "warning" ? "warn" : n.level;
    return (
      <Row key={n.id} testID={"notice-" + n.id} icon={noticeIcon(n.kind)} tone={!isNew ? (way ? undefined : "plain") : level === "danger" ? "bad" : level === "warn" ? "warn" : "info"} title={inOurWords(n.title ?? "")} note={noticeLine(inOurWords(n.body ?? ""), ago(n.created_at, now))}
        hint={isNew ? "لم تقرأه بعد" : undefined} onPress={way || isNew ? () => { if (isNew) read([n.id]); if (way) onOpen(way, n); } : undefined} />
    );
  };
  return (
    <PaperPage title="الإشعارات" titleTestID="page-title" testID="notifications-screen" refresh={refresh}
      tools={unread.length ? tight ? <PageTool testID="notices-read-all" icon="checkc" label="قرأتها كلها" disabled={locked} onPress={readAll} />
        : <LeafButton testID="notices-read-all" kind="text" size="small" label="قرأتها كلها" disabled={locked} onPress={readAll} /> : undefined}
      strip={parts.length ? <ChipRun label="نوع الإشعار" items={parts} value={chosen} onChange={(key) => { setPart(key); setLimit(PAGE); }} /> : undefined}>
      <PageScroll>
        {off && (
          <Note testID="notices-off" icon="bell" tone="warn" title="الطلبات الجديدة لا تصلك والتطبيق مغلق" style={{ marginBottom: 8 }}
            action={<LeafButton size="small" kind="second" label="فعّل الإشعارات" onPress={onTurnOn} />}>الإشعارات متوقفة على هذا الهاتف.</Note>
        )}
        {!!error && <Note icon="unavailable" tone="bad" alert style={{ marginBottom: 8 }}>{error}</Note>}
        {!!changes.length && chosen === "all" && <>
          <Section title="تغيّر في جولتك" first />
          <Rows testID="round-updates">
            {changes.slice(0, 3).map((x) => <Row key={x.key} icon="motorcycle" tone="info" title={plain(x.label)} note={!hideAmounts && x.amounts ? `كان ${money(x.amounts[0], "")}، وصار ${money(x.amounts[1], data.settings.currency || "")}` : undefined}
              onPress={x.order ? () => onOpen({ to: "order", id: x.order! }) : undefined} />)}
          </Rows>
        </>}
        {fresh.length > 0 && <><Section title="جديدة" first={!changes.length || chosen !== "all"} tight /><Rows>{fresh.map(line)}</Rows></>}
        {seen.length > 0 && <><Section title="سابقة" first={!fresh.length && (!changes.length || chosen !== "all")} tight /><Rows>{seen.map(line)}</Rows></>}
        {!shown.length && <Empty icon="bell" title="لا إشعارات" detail="يصلك هنا كل طلب جديد أو تعديل أو رد من الإدارة." />}
        {shown.length > limit && <LeafButton kind="second" size="small" label="اعرض الأقدم" style={{ alignSelf: "center", marginTop: 12 }} onPress={() => setLimit(limit + PAGE)} />}
        {!off && <Rows style={{ marginTop: 20 }}><Row testID="notices-reach" icon="phone" title="وصول الإشعارات إلى هاتفك" note="افحصه، أو جرّب إشعاراً" onPress={onReach} /></Rows>}
        {all.length > 0 && shown.length <= limit && shown.length > PAGE && <L size={13} center style={{ marginTop: 14 }}>هذا كل ما وصلك.</L>}
      </PageScroll>
    </PaperPage>
  );
}
