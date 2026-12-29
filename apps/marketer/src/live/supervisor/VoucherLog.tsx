// Combined read-only history. Cash payments and reservations are never added together.
import React, { useEffect, useState } from "react";
import { TeamPageEnd } from "./TeamScroll";
import { useJasmine } from "../../design/Theme";
import { View } from "react-native";
import { MetricTile, StatePanel } from "@naturecare/ui";
import { Disclosure } from "@naturecare/ui/src/Disclosure";
import { Button, Field, Txt } from "../../design/kit";
import { formatDate } from "../../design/format";
import { space } from "../../design/tokens";
import { type RewardReceipt, type VoucherReceipt } from "./data";
import { useLoad } from "./useLoad";
import type { Read } from "./accountReads";
import { voucherAccount, voucherDaysLabel, voucherStateLabel } from "./voucher";
import { rpc } from "../api";
import { FilterRail, ListCard, Line, Loading, Problem, StaleProblem, money } from "./parts";

type Row = (VoucherReceipt & {kind:"voucher"}) | (RewardReceipt & {kind:"cash"});
type Log = { count:number; cash:number; vouchers:number; value:number; active:number; used:number; awaiting:number; recovered:number; highest:number|null; latest:string|null; rows: Row[] };
const keyOf = (row:Row) => row.kind + row.id;
function mergeRows(first:Row[], more:Row[]) {
  const seen = new Set(first.map(keyOf));
  return [...first,...more.filter(row=>!seen.has(keyOf(row)))];
}
const SHOWN = 5;

/** `read`: when to read (accountReads.ts): again after a voucher is sent elsewhere, only while «المسوّقات ← المكافآت» is visible. */
export function VoucherLog({ team, hidden, read }: { team: string; hidden: boolean; read: Read }) {
  const [query,setQuery] = useState("");
  const [name,setName] = useState("");
  const [filter,setFilter] = useState("all");
  const [days,setDays] = useState("0");
  useEffect(() => {
    const timer=setTimeout(()=>setName(query.trim()),300);
    return ()=>clearTimeout(timer);
  },[query]);
  const history = (after?:Row) => rpc<Log>("supervisor_reward_history",{
    p_team:team, p_query:name, p_days:Number(days), p_filter:filter, p_before:after?.at ?? null,
    p_id:after?.id ?? null, p_kind:after?.kind ?? null,
  });
  const controls = <View style={{gap:space.sm}}>
    <Field label="اسم المسوّقة" hideLabel placeholder="ابحثي باسم المسوّقة" value={query} onChangeText={setQuery} maxLength={100} testID="reward-search"/>
    <FilterRail prefix="reward-kind" options={[{key:"all",label:"الكل"},{key:"cash",label:"نقدية"},{key:"voucher",label:"قسائم"},
      {key:"active",label:"سارية"},{key:"used",label:"مستخدمة بالكامل"},{key:"expired",label:"بانتظار التسوية"},
      {key:"ended",label:"منتهية"},{key:"returned",label:"عاد منها رصيد"}]} value={filter} onChange={setFilter}/>
    <FilterRail prefix="reward-time" options={[{key:"0",label:"كل الفترات"},{key:"7",label:"7 أيام"},{key:"30",label:"30 يوماً"},{key:"90",label:"90 يوماً"}]}
      value={days} onChange={setDays}/>
  </View>;
  const log = useLoad(() => history(), JSON.stringify([read.key,team,name,days,filter]), read.refresh, read.enabled);
  const [open, setOpen] = useState<string>();
  const jasmine = useJasmine();
  const [expanded, setAll] = useState(false);
  const all = jasmine || expanded;
  // Further pages, read on (time, id) after the last row shown. They belong to the first page they followed: once the log
  // is read again they are dropped, and a late page of the earlier read is ignored.
  const [more, setMore] = useState<{ of?: Log; rows: Row[]; state: "idle" | "busy" | "failed" }>({ rows: [], state: "idle" });
  const mask = (n: number) => (hidden ? "••••" : money(n));
  const l = log.data;
  const extra = l && more.of === l ? more : { rows: [], state: "idle" as const };
  if (log.error && !l) return <View style={{gap:space.sm}}>{controls}<Problem message={log.error} retry={log.reload} /></View>;
  if (!l) return <View style={{gap:space.sm}}>{controls}<Loading label="جارٍ تحميل المكافآت" count={2} /></View>;
  // A failed refresh keeps the last log on screen, marked as not updated, with a retry (NC355-24).
  const stale = log.error ? <StaleProblem message={log.error} retry={log.reload} testID="voucher-log-stale" /> : null;
  if (l.count === 0) {
    return (
      <View style={{ gap: space.sm }}>
        {controls}
        {stale}
        <StatePanel title="لا توجد مكافآت في هذا العرض" testID="voucher-log-empty"
          body={filter !== "all" || name || days !== "0" ? "جرّبي اسماً آخر أو غيّري التصفية." : "اختاري مسوّقة لإرسال مكافأة نقدية أو قسيمة شراء."} />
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
      const page = await history(last);
      if (jasmine && mergeRows(loaded, page.rows).length === loaded.length) {
        setMore(m => m.of === first ? { ...m, state: "failed" } : m);
        return;
      }
      setMore((m) => (m.of === first ? { of: first, rows: mergeRows(m.rows, page.rows), state: "idle" } : m));
    } catch {
      setMore((m) => (m.of === first ? { ...m, state: "failed" } : m));
    }
  };
  return (
    <View style={{ gap: space.sm }} testID="voucher-log">
      {controls}
      {stale}
      <ListCard>
        <Line label={`مدفوع نقداً · ${l.count-l.vouchers}`} value={mask(l.cash)} strong />
        <Line label="عاد إلى رصيدكِ من القسائم" value={mask(l.recovered)} />
      </ListCard>
      {l.vouchers > 0 && <>
      <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
        <MetricTile index={0} label="قيمة القسائم" value={money(l.value)} hidden={hidden} note={`${l.vouchers} قسيمة`} testID="voucher-value" />
        <MetricTile index={1} label="محجوز الآن" value={money(l.active)} hidden={hidden} tone={l.active ? "attention" : undefined}
          note="يعود إليكِ غير المستعمل" testID="voucher-active" />
      </View>
      <ListCard>
        <Line label="المستخدم بعد المرتجعات" value={mask(l.used)} />
        {l.awaiting > 0 && <Line label="انتهى وبانتظار التحرير" value={mask(l.awaiting)} />}
        <Line label="أعلى قسيمة" value={mask(l.highest ?? 0)} />
        <Line label="آخر قسيمة" value={l.latest ? formatDate(l.latest) : "—"} />
      </ListCard>
      </>}
      {rows.map(v => {
        const key = keyOf(v);
        const props = {open:open === key, onToggle:()=>setOpen(open === key ? undefined : key)};
        return v.kind === "voucher"
          ? <VoucherRow key={key} v={v} {...props} mask={mask} hidden={hidden} />
          : <Disclosure key={key} {...props} title={v.name + " · نقدية مدفوعة"} preview={mask(v.amount)+" · "+formatDate(v.at)} testID="cash-row">
              <Line label="قيمة المكافأة" value={mask(v.amount)} strong />
              <Line label="رصيدكِ قبلها" value={mask(v.before)} />
              <Line label="بعد الدفع" value={mask(v.after)} />
              {!hidden && !!v.message && <Txt kind="small" tone="soft">{v.message}</Txt>}
            </Disclosure>;
      })}
      {all && left > 0 && (
        <View style={{ gap: 4 }}>
          {paging === "failed" && <Txt kind="caption" tone="danger" testID="voucher-log-more-failed">تعذّر تحميل بقية المكافآت. حاولي مرة أخرى.</Txt>}
          {jasmine ? paging === "failed"
            ? <Button small variant="secondary" title="إعادة المحاولة" onPress={loadMore} />
            : <TeamPageEnd cursor={JSON.stringify([log.page, loaded.length])} busy={paging === "busy"}
                enabled={read.enabled && !log.loading && !log.error && query.trim() === name} load={loadMore} />
            : <Button small variant="secondary" title={`عرض المزيد (${left})`} loading={paging === "busy"} disabled={paging === "busy"}
            onPress={loadMore} testID="voucher-log-more" />}
        </View>
      )}
      {!jasmine && l.count > SHOWN && (
        <Button small variant="ghost" title={all ? "عرض أقل" : `عرض كل المكافآت (${l.count})`} onPress={() => setAll(!all)} testID="voucher-log-all" />
      )}
    </View>
  );
}

function VoucherRow({ hidden, v, open, onToggle, mask }: { hidden:boolean; v: VoucherReceipt; open: boolean; onToggle: () => void; mask: (n: number) => string }) {
  const title = `${v.name} · قسيمة · ${voucherStateLabel[v.state]}`;
  const sum = voucherAccount(v);
  return (
    <Disclosure title={title} open={open} onToggle={onToggle} testID="voucher-row"
      preview={`${mask(v.amount)} · ${v.state === "active" ? "حتى " + formatDate(v.expires_at) : formatDate(v.at)}${!hidden && v.message ? " · «" + v.message + "»" : ""}`}>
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
        {!hidden && !!v.message && <Txt kind="small" tone="soft">{`رسالتكِ: «${v.message}»`}</Txt>}
        <Txt kind="caption" tone="faint">{`أُرسلت ${formatDate(v.at)} · وصلها إشعار «قسيمة من مشرفتكِ»`}</Txt>
      </View>
    </Disclosure>
  );
}
