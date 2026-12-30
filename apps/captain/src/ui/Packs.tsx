// Boxes and open sachets (docs/packs.ar.md): «علب وظروف». Each pair stands with its picture and what is on hand of both; he says what he does
// (open boxes, put sachets together), how many, and sees what he will have before he does it. The numbers after it come from the server, and
// what is reserved for orders is never touched. An answer that got lost is settled by the pair's own numbers (domain/goods packVerdict).
import React, { useCallback, useRef, useState } from "react";
import { Image, Platform, View } from "react-native";
import * as Haptics from "expo-haptics";
import { Beside, L, LeafButton, LeafIcon, Note, PageScroll, PaperPage, Quantity, Row, Rows, Segments, leaf, useLeaf, useToast, type HapticHandler } from "@naturecare/ui";
import { api, NetworkError } from "../services/api";
import { BOXES, BOXES_OF, countAr, packVerdict, SACHETS } from "../domain/goods";
import { packBlock, packDone, packLimit, packPreview, type PackAction, type PackState } from "../domain/packs";
import { pictureOf, Part } from "./goodsParts";
import { InnerPage } from "./InnerPage";
import { Empty, UiContext } from "./primitives";

const native = Platform.OS !== "web";
/** The kit's touches as the phone's: a tick for a step, a knock for a result. */
export function usePackHaptic(): HapticHandler {
  const { prefs } = React.useContext(UiContext);
  return useCallback((kind) => {
    if (!prefs.haptics || !native) return;
    if (kind === "success") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    else if (kind === "error" || kind === "warning") void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    else void Haptics.selectionAsync().catch(() => {});
  }, [prefs.haptics]);
}

type Op = { is: "idle" } | { is: "saving" | "checking" } | { is: "refused" | "unknown"; why: string };
const IDLE: Op = { is: "idle" };
export function PacksPage({ pairs, images, readonly, onClose, onDone }: {
  pairs: PackState[]; /** Pictures of the products by their id. */ images?: (id: string) => { image?: string | null; category?: string | null } | undefined;
  readonly?: boolean; onClose: () => void; /** The numbers changed on the server. */ onDone: (after: PackState) => void;
}) {
  const c = useLeaf(), toast = useToast(), haptic = usePackHaptic(), busy = useRef(false);
  const [mine, setMine] = useState<Record<string, PackState>>({}), [chosen, choose] = useState(pairs[0]?.sachet.id ?? ""), [action, setAction] = useState<PackAction>("open"), [count, setCount] = useState(1), [op, setOp] = useState<Op>(IDLE);
  const given = pairs.find((x) => x.sachet.id === chosen) ?? pairs[0], pack = given && (mine[given.sachet.id] ?? given), sent = useRef<{ before: PackState; action: PackAction; n: number } | null>(null);
  const max = pack ? packLimit(pack, action) : 0, n = Math.min(count, Math.max(1, max)), block = pack ? packBlock(pack, action) : "", locked = op.is === "saving" || op.is === "checking";
  const take = (next: PackState) => setMine((all) => ({ ...all, [next.sachet.id]: next }));
  const finish = (after: PackState) => { take(after); setCount(1); setOp(IDLE); haptic("success"); toast.show({ title: packDone(after), meaning: "done" }); onDone(after); };
  // What really happened to the action whose answer was lost: the pair's own numbers say it.
  const check = async () => {
    const was = sent.current;
    if (!was || busy.current) return;
    busy.current = true; setOp({ is: "checking" });
    try {
      const now = await api.packState(was.before.sachet.id), verdict = packVerdict(was.before, now, was.action, was.n);
      if (verdict === "done") finish(now);
      else { take(now); setOp({ is: "refused", why: verdict === "same" ? "لم يصل طلبك إلى الخادم، ولم يتغيّر شيء. أعد المحاولة." : "تغيّرت الأرقام من مكان آخر. راجعها ثم قرّر." }); }
    } catch { setOp({ is: "unknown", why: "لا نعرف بعد هل حُفظت العملية. لا تعدها قبل التحقق منها." }); }
    finally { busy.current = false; }
  };
  const run = async () => {
    if (!pack || busy.current || readonly || block) return;
    const before = pack; sent.current = { before, action, n };
    busy.current = true; setOp({ is: "saving" });
    let lost = false;
    try { finish(await api.packAction(before.sachet.id, action, n)); }
    catch (e) {
      haptic("warning");
      if (e instanceof NetworkError) lost = true;
      else {
        setOp({ is: "refused", why: e instanceof Error && e.message ? e.message : "تعذّر التنفيذ" });
        // The free numbers may have moved (an order reserved a box meanwhile): he goes on from what is there now.
        try { take(await api.packState(before.sachet.id)); } catch { /* the last numbers stay */ }
      }
    } finally { busy.current = false; }
    if (lost) await check();
  };
  const verb = action === "open" ? "افتح" : "جمّع", after = pack && { box: pack.box.on_hand + (action === "open" ? -n : n), sachet: pack.sachet.on_hand + (action === "open" ? n : -n) * pack.size };
  const side = (hand: number, free: number) => (hand === free ? "كلها متاحة" : `منها ${hand - free} لطلباتك`);
  if (!pack || !after) return <InnerPage testID="pack-sheet" onClose={onClose}><PaperPage title="علب وظروف"><PageScroll><Empty icon="box" title="لا علب تُفتح عندك" detail="يظهر هنا كل صنف يُباع علبةً وظروفاً." /></PageScroll></PaperPage></InnerPage>;
  return (
    <InnerPage testID="pack-sheet" onClose={onClose} onBack={() => busy.current}>
      <PaperPage title="علب وظروف" sub="المحجوز لطلبات لا يُفتح ولا يُجمَّع" foot={op.is === "unknown" ? <LeafButton testID="pack-check" icon="refresh" label="تحقّق من النتيجة" onPress={() => void check()} /> : (
        <LeafButton testID="pack-confirm" icon={action === "open" ? "unpack" : "pack"} busy={locked} disabled={!!block || readonly} label={op.is === "checking" ? "نتحقق من النتيجة" : `${verb} ${countAr(n, BOXES_OF)}`} onPress={() => void run()} />
      )}>
        <PageScroll>
          {readonly && <Note icon="info" style={{ marginBottom: 12 }}>تراجع الأرقام الآن فقط. تفتح العلب وتجمّعها حين يعود الاتصال.</Note>}
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 14, paddingVertical: 6 }}>
            <Image source={pictureOf({ name: pack.box.name, ...images?.(pack.box.id) })} accessible={false} resizeMode="cover" style={[{ width: 64, height: 64, backgroundColor: c.tint }, leaf("key")]} />
            <View style={{ flex: 1, minWidth: 0 }}><L size={17} weight={700}>{pack.box.name}</L><L color={c.muted}>{`في العلبة ${countAr(pack.size, SACHETS)}`}</L></View>
          </View>
          <View style={{ marginTop: 10 }}>
            <Beside items={[
              { label: "علب مغلقة", value: String(pack.box.on_hand), note: side(pack.box.on_hand, pack.box.free), testID: "pack-box-value" },
              { label: "ظروف مفتوحة", value: String(pack.sachet.on_hand), note: side(pack.sachet.on_hand, pack.sachet.free), testID: "pack-sachet-value" },
            ]} />
          </View>
          <Segments style={{ marginTop: 20 }} label="العمل" value={action} disabled={locked || op.is === "unknown"} onChange={(key) => { haptic("selection"); setAction(key); setCount(1); setOp(IDLE); }} items={[{ key: "open", label: "افتح علباً", testID: "pack-open" }, { key: "assemble", label: "جمّع ظروفاً", testID: "pack-assemble" }]} />
          {block ? <Note testID="pack-reason" icon="info" style={{ marginTop: 16 }} title={action === "open" ? "لا علبة تُفتح الآن" : "لا علبة تُجمَّع الآن"}>{`${block}.`}</Note> : <>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginTop: 18 }}>
              <L weight={700}>كم علبة؟</L>
              <Quantity testID="pack-count" label="علبة" value={n} min={1} max={max} busy={locked || op.is === "unknown"} onChange={(next) => { haptic("selection"); setCount(next); if (op.is === "refused") setOp(IDLE); }} />
            </View>
            <View testID="pack-preview" accessible accessibilityLabel={packPreview(pack, action, n)} accessibilityLiveRegion="polite" style={[{ flexDirection: "row-reverse", alignItems: "center", gap: 10, marginTop: 14, padding: 16, backgroundColor: c.wash }, leaf("tile")]}>
              {([["علب مغلقة", pack.box.on_hand, after.box], ["ظروف مفتوحة", pack.sachet.on_hand, after.sachet]] as const).map(([label, from, to], i) => (
                <React.Fragment key={label}>
                  {i === 1 && <LeafIcon name="swap" size={20} color={c.muted} />}
                  <View style={{ flex: 1, alignItems: "center" }}><L center size={13} color={c.muted}>{label}</L><L center size={19} weight={700}>{`${from} ← ${to}`}</L></View>
                </React.Fragment>
              ))}
            </View>
          </>}
          {(op.is === "refused" || op.is === "unknown") && <Note testID="pack-error" alert icon={op.is === "unknown" ? "hourglass" : "unavailable"} tone={op.is === "unknown" ? "warn" : "bad"} style={{ marginTop: 14 }} title={op.is === "unknown" ? "لم يصل جواب الخادم" : "لم تُحفظ العملية"}>{op.why}</Note>}
          {pairs.length > 1 && (
            <Part title="الصنف">
              <Rows role="radiogroup" label="أي علبة؟">
                {pairs.map((x) => { const now = mine[x.sachet.id] ?? x; return <Row key={x.sachet.id} testID={"pack-pair-" + x.sachet.id} mark="radio" on={x.sachet.id === pack.sachet.id} disabled={locked || op.is === "unknown"} title={x.box.name} note={`${countAr(now.box.on_hand, BOXES)} و${countAr(now.sachet.on_hand, SACHETS)}`} onPress={() => { haptic("selection"); choose(x.sachet.id); setCount(1); setOp(IDLE); }} />; })}
              </Rows>
            </Part>
          )}
        </PageScroll>
      </PaperPage>
    </InnerPage>
  );
}
