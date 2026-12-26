// One full-screen window for a team's prices: its gallery, the read-only page of a product with its pin, and over them
// «ساعدني» and «قوالبي». The gallery never leaves: its search, category and place stay under whatever opens.
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Modal, Platform, StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaView } from "react-native-safe-area-context";
import { ChevronRight, RefreshCw } from "lucide-react-native";
import { KeyboardRoom, ScreenTransition, ToastLayer, useToast, withAlpha } from "@naturecare/ui";
import { ActionPressable } from "../../design/ActionPressable";
import { useNotify } from "../../design/Feedback";
import { Banner, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import { WEB_COLUMN } from "../../design/webColumn";
import { rpc } from "../api";
import { teamCards, teamDesk, type TeamBook } from "../pricing/desk.ts";
import { PricingRoom, type Journey, type Start } from "../pricing/PricingRoom";
import { teamBackend } from "../pricing/service.ts";
import { PricingStore } from "../pricing/store.ts";
import { SourcePage, type Origin, type WindowHandle } from "../pricing/Window";
import { changedText } from "../pricing/words.ts";
import { parkedGallery, parkedProps } from "../storefront/galleryVisibility";
import { rtlRow } from "../storefront/controls";
import { maskAmounts } from "../storefront/noticePresentation";
import { useWebBack } from "../web/history";
import { Loading, Problem, message } from "./parts";
import { PricingGallery } from "./PricingGallery";
import { PricingProduct } from "./PricingProduct";
import { PricingPin, PricingTools } from "./PricingTools";
import type { PinChange } from "./pricing";

type Props = { team: string; hidden: boolean; onClose: () => void; onChanged: () => void };

export function PricingSheet(props: Props) {
  return <Workspace key={props.team} {...props} />;
}

function Workspace({ team, hidden, onClose, onChanged }: Props) {
  const c = usePalette(), notify = useNotify(), toast = useToast();
  const [{ store, backend }] = useState(() => {
    const backend = teamBackend(rpc, team);
    return { backend, store: new PricingStore<TeamBook>(backend.read) };
  });
  const view = useSyncExternalStore(store.subscribe, store.get, store.get);
  const { data: book, loading, error } = view;
  const [category, setCategory] = useState("");
  const [room, setRoom] = useState<{ start: Start; scope: string; origin?: Origin }>();
  const [product, setProduct] = useState<string>();
  const [pin, setPin] = useState<PinChange>();
  const [returning, setReturning] = useState(false);
  const [notice, setNotice] = useState("");
  const galleryBack = useRef<(() => boolean) | null>(null), roomBack = useRef<(() => boolean) | null>(null), roomPage = useRef<WindowHandle>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; void store.read(); return () => { mounted.current = false; }; }, [store]);

  const journey = useMemo<Journey<TeamBook>>(() => ({ key: "team:" + team, title: maskAmounts(book?.team ?? "", hidden), nameLimit: 60, hidden, store, backend,
    desk: (data, scope) => ({ ...teamDesk(data, scope), title: maskAmounts(data.team, hidden) }), cards: data => teamCards(data) }), [team, book?.team, hidden, store, backend]);
  const busy = !!view.busy;
  const row = product ? book?.products.find(item => item.id === product) : undefined;
  const refresh = () => { if (!busy) { setNotice(""); void store.read(); } };
  const closeRoom = useCallback(() => setRoom(undefined), []);
  const back = () => {
    if (store.get().busy) return;
    if (room) { if (!roomBack.current?.()) roomPage.current?.close(); return; }
    setNotice(""); setReturning(true);
    if (pin) setPin(undefined);
    else if (product) setProduct(undefined);
    else if (!book || !galleryBack.current?.()) onClose();
  };
  useWebBack(true, back);

  const confirmPin = (change: PinChange) => {
    if (!book) return;
    setNotice("");
    void store.send("pin", () => backend.pin(book, change)).then(done => {
      if (!done || !mounted.current) return;
      notify(true); setReturning(true); setPin(undefined);
      toast.show({ meaning: "done", title: change.locked ? "ثُبّت الربح" : "فُكّ التثبيت",
        message: change.locked ? "بقيت الأسعار كما هي." : "راجعي الأسعار المحدّثة في المعرض." });
      onChanged();
    }).catch((problem: unknown) => {
      if (!mounted.current) return;
      notify(false); setNotice(message(problem));
      if (store.get().unsure) return;
      void store.read(); onChanged();
    });
  };

  const gallery = !product && !pin, key = pin ? "pin" : product ? "product" : "gallery";
  const icon = (refreshing: boolean, dark: boolean) => {
    const Icon = refreshing ? RefreshCw : ChevronRight, ink = dark ? c.onHero : c.brand, disabled = busy || (refreshing && loading);
    return (
      <ActionPressable testID={refreshing ? "prices-refresh" : "prices-back"} accessibilityRole="button" accessibilityLabel={refreshing ? "تحديث أسعار الفريق" : "رجوع"}
        accessibilityState={{ disabled, busy: refreshing && loading }} disabled={disabled} onPress={refreshing ? refresh : back}
        style={({ pressed }) => [styles.icon, { backgroundColor: dark ? withAlpha(ink, pressed ? 0.25 : 0.12) : pressed ? c.brandSoft : c.surfaceAlt }]}>
        {refreshing && loading ? <ActivityIndicator size="small" color={ink} /> : <Icon size={refreshing ? 20 : 24} color={ink} aria-hidden />}
      </ActionPressable>
    );
  };
  const open = (start: Start, origin?: Origin) => { setNotice(""); setRoom({ start, scope: category, origin }); };
  const problem = notice || (book ? error : "");
  return (
    <Modal visible animationType="none" onRequestClose={back} aria-label="تسعير المنتجات">
      <GestureHandlerRootView style={[styles.fill, { backgroundColor: c.ivory }]}>
        <SafeAreaView style={[styles.fill, Platform.OS === "web" && styles.column]} accessibilityViewIsModal onAccessibilityEscape={back} testID="prices-workspace">
          <KeyboardRoom reveal style={styles.fill}>
            {(!gallery || !book) && <View style={styles.head} {...(room && parkedProps)}>
              {icon(false, false)}
              <View style={styles.fill}>
                <Txt kind="heading" accessibilityRole="header">{pin ? (pin.locked ? "تثبيت الربح" : "فكّ التثبيت") : product ? "تفاصيل السعر" : "تسعير المنتجات"}</Txt>
                {!!book && <Txt kind="small" tone="soft" numberOfLines={1}>{maskAmounts(book.team, hidden)}</Txt>}
              </View>
              {!pin && icon(true, false)}
            </View>}
            {!!problem && !room && <View style={styles.warning}>
              <Banner tone="warning" message={maskAmounts(problem, hidden)} announce action={view.unsure
                ? { title: "تحقّقي من النتيجة", onPress: () => { setNotice(""); void store.check()?.then(() => { if (mounted.current) setPin(undefined); onChanged(); }, (e: unknown) => setNotice(message(e))); } }
                : { title: "تحديث الأسعار", onPress: refresh }} />
            </View>}
            {!book ? error ? <Problem message={maskAmounts(error, hidden)} retry={refresh} /> : <Loading label="جارٍ تحميل أسعار الفريق" count={5} /> :
              <View style={styles.fill}>
                <View {...(room && { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const, "aria-hidden": true })} style={styles.fill}>
                  <ScreenTransition kind={returning ? "slideBack" : key === "gallery" ? "riseIn" : "slideIn"} transitionKey={key}>
                    <View {...(!gallery && parkedProps)} style={gallery ? styles.fill : parkedGallery}>
                      <PricingGallery book={book} category={category} setCategory={setCategory} hidden={hidden} here={gallery && !room}
                        galleryBack={galleryBack} back={icon(false, true)} refresh={icon(true, true)} onRefresh={refresh}
                        onProduct={item => { setNotice(""); setReturning(false); setProduct(item.id); }}
                        actions={<PricingTools book={book} category={category} busy={busy} onOpen={open} onPin={change => { setReturning(false); setPin(change); }} />} />
                    </View>
                    {product && <View style={pin ? styles.off : styles.fill}>
                      {row ? <PricingProduct key={row.id} book={book} row={row} hidden={hidden} busy={busy} onPin={change => { setReturning(false); setPin(change); }} />
                        : <Problem message="لم يعد المنتج متاحاً في هذا الفريق." retry={refresh} />}
                    </View>}
                    {pin && <PricingPin book={book} change={pin} hidden={hidden} busy={busy} onConfirm={confirmPin} onBack={back} />}
                  </ScreenTransition>
                </View>
                {room && <View style={StyleSheet.absoluteFill}>
                  <SourcePage ref={roomPage} origin={room.origin} onClosed={closeRoom}>
                    <PricingRoom journey={journey} start={room.start} scope={room.scope} backRef={roomBack}
                      onScope={scope => setRoom(r => r && { ...r, scope })} onClose={() => roomPage.current?.close()}
                      onApplied={(answer, desk) => {
                        roomPage.current?.close();
                        onChanged();
                        if (mounted.current) toast.show({ meaning: "done", title: answer.changed_products===0?"تمّ تحديث التثبيت":changedText(answer.changed_products??answer.count ?? 0),
                          message: `${desk.title} · ${desk.scopes.find(s => s.id === desk.scope)?.name ?? ""}${answer.saved ? ". حُفظ القالب أيضاً" : ""}` });
                      }} />
                  </SourcePage>
                </View>}
              </View>}
          </KeyboardRoom>
        </SafeAreaView>
        <ToastLayer />
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" },
  off: { display: "none" },
  icon: { width: touch, height: touch, alignItems: "center", justifyContent: "center", borderRadius: radius.pill },
  head: { ...rtlRow, gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm },
  warning: { paddingHorizontal: space.lg, paddingBottom: space.sm },
});
