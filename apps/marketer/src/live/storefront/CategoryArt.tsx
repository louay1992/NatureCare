import React, { memo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { usePalette, useJasmine, useThemeName } from "../../design/Theme";
import { NightDim } from "../../design/NightDim";
import { CatalogueImage } from "../imageCache/CatalogueImage";
import { illustration } from "./productsHome";

const jasmineArt = {
  all: require("../../../assets/jasmine/categories/all.webp"),
  body: require("../../../assets/jasmine/categories/body.webp"),
  cleanse: require("../../../assets/jasmine/categories/cleanse.webp"),
  cream: require("../../../assets/jasmine/categories/cream.webp"),
  hair: require("../../../assets/jasmine/categories/hair.webp"),
  health: require("../../../assets/jasmine/categories/health.webp"),
  leaf: require("../../../assets/jasmine/categories/leaf.webp"),
  makeup: require("../../../assets/jasmine/categories/makeup.webp"),
  private: require("../../../assets/jasmine/categories/private.webp"),
  serum: require("../../../assets/jasmine/categories/serum.webp"),
  set: require("../../../assets/jasmine/categories/set.webp"),
  skin: require("../../../assets/jasmine/categories/skin.webp"),
  slim: require("../../../assets/jasmine/categories/slim.webp"),
  sun: require("../../../assets/jasmine/categories/sun.webp"),
  supplements: require("../../../assets/jasmine/categories/supplements.webp"),
  teeth: require("../../../assets/jasmine/categories/teeth.webp"),
} as const;

const pictures = {
  teeth: require("../../../assets/categories/teeth.webp"),
  sun: require("../../../assets/categories/sun.webp"),
  cleanse: require("../../../assets/categories/cleanse.webp"),
  serum: require("../../../assets/categories/serum.webp"),
  cream: require("../../../assets/categories/cream.webp"),
  set: require("../../../assets/categories/set.webp"),
  hair: require("../../../assets/categories/hair.webp"),
  makeup: require("../../../assets/categories/makeup.webp"),
  body: require("../../../assets/categories/body.webp"),
  supplements: require("../../../assets/categories/supplements.webp"),
  slim: require("../../../assets/categories/slim.webp"),
  private: require("../../../assets/categories/private.webp"),
  health: require("../../../assets/categories/health.webp"),
  leaf: require("../../../assets/categories/leaf.webp"),
};

// Transparent illustrations pick up the current palette. A dedicated console
// upload wins, but a product pack shot is never used as the category identity.
export const CategoryArt = memo(function CategoryArt({ name, image, all }: { name: string; all?: boolean; image?: string }) {
  const color = usePalette();
  const jasmine = useJasmine(), night = useThemeName() === "night";
  const [failed, setFailed] = useState<string>();
  const remote = image?.startsWith("https://") && image !== failed ? image : undefined;
  if (jasmine && !remote) {
    const key = all ? "all" : name === "العناية بالبشرة" ? "skin" : illustration(name);
    return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
      testID={`jasmine-picture-${key}`} style={StyleSheet.absoluteFill}>
      <LinearGradient colors={night ? ["#355640","#183726","#123021"] : ["#fffef5","#f9f5e6","#e8eedb"]} style={StyleSheet.absoluteFill} />
      <CatalogueImage source={jasmineArt[key]} accessible={false} contentFit="contain" recyclingKey={"jasmine-"+key}
        cachePolicy="memory-disk" allowDownscaling resolution="thumb" style={{width:"94%",height:"94%",margin:"3%"}} />
    </View>;
  }
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <LinearGradient colors={[color.surface, color.brandSoft, color.brandSoft]} style={StyleSheet.absoluteFill} />
    <CatalogueImage source={remote ?? pictures[illustration(name)]} accessible={false} contentFit="contain"
      recyclingKey={remote ?? name} cachePolicy="memory-disk" allowDownscaling resolution="thumb"
      onError={remote ? () => setFailed(remote) : undefined} style={StyleSheet.absoluteFill} />
    <NightDim />
  </View>;
});
