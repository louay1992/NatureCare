import React, { memo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { usePalette } from "../../design/Theme";
import { NightDim } from "../../design/NightDim";
import { CatalogueImage } from "../imageCache/CatalogueImage";
import { illustration } from "./productsHome";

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
export const CategoryArt = memo(function CategoryArt({ name, image }: { name: string; image?: string }) {
  const color = usePalette();
  const [failed, setFailed] = useState<string>();
  const remote = image?.startsWith("https://") && image !== failed ? image : undefined;
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    <LinearGradient colors={[color.surface, color.brandSoft, color.brandSoft]} style={StyleSheet.absoluteFill} />
    <CatalogueImage source={remote ?? pictures[illustration(name)]} accessible={false} contentFit="contain"
      recyclingKey={remote ?? name} cachePolicy="memory-disk" allowDownscaling resolution="thumb"
      onError={remote ? () => setFailed(remote) : undefined} style={StyleSheet.absoluteFill} />
    <NightDim />
  </View>;
});
