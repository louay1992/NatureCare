// The same confirmed invitation everywhere, even while the post-save session refresh is still in flight.
// A save with an unknown outcome closes all affected codes until the server confirms which team owns each one.
import React, { createContext, useContext, useState, type ReactNode } from "react";
import { Platform, View } from "react-native";
import { Copy, Share2, UserPlus } from "lucide-react-native";
import { CopyCode } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Button, Txt } from "../../design/kit";
import { font, space } from "../../design/tokens";
import { shareText, textShareNotice } from "../share/shareText";
import { rtlRow } from "../storefront/controls";
import type { SupervisorTeam } from "./data";
import { joinCodeView, settleJoinCodes, type JoinCodeChanges } from "./joinCode";
import { ListCard } from "./parts";

type Codes = {
  settled: JoinCodeChanges;
  setChanged: React.Dispatch<React.SetStateAction<JoinCodeChanges>>;
  saving: boolean;
  setSaving: (saving: boolean) => void;
};
const Context = createContext<Codes | null>(null);

export function TeamCodes({ sessionRead, children }: { sessionRead: unknown; children: ReactNode }) {
  const [changed, setChanged] = useState<JoinCodeChanges>({});
  const [saving, setSaving] = useState(false);
  const settled = settleJoinCodes(changed, sessionRead);
  if (settled !== changed) setChanged(settled);
  return <Context.Provider value={{ settled, setChanged, saving, setSaving }}>{children}</Context.Provider>;
}

export function useTeamCodes() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing team code provider");
  return value;
}

/** On the phone a long press selects the code, just as on a deposit. The button opens the system share sheet.
 * Browsers with a clipboard also get a separate one-tap copy of the exact code, without the invitation. */
function ConfirmedCode({ code, testID, card }: { code: string; testID: string; card?: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  const clipboard = Platform.OS === "web" && typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  const share = async () => {
    const result = await shareText(`انضمّي إلى فريقي في NatureCare بالكود ${code}`, "دعوة للانضمام إلى الفريق");
    setNotice(textShareNotice(result));
    return true; // Sharing has its own feedback and a cancelled sheet needs none.
  };
  if (card) return <View testID={testID} style={{ gap: space.sm }}>
    <View style={[rtlRow, { flexWrap: "wrap", gap: space.sm }]}>
      <View style={{ flexGrow: 1, flexBasis: 135 }}>
        <Txt kind="small" tone="soft">كود الانضمام</Txt>
        <Txt testID={testID + "-value"} kind="title" tone="brand" numeric selectable
          accessibilityLabel={`كود الانضمام، ${code.split("").join(" ")}`}
          accessibilityHint={clipboard ? undefined : "اضغطي مطوّلاً للنسخ"}
          style={{ writingDirection: "ltr" }}>{code}</Txt>
        {!clipboard && <Txt kind="caption" tone="soft">اضغطي مطوّلاً على الكود لنسخه.</Txt>}
      </View>
      {clipboard && <Button title="نسخ" small variant="ghost" icon={Copy} testID={testID + "-copy"}
        onPress={() => void clipboard.writeText(code).then(() => setNotice("نُسخ كود الانضمام."), () => setNotice("تعذّر النسخ. حدّدي الكود لنسخه."))} />}
    </View>
    <Button title="مشاركة الدعوة" icon={Share2} onPress={() => void share()} testID={testID + (clipboard ? "-invite" : "-copy")} />
    {!!notice && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">{notice}</Txt>}
  </View>;
  return (
    <View style={{ gap: space.xs }}>
      <CopyCode code={code} label="كود الانضمام" testID={testID} mode={clipboard ? "copy" : "share"}
        hint={clipboard ? undefined : "اضغطي مطوّلاً على الكود لنسخه."}
        onCopy={clipboard ? async (value) => { setNotice(null); await clipboard.writeText(value); return true; } : share} />
      {clipboard && <Button small variant="secondary" title="مشاركة الدعوة" icon={Share2} onPress={() => void share()} testID={`${testID}-invite`} />}
      {!!notice && <Txt kind="small" tone="soft" accessibilityLiveRegion="polite">{notice}</Txt>}
    </View>
  );
}

export function InviteCode({ team, testID, onRetry, card }: { team: SupervisorTeam; testID: string; onRetry?: () => void; card?: boolean }) {
  const { settled, saving } = useTeamCodes();
  const view = joinCodeView(team, settled);
  if (saving) return <Txt tone="soft" kind="small" accessibilityLiveRegion="polite">جارٍ تحديث كود الانضمام…</Txt>;
  if (!view.shareable || !view.code) {
    const prefix = testID === "team-code-share" ? "team-code" : testID;
    return (
      <View testID={`${prefix}-unsure`} style={{ gap: space.xs }}>
        <Txt kind="small" tone="warning">توقفت المشاركة مؤقتاً حتى نتحقق من كود الانضمام بعد آخر تغيير.</Txt>
        {onRetry && <Button small variant="ghost" title="التحقق الآن" onPress={onRetry} testID={`${prefix}-recheck`} />}
      </View>
    );
  }
  return <ConfirmedCode key={`${team.id}:${view.code}`} code={view.code} testID={testID} card={card} />;
}

export function TeamInvitation({ team, testID, onRetry }: { team: SupervisorTeam; testID: string; onRetry?: () => void }) {
  const c = usePalette();
  return (
    <ListCard testID={testID}>
      <View style={[rtlRow, { gap: space.sm }]}>
        <UserPlus size={21} color={c.brand} aria-hidden />
        <Txt kind="body" style={{ fontFamily: font.bold, flex: 1 }}>ادعي مسوّقة إلى فريقكِ</Txt>
      </View>
      <Txt kind="small" tone="soft">شاركي الكود معها لتستخدمه عند التسجيل. سيظهر طلبها هنا للموافقة عليه.</Txt>
      <InviteCode team={team} testID={`${testID}-code`} onRetry={onRetry} />
    </ListCard>
  );
}
