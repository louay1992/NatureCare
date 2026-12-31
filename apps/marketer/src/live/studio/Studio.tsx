import { ImageSlot, ImageWindow } from "@naturecare/ui/src/ImageWindow";
import { formatMoney } from "../../design/format";
import type { AdvertisedOrder } from "./price";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Landing, KeyboardRoom, ToastLayer } from "@naturecare/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { Image } from "expo-image";
import { ArrowRight, Copy, Heart, Search, Sparkles, Trash2, X } from "lucide-react-native";
import { useReducedMotionSetting } from "../../design/motion";
import { Button, Chip, Field, Txt } from "../../design/kit";
import { usePalette } from "../../design/Theme";
import { IconButton, rtlRow } from "../storefront/controls";
import type { Catalog } from "../model";
import { useWebBack } from "../web/history";
import { vault } from "../vault";
import { createDraft, inventory, keyFor, saveDraft, type Draft, type Library, type Subject, type Template } from "./model";
import { Editor } from "./Editor";

type Props = {
  catalog: Catalog;
  owner: string;
  templates: Template[];
  profits: Record<string, number>;
  name: string;
  start: { id?: string; profit?: string };
  startOrder?: (ad: AdvertisedOrder) => void;
  close: () => void;
};
const tabs = ["تصميم جديد", "مكتبتي", "المفضّلة"];
const groups = ["الكل", "عروض", "باقات", "هدايا", "منتجات"];
const banner = require("../../../assets/studio-banner.webp");
const blank: Library = { drafts: [], favorites: [] };
export function Studio({ catalog, templates, owner, profits, startOrder, start, name, close }: Props) {
  const c = usePalette(),
    reduced = useReducedMotionSetting();
  const list = useMemo(() => inventory(catalog, templates), [catalog, templates]);
  const [lib, setLib] = useState<Library>(blank),
    [loaded, ready] = useState(false),
    [message, notify] = useState(() =>
      start.id && !list.some((item) => item.key === start.id) ? "لا يوجد قالب معتمد لهذا الاختيار حالياً." : "",
    );
  const [openedAt, setOpenedAt] = useState(Date.now);
  const [tab, go] = useState(0),
    [filter, choose] = useState(0),
    [search, query] = useState(""),
    [category, chooseCategory] = useState(""),
    [categoriesOpen, showCategories] = useState(false);
  const [remove, askRemove] = useState(""),
    [limit, extend] = useState(24);
  const [draft, setDraft] = useState<Draft | null>(() => {
    const subject = list.find((x) => x.key === start.id);
    if (!subject) return null;
    const d = createDraft(subject, profits);
    return start.profit != null ? { ...d, amounts: [start.profit] } : d;
  });
  const [review, setReview] = useState(false);
  const serial = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    void vault
      .get<Library>(keyFor(owner))
      .then((value) => {
        if (active) {
          setLib(value ?? blank);
          ready(true);
        }
      })
      .catch(() => {
        if (active) notify("تعذّرت قراءة مكتبتك. أغلقي المحرّر وأعيدي المحاولة.");
      });
    return () => {
      active = false;
    };
  }, [owner]);
  function persist(next: Library, text: string) {
    if (!loaded) return;
    setLib(next);
    serial.current = serial.current
      .then(() => vault.set(keyFor(owner), next))
      .then(() => notify(text))
      .catch(() => notify("تعذّر الحفظ على الجهاز. احتفظي بهذه الشاشة وأعيدي المحاولة."));
  }
  const begin = startOrder
    ? (price: AdvertisedOrder) => {
        try {
          startOrder(price);
        } catch (e) {
          notify(e instanceof Error ? e.message : "تعذّر فتح السلة.");
        }
      }
    : undefined;
  function open(item: Subject, existing?: Draft) {
    const t = existing && item.templates.find((x) => x.id === existing.template);
    if (existing && existing.offer !== item.offer) {
      notify("انتهى العرض أو تغيّر. ابدئي تصميماً جديداً من المعرض.");
      return;
    }
    if (existing && (!t || t.revision !== existing.revision)) {
      notify("توقّف إصدار المسودة. اختاري المنتج لتبدئي بأحدث قالب.");
      return;
    }
    setDraft(existing ?? createDraft(item, profits));
    setReview(false);
    notify("");
  }
  const subject = list.find((x) => x.key === draft?.subject);
  function back() {
    notify("");
    if (review) setReview(false);
    else if (draft) setDraft(null);
    else close();
  }
  useWebBack(true, back);
  const categories = useMemo(() => [...new Set(list.map((s) => s.category).filter(Boolean))], [list]);
  const rows = list.filter(
    (s) =>
      (tab !== 2 || lib.favorites.includes(s.key)) &&
      (!filter || s.kind === groups[filter]) &&
      (!category || s.category === category) &&
      [s.category, s.title, ...s.parts.map((x) => x.p.name)].join(" ").toLowerCase().includes(search.trim().toLowerCase()),
  );
  const hero = rows.find((s) => s.kind === "عروض" || s.kind === "هدايا") ?? rows[0];
  const box = { borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, borderRadius: 18, padding: 12, gap: 10 };
  return (
    <Modal visible aria-label="تصاميمي" animationType={reduced ? "none" : "slide"} onRequestClose={back} statusBarTranslucent>
      <SafeAreaView style={{ flex: 1, backgroundColor: c.ivory }}>
        <KeyboardRoom
          reveal
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1, width: "100%", maxWidth: 760, alignSelf: "center" }}
        >
          <View
            style={[
              rtlRow,
              {
                backgroundColor: c.surface,
                borderBottomWidth: 1,
                borderColor: c.line,
                paddingHorizontal: 12,
                paddingVertical: 6,
                gap: 6,
              },
            ]}
          >
            <IconButton icon={draft ? ArrowRight : X} label={draft ? "رجوع" : "إغلاق تصاميمي"} onPress={back} />
            <Txt kind="heading" style={{ flex: 1 }} accessibilityRole="header">
              {review ? "جاهز للمشاركة" : draft ? "تخصيص التصميم" : "تصاميمي"}
            </Txt>
            {draft ? (
              <Button
                small
                title="حفظ مسودة"
                testID="studio-save"
                variant="secondary"
                disabled={!loaded}
                onPress={() => persist(saveDraft(lib, draft), "حُفظت المسودة على هذا الجهاز من دون توقيعك.")}
              />
            ) : (
              <Txt tone="gold" style={{ fontFamily: "Wordmark" }}>
                Plus
              </Txt>
            )}
          </View>
          {!!message && (
            <Pressable
              onPress={() => notify("")}
              style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1, backgroundColor: c.brandSoft, padding: 10 })}
            >
              <Txt accessibilityLiveRegion="polite" kind="small">
                {message}
              </Txt>
            </Pressable>
          )}
          {draft && subject ? (
            <Editor
              key={draft.id}
              order={begin}
              remember={(ad) => {
                const previous = lib.prices ?? [];
                if (previous.some((row) => JSON.stringify(row) === JSON.stringify(ad))) return;
                persist({ ...lib, prices: [ad, ...previous].slice(0, 30) }, "حُفظ السعر في مكتبتي للطلب من الإعلان.");
              }}
              subject={subject}
              catalog={catalog}
              name={name}
              review={review}
              reviewNow={setReview}
              draft={draft}
              retain={() => {
                if (loaded) persist(saveDraft(lib, draft), "حُفظت المسودة من دون توقيعك.");
              }}
              patch={(fields) => {
                notify("");
                setDraft({ ...draft, ...fields });
              }}
            />
          ) : draft ? (
            <Txt>المنتج لم يعد متاحاً. عودي إلى القائمة لاختيار منتج آخر.</Txt>
          ) : (
            <ImageWindow>{imageScroll => <ScrollView onScroll={imageScroll} scrollEventThrottle={64} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 14, paddingBottom: 48 }}>
              <View style={[rtlRow, { gap: 6 }]}>
                {tabs.map((x, i) => (
                  <Chip
                    key={x}
                    active={tab === i}
                    grow
                    title={x}
                    onPress={() => {
                      setOpenedAt(Date.now());
                      go(i);
                      choose(0);
                      query("");
                      notify("");
                    }}
                  />
                ))}
              </View>
              {tab === 1 ? (
                <>
                  {!!lib.prices?.length && <Txt kind="heading">أسعار إعلاناتي</Txt>}
                  {lib.prices?.map((row, i) => {
                    const expired = !!row.expires && Date.parse(row.expires) <= openedAt;
                    return (
                      <View style={box} key={i}>
                        <Txt>
                          {row.title} · {formatMoney(row.total)}
                        </Txt>
                        <Txt kind="small" tone="soft">
                          {expired ? "انتهت صلاحية العرض" : "يشمل أجرة توصيل " + formatMoney(row.delivery)}
                        </Txt>
                        {begin && !expired && <Button title="إنشاء طلب بسعر الإعلان" variant="secondary" onPress={() => begin(row)} />}
                        <Button
                          title="إزالة من مكتبتي"
                          small
                          variant="ghost"
                          onPress={() => persist({ ...lib, prices: lib.prices?.filter((x) => x !== row) }, "أُزيل السعر من مكتبتك.")}
                        />
                      </View>
                    );
                  })}
                  {!!lib.prices?.length && <Txt kind="heading">مسوداتي</Txt>}
                  {!lib.drafts.length && <Txt tone="soft">احفظي مسودتك من المحرّر لتجديها هنا.</Txt>}
                  {lib.drafts.map((d) => {
                    const s = list.find((x) => x.key === d.subject);
                    return (
                      <View style={box} key={d.id}>
                        <View style={[rtlRow, { gap: 12 }]}>
                          {s && <ImageSlot uri={s.pictures[0]} style={{ width: 60, height: 72 }}><Image source={s.pictures[0]} style={{ width: 60, height: 72 }} contentFit="contain" /></ImageSlot>}
                          <View style={{ flex: 1 }}>
                            <Txt>{s?.title ?? "منتج لم يعد متاحاً"}</Txt>
                            <Txt kind="small" tone="soft">
                              {s?.templates.find((t) => t.id === d.template)?.spec.title ?? "قالب متوقّف"} · الإصدار {d.revision}
                            </Txt>
                          </View>
                          <IconButton
                            label="نسخ المسودة"
                            icon={Copy}
                            onPress={() => persist(saveDraft(lib, { ...d, id: Date.now().toString(36) }), "حُفظت نسخة جديدة")}
                          />
                          <IconButton label="حذف المسودة" icon={Trash2} onPress={() => askRemove(d.id)} />
                        </View>
                        {remove === d.id ? (
                          <View style={rtlRow}>
                            <Button
                              variant="danger"
                              title="تأكيد الحذف"
                              onPress={() => {
                                persist({ ...lib, drafts: lib.drafts.filter((x) => x.id !== d.id) }, "حُذفت المسودة");
                                askRemove("");
                              }}
                            />
                            <Button title="إلغاء" variant="ghost" onPress={() => askRemove("")} />
                          </View>
                        ) : (
                          <Button title="متابعة التصميم" variant="secondary" disabled={!s} onPress={() => s && open(s, d)} />
                        )}
                      </View>
                    );
                  })}
                </>
              ) : (
                <>
                  {tab === 0 && hero && (
                    <Landing
                      from="below" ms={320}
                      style={{ overflow: "hidden", borderRadius: 24, backgroundColor: c.brandDeep, minHeight: 182 }}
                    >
                      <Image source={banner} style={StyleSheet.absoluteFill} contentFit="fill" />
                      <Image
                        loading="eager"
                        source={hero.templates[0].spec.photo || hero.pictures[0]}
                        style={{ position: "absolute", left: "6%", top: "13%", width: "32%", height: "59%" }}
                        contentFit="contain"
                      />
                      <View style={{ marginLeft: "41%", padding: 16, gap: 7, alignItems: "flex-end" }}>
                        <Txt kind="small" tone="onHero">
                          {hero.kind === "عروض" ? "عرض اليوم" : "ماذا أنشر اليوم؟"}
                        </Txt>
                        <Txt kind="heading" tone="onHero" numberOfLines={2}>
                          {hero.title}
                        </Txt>
                        <Button
                          small
                          icon={Sparkles}
                          testID="studio-create"
                          title={hero.kind === "عروض" ? "صمّمي العرض" : "ابدئي التصميم"}
                          onPress={() => open(hero)}
                        />
                      </View>
                    </Landing>
                  )}
                  <Field
                    label="بحث"
                    hideLabel
                    icon={Search}
                    placeholder="ابحثي عن منتج أو باقة"
                    value={search}
                    onChangeText={(text) => {
                      extend(24);
                      query(text);
                    }}
                  />
                  <View style={[rtlRow, { gap: 6, flexWrap: "wrap" }]}>
                    {groups.map((g, i) => (
                      <Chip
                        title={g}
                        active={i === filter}
                        onPress={() => {
                          extend(24);
                          choose(i);
                        }}
                        key={g}
                      />
                    ))}
                  </View>
                  {categories.length > 1 && (
                    <>
                      <Button
                        variant="secondary"
                        title={categoriesOpen ? "إغلاق التصنيفات" : category || "كل التصنيفات"}
                        onPress={() => showCategories(!categoriesOpen)}
                      />
                      {categoriesOpen && (
                        <View style={[rtlRow, { flexWrap: "wrap", gap: 8 }]}>
                          {["", ...categories].map((label) => (
                            <Chip
                              key={label}
                              title={label || "كل التصنيفات"}
                              active={category === label}
                              onPress={() => {
                                chooseCategory(label);
                                showCategories(false);
                                extend(24);
                              }}
                            />
                          ))}
                        </View>
                      )}
                    </>
                  )}
                  {!rows.length && (
                    <Txt tone="soft">
                      {tab === 2 ? "اضغطي القلب بجانب منتجك للعودة إليه بسرعة." : "لا توجد منتجات مطابقة للقوالب المعتمدة."}
                    </Txt>
                  )}
                  <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: 10 }}>
                    {rows.slice(0, limit).map((s, i) => {
                      const favorite = lib.favorites.includes(s.key);
                      return (
                        <Landing
                          from="below" ms={230} delay={i * 32} play={i <= 5}
                          style={[box, { width: "48%", padding: 8 }]}
                          key={s.key}
                        >
                          <Pressable
                            onPress={() => open(s)}
                            accessibilityRole="button"
                            accessibilityLabel={"صمّمي " + s.title}
                            style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1, gap: 9, flex: 1 })}
                          >
                            <View style={{ borderRadius: 14, backgroundColor: c.surfaceAlt, padding: 10 }}>
                              <ImageSlot uri={s.templates[0].spec.photo || s.pictures[0]} style={{ height: 122 }}><Image source={s.templates[0].spec.photo || s.pictures[0]} contentFit="contain" style={{ height: 122 }} /></ImageSlot>
                            </View>
                            <Txt numberOfLines={2} style={{ fontFamily: "ArabicBold" }}>
                              {s.title}
                            </Txt>
                          </Pressable>
                          <View style={[rtlRow, { justifyContent: "space-between" }]}>
                            <Txt tone="gold" kind="small" numberOfLines={1} style={{ flex: 1 }}>
                              {s.badge || s.kind}
                            </Txt>
                            <IconButton
                              icon={Heart}
                              disabled={!loaded}
                              selected={favorite}
                              filled={favorite}
                              label={favorite ? "إزالة من المفضلة" : "حفظ في المفضلة"}
                              onPress={() =>
                                persist(
                                  {
                                    ...lib,
                                    favorites: favorite ? lib.favorites.filter((x) => x !== s.key) : [s.key, ...lib.favorites],
                                  },
                                  "",
                                )
                              }
                            />
                          </View>
                        </Landing>
                      );
                    })}
                  </View>
                  {rows.length > limit && <Button title="عرض المزيد" variant="secondary" onPress={() => extend(limit + 24)} />}
                </>
              )}
            </ScrollView>}</ImageWindow>
          )}
        </KeyboardRoom>
      </SafeAreaView>
      <ToastLayer />
    </Modal>
  );
}
