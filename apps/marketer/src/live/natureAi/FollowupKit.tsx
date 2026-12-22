import React, { useEffect, useState } from "react";
import { Button, Card, Field, Txt } from "../../design/kit";
import { copyReply } from "./Manual";
import type { Desk, useSaleReview } from "./useSaleReview";
import type { Board, Book, Group, Rules, Topic, Tone } from "./followup";
import type { Product } from "../model";
import type { Selection } from "./message";

export type Session = ReturnType<typeof useSaleReview>;
export type Work = (rule: Rules) => Promise<() => void>;
export type Tools = {
  initial?: import("./conversation").Answer;
  desk: Desk;
  session: Session;
  board: Board;
  book: Book;
  temporary: boolean;
  tone: Tone;
  run: (group: Group, work: Work) => void;
  save: (next: Book, note?: string) => Promise<void>;
  remember: (tone: Tone) => void;
  update: (b: Board) => void;
  bookmark: (group: Group, context?: { product?: string; order?: string }) => void;
  start: (s: Selection) => void;
  index: Map<string, Product>;
  product?: string;
  order?: string;
};
export function Message({
  initial,
  copy,
  caption = "عدّلي الرد قبل النسخ",
  disabled = false,
  copyTitle = "راجعت النص · نسخ",
}: {
  initial: string;
  copy: (s: string) => void;
  caption?: string;
  disabled?: boolean;
  copyTitle?: string;
}) {
  const [value, set] = useState(initial);
  return (
    <Card style={{ gap: 10 }}>
      <Field label={caption} multiline value={value} maxLength={700} onChangeText={set} />
      <Button title={copyTitle} disabled={disabled || !value.trim()} onPress={() => copy(value.trim())} />
      <Txt kind="small" tone="soft">
        النسخ ما بيبعت شي وما بيغيّر حالة الطلب.
      </Txt>
    </Card>
  );
}
export function localCopy(t: Tools, group: Group, value: string, verify?: () => Promise<void>) {
  t.run(group, async () => {
    if (verify) await verify();
    return () => {
      void copyReply(value)
        .then(() => t.session.setNote("نسختلك النص."))
        .catch(() => t.session.setNote("تعذّر النسخ. حدّدي النص يدوياً."));
    };
  });
}
export function useCurrentArticle(article?: { until: string }) {
  const [now, tick] = useState(Date.now);
  const expiry = article ? Date.parse(article.until) : 0;
  useEffect(() => {
    if (!expiry || expiry <= now) return;
    const delay = Math.max(0, expiry - Date.now() + 1);
    const timer = setTimeout(() => tick(Date.now()), Math.min(delay, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [expiry, now]);
  return expiry > now;
}
export function Evidence({ t, topic }: { t: Tools; topic: Topic }) {
  const [sent, setSent] = useState(false);
  const article = t.board.articles.find((x) => x.topic === topic);
  const visible = useCurrentArticle(article);
  const report = (reason: "missing" | "inaccurate") =>
    void t.session.task(async () => {
      await t.session.access();
      t.update(await t.desk.lab.board({ action: "report", target: topic, reason }));
      setSent(true);
    });
  return (
    <Card style={{ gap: 6 }}>
      <Txt tone="brand">مركز المعرفة</Txt>
      {visible && article ? (
        <>
          <Txt>{article.text}</Txt>
          <Txt kind="small" tone="soft">
            مراجعة بشرية · {article.source} · نسخة {article.version} · لغاية{" "}
            {new Date(article.until).toLocaleString("ar-SY", { timeZone: "Asia/Damascus" })}
          </Txt>
        </>
      ) : (
        <Txt>ما في شرح إضافي معتمد لهالبند.</Txt>
      )}
      {sent ? (
        <Txt accessibilityLiveRegion="polite">وصل القسم ونوع المشكلة للمراجعة.</Txt>
      ) : (
        <>
          <Button
            variant="ghost"
            title={visible ? "جواب غير دقيق" : "طلب توضيح ناقص"}
            onPress={() => report(visible ? "inaccurate" : "missing")}
          />
          <Txt kind="small" tone="soft">
            بينرسل اسم البند ونوع البلاغ بس.
          </Txt>
        </>
      )}
    </Card>
  );
}
