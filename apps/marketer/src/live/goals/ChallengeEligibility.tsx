import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { RefreshCw, UsersRound } from "lucide-react-native";
import { SkeletonBlock } from "@naturecare/ui";
import { Banner, Txt } from "../../design/kit";
import { themedStyles, usePalette } from "../../design/Theme";
import { font, space, touch } from "../../design/tokens";
import { rpc } from "../api";
import { AnimatedChevron } from "../storefront/ClubParts";
import { IconButton, rtlRow } from "../storefront/controls";
import { fetchEligibility, type Eligibility } from "./teamEligibility";

function BlockedMembers({ names }: { names: string[] }) {
  const [open, setOpen] = useState(false);
  const c = usePalette(), s = useStyles();
  const label = open ? "إخفاء غير المتاحات للمشاركة" : "عرض غير المتاحات للمشاركة";
  return (
    <View style={s.list}>
      <Pressable testID="challenge-blocked-toggle" accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ expanded: open }} aria-expanded={open} onPress={() => setOpen((prev) => !prev)}
        style={({ pressed }) => [s.toggle, pressed && s.pressed]}>
        <Txt tone="brand" kind="small" style={[s.flex, s.bold]}>{label}</Txt>
        <AnimatedChevron open={open} color={c.brand} />
      </Pressable>
      {open && (
        <View testID="challenge-blocked-list" style={s.list}>
          <Txt kind="caption" tone="soft">هؤلاء المسوّقات منضمّات حالياً إلى تحدٍّ آخر.</Txt>
          {names.map((name, i) => <Txt kind="small" key={i} style={s.name}>{name}</Txt>)}
        </View>
      )}
    </View>
  );
}

export function ChallengeEligibility({ teamName, eligibility, refresh }: {
  teamName?: string; eligibility: Eligibility | null | undefined; refresh?: () => void;
}) {
  const c = usePalette(), s = useStyles();
  return (
    <View style={s.panel} testID="challenge-eligibility">
      <View style={s.row}>
        <UsersRound size={20} color={c.brand} aria-hidden />
        <Txt tone="brand" accessibilityRole="header" style={[s.bold, s.flex]}>{teamName ? `المشاركة · ${teamName}` : "المشاركة في التحدّي"}</Txt>
        {!!refresh && !!eligibility && <IconButton slim bare icon={RefreshCw} label="تحديث حالة المشاركة" onPress={refresh} />}
      </View>
      <Txt kind="small" tone="soft">يمكن لكل مسوّقات الفريق المشاركة، باستثناء من انضمّت إلى تحدٍّ آخر ما زال قائماً.</Txt>
      {eligibility ? (
        <>
          <View style={s.row} accessibilityLiveRegion="polite">
            <View style={s.count} accessible accessibilityLabel={`متاحات للمشاركة الآن، ${eligibility.eligible}`}>
              <Txt testID="challenge-eligible-count" numeric kind="heading" tone="brand">{eligibility.eligible}</Txt>
              <Txt kind="small" tone="brand">متاحات الآن</Txt>
            </View>
            <View style={[s.count, s.blocked]} accessible accessibilityLabel={`غير متاحات للمشاركة، ${eligibility.blocked.length}`}>
              <Txt testID="challenge-blocked-count" numeric kind="heading" tone="gold">{eligibility.blocked.length}</Txt>
              <Txt kind="small" tone="gold">غير متاحات</Txt>
            </View>
          </View>
          {eligibility.blocked.length > 0 && <BlockedMembers names={eligibility.blocked} />}
          {eligibility.eligible === 0 && <Banner tone="warning" animate={false} message={eligibility.blocked.length
            ? "يمكنكِ حفظ المسوّدة. لن يُحجز أي مبلغ حتى تتاح مسوّقة واحدة على الأقل وتؤكّدي الإعلان."
            : "لا مسوّقات معتمدات في هذا الفريق بعد. يمكنكِ حفظ المسودة، وإعلان التحدّي بعد اعتماد مسوّقة في الفريق."} />}
        </>
      ) : eligibility === null && refresh ? (
        <Banner tone="warning" animate={false} message="تعذّر التحقق من المتاحات للمشاركة. يمكنكِ حفظ المسودة."
          action={{ title: "إعادة التحقق من المشاركات", onPress: refresh }} />
      ) : (
        <View accessible accessibilityLabel="جارٍ التحقق من المتاحات للمشاركة"><SkeletonBlock height={56} /></View>
      )}
    </View>
  );
}

/** Keyed by team ID in the editor: switching teams instantly clears the list, even before the next effect runs. */
export function DraftEligibility({ team }: { team: { id: string; name: string } }) {
  const [attempt, setAttempt] = useState(0);
  const [eligibility, setEligibility] = useState<Eligibility | null>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void fetchEligibility(rpc, team.id, signal).then((value) => {
      if (!signal.aborted) setEligibility(value ?? null);
    }).catch(() => { if (!signal.aborted) setEligibility(null); });
    return () => controller.abort();
  }, [team.id, attempt]);
  return <ChallengeEligibility teamName={team.name} eligibility={eligibility}
    refresh={() => { setEligibility(undefined); setAttempt((n) => n + 1); }} />;
}

const useStyles = themedStyles((c, r) => StyleSheet.create({
  row: { ...rtlRow, gap: space.sm },
  panel: { padding: space.md, borderRadius: r.md, backgroundColor: c.surfaceAlt, gap: space.sm },
  count: { flex: 1, minWidth: 0, padding: space.sm, borderRadius: r.md, alignItems: "center", backgroundColor: c.brandSoft },
  blocked: { backgroundColor: c.goldSoft },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontFamily: font.bold },
  toggle: { ...rtlRow, gap: space.sm, minHeight: touch },
  pressed: { opacity: 0.65 },
  list: { gap: space.xs },
  name: { paddingVertical: space.sm, borderTopColor: c.line, borderTopWidth: 1 },
}));
