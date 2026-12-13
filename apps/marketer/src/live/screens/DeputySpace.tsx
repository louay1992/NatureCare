// «مساحة نائبة المشرفة» in the marketer's account (owner's brief, section 6): when her post starts, her rate, what was
// credited to her, what waits on open orders, what returns took back, and her posts after she leaves one. Her own posts
// and money only: no team management, nobody else's data. A marketer who never held the post sees nothing at all.
import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react-native";
import { MetricTile } from "@naturecare/ui";
import { Badge, Banner, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { continuous, radius, space } from "../../design/tokens";
import { rpc } from "../api";
import { dayTime, type DeputyTerm } from "../supervisor/data";
import { money } from "../supervisor/parts";

export type DeputySpace = { post: DeputyTerm | null; credited: number; returned: number; waiting: number; history: DeputyTerm[] };

const stateBadge: Record<DeputyTerm["state"], { title: string; tone: "success" | "warning" | "neutral" | "danger" }> = {
  active: { title: "سارية", tone: "success" }, pending: { title: "تبدأ لاحقاً", tone: "warning" },
  ended: { title: "انتهت", tone: "neutral" }, cancelled: { title: "أُلغيت", tone: "neutral" },
};
const closed: Record<string, string> = {
  cancelled: "ألغتها المشرفة قبل بدئها", removed: "أنهتها المشرفة", transferred: "انتهت بانتقالكِ إلى فريق آخر", suspended: "انتهت بإيقاف العضوية",
};

/** What the post means now, in one sentence: the rate and the moment it applies from (server time, Damascus). */
export function postLine(post: DeputyTerm): string {
  const rate = `${Number(post.rate)}٪ من حصة المشرفة`;
  if (post.state === "pending") return `${post.kind === "rate" ? "تتغيّر نسبتكِ إلى" : "تبدأ نيابتكِ بنسبة"} ${rate} في ${dayTime(post.effective_at)}، للطلبات المنشأة من تلك اللحظة.`;
  return `نسبتكِ ${rate} منذ ${dayTime(post.effective_at)}، على طلبات الفريق المنشأة بعدها ومنها مبيعاتكِ.`;
}

export function historyLine(term: DeputyTerm): string {
  const what = term.kind === "rate" ? `تغيير النسبة إلى ${Number(term.rate)}٪` : `نائبة بنسبة ${Number(term.rate)}٪`;
  const end = term.close_reason ? `، ${closed[term.close_reason] ?? "انتهت"}` : "";
  return `${what} — ${term.team}${end}`;
}

export function DeputySpaceSection({ active, hidden, refreshKey }: { active: boolean; hidden: boolean; refreshKey?: unknown }) {
  const color = usePalette();
  const [space_, setSpace] = useState<DeputySpace | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!active) return;
    const abort = new AbortController();
    rpc<DeputySpace>("marketer_deputy_space", {}, abort.signal).then(
      (next) => { setSpace(next); setFailed(false); },
      // A server without the post (an older release) or a dropped request: keep what she saw; the retry shows only if
      // she held the post already.
      () => { if (!abort.signal.aborted) setFailed(true); });
    return () => abort.abort();
  }, [active, refreshKey, attempt]);

  const s = space_;
  if (!s || (!s.post && !s.history.length)) return null;
  const post = s.post;
  const past = s.history.filter((t) => t.id !== post?.id);
  return (
    <View style={{ gap: space.xs }} testID="deputy-space">
      <Txt kind="small" tone="soft" accessibilityRole="header" style={{ paddingHorizontal: space.sm }}>مساحة نائبة المشرفة</Txt>
      <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, ...continuous, borderWidth: 1, borderColor: color.line, padding: space.md, gap: space.md }}>
        <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
          <View style={{ width: 36, height: 36, borderRadius: radius.sm, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" }}>
            <ShieldCheck size={20} color={color.brand} aria-hidden />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Txt kind="body" style={{ textAlign: "right" }}>{post ? post.team : "لا منصب حالياً"}</Txt>
            {post && <Txt kind="small" tone="soft" style={{ textAlign: "right" }} testID="deputy-space-post">{postLine(post)}</Txt>}
          </View>
          {post && <Badge title={stateBadge[post.state].title} tone={stateBadge[post.state].tone} />}
        </View>
        <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
          <MetricTile index={0} label="أرباحي المقيّدة" value={money(s.credited)} hidden={hidden} tone="done" note="من طلبات مسلّمة" testID="deputy-credited" />
          <MetricTile index={1} label="معلّقة" value={money(s.waiting)} hidden={hidden} note="على طلبات لم تُسلَّم بعد" testID="deputy-waiting" />
        </View>
        {s.returned > 0 && <View style={{ flexDirection: "row-reverse", gap: space.sm }}>
          <MetricTile index={2} label="مرتجعات" value={money(s.returned)} hidden={hidden} tone="attention" note="عُكست من حصتكِ" testID="deputy-returned" />
        </View>}
        <Txt kind="caption" tone="faint" style={{ textAlign: "right" }}>
          حصتكِ جزء من حصة المشرفة نفسها، وتبقى لكِ على الطلبات المؤهلة قبل انتهاء المنصب ولو سُلّمت بعده. لا تعرض هذه المساحة بيانات زميلاتكِ.
        </Txt>
        {failed && <Banner tone="warning" message="تعذّر تحديث المساحة؛ القيم من آخر تحديث." action={{ title: "إعادة المحاولة", onPress: () => setAttempt((n) => n + 1) }} />}
        {past.length > 0 && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((o) => !o)} testID="deputy-history-toggle"
            style={({ pressed }) => [{ flexDirection: "row-reverse", alignItems: "center", gap: space.xs, minHeight: 44 }, pressed && { opacity: 0.6 }]}>
            {open ? <ChevronUp size={18} color={color.ink} aria-hidden /> : <ChevronDown size={18} color={color.ink} aria-hidden />}
            <Txt kind="small" tone="brand">سجل المناصب ({past.length})</Txt>
          </Pressable>
        )}
        {open && past.map((term) => (
          <View key={term.id} style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: space.sm, borderTopWidth: 1, borderColor: color.line, paddingTop: space.sm }}>
            <Txt kind="small" style={{ flex: 1, textAlign: "right" }}>{historyLine(term)}</Txt>
            <Txt kind="caption" tone="soft" numeric>{dayTime(term.created_at)}</Txt>
          </View>
        ))}
      </View>
    </View>
  );
}
