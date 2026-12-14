// NatureCare Plus, team goals. Keep the same gallery, but only offer actions for the role confirmed by the
// challenges service. A cached member response must never open the sponsor's editor or vice versa.
import React from "react";
import { Flag } from "lucide-react-native";
import { StatePanel } from "@naturecare/ui";
import { Button } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { loadChallengesPage } from "./ChallengeParts";
import { ChallengeStudio } from "./ChallengeStudio";
import { GoalGalleryWaiting } from "./GoalGalleryWaiting";
import type { GoalBrowse } from "./GoalsHome";
import { useResource } from "./useResource";

export function SupervisorChallenges({ owner, hidden, refreshKey, browse, walletLock, requireVerification, onFundsChanged }: {
  owner: string; hidden: boolean; refreshKey: number; browse: GoalBrowse; walletLock?: boolean; requireVerification?: boolean; onFundsChanged?: () => void;
}) {
  const c = usePalette();
  const resource = useResource("challenges", owner, loadChallengesPage, refreshKey);
  const { data: page, error, refresh, fresh } = resource;
  if (!fresh && !error) return <GoalGalleryWaiting layout={browse.layout} label="جارٍ تحميل تحديات الفريق" testID="team-goals-loading" />;
  if (!fresh || !page?.enabled || page.role !== "sponsor" || walletLock === undefined || requireVerification === undefined) {
    return <StatePanel title={error ? "تعذّر تحميل تحديات الفريق" : "إدارة التحديات غير متاحة حالياً"}
      tone={error ? "problem" : "neutral"} icon={<Flag size={28} color={error ? c.danger : c.brand} aria-hidden />}
      body={error || "تظهر هنا تحديات الفرق التي تشرفين عليها عند تفعيلها من الإدارة."}
      action={<Button title={error ? "إعادة المحاولة" : "تحديث"} small variant="ghost" onPress={refresh} />}
      testID={error ? "team-goals-error" : "team-goals-empty"} />;
  }
  return <ChallengeStudio resource={resource} walletLock={walletLock} requireVerification={requireVerification}
    hidden={hidden || walletLock} browse={browse} onFundsChanged={onFundsChanged} />;
}
