// A page that could not be drawn: what happened, that nothing he recorded is lost, and two ways on. It stands outside the whole app, so it
// brings its own room and the green theme with it.
import React, { useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { LeafButton, PaleFlower } from "@naturecare/ui";
import { KitBridge } from "./KitBridge";
import { liftFirstWindow } from "./firstWindow";
import { EdgeFrame, Moment } from "./Stops";

export function CrashPage({ onAgain, onHome }: { onAgain: () => void; onHome: () => void }) {
  useEffect(liftFirstWindow, []);
  return (
    <SafeAreaProvider>
      <KitBridge>
        <EdgeFrame>
          <Moment testID="crash-page" tone="off" picture={<PaleFlower icon="unavailable" size={168} onLeaf />} title="تعذّر عرض هذه الصفحة" text="لم يضِع شيء مما سجّلته. يصل التقرير إلى فريقنا وحده، بلا بيانات زبائن."
            foot={<>
              <LeafButton kind="ivory" label="أعد فتحها" onPress={onAgain} />
              <LeafButton kind="dew" label="إلى الشاشة الأولى" onPress={onHome} />
            </>} />
        </EdgeFrame>
      </KitBridge>
    </SafeAreaProvider>
  );
}
