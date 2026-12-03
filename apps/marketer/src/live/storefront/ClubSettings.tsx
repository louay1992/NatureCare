import React, { useMemo } from "react";
import { BellRing, CalendarClock, Flower2, Move, Sparkles, Target } from "lucide-react-native";
import { draftProblem, useDraft, type DraftField } from "@naturecare/ui";
import { saveClubPreferences, type Programme } from "../programme";
import { DraftSheet } from "./DraftSheet";
import { PrefChoice, PrefGroup, PrefSwitch } from "./PrefRows";
import { clubFields, clubPayload, clubPrefs, gardenLabels, remindDays, remindLabel, type ClubPrefs } from "./draftFields";
import { DEFAULT_MEMORY, motionLabels, placeLabels, portalPrefs, withPortalPrefs, type PortalMemory, type PortalPrefs } from "../plus/portal/memory";

type Prefs = ClubPrefs & PortalPrefs;
const portalFields: DraftField<Prefs>[] = [
  { key: "motion", label: "حركة شعار Plus", show: (v) => motionLabels[v.motion] },
  { key: "place", label: "مكان شعار Plus", show: (v) => placeLabels[v.place] },
];
// The club's fields read only ClubPrefs keys and define no `undo`, so they stand for the combined draft as they are.
const fields: DraftField<Prefs>[] = [...(clubFields as unknown as DraftField<Prefs>[]), ...portalFields];
const clubOnly = ({ motion: _motion, place: _place, ...club }: Prefs): ClubPrefs => club;

// «تفضيلات NatureCare Plus» (the club's preferences, opened from the level card in «مكافآتي» › «مستواي»). Each choice used to be saved by its own request on tap; now her choices wait in the
// «N تغييرات» bar like every other setting, and applying sends them all in one request (marketer_club_preferences_save,
// one transaction): either every change applies, or none does and the draft stays with the server's message.
// The floating Plus logo's two choices (how lively it is, the side it rests on) belong to this phone, not the server: they
// wait in the same bar and are kept on the phone only once the server part (if any) has been accepted.
export function ClubSettings({ preferences, accept, close, portal }: {
  preferences: Programme["preferences"];
  /** The programme as the server returns it after each saved change. */
  accept: (next: Programme) => void;
  close: () => void;
  /** The floating logo's memory for this account on this phone. */
  portal?: { memory: PortalMemory; update: (change: (memory: PortalMemory) => PortalMemory) => void };
}) {
  const portalMemory = portal?.memory;
  const applied = useMemo<Prefs>(() => ({ ...clubPrefs(preferences), ...portalPrefs(portalMemory ?? DEFAULT_MEMORY) }),
    [preferences, portalMemory]);
  const club = useDraft(applied, fields, {
    fallbackError: "تعذّر حفظ تفضيلات NatureCare Plus. تحقّقي من الاتصال وحاولي مجدداً.",
    save: async (draft) => {
      const payload = clubPayload(clubOnly(applied), clubOnly(draft));
      if (Object.keys(payload).length) {
        try {
          accept(await saveClubPreferences(payload));
        } catch (problem) {
          // The server explains a refusal or a lost connection in Arabic; anything else shows the fallback.
          const message = (problem as Error)?.message ?? "";
          throw /[\u0600-\u06FF]/.test(message) ? draftProblem(message) : problem;
        }
      }
      portal?.update((memory) => withPortalPrefs(memory, { motion: draft.motion, place: draft.place }));
    },
  });
  const { draft, busy } = club;
  const set = (patch: Partial<Prefs>) => club.set((now) => ({ ...now, ...patch }));
  return (
    <DraftSheet title="تفضيلات NatureCare Plus" draft={club} onClose={close} applyTitle="اعتماد التفضيلات"
      idle="لا يُحفظ شيء قبل مراجعة التغييرات.">
      <PrefGroup title="حديقة إنجازك" caption="تنمو الحديقة مع طلباتك المسلّمة في «مستواي».">
        <PrefChoice icon={Flower2} title="طريقة العرض" value={draft.garden} disabled={busy} onChange={(garden) => set({ garden })}
          options={(Object.keys(gardenLabels) as ClubPrefs["garden"][]).map((key) => ({ key, label: gardenLabels[key] }))} />
      </PrefGroup>
      <PrefGroup title="تنبيه انتهاء النقاط" caption="تنبيه مجمّع واحد يومياً، وفق إشعارات الحساب.">
        <PrefSwitch icon={BellRing} title="تنبيه انتهاء النقاط" value={draft.expiry_reminders} disabled={busy} onChange={(expiry_reminders) => set({ expiry_reminders })} />
        {draft.expiry_reminders && <PrefChoice icon={CalendarClock} title="موعد التنبيه" value={String(draft.remind_days)} disabled={busy}
          onChange={(days) => set({ remind_days: Number(days) })} options={remindDays.map((days) => ({ key: String(days), label: remindLabel(days) }))} />}
      </PrefGroup>
      {portal && (
        <PrefGroup title="شعار Plus العائم" caption="يظهر فوق الرئيسية والمنتجات وطلباتي وحسابي. «تقليل الحركة» في الهاتف يسبق هذا الاختيار دائماً.">
          <PrefChoice icon={Sparkles} title="حركة الشعار" value={draft.motion} disabled={busy} onChange={(motion) => set({ motion })}
            options={(Object.keys(motionLabels) as PortalPrefs["motion"][]).map((key) => ({ key, label: motionLabels[key] }))} />
          <PrefChoice icon={Move} title="مكان الشعار" value={draft.place} disabled={busy} onChange={(place) => set({ place })}
            options={(Object.keys(placeLabels) as PortalPrefs["place"][]).map((key) => ({ key, label: placeLabels[key] }))} />
        </PrefGroup>
      )}
      <PrefGroup title="حسابي">
        <PrefSwitch icon={Target} title="إظهار هدفي في حسابي" detail="بطاقة مكافأتك القادمة في صفحة حسابي." value={draft.account_target} disabled={busy}
          onChange={(account_target) => set({ account_target })} />
      </PrefGroup>
    </DraftSheet>
  );
}
