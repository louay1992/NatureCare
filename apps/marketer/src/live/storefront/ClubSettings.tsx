import React, { useMemo } from "react";
import { BellRing, CalendarClock, Flower2, Target } from "lucide-react-native";
import { draftProblem, useDraft } from "@naturecare/ui";
import { saveClubPreference, type Programme } from "../programme";
import { DraftSheet } from "./DraftSheet";
import { PrefChoice, PrefGroup, PrefSwitch } from "./PrefRows";
import { clubFields, clubPrefs, clubRequests, gardenLabels, remindDays, remindLabel, type ClubPrefs } from "./draftFields";

// «تفضيلات نادي NatureCare». Each choice used to be saved by its own request on tap; now her choices wait in the
// «N تغييرات» bar like every other setting, and applying sends one request per change, in the order of the review.
// When one request fails, the ones before it stay applied (the server already holds them) and only the rest stay
// pending with the server's message.
export function ClubSettings({ preferences, accept, close }: {
  preferences: Programme["preferences"];
  /** The programme as the server returns it after each saved change. */
  accept: (next: Programme) => void;
  close: () => void;
}) {
  const applied = useMemo(() => clubPrefs(preferences), [preferences]);
  const club = useDraft(applied, clubFields, {
    fallbackError: "تعذّر حفظ تفضيلات النادي. تحقّقي من الاتصال وحاولي مجدداً.",
    save: async (draft) => {
      for (const { action, value } of clubRequests(applied, draft)) {
        try {
          accept(await saveClubPreference(action, null, value));
        } catch (problem) {
          // The server explains a refusal or a lost connection in Arabic; anything else shows the fallback.
          const message = (problem as Error)?.message ?? "";
          throw /[\u0600-\u06FF]/.test(message) ? draftProblem(message) : problem;
        }
      }
    },
  });
  const { draft, busy } = club;
  const set = (patch: Partial<ClubPrefs>) => club.set((now) => ({ ...now, ...patch }));
  return (
    <DraftSheet title="تفضيلات نادي NatureCare" draft={club} onClose={close} applyTitle="اعتماد تفضيلات النادي"
      idle="لا يُحفظ شيء قبل مراجعة التغييرات.">
      <PrefGroup title="حديقة إنجازك" caption="تنمو الحديقة مع طلباتك المسلّمة في صفحة النادي.">
        <PrefChoice icon={Flower2} title="طريقة العرض" value={draft.garden} disabled={busy} onChange={(garden) => set({ garden })}
          options={(Object.keys(gardenLabels) as ClubPrefs["garden"][]).map((key) => ({ key, label: gardenLabels[key] }))} />
      </PrefGroup>
      <PrefGroup title="تنبيه انتهاء النقاط" caption="تنبيه مجمّع واحد يومياً، وفق إشعارات الحساب.">
        <PrefSwitch icon={BellRing} title="تنبيه انتهاء النقاط" value={draft.expiry_reminders} disabled={busy} onChange={(expiry_reminders) => set({ expiry_reminders })} />
        {draft.expiry_reminders && <PrefChoice icon={CalendarClock} title="موعد التنبيه" value={String(draft.remind_days)} disabled={busy}
          onChange={(days) => set({ remind_days: Number(days) })} options={remindDays.map((days) => ({ key: String(days), label: remindLabel(days) }))} />}
      </PrefGroup>
      <PrefGroup title="حسابي">
        <PrefSwitch icon={Target} title="إظهار هدفي في حسابي" detail="بطاقة مكافأتك القادمة في صفحة حسابي." value={draft.account_target} disabled={busy}
          onChange={(account_target) => set({ account_target })} />
      </PrefGroup>
    </DraftSheet>
  );
}
