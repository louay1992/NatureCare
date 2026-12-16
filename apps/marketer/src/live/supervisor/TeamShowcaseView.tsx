// One member's showcase as her customers see it, read by her supervisor: the gallery of «معرض الزبائن» in its read-only
// mode (ShowcaseScreen's viewer). Her prices, picks, collections and routines are the ones she published; before a first
// publish, her draft with a banner that no customer sees it yet.
import React, { useMemo } from "react";
import { View } from "react-native";
import { Store } from "lucide-react-native";
import { StatePanel } from "@naturecare/ui";
import type { ShowcaseState } from "@naturecare/ui/src/showcase";
import { usePalette } from "../../design/Theme";
import { Button } from "../../design/kit";
import { space } from "../../design/tokens";
import type { Catalog } from "../model";
import { ShowcaseEntry } from "../showcase/ShowcaseEntry";
import { supervisor } from "./data";
import { ScreenHeader } from "./parts";

const noProfits: Record<string, number> = {};
const nothing = async () => {};

export function TeamShowcaseView({ team, member, name, catalog, hidden, onBack, registerBack }: {
  team: string; member: string; name: string; catalog?: Catalog; hidden: boolean; onBack: () => void;
  registerBack: (handler: (() => boolean) | null) => void;
}) {
  const palette = usePalette();
  const viewer = useMemo(() => ({
    name,
    load: async (): Promise<ShowcaseState> => {
      const answer = await supervisor.teamShowcase(team, member);
      if (!answer.state) throw Error(`لم تفتح ${name} معرضها بعد.`);
      return answer.state;
    },
  }), [team, member, name]);
  if (!catalog) return (
    <View style={{ flex: 1 }} testID="team-showcase-no-catalog">
      <ScreenHeader title={name} onBack={onBack} />
      <View style={{ padding: space.lg }}>
        <StatePanel title="لم تُقرأ المنتجات بعد" body="ارجعي إلى المتجر حتى تُقرأ المنتجات، ثم افتحي معرضها من جديد."
          icon={<Store size={26} color={palette.brand} aria-hidden />} action={<Button title="رجوع" variant="ghost" onPress={onBack} />} />
      </View>
    </View>
  );
  return (
    <View style={{ flex: 1 }} testID="team-showcase-view">
      <ShowcaseEntry catalog={catalog} profits={noProfits} saveProfit={nothing} hideAmounts={hidden} onBack={onBack}
        registerBack={registerBack} viewer={viewer} />
    </View>
  );
}
