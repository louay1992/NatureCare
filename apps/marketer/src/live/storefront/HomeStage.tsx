// The home's hero stage (owner's brief, 8 December 2026): one card of one fixed size in which the welcome, her chosen
// panels and NatureCare's campaigns take turns (HeroStage in the kit draws the frame and the motion; StagePanels draws
// the panels). It replaces the welcome carousel and keeps everything it did: the campaigns' feed and their expiry, her
// place while the home loads (carouselPosition), the campaign's statistics, the web link with its failure message,
// the campaign's details sheet, and turning only while the home is on screen and in front, without a screen reader,
// reduced motion or paused promotions. The panels now turn by themselves too (owner's decision).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { JasmineStage } from "../home/JasmineStage";
import { useSound } from "../../sound/SoundProvider";
import { AppState, Linking, useWindowDimensions, View } from "react-native";
import { CatalogueImage as Image } from "../imageCache/CatalogueImage";
import { Megaphone } from "lucide-react-native";
import { SalesTrack } from "../home/SalesTrack";
import { HeroStage, type StageCause } from "@naturecare/ui/src/HeroStage";
import { Txt } from "../../design/kit";
import { useJasmine, usePalette, useTextScale } from "../../design/Theme";
import { useReducedMotionSetting } from "../../design/motion";
import { useKitHaptics } from "../../design/Feedback";
import { watchAssistiveService, watchScreenReader } from "../../design/screenReader";
import { client } from "../api";
import { recordCampaign } from "../programme";
import { RESUME_MIN_AWAY } from "../workspaceSync";
import { coverOf } from "../parts";
import { carouselIndex, carouselSettle, carouselStep, type CarouselPlace } from "./carouselPosition";
import { readHomeCards, type HomeCard, type HomeDestination } from "./homeCards";
import { Sheet } from "./controls";
import { buildStagePanels, ProductPanel, PromoBackdrop, PromoPanel, stageAccents, type BuiltPanel, type PromoSlide, type StageActions, type StageData } from "./StagePanels";

const blankCards: HomeCard[] = [];

export function HomeStage({ owner, data, actions, active, revised, open, pausePromotions }: {
  owner: string;
  /** Everything the panels draw from, `now` and `roomy` left to the stage. */
  data: Omit<StageData, "now" | "roomy">;
  actions: StageActions;
  active: boolean;
  revised: number;
  open: (destination: HomeDestination) => void;
  pausePromotions: boolean;
}) {
  const color = usePalette();
  const jasmine = useJasmine();
  const { width, fontScale } = useWindowDimensions();
  const textScale = useTextScale();
  const roomy = width >= 360 && fontScale * textScale <= 1.25;
  const [cards, setCards] = useState(blankCards);
  // Until the campaigns' feed has answered once, the list can still shrink and grow under her (carouselSettle).
  const [feedAnswered, setFeedAnswered] = useState(false);
  const [time, setTime] = useState(Date.now);
  const [place, setPlace] = useState<CarouselPlace>(() => jasmine ? { id: "welcome", at: 0 } : { id: "personal:tracking", at: 0, waits: true });
  const [screenReader, setScreenReader] = useState(false);
  // The web cannot tell, so there the panels keep turning (watchScreenReader); reduced motion still stops them.
  useEffect(() => watchScreenReader(setScreenReader), []);
  // Any other Android accessibility service (Switch Access, Voice Access, UIAutomator) stops the turning too: the filling
  // segment changes every frame, and they can only read a window that goes quiet (watchAssistiveService).
  const [assisted, setAssisted] = useState(false);
  useEffect(() => watchAssistiveService(setAssisted), []);
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [failedLink, setFailedLink] = useState("");
  const [details, setDetails] = useState<PromoSlide & { image?: string }>();
  const reduced = useReducedMotionSetting();
  const haptic = useKitHaptics();

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => setForeground(state === "active"));
    return () => subscription.remove();
  }, []);
  // The last answer and the refresh it answered: a return to the app or to «الرئيسية» within 60 s of it, with no newer
  // refresh, keeps the cards on screen instead of asking again (performance plan, PR 2).
  const lastFeed = useRef<{ revised: number; at: number } | null>(null);
  useEffect(() => {
    if (!active || !foreground) return;
    const last = lastFeed.current;
    if (last && last.revised === revised && Date.now() >= last.at && Date.now() - last.at < RESUME_MIN_AWAY) return;
    const controller = new AbortController();
    const feed = async () => {
      const response = await client.rpc("marketer_scheduled_cards").abortSignal(controller.signal);
      if (response.error?.code === "PGRST202" || response.status === 404) return client.rpc("marketer_home_card_feed").abortSignal(controller.signal);
      return response;
    };
    void feed().then(({ data: rows, error }) => {
      if (controller.signal.aborted) return;
      setFeedAnswered(true);
      if (!error) { lastFeed.current = { revised, at: Date.now() }; setTime(Date.now()); setCards(readHomeCards(rows)); }
    }).then(undefined, () => { if (!controller.signal.aborted) setFeedAnswered(true); });
    return () => controller.abort();
  }, [active, foreground, revised]);
  // A campaign leaves on its expiry, even with the app left open; the panels' own figures refresh with `revised`.
  useEffect(() => {
    const expiry = cards.map((card) => card.expiresAt).filter((date): date is number => date != null && date > time);
    if (!expiry.length) return;
    const timeout = setTimeout(() => setTime(Date.now()), Math.min(2147483647, Math.max(20, Math.min(...expiry) - Date.now() + 10)));
    return () => clearTimeout(timeout);
  }, [cards, time]);

  // Refresh the day/clock at most once per minute and only while reading the home. No network or extra sync.
  useEffect(() => {
    if (!jasmine || !active || !foreground) return;
    const tick = () => setTime(Date.now());
    tick();
    const interval = setInterval(tick, 60_000);
    return () => clearInterval(interval);
  }, [active, foreground, jasmine]);
  const accents = useMemo(() => stageAccents(color), [color]);
  const runPromo = useCallback((slide: PromoSlide, card: HomeCard) => {
    void recordCampaign(owner, slide.campaignId, card.destination ? "click" : "open").catch(() => {});
    const destination = card.destination;
    if (destination?.type === "web") void Linking.openURL(destination.value).catch(() => setFailedLink(slide.id));
    else if (destination) open(destination);
    else setDetails({ ...slide, image: card.image });
  }, [open, owner]);

  const panels = useMemo<BuiltPanel[]>(() => {
    // A refresh of the home (`revised`) moves the panels' clock too.
    const built = buildStagePanels({ ...data, now: Math.max(time, revised), roomy }, actions, accents);
    const promos = cards.filter(({ destination, expiresAt }) => {
      if (expiresAt != null && expiresAt <= time) return false;
      if (destination?.type === "product") return data.catalog.products.some((product) => product.id === destination.value);
      if (destination?.type === "category") return data.catalog.categories.some((category) => category.id === destination.value);
      return true;
    }).map<BuiltPanel>((card) => {
      const slide: PromoSlide = {
        id: "campaign:" + card.id, campaignId: card.id, title: card.title, description: card.description, image: card.image,
        action: card.destination?.type === "web" ? "زيارة الموقع" : card.destination?.type === "product" ? "عرض المنتج" : "افتحي الإعلان",
        web: card.destination?.type === "web", failed: failedLink === "campaign:" + card.id,
      };
      return {
        id: slide.id, key: slide.id, label: card.title, urgent: false, accent: accents.gold,
        mark: card.image ? undefined : (size, ink) => <Megaphone size={size} color={ink} strokeWidth={0.9} />,
        backdrop: card.image ? <PromoBackdrop image={card.image} from={color.heroFrom} /> : undefined,
        render: () => <PromoPanel slide={slide} run={() => runPromo(slide, card)} accent={accents.gold} />,
      };
    });
    // No campaign running: three products from the catalogue take the campaigns' place, as on the carousel before.
    const products = promos.length ? [] : data.catalog.products.filter(coverOf).slice(0, 3).map<BuiltPanel>((product) => ({
      id: "product:" + product.id, key: "product:" + product.id, label: product.name, urgent: false, accent: accents.sky,
      mark: (size, ink) => <Megaphone size={size} color={ink} strokeWidth={0.9} />,
      render: () => <ProductPanel product={product} roomy={roomy} hidden={data.hidden} open={() => actions.openProduct(product)} accent={accents.sky} />,
    }));
    return [...built, ...promos, ...products];
  }, [accents, actions, cards, color.heroFrom, data, failedLink, revised, roomy, runPromo, time]);

  const ids = useMemo(() => panels.map((panel) => panel.id), [panels]);
  const index = carouselIndex(ids, place);
  // Her panel left the list: the panel shown takes its place now, while rendering (React's adjust-on-change pattern).
  const settled = carouselSettle(ids, place, !feedAnswered);
  if (settled !== place) setPlace(settled);
  const sound = useSound();
  const step = useCallback((by: number, cause: StageCause) => {
    const next = carouselStep(ids, { id: ids[index], at: index }, by);
    // Her own turn (a drag or the arrows) ticks; the automatic rotation stays silent (owner, 9 December 2026).
    if (cause !== "auto" && next.id !== ids[index]) sound("swipe_card", { index: next.at });
    setPlace(next);
  }, [ids, index, sound]);

  const autoplay = active && foreground && !reduced && !screenReader && !assisted && !pausePromotions;
  return (
    <View testID="home-stage">
      {jasmine ? <JasmineStage data={{ ...data, now: Math.max(time, revised), roomy }} actions={actions} panels={panels}
        index={index} onStep={step} autoplay={autoplay && !details} onHaptic={haptic} testID="home-stage-frame" />
        : <HeroStage track={SalesTrack} panels={panels} index={index} onStep={step} autoplay={autoplay} onHaptic={haptic} testID="home-stage-frame" />}
      {details && <Sheet title={details.title} onClose={() => setDetails(undefined)}>
        {details.image && <Image source={details.image} contentFit="contain" style={{ height: 180 }} accessibilityLabel={details.title} />}
        {!!details.description && <Txt>{details.description}</Txt>}
      </Sheet>}
    </View>
  );
}
