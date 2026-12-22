import React, { useState } from "react";
import { Button, Card, Txt } from "../../design/kit";
import { reviewDate } from "../storefront/orderReview";
import { Pick } from "./SalesCards";
import type { Book } from "./followup";
import { writingPreferences, type WritingChoices } from "./writingMemory";

export function WritingPreferences({
  book,
  suggestion,
  ephemeral,
  change,
}: {
  book: Book;
  suggestion?: Partial<WritingChoices>;
  ephemeral: boolean;
  change: (choice: WritingChoices | null) => void;
}) {
  const saved = writingPreferences({ ...book, disabled: false });
  const [short, setShort] = useState(suggestion?.short ?? saved?.short ?? false);
  const [plain, setPlain] = useState(suggestion?.plain ?? saved?.plain ?? false);
  const [discard, setDiscard] = useState(false);
  const changed = short !== !!saved?.short || plain !== !!saved?.plain;
  return (
    <Card style={{ gap: 10 }}>
      <Txt kind="heading">أسلوبي بالمحادثة</Txt>
      <Txt>
        {ephemeral
          ? "التخزين الدائم غير متاح. هالاختيارات بتضلّ بهالجلسة بس."
          : "اختياراتك للبوستات والردود بتضلّ بهالحساب على هالجهاز فقط."}{" "}
        ما منحفظ رسائلك أو بيانات زبائنك بهالذاكرة، وما منبعت تفضيلاتك للنموذج.
      </Txt>
      <Txt tone="brand" accessibilityLiveRegion="polite">
        {saved && book.writing
          ? (book.disabled ? "موقوف مؤقتاً" : "اختيارك المحفوظ") +
            " · " +
            [saved.short && "نصوص قصيرة", saved.plain && "بلا إيموجي"].filter(Boolean).join("، ") +
            "\nمن إعدادات المحادثة · " +
            reviewDate(new Date(book.writing.savedAt).toISOString())
          : "ما في تفضيلات محادثة محفوظة."}
      </Txt>
      {!book.disabled && !discard && (
        <>
          <Pick title="نصوص قصيرة" selected={short} onPress={() => setShort(!short)} />
          <Pick title="بلا إيموجي" selected={plain} onPress={() => setPlain(!plain)} />
          {changed && (short || plain) && (
            <>
              <Txt kind="small">هالتعديل بانتظار موافقتك. طلبك بكل رسالة إله الأولوية.</Txt>
              <Button
                title={ephemeral ? "بوافق لهالجلسة" : "بوافق، احفظي اختياري"}
                onPress={() => change({ short, plain })}
              />
            </>
          )}
        </>
      )}
      {!!book.writing &&
        (discard ? (
          <>
            <Txt>أمسح تفضيلات المحادثة؟ ردودك السابقة ومسودّاتك بيضلّوا متل ما هن.</Txt>
            <Button title="نعم، امسحيها" variant="danger" onPress={() => change(null)} />
            <Button title="رجوع" variant="ghost" onPress={() => setDiscard(false)} />
          </>
        ) : (
          <Button title="انسي تفضيلات المحادثة" variant="secondary" onPress={() => setDiscard(true)} />
        ))}
    </Card>
  );
}
