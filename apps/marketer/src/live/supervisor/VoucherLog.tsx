// «قسائمي للفريق» in «حسابي» (owner's brief, section 7.2): what she reserved for her marketers in vouchers (value,
// count, the highest, the latest and what is still held), then each voucher with its marketer, state and message. A
// voucher opens on its receipt: her balance before and after, what was used net of returns, and what came back to her
// when it ended, and what came back after that from a later return (NC355-20). The log pages to her oldest voucher
// (NC355-21). Amounts follow her «إخفاء المبالغ».
import React, { useState } from "react";
import { View } from "react-native";
import { MetricTile, StatePanel } from "@naturecare/ui";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { Button, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { supervisor, type VoucherLog as Log, type VoucherReceipt } from "./data";
import { useLoad } from "./useLoad";
import type { Read } from "./accountReads";
import { voucherAccount, voucherDaysLabel, voucherStateLabel } from "./voucher";
import { mergeRows } from "./lists";
import { ListCard, Line, Loading, Problem, StaleProblem, money } from "./parts";

const SHOWN = 5;

/** `read`: when to read (accountReads.ts): again after a voucher is sent elsewhere, and not while «حسابي» is hidden. */
export function VoucherLog({ team, hidden, read }: { team: string; hidden: boolean; read?: Read }) {
  const log = useLoad(() => supervisor.voucherLog(team), read?.key ?? team, read?.refresh ?? 0, read?.enabled ?? true);
  const [open, setOpen] = useState<string>();
  const [all, setAll] = useState(false);
  // Further pages, read on (time, id) after the last row shown. They belong to the first page they followed: once the log
  // is read again they are dropped, and a late page of the earlier read is ignored.
  const [more, setMore] = useState<{ of?: Log; rows: VoucherReceipt[]; state: "idle" | "busy" | "failed" }>({ rows: [], state: "idle" });
  const mask = (n: number) => (hidden ? "••••" : money(n));
  const l = log.data;
  const extra = l && more.of === l ? more : { rows: [], state: "idle" as const };
  if (log.error && !l) return <Problem message={log.error} retry={log.reload} />;
  if (!l) return <Loading label="جارٍ تحميل القسائم" count={2} />;
  // A failed refresh keeps the last log on screen, marked as not updated, with a retry (NC355-24).
  const stale = log.error ? <StaleProblem message={log.error} retry={log.reload} testID="voucher-log-stale" /> : null;
  if (l.count === 0) {
    return (
      <View style={{ gap: space.sm }}>
        {stale}
        <StatePanel title="لم ترسلي قسيمة بعد" testID="voucher-log-empty"
          body="من ملف المسوّقة اختاري «قسيمة شراء»: تُحجز قيمتها من رصيدكِ، ويعود إليكِ ما لا تستعمله عند انتهائها." />
      </View>
    );
  }
  const loaded = mergeRows(l.rows, extra.rows);
  const left = Math.max(0, l.count - loaded.length);
  const rows = all ? loaded : loaded.slice(0, SHOWN);
  const paging = extra.state;
  const loadMore = async () => {
    const first = l, last = loaded[loaded.length - 1];
    if (!last || paging === "busy") return;
    setMore({ of: first, rows: extra.rows, state: "busy" });
    try {
      const page = await supervisor.voucherLog(team, last);
      setMore((m) => (m.of === first ? { of: first, rows: mergeRows(m.rows, page.rows), state: "idle" } : m));
    } catch {
      setMore((m) => (m.of === first ? { ...m, state: "failed" } : m));
    }
  };
  return (
    <View style={{ gap: space.sm }} testID="voucher-log">
      {stale}
      <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
        <MetricTile index={0} label="قيمة القسائم" value={money(l.value)} hidden={hidden} note={`${l.count} قسيمة`} testID="voucher-value" />
        <MetricTile index={1} label="محجوز الآن" value={money(l.active)} hidden={hidden} tone={l.active ? "attention" : undefined}
          note="يعود إليكِ غير المستعمل" testID="voucher-active" />
      </View>
      <ListCard>
        <Line label="أعلى قسيمة" value={mask(l.highest ?? 0)} />
        <Line label="آخر قسيمة" value={l.latest ? formatDate(l.latest) : "—"} />
      </ListCard>
      {rows.map((v) => <VoucherRow key={v.id} v={v} open={open === v.id} onToggle={() => setOpen(open === v.id ? undefined : v.id)} mask={mask} />)}
      {all && left > 0 && (
        <View style={{ gap: 4 }}>
          {paging === "failed" && <Txt kind="caption" tone="danger" testID="voucher-log-more-failed">تعذّر تحميل بقية القسائم. حاولي مرة أخرى.</Txt>}
          <Button small variant="secondary" title={`عرض المزيد (${left})`} loading={paging === "busy"} disabled={paging === "busy"}
            onPress={loadMore} testID="voucher-log-more" />
        </View>
      )}
      {l.count > SHOWN && (
        <Button small variant="ghost" title={all ? "عرض أقل" : `عرض كل القسائم (${l.count})`} onPress={() => setAll(!all)} testID="voucher-log-all" />
      )}
    </View>
  );
}

function VoucherRow({ v, open, onToggle, mask }: { v: VoucherReceipt; open: boolean; onToggle: () => void; mask: (n: number) => string }) {
  const title = `${v.name} · ${voucherStateLabel[v.state]}`;
  const sum = voucherAccount(v);
  return (
    <Disclosure title={title} open={open} onToggle={onToggle} testID="voucher-row"
      preview={`${mask(v.amount)} · ${v.state === "active" ? "حتى " + formatDate(v.expires_at) : formatDate(v.at)}${v.message ? " · «" + v.message + "»" : ""}`}>
      <View style={{ gap: 4 }}>
        <Line label="القيمة" value={mask(v.amount)} strong />
        <Line label="صالحة" value={`${voucherDaysLabel(v.valid_days)}، حتى ${formatDate(v.expires_at)}`} />
        {!!v.code && <Line label="الكود" value={v.code} />}
        <Line label="استُعمل منها بعد المرتجعات" value={mask(sum.used)} />
        <Line label="الباقي فيها" value={mask(sum.remaining)} />
        {v.released_at && <Line label="عاد إلى رصيدكِ عند انتهائها" value={`${mask(sum.released)} · ${formatDate(v.released_at)}`} tone="success" />}
        {sum.later > 0 && (
          <View testID="voucher-row-later">
            <Line label="عاد إليكِ من مرتجع بعد انتهائها" tone="success"
              value={`${mask(sum.later)}${v.returned_after_end_at ? " · " + formatDate(v.returned_after_end_at) : ""}`} />
          </View>
        )}
        <Line label="رصيدكِ قبلها" value={mask(v.before)} />
        <Line label="وبعد حجزها" value={mask(v.after)} />
        <Line label="الطلبات" value={v.orders.length ? `${v.orders.length} طلب` : "لم تُستعمل بعد"} />
        {!!v.message && <Txt kind="small" tone="soft">{`رسالتكِ: «${v.message}»`}</Txt>}
        <Txt kind="caption" tone="faint">{`أُرسلت ${formatDate(v.at)} · وصلها إشعار «قسيمة من مشرفتكِ»`}</Txt>
      </View>
    </Disclosure>
  );
}
