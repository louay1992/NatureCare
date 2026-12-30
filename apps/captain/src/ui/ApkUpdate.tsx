// «تحديث التطبيق»: where the update stands, what changes for him, and the one next step. The same words in the page and in the window that asks.
import React, { useRef, useState } from "react";
import { View } from "react-native";
import { L, leaf, LeafButton, LeafIcon, Note, PageScroll, PaperPage, Progress, Row, Rows, Section, useLeaf } from "@naturecare/ui";
import { countAr, ORDERS } from "../domain/arabic";
import { noteLines, updateLook, type UpdateLook } from "../domain/updates";
import { installerSettings } from "../services/updates";
import type { useUpdates } from "../services/useUpdates";
import { Sheet } from "./primitives";

type Updating = ReturnType<typeof useUpdates>;
const lookOf = (updates: Updating, version: string) => updateLook({ ...updates, version });

function Changes({ notes, titled }: { notes: string; titled?: boolean }) {
  const c = useLeaf(), lines = noteLines(notes);
  if (!lines.length) return null;
  return (
    <>
      {titled && <Section title="ما يتغيّر عليك" />}
      <View testID="update-notes" style={{ gap: 8 }}>
        {lines.map((line, i) => (
          <View key={i} style={{ flexDirection: "row-reverse", alignItems: "flex-start", gap: 10 }}>
            <View style={{ width: 11, height: 10, borderRadius: 5, borderBottomLeftRadius: 2, backgroundColor: c.action, marginTop: 8 }} />
            <L style={{ flex: 1 }}>{line}</L>
          </View>
        ))}
      </View>
    </>
  );
}
function Coming({ look }: { look: UpdateLook }) {
  const c = useLeaf();
  if (look.progress == null) return null;
  return (
    <View style={{ marginTop: 12 }}>
      <Progress value={look.progress / 100} label="تنزيل التحديث" />
      <L size={13} color={c.muted} style={{ marginTop: 4 }}>{"\u2066" + look.progress + "%\u2069"} من {look.size}</L>
    </View>
  );
}
function Next({ look, updates, busy, online, onSearch }: { look: UpdateLook; updates: Updating; busy: boolean; online: boolean; onSearch?: () => void }) {
  const { does, label, kind, icon, busy: runs, disabled } = look.main;
  if (does === "none") return null;
  const go = () => { if (does === "install") void updates.install(); else if (does === "search") onSearch?.(); else if (updates.release) void updates.download(updates.release); };
  return <LeafButton testID={does === "search" ? "updates-check" : "update-go"} kind={kind} icon={icon} label={label} busy={runs} disabled={disabled || busy || (does === "download" && !online)} onPress={go} />;
}

export function UpdatesPage({ updates, version, busy, online, round, auto, onAuto, onSearch, screens }: {
  updates: Updating; version: string; busy: boolean; online: boolean; /** Orders he carries now. */ round: number;
  auto: boolean; onAuto: (on: boolean) => void; onSearch: () => void;
  /** The small updates that come without installing. */ screens?: { busy: boolean; onCheck: () => void };
}) {
  const c = useLeaf(), look = lookOf(updates, version), [wrong, setWrong] = useState("");
  return (
    <PaperPage title="تحديث التطبيق" titleTestID="page-title" testID="updates-screen" foot={look.main.does === "none" ? undefined : <Next look={look} updates={updates} busy={busy} online={online} onSearch={onSearch} />}>
      <PageScroll>
        <View testID="update-state" accessibilityLiveRegion="polite" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 16, paddingVertical: 6 }}>
          <View style={[{ width: 78, height: 70, alignItems: "center", justifyContent: "center", backgroundColor: look.tone === "bad" ? c.redFill : c.tint }, leaf("hold")]}><LeafIcon name={look.icon} size={34} color={look.tone === "bad" ? c.red : c.primary} /></View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <L size={20} weight={700}>{look.title}</L>
            <L color={c.muted}>{look.sub}</L>
          </View>
        </View>
        <Coming look={look} />
        {updates.release && <Changes titled notes={updates.release.notes} />}
        {look.main.does === "install" && round > 0 && <Note icon="motorcycle" tone="warn" title={"في جولتك " + countAr(round, ORDERS)} style={{ marginTop: 16 }}>التثبيت يغلق التطبيق نحو دقيقة. الأفضل بعد الإغلاق، والتحديث ينتظرك.</Note>}
        {look.main.does === "download" && !look.main.disabled && !online && <Note icon="unavailable" tone="warn" style={{ marginTop: 16 }}>التنزيل يحتاج اتصالاً.</Note>}
        <Rows style={{ marginTop: 24 }}>
          {updates.supported && <Row testID="updates-auto" icon="inbound" title="نزّله وحده" note="عبر Wi-Fi فقط، ثم يسألك قبل التثبيت" mark="switch" on={auto} label="تنزيل التحديثات تلقائياً عبر Wi-Fi" onPress={() => onAuto(!auto)} />}
          {updates.supported && <Row testID="updates-permission" icon="shield" title="إذن تثبيت التحديثات" note="يفتح إعدادات الهاتف، ويُطلب مرة واحدة" onPress={() => { setWrong(""); void installerSettings().catch(() => setWrong("لا يفتح هاتفك هذه الصفحة. ابحث عنها في إعداداته.")); }} />}
          {screens && <Row testID="updates-screens" icon="refresh" title={screens.busy ? "نبحث عن تحديث صغير" : "التحديثات الصغيرة"} note="تصل دون تثبيت جديد" chevron={false} disabled={screens.busy || busy} onPress={screens.onCheck} />}
        </Rows>
        {!!wrong && <Note icon="unavailable" tone="bad" alert style={{ marginTop: 12 }}>{wrong}</Note>}
        <L size={13} color={c.muted} style={{ marginTop: 12 }}>يبقى دخولك وإعداداتك ومسوداتك بعد التحديث.</L>
      </PageScroll>
    </PaperPage>
  );
}

/** A new version was found, outside the round: what it brings, and its next step from here. */
export function UpdatePrompt({ updates, version, busy, online, onLater }: { updates: Updating; version: string; busy: boolean; online: boolean; onLater: () => void }) {
  const c = useLeaf(), look = lookOf(updates, version), size = look.size, closing = useRef<(() => void) | null>(null);
  return (
    <Sheet testID="update-prompt" title={look.title} detail={look.sub} onClose={onLater} closeRef={closing}
      footer={<>
        <Next look={look} updates={updates} busy={busy} online={online} />
        <LeafButton testID="update-later" kind="text" label="ليس الآن" onPress={() => (closing.current ?? onLater)()} />
      </>}>
      <Coming look={look} />
      {updates.release && <Changes notes={updates.release.notes} />}
      {!online && look.main.does === "download" && <Note icon="unavailable" tone="warn">التنزيل يحتاج اتصالاً.</Note>}
      <L size={13} color={c.muted}>{size && look.progress == null ? size + ". " : ""}يبقى دخولك وإعداداتك ومسوداتك كما هي.</L>
    </Sheet>
  );
}
