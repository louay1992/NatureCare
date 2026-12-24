// «أنا متاح الآن» (phase 4.2b, A16): after a missed attempt she tells her captain she can answer. «الآن» is chosen first;
// she may offer a two-hour window instead (today's next two, or tomorrow morning, Damascus time), which the captain and
// her seller read as «يناسبها» and which never becomes the order's appointment. One request per attempt: a second tap,
// or a retry after a lost answer, returns the same request and tells nobody again. Every refusal is said in her words,
// under the button, and the sheet stays open so she can try again.
import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { Clock, PhoneCall } from "lucide-react-native";
import { ChoiceCards } from "@naturecare/ui/src/Choice";
import { useUITheme } from "@naturecare/ui/src/theme";
import { AccountError, availableNow, type AvailableAnswer } from "./account";
import { Sheet } from "./form";
import { availableFailure, suitsOptions, type OrderDetail } from "./orders";
import { PrimaryButton, T } from "./ui";

export function AvailableSheet({ open, close, order, done }: {
  open: boolean; close: () => void; order: OrderDetail;
  /** The server's answer: `ok` (told), or `not_now` / `not_found` (the order moved on), so the screen reads it again. */
  done: (answer: AvailableAnswer) => void;
}) {
  const theme = useUITheme();
  // The windows are worked out when the sheet opens, so one passing the hour while it is open is still offered as shown.
  const [options, setOptions] = useState(() => suitsOptions());
  const [choice, setChoice] = useState("now");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The order moved on (no longer waiting for a call, or not hers): sending again would only be refused again.
  const [over, setOver] = useState(false);
  const [openedFor, setOpenedFor] = useState(open);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) { setOptions(suitsOptions()); setChoice("now"); setError(null); setOver(false); }
  }
  const captain = order.courier?.name ? `الكابتن ${order.courier.name}` : "الكابتن";
  const send = async () => {
    if (busy) return;
    const picked = options.find((o) => o.key === choice) ?? options[0];
    setBusy(true); setError(null);
    try {
      const answer = await availableNow(order.id, picked.from && picked.to ? { from: picked.from, to: picked.to } : null);
      if (answer.status === "ok") { done(answer); return; }
      setError(availableFailure(answer.status));
      setOver(true);
      done(answer);
    } catch (e) {
      setError(e instanceof AccountError ? availableFailure(e.code, e.code === "SUITS" ? e.message : null) : availableFailure("server"));
    } finally { setBusy(false); }
  };
  return (
    <Sheet open={open} close={close} title="أنا متاح الآن" testID="available">
      {/* The choices scroll inside the sheet; the action stays under them, on screen from 320 px and with large text. */}
      <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled">
        <T size={14} color={theme.inkSoft}>
          نخبر {captain} أنك متاح للرد، في الوقت الذي تختاره، ونخبر {order.seller.name ?? "مسوّقتك"}. لا يتغيّر موعد طلبك.
        </T>
        <ChoiceCards label="متى يتصل بك؟" value={choice} onChange={(k) => { setChoice(k); setError(null); }} testID="available-when"
          options={options.map((o) => ({
            key: o.key, title: o.key === "now" ? "الآن" : o.range ?? o.label, testID: `available-${o.key}`,
            detail: o.key === "now" ? "يتصل بك في أقرب وقت" : `${o.day ?? ""}، بتوقيت دمشق`,
            icon: o.key === "now" ? <PhoneCall size={18} color={theme.brand} /> : <Clock size={18} color={theme.inkSoft} />,
          }))} />
        {!!error && <T size={13} color={theme.danger} accessibilityLiveRegion="polite" testID="available-error">{error}</T>}
      </ScrollView>
      <View>
        {over
          ? <PrimaryButton tone="soft" label="إغلاق" onPress={close} testID="available-close-done" />
          : <PrimaryButton label={busy ? "نخبر الكابتن…" : `أخبر ${captain}`} onPress={() => void send()} disabled={busy} testID="available-send"
              hint="يرسل إلى الكابتن أنك متاح، مرة واحدة لهذه المحاولة" />}
      </View>
    </Sheet>
  );
}
