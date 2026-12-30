// Which captain: the first page of anything he does with another one. The ones he starred stand first; the star and the choice are two places,
// so starring a colleague never chooses another one for the operation.
import React from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Ground, L, LeafButton, Lit, Mark, PageScroll, PaperPage, SearchField, useLeaf } from "@naturecare/ui";
import type { PeerCaptain } from "../domain/peer-transfers";
import { LinesSkeleton, NotLoaded, NotMore } from "./goodsParts";
import { Empty } from "./primitives";

const STAR = "m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z";
function PeerCaptainOption({ captain, selected, disabled, saving, onSelect, onFavorite }: { captain: PeerCaptain; selected: boolean; disabled: boolean; saving: boolean; onSelect: () => void; onFavorite: () => void }) {
  const c = useLeaf(), liked = !!captain.favorite;
  return (
    <View>
      <Lit testID={`peer-recipient-${captain.id}`} accessibilityRole="radio" accessibilityLabel={`${captain.name}، ${captain.warehouse_name}`} aria-checked={selected} accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onSelect} past={-5}
        style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, minHeight: 64, paddingVertical: 8, paddingRight: 16, paddingLeft: 14, opacity: disabled && !selected ? 0.5 : 1 }}>
        <View style={{ flex: 1, minWidth: 0 }}><L weight={600}>{captain.name}</L><L size={13} color={c.muted}>{captain.warehouse_name}</L></View>
        <View style={{ width: 48 }} />
        <Mark kind="radio" on={selected} />
      </Lit>
      <Pressable testID={`peer-favorite-${captain.id}`} accessibilityRole="button" accessibilityLabel={`${liked ? "إزالة" : "إضافة"} ${captain.name} ${liked ? "من" : "إلى"} المفضلة`} aria-pressed={liked} accessibilityState={{ selected: liked, disabled: disabled || saving, busy: saving }} disabled={disabled || saving} onPress={onFavorite}
        style={({ pressed }) => ({ position: "absolute", left: 50, top: 0, bottom: 0, width: 50, alignItems: "center", justifyContent: "center", opacity: saving ? 0.45 : pressed ? 0.6 : 1 })}>
        <Svg width={24} height={24} viewBox="0 0 24 24"><Path d={STAR} fill={liked ? c.accent : "none"} stroke={liked ? c.accent : c.field} strokeWidth={1.8} strokeLinejoin="round" /></Svg>
      </Pressable>
    </View>
  );
}

export function CaptainPage({ title, sub, label, next, query, onQuery, captains, chosen, readonly, saving, error, onRetry, onChoose, onFavorite, onNext, children, testID }: {
  title: string; sub: string; /** What the search field is for. */ label: string; /** What the button leads to once he has chosen. */ next: string; query: string; onQuery: (text: string) => void;
  /** Nothing until they are read. */ captains?: readonly PeerCaptain[]; chosen: string; readonly: boolean; saving?: string; error?: string; onRetry: () => void;
  onChoose: (captain: PeerCaptain) => void; onFavorite: (captain: PeerCaptain) => void; onNext: () => void; /** Over the list: what he should know first. */ children?: React.ReactNode; testID?: string;
}) {
  const own = !!captains?.some((x) => x.id === chosen) || (!!chosen && !!query.trim());
  return (
    <PaperPage testID={testID} title={title} sub={sub} fixed={captains ? <SearchField value={query} onChange={onQuery} label={label} placeholder="اسم الكابتن" /> : undefined}
      foot={<LeafButton testID="peer-review" soft={!own} disabled={readonly || !captains} label={own ? next : "اختر الكابتن"} onPress={onNext} />}>
      <PageScroll gap={12}>
        {children}
        {!captains && (error ? <NotLoaded testID="peer-error" what="الكباتن" why={error} onRetry={onRetry} /> : <LinesSkeleton testID="peer-waiting" count={5} label="نحمّل كباتن محافظتك" />)}
        {!!captains && !!error && <NotMore why={error} onRetry={onRetry} />}
        {!!captains?.length && <Ground><View accessibilityRole="radiogroup" accessibilityLabel="الكابتن" style={{ paddingVertical: 6 }}>{captains.map((x) => <PeerCaptainOption key={x.id} captain={x} selected={chosen === x.id} disabled={readonly} saving={saving === x.id} onSelect={() => onChoose(x)} onFavorite={() => onFavorite(x)} />)}</View></Ground>}
        {!!captains && !captains.length && <Empty icon="search" title={query.trim() ? "لا كابتن بهذا الاسم" : "لا كابتن متاح الآن"} detail="يظهر هنا كباتن محافظتك المربوطون بمستودع." />}
      </PageScroll>
    </PaperPage>
  );
}
