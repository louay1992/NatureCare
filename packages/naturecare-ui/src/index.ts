export * from "./leaf";
export { NatureCareUIProvider, useUITheme, useReduceMotion, useSystemReduceMotion, meaningColors, defaultTheme } from "./theme";
export type { UITheme, Meaning } from "./theme";
export { duration, ease } from "./motion";
export { useArrival } from "./useArrival";
// Physics of a finger letting go (rubber band, projection, grab without a jump, the release spring) and the kit's shadows.
export { DECELERATION, RELEASE_DURATION, grabOrigin, isFlick, project, releaseSpring, rubberClamp, rubberband } from "./physics";
export { kitShadow } from "./shadow";
export type { KitShadow } from "./shadow";
export { AnimatedLogo } from "./AnimatedLogo";
export type { AnimatedLogoProps } from "./AnimatedLogo";
export { StateGlyph } from "./StateGlyph";
export { GlowNote } from "./GlowNote";
export type { GlowTone } from "./GlowNote";
export { ToastProvider, ToastLayer, useToast } from "./Toast";
export { TOAST_GAP, toastTop } from "./toast";
export type { ToastInput } from "./Toast";
export { Tooltip } from "./Tooltip";
export { WebForm, WebFormSubmit, useWebFormSubmit } from "./WebForm";
export { Stepper } from "./Stepper";
export { SkeletonActive, SkeletonBlock, SkeletonCard, SkeletonList, SkeletonRegion } from "./Skeleton";
export { RefreshStrip } from "./RefreshStrip";
export { MeaningBadge } from "./Badge";
export { ScreenTransition } from "./ScreenTransition";
export { Landing } from "./Landing";
export { LANDING_GRACE, landFade, landRun } from "./readableFade";
export { EXIT_SHIFT, ScreenSwap } from "./ScreenSwap";
export { provideLayerBack, useLayerBack } from "./layerBack";
export type { LayerBackHook } from "./layerBack";
export type { TransitionKind } from "./ScreenTransition";
export { OfferTag } from "./OfferTag";
export { offerTagColors } from "./OfferTag";
export type { OfferTagSize, OfferTagTone } from "./OfferTag";
export { Arrival, arrivalTiming } from "./Arrival";
export { Celebration, celebrationTiming } from "./Celebration";
export { IncentiveMedal, TierLadder, medalColors, medalTiming } from "./IncentiveMedal";
export type { MedalTier } from "./IncentiveMedal";
export type { CelebrationProps, CelebrationAction, CelebrationArtState } from "./Celebration";
export { StatePanel } from "./StatePanel";
export { PlatformNote } from "./PlatformNote";
export type { PlatformNoteTone } from "./PlatformNote";
export type { StatePanelTone } from "./StatePanel";
export { PrefSections, PrefSectionBody, PrefGroup, PrefRow, PrefAction, PrefChoice, PrefDraftFooter } from "./Preferences";
export type { PrefSectionItem, PrefOption } from "./Preferences";
export { Segmented } from "./Segmented";
export type { SegmentOption } from "./Segmented";
export { SWITCH_ON_LEFT, Toggle, toggleSize, toggleStretch } from "./Toggle";
export { SyncChip, SplitBar, QuickActions, DayHeader, FlowBars, Waterfall } from "./Money";
export type { SplitPart, QuickActionItem, WaterfallStep } from "./Money";
export { ChoiceCards } from "./Choice";
export type { ChoiceOption } from "./Choice";
export { StoreButton } from "./Brand";
export { FLOWER_SHADE_DROP, FLOWER_SIDE_DROP, FlowerShade, FlowerSide, NatureCareFlower } from "./Flower";
export { PlusLetter, PlusWord, plusWordHeight, plusWordWidth } from "./PlusWord";
export { PLUS_CAP_UNITS, PLUS_INK, PLUS_LETTERS, plusLayout, type LetterPose } from "./plusWord";
export { FLOWER_BACKING, FLOWER_GREEN, FLOWER_PETALS, FLOWER_PIECE_CENTRES, FLOWER_PIECES, FLOWER_RELIEF, FLOWER_VIEWBOX, flowerDetail, flushRelief, markRelief, type MarkRelief, type Relief } from "./flower";
export { changesCount, draftChanges, draftErrorMessage, draftProblem, undoChange, fieldChanged, sameSet, sameValue } from "./draft";
export type { Change, DraftField } from "./draft";
export { useDraft } from "./useDraft";
export type { Draft } from "./useDraft";
export { ChangesBar, ChangeRow } from "./ChangesBar";
export { PendingDot } from "./PendingDot";
export { PumpCounter } from "./PumpCounter";
export type { PumpCounterProps } from "./PumpCounter";
export { PumpMeter } from "./PumpMeter";
export type { PumpMeterProps } from "./PumpMeter";
export { SlideToConfirm } from "./SlideToConfirm";
export type { SlideToConfirmProps } from "./SlideToConfirm";
export type { HapticKind, HapticHandler } from "./haptics";
export { createSoundGate, intensitySounds, pickRendered, soundAllowed, soundGap, soundIds, soundLevels, soundStyles, soundTiers } from "./sound";
export type { SoundHandler, SoundId, SoundLevel, SoundOptions, SoundStyle, SoundTier } from "./sound";
export { withAlpha } from "./color";
export { pumpMeterModel, meterCrossing } from "./meter";
export type { MeterMark, PumpMeterModel } from "./meter";
export { pumpFigure } from "./drum";
export type { RollPace } from "./drum";
export { slideRules } from "./slide";
export { projectRelease, sheetRelease, sheetRules, sheetSnap } from "./sheet";
export { PlacePicker, placeTiming } from "./PlacePicker";
export { FocusGlow } from "./FocusGlow";
export { OtpField } from "./OtpField";
export type { OtpFieldHandle, OtpFieldProps, OtpPhase } from "./OtpField";
export { OTP_COLS, OTP_LENGTH, OTP_ROWS, cleanCode, maskPhone, nextCode, otpMessage, otpTimeline, resendLabel, scramble, sentVia, solveTime } from "./otp";
export type { OtpMove, OtpScramble } from "./otp";
export type { FocusGlowProps } from "./FocusGlow";
export { GLOW_REACH, glowInk, glowTiming, glowStrokes, glowOffset, roundedPerimeter } from "./glow.ts";
export { ChoiceField, choiceTiming } from "./ChoiceField";
export type { ChoiceFieldProps, ChoiceLabels } from "./ChoiceField";
export { choiceName, choiceOrder, filterChoices } from "./choice.ts";
export type { ChoiceItem } from "./choice.ts";
export type { PlacePickerProps, PlaceLabels, PlacePickerHandle } from "./PlacePicker";
export { searchPlaces, sortPlaces, groupByLetter, placeSuggestions, areaCountLabel, provinceCountLabel, resultsLabel, foldArabic, comparePlaceNames } from "./place";
export type { PlaceArea, PlaceProvince, PlaceSuggestion, PlaceSearch, AreaMatch } from "./place";
export { isLight } from "./color";
export { PORTAL_FRAME, PLUS_SEATS, nextSeat, PORTAL_MOTION, DEFAULT_SPOT, REST as PORTAL_REST, SCENES, SCENE_FAMILIES, buildScene, familyOf, pickScene, sceneGap, scenesFor, boundsOf, extentsOf,
  pointOf, spotOf, readSpot, clampPoint, markRect, nearestFree, restingPoint, portalFrame, spotOnSide, sceneRoom, portalInset, portalStep, followStep, wordAnchor, tiltOf, FOLLOW, SCENE_REACH, settleMs, portalVisibility } from "./portal";
export type { SceneFamily, SceneId, Personality, SceneEase, Segment, TrackName, Scene, SceneRoom, Point, Size, Rect, PortalFrame, Bounds, PortalSpot,
  PortalArea, PortalPhase, PortalEvent, PortalEffect, PortalSurface, PortalVisibility, Follower } from "./portal";
export { TOSS, TOSS_EASE, TOSS_SOUNDS, SOUND_STRIDE, FLOWER_STRIDE, WORD_STRIDE, CUE_STRIDE, NO_TOSS_ROWS, cueStart, groundOf, isThrow, planToss, releaseVelocity, sampleRows, tossRows } from "./toss";
export type { PointerSample, TossPlan, TossPoint, TossRows, TossSound, TossStart, TossWorld } from "./toss";
// Investment section (3 December 2026): transfers between her own accounts, the states of a funded quantity, a
// request's events, a code to copy, a balance before and after, a count she chooses, and a subscription bar.
export { TransferRoute } from "./TransferRoute";
export type { TransferRouteProps, TransferAccount } from "./TransferRoute";
export { StageTrack } from "./StageTrack";
export type { StageTrackProps, StagePart, StageTone } from "./StageTrack";
export { EventTimeline } from "./EventTimeline";
export type { TimelineItem } from "./EventTimeline";
export { CopyCode, readableCode } from "./CopyCode";
export { BalanceShift } from "./BalanceShift";
export type { BalanceShiftTone } from "./BalanceShift";
export { CountStepper } from "./CountStepper";
export type { CountStepperProps } from "./CountStepper";
// Cash counted by its notes: the captain's count when he closes his round (owner, 29 December 2026).
export { NoteCounter, noteCounterTiming } from "./NoteCounter";
export type { NoteCounterProps } from "./NoteCounter";
export { ShareBar } from "./ShareBar";
export { WalletEntry } from "./WalletEntry";
export type { WalletEntryProps } from "./WalletEntry";
export { GoalBar, HatchSwatch, goalBarTiming } from "./GoalBar";
export type { GoalBarProps } from "./GoalBar";
export { PeopleRow } from "./PeopleRow";
export type { Person } from "./PeopleRow";
export { Timeline } from "./Timeline";
export type { TimelineStep } from "./Timeline";
export { PartsBar } from "./PartsBar";
export type { AmountPart } from "./PartsBar";
// Ads funding (5 December 2026): a daily budget chosen on a track, paired with the app's own amount field.
export { RangeSlider } from "./RangeSlider";
export type { RangeSliderProps } from "./RangeSlider";
// Facebook and Instagram connection (5 December 2026): the platforms in NatureCare's ink, the trip to the Facebook app
// for consent, and one Page with its linked Instagram account saved by one confirmation.
export { ChannelMark, ChannelPairCard, ConsentBridge } from "./ChannelLink";
export type { Channel, ChannelState, ChannelIdentity, ConsentPhase } from "./ChannelLink";
// The catalogue's entry (5 December 2026): one row of category circles and the banner over the products.
export { CategoryCircles, circleTiming } from "./CategoryCircles";
export type { CircleItem } from "./CategoryCircles";
export { PromoBanner } from "./PromoBanner";
// Repeated orders (server 20261206100000): the card chip and the order's notice, and the words both apps use.
export { DuplicateMark } from "./DuplicateMark";
export { duplicateNumbers, duplicateShort, duplicateSentence, duplicateSpoken, isTrustedCustomer, TRUSTED_CUSTOMER, TRUSTED_CUSTOMER_HINT } from "./duplicate";
export { TrustedMark } from "./TrustedMark";
// Where an order came from (server 20261216140000): «من تطبيق الزبون» on the captain's card and in the order.
export { CustomerChannelMark } from "./CustomerChannelMark";
export { CUSTOMER_CHANNEL, CUSTOMER_CHANNEL_HINT, isCustomerChannel } from "./channel";
export { GradientFill } from "./GradientFill";
export { FilterChips } from "./FilterChips";
export type { FilterChipItem } from "./FilterChips";
export { CountBadge } from "./CountBadge";
export { ActionTabBar } from "./ActionTabBar";
export type { ActionTab, ActionTabBarProps } from "./ActionTabBar";
export { MetricTile } from "./MetricTile";
export type { MetricTileProps } from "./MetricTile";
export { KeyboardRoom } from "./KeyboardRoom";
export type { KeyboardRoomProps } from "./KeyboardRoom";
export { useWebKeyboard, useWebKeyboardInset, useHoldKeyboardRoom, webKeyboard, installWebKeyboard, revealFocusedField, coarsePointer, focusNow } from "./webKeyboard";
export type { WebKeyboardState } from "./webKeyboard";
export { dragSurface, swipeSurface, containScroll, snapRail, snapItem, inputFontSize, endTouchHere } from "./webTouch";
export { RefreshControl } from "./RefreshControl";
export { PULL_MIN_SPIN } from "./pull";
// The «add to the home screen» invitation of the marketer web (7 December 2026).
export { InstallHero, InstallBanner, InstallChips, InstallBenefits, InstallSteps, PointerArrow, ShareGlyph, AddToHomeGlyph, MoreGlyph, MenuGlyph, WordGlyph, installGuideTiming } from "./InstallGuide";
export type { InstallStep } from "./InstallGuide";
// Time-limited discounts (offers phase 2, server 20261207020000): the price with its regular price struck, the discount
// tag, how long the offer lasts, the pieces left, an order line's offer, the product page's block, the customer's saving,
// and the pure rules both apps read the server's offers with.
export { OfferPrice, offerPriceSpoken } from "./OfferPrice";
export type { OfferPriceSize } from "./OfferPrice";
export { DiscountTag, OfferCountdown, OfferStock, OfferLineTag, OfferPanel, OfferSavings, useOfferCountdown } from "./Offer";
export { discountLabel, discountSpoken, readOffer, readLineOffer, offerCountdown, countdownTick, remainingHint, perOrderLabel, offerQtyLimit, offerSavings,
  clampSavedProfit, endedOffers, endedMessage, readableInk } from "./offer";
export type { DiscountType, OfferDiscount, PublicOffer, LineOffer, Countdown, EndedOffer } from "./offer";
// What the customer saves on the offers, one rule for the cart and the review (owner, 8 December 2026).
export { customerSavings, usualPrices, type SavingsLine } from "./savings";
// Free-piece offers (offers phase 5, server 20261207050000): «1+1», «2+1» and «هدية», a line's role (paid, free,
// trigger), the free pieces as their own line with the message that they arrived, the hint below the condition, and the
// pure rules both apps count and word them with.
export { FreeOfferTag, FreeLineTag, FreeBadge, FreeOfferPanel, FreeLine, FreeHint, freeLineTiming } from "./FreeOffer";
// The gift window (owner, 7 December 2026): «… مؤهل للحصول على منتج … بشكل مجاني» with «إضافة للسلة» and «تجاهل العرض».
export { GiftPrompt, GiftBoxArt, giftPromptTiming } from "./GiftPrompt";
export type { GiftPromptCopy } from "./GiftPrompt";
export { OfferBadge, OfferNudgeLine, OfferSavingsMeter, OfferTerms, offerInk, offerMotion, useOfferNudge } from "./OfferPitch";
export { deliveryPitch, discountPitch, freePitch, halfPitch, offerNudge, type NudgeOffer, type OfferNudge, type OfferPitch, type OfferPitchIcon } from "./offerPitch.ts";
export { readFreeOffer, liveFreeOffer, readFreeLineOffer, isFreeLine, soldLines, freeOfferLabel, freeTerms, freeOfferSpoken, freePieces, freeCap, freeNext,
  freeHint, freeAddedMessage, freeLimitNote, freeRemainingHint, freePerOrderLabel, freeRoleTag, freeLineNote, freeLinesOf, freeEditMin, giftPromptCopy } from "./freeOffer";
export type { FreeOffer, FreeOfferKind, FreeLineOffer, FreeRole, FreeVoice, FreeRoleTag } from "./freeOffer";
// Basket-value gifts (phase 6): the bar toward the next tier, its celebration, and the tiers before any quote.
export { BasketBar, BasketBlocked, BasketTiers, basketTiming } from "./Basket";
export { BasketGiftOffer, BasketGiftList, GiftStack, basketGiftTiming } from "./BasketGift";
export type { BasketOfferCopy } from "./BasketGift";
export { readBasketTiers, readBasket, basketProgressFor, basketChoices, withBasketGift, basketChosen, basketShare, basketGift, basketGiftsText,
  basketMissingText, basketEligibleText, basketReachedText, basketHeadline, basketNudge, basketOfferCopy, basketOfferLine,
  basketCountedText, basketNote, basketDroppedText, basketBlockedText, basketBlockedTitle, basketTierText, basketGiftImage, basketSpoken, basketEditNote, basketPriceWord, type BasketBasis } from "./basket";
export type { BasketTier, BasketStep, BasketProgress, BasketVoice, BasketGift, BasketChoice } from "./basket";
// The order discount and free delivery of a basket tier on customer orders (stage C2): the tiers before any quote, the
// tier a quote took and what still reaches the next one.
export { OrderTiers, OrderOfferReached, OrderOfferNext } from "./OrderOffer";
export { readOrderTiers, readOrderOffer, readOrderOfferNext, orderOfferBenefit, orderTierText, orderOfferNextText, orderOfferRows, orderOfferSaved,
  orderOfferNote } from "./orderOffer";
export type { OrderTier, OrderOffer, OrderOfferNext as OrderOfferNextStep, OrderOfferMoney, OrderOfferKind } from "./orderOffer";
export { OptionPicker, OptionSwatches, pickerTiming } from "./OptionPicker";
export type { PickerOption } from "./OptionPicker";
export { PackPair, packPairTiming } from "./PackPair";
export type { PackPairSide, PackFlow } from "./PackPair";
// The owner's new offers (8 December 2026): the half-price piece, the bundle, free delivery for a product, the 24-hour
// offer with its countdown, a clearance's counter and governorates, and the basket gift that no other offer joins.
export { DealTag, DeliveryTag, DealLineTag, DealPanel, ClearanceNote, DailyDealCard, ComboCard, dealTiming } from "./Deals";
export { readDealOffer, halfWords, dealLabel, dealTerms, dealPieces, dealNext, dealHint, dealReached, dealLineTag, editableLines, followingLines, readDeliveryOffer,
  deliveryLabel, deliveryNote, readCombos, comboSavingRate, comboPartsText, comboItems, comboSets, readDailyDeals, dailyClock, dailyNextText, readOfferStyle,
  clearanceLeftText, provincesText, dealLineRegular } from "./deals";
export type { DealOffer, DeliveryOffer, Combo, ComboPart, DailyDeals, DailyLive, DailyNext, OfferStyle } from "./deals";
// Product availability by governorate (server 20261213100000): the catalogue badge with its areas, the cart line's
// panel that opens by its height, the bell's nudge, and the pure words both apps read the server's labels with.
export { AvailabilityBadge, HeightReveal, Nudge } from "./AvailabilityBadge";
export type { AvailabilityBadgeProps } from "./AvailabilityBadge";
export { availabilityBadge, provinceScopeBadge, readAvailabilityLabel, hiddenByLabel, soonLine, etaDateWords, joinNames } from "./availability";
export type { AvailabilityLabel, AvailabilityBadgeView, AvailabilityProvince, AvailabilityArea, AvailabilityMeaning } from "./availability";
// The showcase pieces (Showcase.tsx, showcase.ts, SortableList, QrCode) are imported from their own files by the lazily
// loaded showcase screens, so they stay out of the marketer web main bundle and its 5.8 MB budget.
// Chat parts (team chat on Realtime, spec C1.5; generic for the customer chat and the groups).
export { TypingDots } from "./chat/TypingDots";
export { PresenceDot } from "./chat/PresenceDot";
export type { PresenceState } from "./chat/PresenceDot";
export { ConnectionStrip } from "./chat/ConnectionStrip";
export { ReadTicks } from "./chat/ReadTicks";
export type { TickState } from "./chat/ReadTicks";
export { ChatBubble } from "./chat/ChatBubble";
export { ChatThread } from "./chat/ChatThread";
export type { ChatWords } from "./chat/ChatThread";
export { ChatComposer, emptyDraft, isEmptyDraft } from "./chat/ChatComposer";
export type { ChatDraft } from "./chat/ChatComposer";
export { animatedShape } from "./animatedShape";
export { selectWritten } from "./written";
