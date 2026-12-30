// What the pages between captains share: why something failed in his language, a page whose sending had no answer, the goods of an operation,
// the eye of a page of money, and a step that takes another's place.
import React from "react";
import { View } from "react-native";
import { useDew, GoodsRow, LeafButton, LeafPage, LeafSay, Note, PageTool, type GoodsBit, type GoodsBlockProps } from "@naturecare/ui";
import { NetworkError } from "../services/api";
import { said, pictureOf, pictured } from "./goodsParts";

// A server without these operations answers PostgREST's English "Could not find the function"; that never reaches him.
export const dealSaid = (e: unknown) => (/could not find the function|PGRST202|schema cache/i.test(e instanceof Error ? e.message : "") ? "العمليات بين الكباتن غير متاحة بعد على الخادم." : said(e));
/** Whether it was done is not known: the same request may be asked about again, never a new one. */
export const noAnswer = (e: unknown) => e instanceof NetworkError || /network|timeout|fetch|تعذّر الاتصال|انقطع/i.test(e instanceof Error ? e.message : "");

/** In the large words of a page a name stays on one line, as far as it is short enough to. */
export const together = (words: string, name: string) => (name && name.length <= 16 ? words.replace(name, name.replace(/ /g, "\u00a0")) : words);

/** On the leaf: a small word he can press, with no box of its own. */
export function WordTool({ label, onPress }: { label: string; onPress: () => void }) {
  const dew = useDew();
  return <LeafButton kind="text" size="small" ink={dew.wellInk} label={label} onPress={onPress} />;
}

export type DealItem = { product_id: string; name: string; image?: string | null };
export const pictureOfItem = (x: DealItem) => pictureOf({ name: x.name, category: pictured(x.product_id)?.category, image: x.image ?? pictured(x.product_id)?.image });
/** The goods of an operation, one under the other, each with its figure. */
export function DealGoods<T extends DealItem>({ items, block, bits }: { items: readonly T[]; block: (item: T) => Omit<GoodsBlockProps, "image">; bits?: (item: T) => (GoodsBit | false | undefined)[] }) {
  return <View>{items.map((x) => <GoodsRow key={x.product_id} title={x.name} block={{ image: pictureOfItem(x), ...block(x) }} bits={bits?.(x)} />)}</View>;
}

/** Amounts he keeps hidden show on this page while he wants to see them. */
export const EyeTool = ({ shown, onPress }: { shown: boolean; onPress: () => void }) => <PageTool icon={shown ? "eyeoff" : "eye"} label={shown ? "أخفِ المبالغ" : "أظهر المبالغ"} onPress={onPress} />;

/** It was sent and no answer came. Nothing else is offered before he knows: the same request is asked about, never a second one. */
export function Unanswered({ title, sub, sentence, number, error, busy, readonly, onCheck, recover, children }: {
  title: string; sub?: string; sentence: string; /** What he may name to the administration. */ number?: string; error?: string; busy: boolean; readonly: boolean; onCheck: () => void;
  /** The server holds the operation in another state than he sent. */ recover?: { label: string; go: () => void }; children?: React.ReactNode;
}) {
  return (
    <LeafPage ground tone="wait" testID="peer-unanswered" title={title} sub={sub} lead={<LeafSay word="لا نعرف بعد هل وصلت" sentence={sentence} />}
      foot={<>
        <LeafButton testID="peer-check" icon="refresh" busy={busy} disabled={readonly} label={busy ? "نتحقق من النتيجة" : "تحقّق من النتيجة"} onPress={onCheck} />
        {!!recover && !busy && <LeafButton kind="text" label={recover.label} disabled={readonly} onPress={recover.go} />}
      </>}>
      <View style={{ gap: 12 }}>
        {readonly && <Note icon="info">أعد الاتصال لتعرف النتيجة.</Note>}
        {!!error && <Note testID="peer-error" alert icon="unavailable" tone="warn">{error}</Note>}
        {children}
        <Note icon="info">{`تستطيع أن تخرج وتعود إليها من أول «المناقلات».${number ? ` رقمها عندك ${number}.` : ""}`}</Note>
      </View>
    </LeafPage>
  );
}
