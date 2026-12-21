import React, { useState } from "react";
import { Button, Card, Field, Txt } from "../../design/kit";
import { Pick } from "./SalesCards";
import { coaching, objection, type Tone } from "./followup";
import { Message, localCopy, type Tools } from "./FollowupKit";

export function PracticeDesk({ t, products }: { t: Tools; products: () => void }) {
  const [kind, pick] = useState<"expensive" | "later" | "coach">("expensive");
  const [tone, setTone] = useState(t.tone);
  const [draft, setDraft] = useState("");
  const [trial, review] = useState("");
  const trainer = kind === "coach";
  const style = (choice: Tone) => {
    setTone(choice);
    if (!t.temporary && t.book.auto && !t.book.disabled && t.desk.plan === "warda") t.remember(choice);
  };
  return (
    <>
      <Txt kind="heading">خلّينا نجرّب الردّ سوا</Txt>
      <Pick title="قالتلي غالي" selected={kind === "expensive"} onPress={() => pick("expensive")} />
      <Pick title="قالت بدي فكّر" selected={kind === "later"} onPress={() => pick("later")} />
      <Pick
        title="تدرّبي معي"
        sub="زبونة افتراضية، بلا تقييم أو حفظ"
        selected={trainer}
        onPress={() => pick("coach")}
      />
      {trainer && (
        <Card style={{ gap: 10 }}>
          <Txt>«حبيته، بس خايفة أدفع كتير وما يناسبني. فيني فكّر شوي؟»</Txt>
          <Field
            label="شو بتجاوبيها؟"
            multiline
            maxLength={350}
            value={draft}
            onChangeText={(s) => {
              setDraft(s);
              review("");
            }}
          />
          <Button title="جرّبي الردّ" disabled={!draft.trim()} onPress={() => review(draft)} />
          {!!trial && coaching(trial).map((note) => <Txt key={note}>{note}</Txt>)}
        </Card>
      )}
      {(!trainer || !!trial) && (
        <>
          <Txt tone="brand">{trainer ? "جرّبي هالصياغة" : "كيف بتحبّي تحكي معها؟"}</Txt>
          <Pick title="أدفى" selected={tone === "warm"} onPress={() => style("warm")} />
          <Pick title="أقصر" selected={tone === "short"} onPress={() => style("short")} />
          <Message
            key={tone + kind}
            initial={objection(kind === "later" ? "later" : "expensive", tone)}
            copy={(v) => localCopy(t, "practice", v)}
          />
          {kind === "expensive" && (
            <Button title="دوري على بديل معتمد" variant="secondary" onPress={products} />
          )}
          {!trainer && !t.temporary && !t.book.disabled && t.book.tone !== tone && (
            <Button variant="ghost" title="بتحبّي أتذكّر هالأسلوب؟" onPress={() => t.remember(tone)} />
          )}
        </>
      )}
      {!trainer && !t.temporary && (
        <Button variant="secondary" title="احفظي موضوع المحادثة" onPress={() => t.bookmark("practice")} />
      )}
    </>
  );
}
