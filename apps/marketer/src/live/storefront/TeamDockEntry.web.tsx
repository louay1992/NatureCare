import React, { useEffect, useState, type ComponentProps } from "react";
import { Pressable } from "react-native";
import { Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { teamSize } from "./teamAccess";

export type { DockProps } from "./TeamDock";
type Dock = typeof import("./TeamDock");
let cached: Dock | undefined;

// Only supervisors using orbit or leaf need the gesture code. Keep the loaded
// component across portal remounts, without retaining any account data.
export function TeamDock(props: ComponentProps<Dock["TeamDock"]>) {
  const [dock, setDock] = useState<Dock | undefined>(() => cached);
  const c = usePalette();
  useEffect(() => {
    if (dock) return;
    let active = true;
    import("./TeamDock").then(module => {
      cached = module;
      if (active) setDock(module);
    }, () => { /* The direct team button stays usable if the chunk is offline. */ });
    return () => { active = false; };
  }, [dock]);
  if (dock) return <dock.TeamDock {...props} />;
  const { x, y } = props.layout;
  return <Pressable accessibilityRole="button" accessibilityLabel="فتح فريقي" onPress={() => props.open()}
    style={({ pressed }) => ({ position: "absolute", left: x - teamSize / 2, top: y - teamSize / 2,
      width: teamSize, height: teamSize, borderRadius: teamSize / 2, alignItems: "center", justifyContent: "center",
      backgroundColor: c.brandSoft, borderColor: c.brand, borderWidth: 1, opacity: pressed ? 0.7 : 1 })}>
    <Txt kind="caption" tone="brand">فريقي</Txt>
  </Pressable>;
}
