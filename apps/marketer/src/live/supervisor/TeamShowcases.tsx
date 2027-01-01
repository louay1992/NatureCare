// «معارض الفريق» (docs/customer-app-plan.ar.md §5.3): each member's showcase in one card, the members who need a word
// from the supervisor first, and her showcase opened as her customers see it. Read-only: a member changes her showcase
// from her own app; the numbers are the ones she reads herself (supervisor_team_showcases, 20261216050000).
import { ImageWindow, ViewportImage as Image } from "@naturecare/ui/src/ImageWindow";
import React from "react";
import { ScrollView, View } from "react-native";
import { ChevronLeft, Store, UsersRound } from "lucide-react-native";
import { Landing, RefreshControl, StatePanel } from "@naturecare/ui";
import { usePalette } from "../../design/Theme";
import { Card, Txt } from "../../design/kit";
import { font, radius, space } from "../../design/tokens";
import { StateBadge } from "../parts";
import { rtlRow } from "../storefront/controls";
import { useShowcasePhoto } from "../showcase/ShowcasePhotos";
import { WebRefreshButton } from "../storefront/WebRefresh";
import { supervisor } from "./data";
import { ListCard, Loading, Problem, ScreenHeader, StaleProblem } from "./parts";
import { showcaseCards, showcaseSummary, type TeamShowcaseCard } from "./teamShowcasesModel";
import { useLoad } from "./useLoad";

// The first cards arrive one after another (an occasional screen); the rest of a long team appears at once.
const arrive = (at: number) => ({ from: "below", ms: 220, delay: at < 6 ? 30 + at * 45 : 0 } as const);

export function TeamShowcases({ team, name, onBack, openMember }: {
  team: string; name: string; onBack: () => void; openMember: (id: string, name: string) => void;
}) {
  const palette = usePalette();
  const read = useLoad(() => supervisor.teamShowcases(team), "showcases:" + team);
  const cards = read.data ? showcaseCards(read.data.members) : [];
  const summary = showcaseSummary(cards);
  return (
    <View style={{ flex: 1 }} testID="team-showcases-screen">
      <ScreenHeader title="معارض الفريق" subtitle={name} onBack={onBack} testID="team-showcases-title"
        trailing={<WebRefreshButton refreshing={read.loading && !!read.data} failed={!!read.error} onRefresh={read.reload} />} />
      {read.error && !read.data ? <Problem message={read.error} retry={read.reload} />
        : !read.data ? <Loading label="جارٍ قراءة معارض الفريق" count={3} />
        : <ImageWindow>{imageScroll => <ScrollView onScroll={imageScroll} scrollEventThrottle={64} refreshControl={<RefreshControl refreshing={read.loading} onRefresh={read.reload} />}
            contentContainerStyle={{ padding: space.lg, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxl * 2 }}>
          {!!read.error && <StaleProblem message={read.error} retry={read.reload} />}
          {!cards.length ? <StatePanel title="لا مسوّقات في الفريق بعد" body="حين تنضم مسوّقة ويُقبل طلبها يظهر معرضها هنا."
              icon={<UsersRound size={26} color={palette.brand} aria-hidden />} />
            : <>
              <Summary live={summary.live} waiting={summary.waiting} none={summary.none} />
              <Txt kind="caption" tone="soft">تعرضين كل معرض كما يراه زبائن صاحبته. التعديل والنشر من تطبيقها فقط.</Txt>
              {cards.map((card, at) => (
                <Landing key={card.row.id} {...arrive(at)}>
                  <ShowcaseRow card={card} open={() => openMember(card.row.id, card.row.name)} />
                </Landing>
              ))}
            </>}
        </ScrollView>}</ImageWindow>}
    </View>
  );
}

function Summary({ live, waiting, none }: { live: number; waiting: number; none: number }) {
  const palette = usePalette();
  const cells: { label: string; value: number; tone: string; testID: string }[] = [
    { label: "معارض منشورة", value: live, tone: palette.brand, testID: "showcases-live" },
    { label: "تنتظر ربحاً أو نشراً", value: waiting, tone: waiting ? palette.goldInk : palette.inkSoft, testID: "showcases-waiting" },
    { label: "لم تبدأ بعد", value: none, tone: palette.inkSoft, testID: "showcases-none" },
  ];
  return (
    <Card style={[rtlRow, { padding: space.md, gap: space.sm }]}>
      {cells.map((c) => (
        <View key={c.label} style={{ flex: 1, alignItems: "center", gap: 2 }} accessible accessibilityLabel={`${c.label}: ${c.value}`} testID={c.testID}>
          <Txt kind="heading" numeric style={{ color: c.tone }}>{c.value}</Txt>
          <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>{c.label}</Txt>
        </View>
      ))}
    </Card>
  );
}

function ShowcaseRow({ card, open }: { card: TeamShowcaseCard; open: () => void }) {
  const palette = usePalette();
  const { row } = card;
  const photo = useShowcasePhoto(card.opens ? row.store?.photo : null);
  const figures = card.opens ? [
    { label: "يراها الزبائن", value: card.live },
    { label: "بحاجة لتسعير", value: card.unpublished, warn: card.unpublished > 0 },
    { label: "زبائن مرتبطون", value: row.customers },
  ] : [];
  const label = [row.name, card.badge.label, card.note, ...figures.map((f) => `${f.label} ${f.value}`)].join("، ")
    + (card.opens ? "، يفتح معرضها" : "");
  return (
    <ListCard testID={"showcase-member-" + row.id} label={label} onPress={card.opens ? open : undefined}>
      <View style={[rtlRow, { gap: space.sm }]}>
        <View style={{ width: 44, height: 44, borderRadius: radius.pill, overflow: "hidden", backgroundColor: palette.brandSoft,
          alignItems: "center", justifyContent: "center" }} aria-hidden>
          {photo ? <Image source={{ uri: photo }} style={{ width: 44, height: 44 }} />
            : row.store ? <Store size={20} color={palette.brand} aria-hidden />
            : <Txt style={{ fontFamily: font.bold, color: palette.brand }}>{row.name.trim().charAt(0)}</Txt>}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt style={{ fontFamily: font.bold }} numberOfLines={2}>{row.name}</Txt>
          {!!row.store?.display_name && row.store.display_name !== row.name &&
            <Txt kind="caption" tone="soft" numberOfLines={1}>{row.store.display_name}</Txt>}
          {/* Under her name, not beside it: on a 320 px screen a badge beside it cut even a short name. */}
          <View style={{ marginTop: 2 }}><StateBadge label={card.badge.label} meaning={card.badge.meaning} align="end" /></View>
        </View>
        {card.opens && <ChevronLeft size={18} color={palette.inkFaint} aria-hidden />}
      </View>
      {figures.length > 0 && (
        <View style={[rtlRow, { gap: space.sm }]}>
          {figures.map((f) => (
            <View key={f.label} style={{ flex: 1, minWidth: 0, gap: 2, paddingVertical: space.xs, paddingHorizontal: space.sm,
              borderRadius: radius.md, backgroundColor: f.warn ? palette.goldSoft : palette.surfaceAlt }}>
              <Txt kind="body" numeric style={{ fontFamily: font.bold, color: f.warn ? palette.goldInk : palette.ink }}>{f.value}</Txt>
              <Txt kind="caption" tone="soft" numberOfLines={2}>{f.label}</Txt>
            </View>
          ))}
        </View>
      )}
      <Txt kind="small" tone={card.unpublished > 0 || card.standing === "draft" ? "gold" : "soft"}>{card.note}</Txt>
    </ListCard>
  );
}
