import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Keyboard, Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeInLeft, FadeInRight, FadeOut } from "react-native-reanimated";
import { KeyboardRoom } from "@naturecare/ui";
import { randomUUID } from "expo-crypto";
import { RefreshCw } from "lucide-react-native";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { useNotify } from "../../design/Feedback";
import { BrandLoading } from "../../design/BrandLoading";
import { EASE_OUT, motionDuration, useReducedMotionSetting } from "../../design/motion";
import { space } from "../../design/tokens";
import { rpc } from "../api";
import { confirmOnDevice } from "../authProtection";
import { vault } from "../vault";
import { forgetWallet } from "../screens/wallet/memory";
import { Composer, Review, type Draft } from "./Composer";
import { Journal, Receipt, initialFilter, lookup } from "./Journal";
import { looksLikeRequest, readHome, type Home, type Quote, type Transfer } from "./model";
import { reserve } from "./reserve";

type Props = {
  owner: string; hidden: boolean; requireVerification: boolean;
  registerBack: (back: (() => boolean) | null) => void;
  onChanged: () => void; onStatement: () => void;
};
type Page = { key: "loading" | "form" | "sending" | "checking" | "offline" | "unknown" | "journal" }
  | { key: "review"; quote: Quote } | { key: "receipt"; row: Transfer; journal: boolean };
const freshHome = async () => readHome(await rpc("telecom_home_v2"));
const empty: Draft = { phone: "", service: "syriatel", version: "" };

export function Telecom({ owner, hidden, requireVerification, registerBack, onChanged, onStatement }: Props) {
  const [home, setHome] = useState<Home>();
  const [page, setPage] = useState<Page>({ key: "loading" });
  const [draft, setDraft] = useState(empty);
  const [mask, setMask] = useState(hidden);
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState(initialFilter);
  const [returning, setReturning] = useState(false);
  const reduced = useReducedMotionSetting();
  const notify = useNotify();
  const alive = useRef(false);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const revealResult = useCallback(() => scroll.current?.scrollTo({ y: 0, animated: false }), []);
  const busy = useRef(false);
  const event = useRef(0);
  const storageKey = "telecom.request." + owner;
  const { bottom } = useSafeAreaInsets();

  const changed = useCallback(() => { forgetWallet(owner); onChanged(); }, [owner, onChanged]);
  const receive = useCallback(async (row: Transfer) => {
    changed();
    // The server now owns a durable receipt. Clear only our matching pending lookup key.
    try {
      if (await vault.get(storageKey) === row.request_id) await vault.remove(storageKey);
    } catch { /* Remounting will look up the same harmless receipt. */ }
    if (!alive.current) return;
    busy.current = false;
    setDraft(empty);
    setNotice("");
    setPage({ key: "receipt", row, journal: false });
    if (row.status === "accept" || row.status === "reject") notify(row.status === "accept");
  }, [changed, notify, storageKey]);

  const load = useCallback(async (note = "", back = false) => {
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
        const row = await lookup(pending);
        if (!current()) return;
        if (row) return await receive(row);
      }
      const fresh = await freshHome();
      if (!current()) return;
      setHome(fresh);
      setDraft(old => {
        const service = fresh.tariffs.some(t => t.service === old.service) ? old.service : fresh.tariffs[0]?.service ?? old.service;
        const version = fresh.tariffs.some(t => t.service === service && t.version === old.version) ? old.version : "";
        return { ...old, service, version };
      });
      setNotice(note || (pending ? "لم يظهر طلب بهذا المرجع بعد. سنستخدم المرجع نفسه عند التأكيد لتجنّب خصم مكرّر." : ""));
      setPage({ key: "form" });
    } catch {
      if (current()) setPage({ key: pending ? "unknown" : "offline" });
    }
  }, [receive, storageKey]);

  useEffect(() => {
    alive.current = true;
    let live = true;
    void Promise.resolve().then(() => { if (live) void load(); });
    return () => { live = false; alive.current = false; };
  }, [load]);

  const edit = useCallback(() => { setReturning(true); setPage({ key: "form" }); }, []);
  const journal = useCallback(() => { Keyboard.dismiss(); setReturning(false); setPage({ key: "journal" }); }, []);
  const reset = useCallback(() => { setDraft(empty); void load("", true); }, [load]);
  useEffect(() => {
    registerBack(() => {
      if (busy.current) return true;
      if (page.key === "review") { edit(); return true; }
      if (page.key === "receipt" && page.journal) { setReturning(true); setPage({ key: "journal" }); return true; }
      if (page.key === "receipt" || page.key === "journal") { void load("", true); return true; }
      return false;
    });
    return () => registerBack(null);
  }, [edit, load, page, registerBack]);

  const submit = async (quote: Quote) => {
    if (busy.current || !alive.current) return;
    busy.current = true;
    setReturning(false);
    setPage({ key: "sending" });
    const result = await reserve(owner, quote, {
      current: () => alive.current && AppState.currentState !== "background",
      verify: async () => !requireVerification || await confirmOnDevice("تأكيد الحجز من رصيدك لخدمات الاتصالات"),
      next: randomUUID, home: freshHome, lookup,
      remembered: () => vault.get(storageKey),
      remember: id => vault.set(storageKey, id),
      send: args => rpc("telecom_reserve", args),
    });
    if (!alive.current) return;
    if (result.kind === "record") { await receive(result.row); return; }
    busy.current = false;
    if (result.kind === "uncertain") {
      changed();
      setPage({ key: "unknown" });
      return;
    }
    if (result.kind === "refused") {
      await vault.remove(storageKey).catch(() => {});
      if (alive.current) void load(result.message);
      return;
    }
    if (result.kind === "stale") {
      void load("تغيّر الرصيد أو الباقة. راجعي المبلغ الجديد قبل التأكيد.");
      return;
    }
    setNotice(result.kind === "cancel" ? "أُلغي التحقق. لم يُرسل الطلب." : "تعذّر التحقق. لم يُرسل طلب جديد. حدّثي البيانات قبل المحاولة.");
    edit();
  };

  if (page.key === "loading" || page.key === "sending" || page.key === "checking") {
    return <BrandLoading label={page.key === "sending" ? "جارٍ التحقّق وحجز المبلغ…" : page.key === "checking" ? "نتحقق من حالة التحويل…" : "نحدّث الرصيد والباقات…"} />;
  }
  const enter = returning ? FadeInRight : FadeInLeft;
  return <KeyboardRoom reveal style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
    <Animated.View key={page.key} style={{ flex: 1 }} entering={reduced ? undefined : enter.duration(motionDuration.reveal).easing(EASE_OUT)}
      exiting={reduced ? undefined : FadeOut.duration(motionDuration.press)}>
      <ScrollView ref={scroll} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        contentContainerStyle={{ padding: space.md, paddingBottom: bottom + space.xl, gap: space.md, maxWidth: 660, alignSelf: "center", width: "100%" }}>
        {(page.key === "unknown" || page.key === "offline") && <Card>
          <Txt kind="heading" accessibilityRole="header">{page.key === "unknown" ? "التحويل قيد التحقق" : "تعذّر تحميل بياناتك"}</Txt>
          <Banner message={page.key === "unknown" ? "لم يتأكد وصول الطلب. لا تعيدي الإرسال. تحقّقي من النتيجة بالمرجع نفسه." : "تحقّقي من اتصالك وأعيدي المحاولة."} />
          <Button title={page.key === "unknown" ? "تحقّق من الحالة" : "إعادة المحاولة"} icon={RefreshCw} onPress={() => void load()} />
          <Button title="سجل العمليات" variant="secondary" onPress={journal} />
        </Card>}
        {page.key === "form" && home && <>
          {!!notice && <Banner message={notice} />}
          <Composer home={home} hidden={mask} toggle={() => setMask(!mask)} history={journal} refresh={() => void load()}
            draft={draft} change={setDraft} review={quote => { Keyboard.dismiss(); setReturning(false); setPage({ key: "review", quote }); }} />
        </>}
        {page.key === "review" && <Review quote={page.quote} hidden={mask} edit={edit} submit={() => void submit(page.quote)} />}
        {page.key === "journal" && <Journal filter={filter} change={setFilter} changed={changed} hidden={mask}
          open={row => { Keyboard.dismiss(); setReturning(false); setPage({ key: "receipt", row, journal: true }); }} />}
        {page.key === "receipt" && <Receipt revealResult={revealResult} original={page.row} hidden={mask} changed={changed} statement={onStatement} history={journal} reset={reset} />}
      </ScrollView>
    </Animated.View>
  </KeyboardRoom>;
}
