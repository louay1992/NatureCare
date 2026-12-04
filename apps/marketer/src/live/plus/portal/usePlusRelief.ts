// The Plus mark's colours for the appearance on screen (tint.ts).
import { useMemo } from "react";
import type { MarkRelief } from "@naturecare/ui";
import { usePalette, useThemeName } from "../../../design/Theme";
import { plusReliefFor } from "./tint";

export function usePlusRelief(): MarkRelief {
  const theme = useThemeName();
  const brand = usePalette().brand;
  return useMemo(() => plusReliefFor(theme, brand), [theme, brand]);
}
