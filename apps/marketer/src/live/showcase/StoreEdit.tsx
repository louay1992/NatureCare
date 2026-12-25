// «تحرير المتجر»: what stands under her store's head in the edit mode. First what her customers have now against what is
// still a draft, then the four desks as cards that say where each one stands, then what needs a price (set in the
// products gallery alone), then the small tools: the order, her card, the pause and her code.
import React from "react";
import { StyleSheet, View, type GestureResponderEvent } from "react-native";
import { BadgePercent, Layers, LayoutList, ListOrdered, Pause, Play, QrCode, Store, type LucideIcon } from "lucide-react-native";
import { MeaningBadge } from "@naturecare/ui";
import { changesCount, offersCount, productsCount, routinesCount, routinesOf, setsCount, type ShowcaseDraft, type ShowcaseState } from "@naturecare/ui/src/showcase";
import { ActionPressable } from "../../design/ActionPressable";
import { formatDay } from "../../design/format";
import { Banner, Button, Txt } from "../../design/kit";
import { useCorners, usePalette } from "../../design/Theme";
import { font, radius, space } from "../../design/tokens";
import type { Origin } from "../pricing/Window";
import { rtlRow } from "../storefront/controls";

export type DeskKey = "identity" | "offers" | "collections" | "routines";
const at = (e: GestureResponderEvent): Origin => ({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });

export function StoreEdit({ state, draft, waiting, deals, offers, onOpen, onPrice, onArrange, onShare, onStatus, statusBusy, offline, code }: {
  state: ShowcaseState; draft: ShowcaseDraft; waiting: number;
  /** Her saved profit is above the company offer's ceiling: it waits for the regular price, and the rates leave it alone. */
  deals: number; offers: { live: number; stopped: number; all: number };
  onOpen: (key: DeskKey, origin: Origin) => void; onPrice: (origin: Origin) => void; onArrange: () => void; onShare: () => void; onStatus: () => void; statusBusy: boolean; offline?: boolean; code: React.ReactNode;
}) {
  const { store } = state, live = store.published_revision > 0, paused = store.status === "paused", changes = state.changes.count;
  const routines = routinesOf(draft).length, sets = draft.collections.length;
  const standing = !live ? { label: "لم يُنشر بعد", meaning: "attention" as const, note: "لا يراه زبائنكِ قبل أول نشر." }
    : paused ? { label: "متوقف مؤقتاً", meaning: "attention" as const, note: "يرى زبائنكِ أنه متوقف، ولا يطلبون منه." }
      : changes ? { label: "منشور", meaning: "done" as const, note: `ومعه ${changesCount(changes)} في المسوّدة.` }
        : { label: "منشور", meaning: "done" as const, note: store.published_at ? `كما ترينه هنا، منذ ${formatDay(store.published_at)}.` : "كما ترينه هنا." };
  return (
    <View style={{ gap: space.md }} testID="store-edit">
      <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        <MeaningBadge label={standing.label} meaning={standing.meaning} icon testID="store-standing" style={styles.badge} />
        <Txt kind="small" tone="soft" style={styles.note}>{standing.note}</Txt>
      </View>
      <View style={styles.desks}>
        <Desk icon={Store} title="هوية متجري" note={draft.identity.photo ? "الاسم والشعار والألوان" : "أضيفي شعاركِ"} testID="showcase-identity" onPress={e => onOpen("identity", at(e))} />
        <Desk icon={BadgePercent} title="عروضي" warn={offers.stopped > 0} testID="showcase-offers" onPress={e => onOpen("offers", at(e))}
          note={offers.stopped ? (offers.stopped === 1 ? "عرض متوقف يحتاجكِ" : `${offersCount(offers.stopped)} بحاجة إليكِ`) : offers.live ? (offers.live === 1 ? "عرض منشور" : offers.live === 2 ? "عرضان منشوران" : `${offersCount(offers.live)} منشورة`) : offers.all ? "لم يُنشر منها شيء" : "خصم أو هدية من ربحكِ"} />
        <Desk icon={Layers} title="مجموعاتي" note={sets ? setsCount(sets) : "منتجات تحت اسم واحد"} testID="showcase-collections" onPress={e => onOpen("collections", at(e))} />
        <Desk icon={ListOrdered} title="روتيناتي" note={routines ? routinesCount(routines) : "خطوات تُستعمل بالترتيب"} testID="showcase-routines" onPress={e => onOpen("routines", at(e))} />
      </View>
      {waiting > 0 && <Banner tone="warning" message={`${productsCount(waiting)} ${waiting === 1 ? "بحاجة لتسعير ولا يراه" : "بحاجة لتسعير ولا يراها"} زبائنكِ.`} action={{ title: "تسعيرها", onPress: () => onPrice({ x: 0, y: 0 }) }} />}
      {deals > 0 && <Txt kind="small" tone="soft" testID="store-deals-waiting">{productsCount(deals)} ضمن عرض الشركة، وربحكِ المحفوظ أعلى من سقف العرض. {deals === 1 ? "يعود" : "تعود"} لمتجركِ بعد انتهائه.</Txt>}
      <View style={[rtlRow, { gap: space.sm, flexWrap: "wrap" }]}>
        <Button small variant="secondary" title="الترتيب" icon={LayoutList} onPress={onArrange} testID="showcase-arrange" />
        {live && <Button small variant="secondary" title="بطاقة QR" icon={QrCode} onPress={onShare} testID="showcase-share-card-open" />}
        {live && <Button small variant="ghost" title={paused ? "استئناف المتجر" : "إيقاف مؤقت"} icon={paused ? Play : Pause} loading={statusBusy} disabled={offline || statusBusy} hint={offline ? "يلزم اتصال" : undefined}
          onPress={onStatus} testID="showcase-status" />}
      </View>
      {code}
    </View>
  );
}

function Desk({ icon: Icon, title, note, warn, testID, onPress }: { icon: LucideIcon; title: string; note: string; warn?: boolean; testID: string; onPress: (e: GestureResponderEvent) => void }) {
  const c = usePalette(), corners = useCorners();
  return (
    <ActionPressable testID={testID} accessibilityRole="button" accessibilityLabel={`${title}، ${note}`} onPress={onPress}
      style={({ pressed }) => [styles.desk, { backgroundColor: pressed ? c.brandSoft : c.surface, borderColor: c.line, borderRadius: corners.lg }]}>
      <View style={[styles.icon, { backgroundColor: c.brandSoft }]}><Icon size={20} color={c.brand} aria-hidden /></View>
      <View style={{ gap: 2, alignSelf: "stretch" }}>
        <Txt style={{ fontFamily: font.bold }} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{title}</Txt>
        <Txt kind="small" tone={warn ? "warning" : "soft"} numberOfLines={2}>{note}</Txt>
      </View>
    </ActionPressable>
  );
}

const styles = StyleSheet.create({
  note: { flexShrink: 1 },
  badge: { alignSelf: "center" },
  desks: { ...rtlRow, flexWrap: "wrap", gap: space.sm, alignItems: "stretch" },
  desk: { flexGrow: 1, flexBasis: "46%", minHeight: 104, padding: space.md, gap: space.sm, alignItems: "flex-end", borderWidth: 1, borderCurve: "continuous" },
  icon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
});
