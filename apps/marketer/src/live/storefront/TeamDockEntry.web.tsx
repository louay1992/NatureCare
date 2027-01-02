import React, {
  useLayoutEffect,
  useRef,
  useEffect,
  useState,
  type ComponentProps,
} from "react";
import { jasmineSource, type JasmineMark } from "../../design/JasmineIcon";
import { useJasmine, usePalette } from "../../design/Theme";
import { useFeedback } from "../../design/Feedback";
import { useReducedMotionSetting } from "../../design/motion";
import { useWebBack } from "../web/history";
import { follow } from "../plus/portal/homeTimeline.web";
import { mountCompass } from "./teamCompass.web";
import { Asset } from "expo-asset";
import { Pressable } from "react-native";
import { Txt } from "../../design/kit";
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
    if (dock || props.preference.mode === "orbit") return;
    let active = true;
    import("./TeamDock").then(
      (module) => {
        cached = module;
        if (active) setDock(module);
      },
      () => {
        /* The direct team button stays usable if the chunk is offline. */
      },
    );
    return () => {
      active = false;
    };
  }, [dock, props.preference.mode]);
  if (props.preference.mode === "orbit") return <TeamCompass {...props} />;
  if (dock) return <dock.TeamDock {...props} />;
  const { x, y } = props.layout;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="فتح فريقي"
      onPress={() => props.open()}
      style={({ pressed }) => ({
        position: "absolute",
        left: x - teamSize / 2,
        top: y - teamSize / 2,
        width: teamSize,
        height: teamSize,
        borderRadius: teamSize / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: c.brandSoft,
        borderColor: c.brand,
        borderWidth: 1,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Txt kind="caption" tone="brand">
        فريقي
      </Txt>
    </Pressable>
  );
}

function TeamCompass(props: ComponentProps<Dock["TeamDock"]>) {
  const node = useRef<HTMLDivElement>(null),
    inst = useRef<ReturnType<typeof mountCompass> | null>(null);
  const [shown, setShown] = useState(false);
  const buzz = useFeedback(),
    quiet = useReducedMotionSetting(),
    jasmine = useJasmine();
  const latest = useRef({ ...props, buzz, quiet, setShown });
  useLayoutEffect(() => {
    latest.current = { ...props, buzz, quiet, setShown };
  }, [props, buzz, quiet]);
  useWebBack(
    shown,
    () => {
      inst.current?.cancel(true);
      return true;
    },
    { beforeGesture: true },
  );
  useLayoutEffect(() => {
    if (!node.current) return;
    const names: JasmineMark[] = ["people", "wallet", "useradd", "team"];
    const marks = Object.fromEntries(
      names.map((key) => [key, Asset.fromModule(jasmineSource(key)).uri]),
    );
    const compass = mountCompass(node.current, latest.current, marks, jasmine);
    inst.current = compass;
    return () => {
      inst.current = null;
      compass.destroy();
    };
  }, [jasmine]);
  useLayoutEffect(() => {
    inst.current?.update(latest.current);
  });
  useLayoutEffect(
    () =>
      follow(
        node.current,
        node.current?.querySelector<HTMLElement>(".tm103-hub") ?? null,
        props.rowFlow,
      ),
    [props.rowFlow, jasmine],
  );
  return (
    <div ref={node} dir="rtl" className="nct103" data-testid="team-dock103" />
  );
}
