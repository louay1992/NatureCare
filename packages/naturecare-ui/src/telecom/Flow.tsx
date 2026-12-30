import React, { useEffect, useCallback, useState, useRef } from "react";
import { ActivityIndicator, AppState, Keyboard, Platform, ScrollView, View } from "react-native";
import { KeyboardRoom } from "../KeyboardRoom";
import type { SoundHandler } from "../sound";
import { useUITheme } from "../theme";
import { Composer, Total, Review, empty, selected, type Draft } from "./Composer";
import { Action, Label, Notice, Reveal, between } from "./Elements";
import { Journal, Receipt, initialFilter, lookup, type RPC } from "./Journal";
import { looksLikeRequest, quoteFor, readHome, type Home, type Quote, type Transfer, type Status } from "./model";
import { reserve } from "./reserve";

export type TelecomProps = {
  owner: string;
  hidden: boolean;
  custody?: boolean;
  bottom: number;
  rpc: RPC;
  vault: {
    get: (k: string) => Promise<unknown>;
    set: (k: string, id: string) => Promise<void>;
    remove: (k: string) => Promise<void>;
  };
  verify: () => Promise<boolean>;
  next: () => string;
  registerBack: (back: (() => boolean) | null) => void;
  onChanged: () => void;
  onStatement: () => void;
  onExit?: () => void;
  sound: SoundHandler;
  notify: (ok: boolean) => void;
};
export type TelecomPage =
  | { key: "sending"; quote: Quote }
  | { key: "loading" | "form" | "checking" | "offline" | "unknown" | "journal" }
  | { key: "review"; quote: Quote; previousPrice?: number }
  | { key: "receipt"; row: Transfer; journal: boolean };

/** Everything an operation goes through, and nothing of how it looks: what is read, remembered, sent once and looked up again. An app that draws
 * its own pages calls it; `Flow` is the kit's own drawing of it. */
export function useTelecom(props: TelecomProps) {
  const { owner, hidden, custody: c = false, rpc, vault, registerBack, onExit, sound } = props;
  const liveProps = useRef(props);
  liveProps.current = props;
  const freshHome = useCallback(async () => ({ ...readHome(await rpc("telecom_home_v2")), custody: c }), [rpc, c]);
  const outcome = useCallback((status: Status) => {
    if (status === "wait" || AppState.currentState === "background") return;
    liveProps.current.sound(status === "accept" ? "delivered" : status === "refunded" ? "st_returned" : "inv_rejected");
    liveProps.current.notify(status === "accept");
  }, []);
  const [home, setHome] = useState<Home>();
  const [page, setPage] = useState<TelecomPage>({ key: "loading" });
  const [draft, setDraft] = useState(empty);
  const [mask, setMask] = useState(hidden);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState(initialFilter);
  const [returning, setReturning] = useState(false);

  const alive = useRef(false),
    busy = useRef(false),
    event = useRef(0);
  const storageKey = "telecom.request." + owner;
  const changed = useCallback(() => liveProps.current.onChanged(), []);
  const receive = useCallback(
    async (row: Transfer) => {
      changed();
      // The server now owns a durable receipt. Clear only our matching pending lookup key.
      try {
        if ((await vault.get(storageKey)) === row.request_id) await vault.remove(storageKey);
      } catch {
        /* Remounting will look up the same harmless receipt. */
      }
      if (!alive.current) return;
      busy.current = false;
      setDraft(empty);
      setNotice("");
      setPage({ key: "receipt", row, journal: false });
      outcome(row.status);
    },
    [changed, outcome, storageKey, vault],
  );

  const load = useCallback(
    async (note = "", back = false, previous?: Quote) => {
      const turn = ++event.current;
      const current = () => turn === event.current && alive.current;
      setReturning(back);
      setPage({ key: "loading" });
      let pending: string | null = null;
      try {
        pending = looksLikeRequest(await vault.get(storageKey));
        if (!current()) return;
        if (pending) {
          setPage({ key: "checking" });
          const row = await lookup(rpc, pending, c);
          if (!current()) return;
          if (row) return await receive(row);
        }
        const fresh = await freshHome();
        if (!current()) return;
        setHome(fresh);
        if (previous) {
          const tariff = fresh.tariffs.find((t) => t.service === previous.service && t.amount === previous.amount);
          if (!tariff && fresh.unavailable?.some((x) => x.service === previous.service && x.amount === previous.amount))
            note = "هذا المبلغ غير متوفر حالياً. لم يُرسل الطلب.";
          const nextQuote = tariff && quoteFor(fresh, tariff.service, tariff.version, previous.phone);
          if (nextQuote && nextQuote.price !== previous.price) {
            setDraft((old) => ({ ...old, version: nextQuote.version }));
            setNotice("");
            setPage({ key: "review", quote: nextQuote, previousPrice: previous.price });
            return;
          }
          if (tariff && !c && tariff.price > fresh.available) {
            setDraft((old) => ({ ...old, version: tariff.version }));
            setNotice("تغيّر المتاح أو السعر. لم يُرسل الطلب.");
            setPage({ key: "form" });
            return;
          }
        }
        setDraft((old) => {
          const service = selected(old);
          const version = fresh.tariffs.some((t) => t.service === service && t.version === old.version) ? old.version : "";
          return { ...old, version };
        });
        setNotice(note || (pending ? "لم يظهر طلب بهذا المرجع بعد. سنستخدم المرجع نفسه عند التأكيد لتجنّب خصم مكرّر." : ""));
        setPage({ key: "form" });
      } catch {
        if (current()) setPage({ key: pending ? "unknown" : "offline" });
      }
    },
    [receive, storageKey, vault, rpc, c, freshHome],
  );

  useEffect(() => {
    alive.current = true;
    let live = true;
    void Promise.resolve().then(() => {
      if (live) void load();
    });
    return () => {
      live = false;
      alive.current = false;
    };
  }, [load]);

  const edit = useCallback(() => {
    setReturning(true);
    setPage({ key: "form" });
  }, []);
  const journal = useCallback(() => {
    Keyboard.dismiss();
    setReturning(false);
    setPage({ key: "journal" });
  }, []);
  const reset = useCallback(() => {
    setFilter(initialFilter);
    setDraft(empty);
    void load("", true);
  }, [load]);
  /** A new operation that begins from what he already chose. */
  const again = useCallback(
    (next: Draft) => {
      setFilter(initialFilter);
      setDraft(next);
      void load("", true);
    },
    [load],
  );
  const back = useCallback(() => {
    if (busy.current) return true;
    if (page.key === "review") {
      edit();
      return true;
    }
    if (page.key === "receipt" && page.journal) {
      setReturning(true);
      setPage({ key: "journal" });
      return true;
    }
    if (page.key === "receipt" || page.key === "journal") {
      void load("", true);
      return true;
    }
    return false;
  }, [edit, load, page]);
  useEffect(() => {
    registerBack(back);
    return () => registerBack(null);
  }, [registerBack, back]);

  const submit = async (quote: Quote) => {
    if (busy.current || !alive.current) return;
    busy.current = true;
    sound("send");
    setReturning(false);
    setPage({ key: "sending", quote });
    const result = await reserve(owner, quote, {
      current: () => alive.current && AppState.currentState !== "background",
      verify: props.verify,
      next: props.next,
      home: freshHome,
      lookup: (id) => lookup(rpc, id, c),
      remembered: () => vault.get(storageKey),
      remember: (id) => vault.set(storageKey, id),
      send: (args) => rpc("telecom_reserve", args),
    });
    if (!alive.current) return;
    if (result.kind === "record") {
      await receive(result.row);
      return;
    }
    busy.current = false;
    if (result.kind === "uncertain") {
      changed();
      setPage({ key: "unknown" });
      return;
    }
    if (result.kind === "refused") {
      await vault.remove(storageKey).catch(() => {});
      if (alive.current) void load(result.message, false, result.message.startsWith("تغيّر العرض") ? quote : undefined);
      return;
    }
    if (result.kind === "stale") {
      setDraft((old) => ({ ...old, version: "" }));
      void load("تغيّر الرصيد أو الباقة. يلزم اختيار المبلغ مجدداً قبل التأكيد.", false, quote);
      return;
    }
    setNotice(
      result.kind === "cancel"
        ? "أُلغي التحقق. لم يُرسل الطلب."
        : "تعذّر التحقق. لم يُرسل طلب جديد. يُرجى تحديث البيانات قبل المحاولة.",
    );
    edit();
  };

  const [attempt, retry] = useState(0);
  const toggle = () => setMask((value) => !value);
  const list = () => {
    sound("step_next");
    journal();
  };
  const refresh = () => {
    sound("refresh_pull");
    void load();
  };
  const leave = () => {
    if (!busy.current) {
      sound("step_back");
      if (!back()) onExit?.();
    }
  };
  const open = useCallback((row: Transfer) => {
    Keyboard.dismiss();
    liveProps.current.sound("step_next");
    setReturning(false);
    setPage({ key: "receipt", row, journal: true });
  }, []);
  const review = useCallback((quote: Quote) => {
    Keyboard.dismiss();
    liveProps.current.sound("step_review");
    setReturning(false);
    setPage({ key: "review", quote });
  }, []);
  /** The confirmation of a review. A price that changed is agreed to first, and only then sent. */
  const confirm = (review: { quote: Quote; previousPrice?: number }) => {
    if (review.previousPrice !== undefined) {
      sound("step_review");
      setPage({ key: "review", quote: review.quote });
      return;
    }
    void submit(review.quote);
  };
  return { page, home, draft, setDraft, mask, toggle, notice, filter, setFilter, returning, attempt, retry, changed, outcome, reset, again, list, refresh, leave, open, review, confirm };
}

export function Flow(props: TelecomProps) {
  const { bottom, custody: c = false, rpc, onStatement, onExit, sound } = props;
  const t = useUITheme();
  const { page, home, draft, setDraft, mask, toggle, notice, filter, setFilter, returning, attempt, retry, changed, outcome, reset, list, refresh, leave, open, review, confirm } = useTelecom(props);
  const loading = page.key === "loading" || page.key === "sending" || page.key === "checking";
  const form = page.key === "review" || page.key === "form";
  const stage = form ? "form" : page.key;
  return (
    <KeyboardRoom reveal style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      {onExit && (
        <View style={[between, { paddingHorizontal: 14, paddingVertical: 5 }]}>
          <Action kind="round" title="رجوع" icon="back" press={leave} />
          <Label center bold size={19}>
            {stage === "journal" ? "سجل العمليات" : stage === "receipt" ? "تفاصيل العملية" : "خدمات الاتصالات"}
          </Label>
          {form ? (
            <Action kind="round" title="تحديث الرصيد والباقات" icon="refresh" press={refresh} />
          ) : stage === "receipt" ? (
            <Action
              title={mask ? "إظهار الرصيد" : "إخفاء الرصيد"}
              icon={mask ? "hide" : "eye"}
              kind="round"
              press={toggle}
            />
          ) : stage === "journal" ? (
            <Action title="تحديث السجل" icon="refresh" kind="round" press={() => retry((n) => n + 1)} />
          ) : (
            <View style={{ width: 44 }} />
          )}
        </View>
      )}
      {loading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
          <ActivityIndicator size="large" color={t.brand} />
          <Label center>
            {page.key === "sending"
              ? "جارٍ التحقّق وتسجيل العملية…"
              : page.key === "checking"
                ? "نتحقق من حالة التحويل…"
                : "نحدّث الرصيد والباقات…"}
          </Label>
        </View>
      ) : (
        <Reveal
          key={stage}
          mode={returning ? "back" : "forward"}
          style={{ flex: 1, alignSelf: "center", width: "100%", maxWidth: 650 }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 15, paddingTop: 10, paddingBottom: bottom + 18, gap: 12 }}
          >
            {(page.key === "unknown" || page.key === "offline") && (
              <>
                <Label bold size={20}>
                  {page.key === "unknown" ? "التحويل قيد التحقق" : "تعذّر تحميل بياناتك"}
                </Label>
                <Notice
                  text={
                    page.key === "unknown"
                      ? "لم يتأكد وصول الطلب. لا تُعد الإرسال. سنتحقق بالمرجع نفسه."
                      : "يرجى التحقق من الاتصال ثم إعادة المحاولة."
                  }
                />
                <Action
                  title={page.key === "unknown" ? "تحقّق من الحالة" : "إعادة المحاولة"}
                  icon="refresh"
                  press={refresh}
                />
                <Action title="سجل العمليات" kind="secondary" press={list} />
              </>
            )}
            {form && home && (
              <>
                {!!notice && <Notice text={notice} />}
                {!onExit && (
                  <View style={between}>
                    <Label color={t.inkSoft} size={13}>
                      سيرياتيل وMTN
                    </Label>
                    <Action title="تحديث الرصيد والباقات" icon="refresh" kind="round" press={refresh} />
                  </View>
                )}
                <Composer
                  home={home}
                  d={draft}
                  change={setDraft}
                  hidden={mask}
                  toggle={toggle}
                  journal={list}
                  refresh={refresh}
                  sound={sound}
                />
              </>
            )}
            {page.key === "journal" && (
              <Journal
                attempt={attempt}
                filter={filter}
                change={setFilter}
                rpc={rpc}
                c={c}
                hidden={mask}
                changed={changed}
                open={open}
              />
            )}
            {page.key === "receipt" && (
              <Receipt
                original={page.row}
                hidden={mask}
                c={c}
                rpc={rpc}
                outcome={outcome}
                changed={changed}
                history={list}
                statement={onStatement}
                reset={reset}
              />
            )}
          </ScrollView>
          {form && home && (
            <Total
              home={home}
              d={draft}
              hidden={mask}
              review={review}
            />
          )}
          {page.key === "journal" && (
            <View style={{ padding: 14, backgroundColor: t.window ?? t.surface }}>
              <Action title="عملية جديدة" icon="plus" press={reset} />
            </View>
          )}
        </Reveal>
      )}
      {page.key === "review" && (
        <Review
          q={page.quote}
          bottom={bottom}
          hidden={mask}
          edit={leave}
          previousPrice={page.previousPrice}
          submit={() => confirm(page)}
        />
      )}
    </KeyboardRoom>
  );
}
