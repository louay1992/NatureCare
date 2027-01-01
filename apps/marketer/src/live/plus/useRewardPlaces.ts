import { useEffect, useState, useSyncExternalStore } from "react";
import type { RewardDeliveryContext } from "../programme";
import { referenceRead, rewardScope } from "../referenceReads";

type Loader = () => Promise<RewardDeliveryContext>;
// The two stable loaders call separate role-checked RPCs. Keep only the directory of names
// and IDs. Voucher terms, redemption eligibility, the claim and its result stay live.
const cache = new Map<Loader, ReturnType<typeof referenceRead<RewardDeliveryContext>>>();
rewardScope.subscribe(() => {
  for (const entry of cache.values()) entry.clear();
  cache.clear();
});

function read(load: Loader) {
  let slot = cache.get(load);
  if (!slot) {
    slot = referenceRead<RewardDeliveryContext>((value) => value.areas.length > 0 && value.provinces.length > 0);
    cache.set(load, slot);
  }
  return slot.read(load);
}

export function useRewardPlaces(load: Loader, enabled: boolean) {
  const epoch = useSyncExternalStore(rewardScope.subscribe, rewardScope.current, rewardScope.current);
  const [attempt, retry] = useState(0);
  const [result, set] = useState<{ load: Loader; epoch: number; places?: RewardDeliveryContext }>();
  useEffect(() => {
    if (!enabled || !rewardScope.available()) return;
    let live = true;
    void read(load).then((places) => { if (live) set({ load, epoch, places }); })
      .catch(() => { if (live) set({ load, epoch }); });
    return () => { live = false; };
  }, [enabled, epoch, load, attempt]);
  const current = enabled && result?.epoch === epoch && result.load === load ? result : undefined;
  return { places: current?.places, failed: enabled && (!rewardScope.available() || (!!current && !current.places)), retry: () => retry((n) => n + 1) };
}
