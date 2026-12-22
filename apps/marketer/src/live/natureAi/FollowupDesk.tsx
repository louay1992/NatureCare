import { server } from "../api";
import React, { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { randomUUID } from "expo-crypto";
import {
  CalendarCheck,
  MessageCircleHeart,
  Flower2,
  ShoppingBag,
  NotebookPen,
  ShieldCheck,
} from "lucide-react-native";
import { Button, Card, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { nearestStep } from "../plus/summary";
import { clubLevel } from "../storefront/club";
import { voucherStatus } from "../storefront/vouchers";
import { rankOf } from "../rank/rank";
import { reviewDate } from "../storefront/orderReview";
import type { Programme } from "../programme";
import { Companion } from "./Companion";
import { Pick } from "./SalesCards";
import { normalize } from "./message";
import { ReviewProblem } from "./review";
import {
  newBook,
  validTitle,
  removeThread,
  priorities,
  type Group,
  type Thread,
  type Board,
  type Book,
  type Tone,
} from "./followup";
import { followupService as io, type Today } from "./followupService";
import { type Tools, type Work } from "./FollowupKit";
import { ExpansionDesk } from "./ExpansionDesk";
import { OrderDesk } from "./OrderDesk";
import { ProductDesk } from "./ProductDesk";
import { WritingPreferences } from "./WritingPreferences";
import { forgetWriting, rememberWriting, type WritingChoices } from "./writingMemory";
import { PracticeDesk } from "./PracticeDesk";
export type Entry = {
  privateChat?: boolean;
  suggestion?: Partial<WritingChoices>;
  giftOptions?: import("../storefront/checkoutOptions").CheckoutOptions | null;
  target?: import("./conversation").Tool;
  reply?: import("./conversation").Answer;
  board: Board;
  book: Book;
  ephemeral: boolean;
  reminder: boolean;
  gift?: boolean;
  shortcut?: "practice" | "sales" | "offers" | "campaign" | "team" | "personal" | "care";
  today?: Today;
};
const names = {
  orders: "طلباتي ومتابعاتي",
  sales: "منتجات وهدايا",
  practice: "الردود والتدريب",
  account: "حسابي ومكافآتي",
};
const styles = { warm: "أدفى", short: "أقصر" };
type Props = Pick<Tools, "session" | "desk" | "index" | "start"> & {
  initial: Entry;
  back: () => void;
  draft: React.ReactNode;
};
function Account({ t }: { t: Tools }) {
  const [plus, set] = useState<Programme>();
  const level = plus && clubLevel(plus);
  const rank = rankOf(plus);
  const [now, refreshTime] = useState(Date.now);
  const step = nearestStep(plus, now, true);
  const voucher = plus?.vouchers
    ?.filter(
      (v) =>
        ["active", "soon"].includes(voucherStatus(v, now)) &&
        (!v.seller_role || v.seller_role === (t.desk.supervisor ? "supervisor" : "marketer")),
    )
    .sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at))[0];
  return (
    <>
      <Card style={{ gap: 9 }}>
        <Txt kind="heading">الرصيد والقبض</Txt>
        <Txt>
          المؤكّد حركة مثبّتة. المحجوز مرتبط بعملية مفتوحة. المتاح هو اللي فيكي تستخدميه حسب حالة محفظتك. راجعي
          الرقم والحركة ضمن المحفظة المحمية.
        </Txt>
        <Button title="افتحي كشف المحفظة" onPress={() => t.desk.visit("wallet")} />
        <Button title="تابعي طلب قبض" variant="secondary" onPress={() => t.desk.visit("pickups")} />
      </Card>
      {t.desk.canPersonal && (
        <Pick
          title="مشترياتي من الرصيد"
          sub="الحالة وإيصالات المرتجع بحساب الشراء الشخصي"
          onPress={() => t.desk.visit("personal")}
        />
      )}
      <Pick
        title="مكافآتي ونقاطي"
        sub="راجعي النادي والقسائم من Plus"
        onPress={() =>
          t.run("account", async () => {
            const result = await io.rewards();
            if (!result) throw new ReviewProblem("مصدر النقاط مو متاح هلّق.");
            return () => {
              refreshTime(Date.now());
              set(result);
            };
          })
        }
      />
      {plus && (
        <Card style={{ gap: 7 }}>
          <Txt tone="brand">نادي Plus · {level?.current?.title || "ما تحدّد المستوى"}</Txt>
          {!!rank && <Txt>رتبتك · {rank.tier.title}</Txt>}
          {level?.next && <Txt>باقي {level.next.threshold - level.points} نقطة للمستوى الجاي</Txt>}
          <Txt>
            {plus.available} نقطة متاحة · {plus.expiring} قريبة الانتهاء{" "}
            {plus.next_expiry ? reviewDate(plus.next_expiry) : ""}
          </Txt>
          {!!voucher && (
            <Txt>
              أقرب قسيمة · {voucher.title} · {reviewDate(voucher.expires_at)}
            </Txt>
          )}
          {step ? (
            <>
              <Txt kind="heading">{step.title}</Txt>
              <Txt>{step.body}</Txt>
            </>
          ) : (
            <Txt>ما ظهر اقتراح مؤهّل هلّق.</Txt>
          )}
          <Button title="افتحي Plus وراجعي الاستبدال" onPress={() => t.desk.visit("plus")} />
        </Card>
      )}
    </>
  );
}
function Threads({
  t,
  resume,
  draft,
  forget,
}: {
  t: Tools;
  resume: (item: Thread) => void;
  draft: React.ReactNode;
  forget: (id: string, memory: boolean, discard: boolean) => void;
}) {
  const [query, search] = useState("");
  const [selected, edit] = useState("");
  const [title, rename] = useState("");
  const [deleting, confirm] = useState(false);
  const [dropDraft, drop] = useState(false);
  const [memory, clear] = useState(false);
  const list = t.book.threads
    .filter((x) => normalize(x.title).includes(normalize(query)))
    .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.when - a.when);
  function save(x: Thread, next: Thread) {
    void t.session.task(async () => {
      await t.save({ ...t.book, threads: t.book.threads.map((r) => (r.id === x.id ? next : r)) });
      edit("");
    });
  }
  return (
    <>
      {draft}
      <Txt kind="heading">محادثاتي ومسوداتي</Txt>
      <Txt>برجّعلك موضوع المحادثة والمنتج أو الطلب من مصدره الحالي. نص الرسائل ما بينحفظ.</Txt>
      <Field label="بحث بالعنوان" value={query} onChangeText={search} maxLength={32} />
      {!list.length && <Txt>ما في مواضيع مطابقة محفوظة.</Txt>}
      {list.map((x) => (
        <Card key={x.id} style={{ gap: 6 }}>
          <Pick
            title={(x.pinned ? "مثبّتة · " : "") + x.title}
            sub={names[x.group] + " · " + reviewDate(new Date(x.when).toISOString())}
            onPress={() => resume(x)}
          />
          {selected !== x.id ? (
            <Button
              variant="ghost"
              title="تسمية أو تثبيت أو حذف"
              onPress={() => {
                edit(x.id);
                rename(x.title);
                confirm(false);
                drop(false);
                clear(false);
              }}
            />
          ) : deleting ? (
            <>
              <Txt>حذف الموضوع ما بيحذف أي طلب مؤكّد.</Txt>
              {!!x.draft && x.draft === t.session.stored?.id && (
                <Pick
                  selected={dropDraft}
                  title="احذفي المسودة المرتبطة كمان"
                  onPress={() => drop(!dropDraft)}
                />
              )}
              {t.book.memoryOf === x.id && (
                <Pick selected={memory} title="انسي الأسلوب المرتبط كمان" onPress={() => clear(!memory)} />
              )}
              <Button title="تأكيد الحذف" variant="danger" onPress={() => forget(x.id, memory, dropDraft)} />
              <Button title="تراجع" variant="ghost" onPress={() => edit("")} />
            </>
          ) : (
            <>
              <Field
                label="عنوان بدون أرقام أو أسماء زبائن"
                value={title}
                onChangeText={rename}
                maxLength={32}
              />
              <Button
                title="حفظ العنوان"
                disabled={!validTitle(title)}
                onPress={() => save(x, { ...x, title: title.trim() })}
              />
              <Button
                variant="secondary"
                title={x.pinned ? "إلغاء التثبيت" : "تثبيت"}
                onPress={() => save(x, { ...x, pinned: !x.pinned })}
              />
              <Button title="حذف" variant="ghost" onPress={() => confirm(true)} />
            </>
          )}
        </Card>
      ))}
    </>
  );
}
export function FollowupDesk({ initial, index, session, desk, start, back, draft }: Props) {
  const c = usePalette();
  const { lab, toTop, plan } = desk;
  const [board, update] = useState(initial.board);
  const [book, setBook] = useState(initial.book);
  const [page, show] = useState<Group | "home" | "threads" | "memory" | "expand">(
    initial.gift
      ? "sales"
      : initial.target === "threads" ||
          initial.target === "memory" ||
          initial.target === "practice" ||
          initial.target === "account" ||
          initial.target === "sales" ||
          initial.target === "orders"
        ? initial.target
        : initial.target
          ? "expand"
          : "home",
  );
  const [section, changeSection] = useState(() => {
    const target = initial.target;
    if (target === "team" || target === "campaign" || target === "offers" ||
        target === "prices" || target === "personal" || target === "care") return target;
    return undefined;
  });
  const [temporary, temp] = useState(false);
  const [thread, bind] = useState<Thread>();
  const [today, setToday] = useState(initial.today);
  const [reminder, remind] = useState(initial.reminder);
  const [gift, give] = useState(initial.gift);
  const [sequence, bump] = useState(0);
  const [linked, link] = useState(false);
  const [suggest, suggestTone] = useState<Tone>();
  const home = () => {
    suggestTone(undefined);
    show("home");
    changeSection(undefined);
    give(false);
    bind(undefined);
    link(false);
    session.setNote("");
    toTop();
  };
  const warda = plan === "warda";
  const local = temporary ? newBook() : book;
  const [edited, setEdited] = useState(false);
  async function save(next: Book, note = "") {
    if (temporary) throw new ReviewProblem("هالمحادثة مؤقتة.");
    const permission = await session.access();
    if (next.writing !== book.writing && next.writing && !permission.conversation)
      throw new ReviewProblem("تغيّر إذن المحادثة. ما حفظت التفضيلات.");
    // A second tab may have disabled or erased memory while this screen was open.
    const latest = (await lab.journal()).book;
    if (JSON.stringify(latest?.writing) !== JSON.stringify(book.writing) || latest?.disabled !== book.disabled)
      throw new ReviewProblem("تغيّرت تفضيلاتك. افتحي المساعدة من جديد لتراجعيها.");
    await lab.journal(next);
    setBook(next);
    session.setNote(note);
  }
  function run(group: Group, work: Work) {
    void session.task(async () => {
      await session.access();
      const current = await lab.board();
      update(current);
      const rule = current.routes[group];
      if (rule.provider !== "local") {
        show(group);
        toTop();
        return;
      }
      const began = Date.now();
      const commit = await work(rule);
      await session.access();
      const latest = await lab.board();
      update(latest);
      if (
        JSON.stringify(latest.routes[group]) !== JSON.stringify(rule) ||
        Date.now() - began > rule.timeout * 1000
      )
        throw new ReviewProblem("انتهت مهلة العرض أو تغيّرت الإعدادات. راجعي السجل قبل إعادة المحاولة.");
      commit();
    });
  }
  function open(group: Group, item?: Thread) {
    run(group, async () => {
      const fresh = group === "orders" ? await io.today(lab) : undefined;

      if (item?.product && !index.has(item.product)) throw new ReviewProblem("المنتج ما عاد ظاهر.");
      return () => {
        if (fresh) setToday(fresh);
        bind(item);
        show(group);
        bump((n) => n + 1);
        toTop();
      };
    });
  }
  function bookmark(group: Group, context?: { product?: string; order?: string }) {
    void session.task(async () => {
      if (book.threads.length >= 30)
        throw new ReviewProblem("عندك ٣٠ موضوع. احذفي موضوع قديم لتحفظي واحد جديد.");
      const id = randomUUID();
      const entry = {
        id,
        group,
        title: names[group],
        ...context,
        when: Date.now(),
        draft: linked ? session.stored?.id : undefined,
      };
      await save({ ...book, threads: [entry, ...book.threads] }, "حفظت الموضوع. فيكي تسمّيه من محادثاتي.");
      bind(entry);
      link(false);
    });
  }
  async function sync(tone: Tone | null) {
    await session.access();
    const result = await lab.board({ action: "tone", version: board.version, tone });
    update(result);
  }
  function remember(tone: Tone) {
    void session.task(async () => {
      if (board.synced && warda) await sync(tone);
      await save({ ...book, tone, memoryOf: thread?.id, disabled: false }, "تذكّرت الأسلوب.");
      suggestTone(undefined);
    });
  }
  function forget(id: string, memory: boolean, discard: boolean) {
    const work = async () => {
      if (memory && book.memoryOf === id && board.synced) await sync(null);
      await save(removeThread(book, id, memory), "انحذف الموضوع.");
    };
    if (discard) void session.discard(() => {}, work);
    else void session.task(work);
  }
  const t: Tools = {
    initial: initial.reply,
    book: local,
    session,
    desk,
    board,
    temporary,
    tone: local.disabled || temporary ? "warm" : ((warda ? board.tone : null) ?? local.tone ?? "warm"),
    run,
    save,
    remember: (value) => {
      if (book.auto && warda) remember(value);
      else suggestTone(value);
    },
    update,
    bookmark,
    index,
    start,
    product: thread?.product ?? desk.context.product,
    order: thread?.order ?? desk.context.order,
  };
  const rule =
    page === "expand" || page === "threads" || page === "memory" || page === "home"
      ? null
      : board.routes[page];
  const quiet =
    reminder && !temporary && today
      ? priorities(today.rows, today.pricing, today.followups ?? [], book.muted).length
      : 0;
  const tone = (warda && board.tone) || book.tone;
  return (
    <>
      {page !== "expand" && !(page === "memory" && initial.target === "memory") && (
        <Button
          title={page === "home" ? "رجوع للأدوات" : "رجوع للبيع والمتابعة"}
          variant="ghost"
          disabled={session.busy}
          onPress={page === "home" ? back : home}
        />
      )}
      {!!session.note && (
        <Txt tone="brand" accessibilityLiveRegion="polite">
          {session.note}
        </Txt>
      )}
      {session.busy && <ActivityIndicator color={c.brand} accessibilityLabel="عم راجع المصدر" />}
      <View
        style={{ gap: 12 }}
        pointerEvents={session.busy ? "none" : "auto"}
        accessibilityElementsHidden={session.busy}
      >
        {temporary && <Txt tone="brand">محادثة مؤقتة · بدون ذاكرة أو حفظ</Txt>}
        {page === "home" ? (
          <>
            <Companion
              plan={plan}
              name={desk.name}
              supervisor={desk.supervisor}
              reduced={desk.reduced}
              mood={session.busy ? "working" : "hello"}
            />
            <Txt kind="heading">البيع والمتابعة</Txt>
            {!temporary && (
              <Pick
                title={warda ? "مساحة وَردة" : server.production ? "التصميم والعروض" : "التصميم وخطط Plus"}
                icon={Flower2}
                sub={
                  warda
                    ? desk.supervisor
                      ? "مبيعاتي وفريقي · عروض وتصميم وأداء"
                      : "عروضي المحفوظة · حملات وأداء ومتابعة"
                    : server.production
                      ? "صمّمي بطاقة منتج أو قارني عرضين"
                      : "بطاقة منتج وتجربة الاشتراك المعزولة"
                }
                onPress={() => {
                  show("expand");
                  toTop();
                }}
              />
            )}
            {!!quiet && <Txt accessibilityLiveRegion="polite">في خطوة بانتظارك ضمن طلباتك.</Txt>}
            <Pick
              icon={CalendarCheck}
              title="بشو بلّش؟"
              sub="خطوة اليوم وحالة طلباتك"
              onPress={() => open("orders")}
            />
            <Pick
              icon={ShoppingBag}
              title={names.sales}
              sub="بحث ومقارنة وتسعير وبطاقة اليوم"
              onPress={() => open("sales")}
            />
            <Pick
              icon={MessageCircleHeart}
              title={names.practice}
              sub="غالي، بدي فكّر، وتدريب مع زبونة"
              onPress={() => open("practice")}
            />
            <Pick
              icon={ShieldCheck}
              title={names.account}
              sub="الرصيد والقبض ونادي Plus"
              onPress={() => open("account")}
            />
            {!temporary && (
              <>
                <Pick
                  icon={NotebookPen}
                  title="محادثاتي ومسوداتي"
                  sub={initial.ephemeral ? "تخزين مؤقت لهالجلسة" : "عالجهاز ضمن حسابك"}
                  onPress={() => {
                    show("threads");
                    toTop();
                  }}
                />
                <Pick
                  icon={Flower2}
                  title="شو بتتذكّري عنّي؟"
                  sub="التفضيلات والتذكير"
                  onPress={() => {
                    show("memory");
                    toTop();
                  }}
                />
              </>
            )}
            <Button
              title={temporary ? "إنهاء المحادثة المؤقتة" : "ابدئي محادثة مؤقتة"}
              variant="secondary"
              onPress={() => {
                temp(!temporary);
                suggestTone(undefined);
                home();
              }}
            />
          </>
        ) : page === "expand" ? (
          <ExpansionDesk t={t} back={home} initial={section} />
        ) : page === "threads" ? (
          <Threads t={t} draft={draft} resume={(x) => open(x.group, x)} forget={forget} />
        ) : page === "memory" ? (
          <>
            <Txt kind="heading">شو بتتذكّري عنّي؟</Txt>
            {initial.privateChat && !temporary && (
              <WritingPreferences
                key={String(book.writing?.savedAt) + String(book.disabled)}
                book={book}
                suggestion={edited ? undefined : initial.suggestion}
                ephemeral={initial.ephemeral}
                change={(choice) => void session.task(async () => {
                  const next = choice ? rememberWriting(book, choice, true) : forgetWriting(book);
                  await save(next, choice ? "حفظت اختيارك. فيكي تغيّريه أو تمسحيه بأي وقت." : "مسحت تفضيلات المحادثة.");
                  setEdited(true);
                })}
              />
            )}
            <Txt kind="heading">أسلوبي بالتدريب</Txt>
            <Txt>بس أسلوب الردّ، من دون رسائل أو أسعار أو بيانات زبائن.</Txt>
            <Txt tone="brand">
              {book.disabled
                ? "الذاكرة معطّلة"
                : tone
                  ? "الأسلوب المحفوظ · " + styles[tone]
                  : "ما في أسلوب محفوظ."}
            </Txt>
            {!book.disabled && (
              <>
                {(["warm", "short"] as const).map((x) => (
                  <Pick key={x} selected={x === tone} title={styles[x]} onPress={() => remember(x)} />
                ))}
                {warda && (
                  <Pick
                    selected={!!book.auto}
                    title="تذكّري تغييرات الأسلوب تلقائياً"
                    sub="فقط وقت بختار أدفى أو أقصر"
                    onPress={() => void session.task(() => save({ ...book, auto: !book.auto }))}
                  />
                )}
              </>
            )}
            {(board.synced || (warda && !!tone && !book.disabled)) && (
              <Button
                title={
                  board.synced ? "أوقفي المزامنة واحذفي النسخة المتزامنة" : "موافقة · زامني الأسلوب مع وَردة"
                }
                variant="secondary"
                onPress={() =>
                  void session.task(async () => {
                    await sync(board.synced ? null : (tone ?? null));
                    await save({ ...book, tone }, "تم تحديث المزامنة.");
                  })
                }
              />
            )}
            {tone && (
              <Button
                title="انسي الأسلوب"
                variant="ghost"
                onPress={() =>
                  void session.task(async () => {
                    if (board.synced) await sync(null);
                    await save(
                      { ...book, tone: undefined, memoryOf: undefined, auto: false },
                      "نسيت الأسلوب.",
                    );
                  })
                }
              />
            )}
            <Button
              title={book.disabled ? "فعّلي الذاكرة" : "عطّلي الذاكرة"}
              variant="secondary"
              onPress={() =>
                void session.task(async () => {
                  if (!book.disabled && board.synced) await sync(null);
                  await save({ ...book, disabled: !book.disabled, auto: false });
                })
              }
            />
            <Pick
              title="تذكير هادئ عند فتح المتابعة"
              sub="بدون مبالغ · صلاحية ٢٤ ساعة"
              selected={reminder}
              onPress={() =>
                void session.task(async () => {
                  const r = await lab.permission(reminder ? "revoke" : "consent", "reminder");
                  if (!r.ok) throw Error();
                  remind(r.reminder === true);
                })
              }
            />
          </>
        ) : rule?.provider === "manual" ? (
          <Button
            title="كمّلي من التطبيق"
            onPress={
              page === "orders"
                ? () => desk.visit("orders")
                : page === "account"
                  ? () => desk.visit("plus")
                  : desk.openProducts
            }
          />
        ) : (
          <>
            {!temporary && !!session.stored && (
              <Pick
                title="اربطي الموضوع بالمسودة الحالية عند حفظه"
                selected={linked}
                onPress={() => link(!linked)}
              />
            )}
            {!!suggest && !temporary && (
              <Card style={{ gap: 7 }}>
                <Txt>بتوافقِي أتذكّر أسلوب {styles[suggest]}؟</Txt>
                <Button title="نعم، تذكّريه" onPress={() => remember(suggest)} />
                <Button title="تجاهلي" variant="ghost" onPress={() => suggestTone(undefined)} />
              </Card>
            )}
            {page === "orders" && today && (
              <OrderDesk key={sequence} t={t} today={today} refresh={() => open("orders", thread)} />
            )}
            {page === "sales" && <ProductDesk t={t} gift={!!gift} giftOptions={initial.giftOptions} />}
            {page === "practice" && <PracticeDesk t={t} products={() => open("sales")} />}
            {page === "account" && <Account t={t} />}
          </>
        )}
      </View>
    </>
  );
}
