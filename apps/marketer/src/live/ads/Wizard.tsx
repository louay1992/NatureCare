// The ad request wizard: one shared draft for both modes. Quick runs in three steps (what to promote, what to achieve,
// who and how much); advanced runs the same fields over four stages. Every change is saved quietly to the same draft
// and the step she was on comes back when she reopens it. Money is priced by the server only (ads_member_price), and
// the one submit button sends the request with her approval of the cap shown above it.
import React, { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Dimensions, Image, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Film, ImagePlus, Images, Link2, MessageCircle, MousePointerClick, Radio, RefreshCw, Sparkles, ThumbsUp, Type, UserPlus, Video, ShoppingBag } from "lucide-react-native";
import { ChoiceCards, RangeSlider, Segmented } from "@naturecare/ui";
import * as ImagePicker from "expo-image-picker";
import { Badge, Button, Card, Chip, Field, Row, Skeleton, Txt } from "../../design/kit";
import { formatAmount, formatDate } from "../../design/format";
import { useFeedback, useNotify } from "../../design/Feedback";
import { useReducedMotionSetting } from "../../design/motion";
import { pressTint } from "../../design/press";
import { continuous, shadow, space } from "../../design/tokens";
import { themedStyles, usePalette, useTextScale } from "../../design/Theme";
import type { Catalog } from "../model";
import { readAdPosts, readAdPrice, uploadAdsCreative, type AdAction } from "./api";
import { rtlRow, Sheet } from "../storefront/controls";
import { AdButton, AdOutcome, AdScene, AdScroll, AdStepper, AdWait, type AdDirection } from "./Motion";
import { AdCreativePreview } from "./Preview";
import { connectWording } from "./connectFlow";
import { modeSwitchPlan, quickModeSentence } from "./wizardMode";
import { dropLocal, keepLocal, moveLocal, readLocal } from "./localDrafts";
import {
  afterSave, autosaveRetryMs, copyPlan, leaveOutcome, localKey, olderKey, restoredForm, sameDraft, sameForm, savedCopies, seed, type Form, type LocalEntry,
} from "./wizardDraft";
import {
  destinationName, metaLink, objectiveInfo, pageState, platformName,
  type AdCampaign, type AdDraft, type AdObjective, type AdPage, type AdPlatform, type AdPost, type AdPrice, type AdsWorkspace,
  type BudgetType, type MessageDestination,
} from "./model";

const quickSteps = ["شو بدك تروّجي؟", "شو بدك تحققي؟", "لمين، وقديش؟"];
const advancedSteps = ["الهدف والهوية", "الجمهور والمواقع", "الميزانية والجدولة", "المادة والمعاينة والإرسال"];
const modes = [
  { key: "quick", label: "ترويج سريع", testID: "ads-mode-quick" },
  { key: "advanced", label: "ترويج متقدّم", testID: "ads-mode-advanced" },
] satisfies { key: AdDraft["mode"]; label: string; testID: string }[];
const budgetTypes = [
  { key: "daily", label: "ميزانية يومية", testID: "ads-budget-daily" },
  { key: "lifetime", label: "ميزانية إجمالية", testID: "ads-budget-lifetime" },
] satisfies { key: BudgetType; label: string; testID: string }[];
const regionSuggestions = ["دمشق", "ريف دمشق", "حلب", "حمص", "حماة", "اللاذقية", "طرطوس"];
const durationChoices = [3, 7, 14];
const objectiveIcons: Record<AdObjective, typeof MessageCircle> = {
  messages: MessageCircle, traffic: MousePointerClick, engagement: ThumbsUp, reach: Radio, leads: UserPlus, sales: ShoppingBag,
};
const usable = new Set(["pending", "awaiting_meta", "verification", "verified"]);
const AUTOSAVE_MS = 1200;
// The copy on the phone follows her typing closely (it costs no network), so a kill loses well under a second of it.
const LOCAL_MS = 400;
const defaultObjectives: AdObjective[] = ["messages", "traffic"];
const stepKey = (id: string) => "naturecare.ads.wizard." + id;
export const tourKey = "naturecare.ads.tour.seen";

const normalize = (value: string) => value.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
  .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[٬,]/g, "").replace(/٫/g, ".").trim();
const amount = (text: string) => { const clean = normalize(text); return /^\d+(?:\.\d{1,2})?$/.test(clean) ? Number(clean) : NaN; };
const whole = (text: string) => { const clean = normalize(text); return /^\d+$/.test(clean) ? Number(clean) : NaN; };

export type WizardIntent = "auto" | "draft" | "submit";
export type WizardApproval = { approved_total: number; pricing_version: string };
/** A save that reached the server: the draft's id, the version it now has (its updated_at, which the copy on the
 * phone records), and whether what was asked after it went through too. `done` is false only when the draft was saved
 * but sending it failed (refused, short of funds): the form is safe on the server, the request is not sent. */
export type WizardSaved = { id: string; version: string | null; done: boolean };
/** How deleting a draft ended: gone from her list, cancelled but still listed (the archive step failed), or nothing
 * changed (the cancel failed). */
export type DraftDeletion = "removed" | "cancelled" | "failed";

/** The wizard's inputs that change what Meta would run; a change after approval needs a new approval. */
export function AdsWizard({ owner, campaign, pages, catalog, settings, wallet, busy, operation, error, hidden, onSave, onDelete,
  onConnect, select, onSelected, onClose, registerBack, linkOnly = false }: {
  owner: string; campaign?: AdCampaign; pages: AdPage[]; catalog: Catalog; settings?: AdsWorkspace["settings"];
  wallet?: AdsWorkspace["wallet"]; busy: boolean; operation?: AdAction; error: string; hidden: boolean;
  /** Saves the draft (auto: quietly), then sends it for «submit». Null when the save itself failed. */
  onSave: (draft: AdDraft, id: string | null, intent: WizardIntent, approval?: WizardApproval) => Promise<WizardSaved | null>;
  onDelete: (id: string) => Promise<DraftDeletion>;
  /** Connecting from the wizard: the draft is saved first, so the connection is bound to it and she returns to this step. */
  onConnect: (platform: AdPlatform, context: { draftId: string | null; step: number }) => void;
  /** Adding by link is the only way in here (the browser): the connect button says it opens that explanation. */
  linkOnly?: boolean;
  /** An identity she has just connected from here: chosen for her once it appears. */
  select?: string;
  /** The connected identity was chosen; the parent forgets it, so no other draft receives it. */
  onSelected?: () => void;
  onClose: () => void;
  registerBack: (handler: (() => boolean) | null) => void;
}) {
  const objectives = settings?.objectives?.length ? settings.objectives : defaultObjectives;
  const identities = useMemo(() => pages.filter((page) => usable.has(page.status)), [pages]);
  const [initial] = useState(() => seed(campaign, identities, objectives));
  const [form, setForm] = useState(initial);
  const [draftId, setDraftId] = useState<string | null>(campaign?.id ?? null);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<AdDirection>("peer");
  const [checked, setChecked] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [mediaError, setMediaError] = useState("");
  const [platform, setPlatform] = useState<AdPlatform>(() => identities.find((p) => p.id === initial.page_id)?.platform ?? identities[0]?.platform ?? "facebook");
  const [pasting, setPasting] = useState(!!initial.creative_url && initial.creative_type === "post" && !initial.post);
  const [modeSwitch, setModeSwitch] = useState<AdDraft["mode"]>();
  const [deleteReview, setDeleteReview] = useState(false);
  const [deleteTried, setDeleteTried] = useState(false);
  // The cancel went through and only the archive failed: the draft is dead (the server takes no more saves for it), so
  // nothing here edits or saves it again, and every way out of the sheet closes the wizard instead of returning to it.
  const [cancelled, setCancelled] = useState(false);
  const [exitReview, setExitReview] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [sending, setSending] = useState<WizardIntent>();
  const [autoState, setAutoState] = useState<{ kind: "idle" | "saving" | "saved" | "failed"; at?: number }>({ kind: draftId ? "saved" : "idle" });
  const [tour, setTour] = useState<number | null>(null);
  const [tourOffer, setTourOffer] = useState(false);
  // Every draft starts by reading what the phone kept (a copy of unsaved edits, the step she left): the skeleton
  // covers that short wait, and the form she sees first is the one she left, not the server's older one.
  const [restoring, setRestoring] = useState(true);
  const [now, setNow] = useState(Date.now);
  const [initialJson] = useState(() => JSON.stringify(initial));
  const [savedJson, setSavedJson] = useState(initialJson);
  // Saving can fail (no network, a server error). Her edits then stay on screen and on the phone (localDrafts.ts),
  // the quiet save retries on its own (autoFailures sets the wait), and each way out says what happened:
  // - recovered: when the copy restored on opening was taken, for the «رجّعنا تعديلاتكِ» note;
  // - failed: the explicit save or submit that failed, with the form it tried, so its message sits by the buttons
  //   until she edits again (derived below, nothing to clear); `saved` when only the sending failed after the save;
  // - leaveFailed: she asked to leave and the save before it failed: a sheet asks instead of closing on her edits;
  // - localFailed: the phone could not keep the copy either, so no message promises that it did.
  const [recovered, setRecovered] = useState<number | null>(null);
  const [autoFailures, setAutoFailures] = useState(0);
  const [failed, setFailed] = useState<{ intent: "draft" | "submit"; json: string; saved: boolean }>();
  // A copy set aside because the server's draft changed after it was taken (wizardDraft.copyPlan): offered, never
  // restored on its own.
  const [older, setOlder] = useState<LocalEntry | null>(null);
  const [leaveFailed, setLeaveFailed] = useState(false);
  const [leaveSaving, setLeaveSaving] = useState(false);
  const [leaveRetried, setLeaveRetried] = useState(false);
  // The quiet save before leaving: the button she pressed waits with it (a slow network otherwise looked like a dead tap).
  const [leaving, setLeaving] = useState(false);
  // Connecting an identity saves the draft first: the connect button shows that wait.
  const [connectingTo, setConnectingTo] = useState<AdPlatform>();
  const [tourHeight, setTourHeight] = useState(0);
  const [localFailed, setLocalFailed] = useState(false);
  const alive = useRef(true);
  const scroller = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const saving = useRef<Promise<unknown> | null>(null);
  // The draft's id as soon as a save returns it: a save queued behind one in flight must update that draft, not add one.
  const draftRef = useRef<string | null>(campaign?.id ?? null);
  // What the server holds, as soon as a save returns (the state follows only while mounted), and what is on screen:
  // the copy on the phone is written from these, including from the unmount cleanup, which sees no fresh state.
  const savedRef = useRef(savedJson);
  // The server version the edits on screen sit on top of: what the campaign had at opening, then what each save
  // returns. Every copy records it, so a later opening can tell her own saves from a change made elsewhere.
  const baseRef = useRef<string | null>(campaign?.updated_at ?? null);
  const latest = useRef({ form, step, restoring });
  useLayoutEffect(() => { latest.current = { form, step, restoring }; });
  // Set when she throws the edits away on purpose: the unmount cleanup must not write them back.
  const discarded = useRef(false);
  const connecting = useRef(false);
  const failureRef = useRef<React.ComponentRef<typeof View>>(null);
  const scrollY = useRef(0);
  const reduced = useReducedMotionSetting();
  const tick = useFeedback();
  const notify = useNotify();
  const color = usePalette();
  const postStyles = usePostStyles();
  const steps = form.mode === "quick" ? quickSteps : advancedSteps;
  const last = steps.length - 1;
  const page = identities.find((p) => p.id === form.page_id);
  const pricing = settings?.pricing;
  const instant = pricing?.available === true;
  const currency = pricing?.wallet_currency || settings?.currency || "ل.س";
  const providerCurrency = pricing?.provider_currency || "USD";
  const minDaily = pricing?.min_daily_budget ?? 1;
  const maxDays = settings?.max_duration_days || 30;
  const days = whole(form.duration_days);
  const providerBudget = amount(form.provider_budget);
  const legacyBudget = amount(form.budget);
  const sliderMax = useMemo(() => {
    if (!pricing?.fx_rate || !settings?.max_budget) return Math.max(minDaily * 50, 50);
    const total = settings.max_budget / pricing.fx_rate;
    const cap = form.budget_type === "daily" ? total / Math.max(Number.isFinite(days) ? days : 1, 1) : total;
    return Math.max(Math.floor(cap), minDaily);
  }, [pricing?.fx_rate, settings?.max_budget, form.budget_type, days, minDaily]);
  const sliderMin = form.budget_type === "daily" ? minDaily : minDaily * (Number.isFinite(days) ? days : 1);

  // Fields -------------------------------------------------------------------------------------------------------
  const destinationFor = (f: Form) => f.objective === "traffic" ? f.destination.trim()
    : f.objective === "messages" ? (f.details.message_destination ?? defaultDestination(page?.platform)) === "whatsapp" ? f.phone.trim()
      : destinationName[f.details.message_destination ?? defaultDestination(page?.platform)] : "";
  const messageDestination = form.details.message_destination ?? defaultDestination(page?.platform);
  const fields = {
    page: page ? "" : "اختاري هوية جاهزة أو قيد التفويض.",
    title: form.title.trim().length === 1 ? "اكتبي حرفين على الأقل، أو اتركيه فارغاً لنسمّيه تلقائياً." : "",
    creative: form.creative_type === "post"
      ? form.post || metaLink(form.creative_url, page?.platform) ? "" : "اختاري منشوراً أو الصقي رابط منشور من الهوية المختارة."
      : form.creative_url.startsWith("ads-creatives/") ? "" : "ارفعي مادة الإعلان.",
    objective: objectives.includes(form.objective) || form.objective === campaign?.objective ? "" : "اختاري هدفاً متاحاً.",
    destination: form.objective === "traffic" ? metaLink(form.destination) ? "" : "أضيفي رابط صفحة يبدأ بـ HTTPS."
      : form.objective === "messages" && messageDestination === "whatsapp" && !/^\+?\d[\d\s]{7,16}$/.test(normalize(form.phone).replace(/\s/g, ""))
        ? "أضيفي رقم واتساب صحيحاً مع رمز البلد." : "",
    region: form.region.trim() ? "" : "اختاري منطقة واحدة على الأقل.",
    duration: !Number.isInteger(days) || days < 1 || days > maxDays ? `اختاري مدة من يوم إلى ${maxDays} يوماً.` : "",
    budget: instant
      ? !Number.isFinite(providerBudget) || providerBudget < sliderMin ? `أقل ميزانية ${formatAmount(sliderMin)} ${providerCurrency}${form.budget_type === "daily" ? " باليوم" : ""}.` : ""
      : !Number.isFinite(legacyBudget) || legacyBudget < (settings?.min_budget ?? 1) || (settings?.max_budget ? legacyBudget > settings.max_budget : false)
        ? settings?.max_budget ? `الميزانية من ${formatAmount(settings.min_budget)} إلى ${formatAmount(settings.max_budget)} ${currency}.` : "أدخلي ميزانية صحيحة." : "",
    start: !form.start_at.trim() || /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(form.start_at.trim()) && Date.parse(form.start_at) > now
      ? "" : "أدخلي تاريخاً مستقبلياً مع المنطقة الزمنية، مثل 2026-12-10T12:00+03:00.",
  };
  // Which fields each step owns, by mode.
  const owned: (keyof typeof fields)[][] = form.mode === "quick"
    ? [["page", "creative", "title"], ["objective", "destination"], ["region", "duration", "budget"]]
    : [["objective", "page", "destination"], ["region", "start"], ["duration", "budget"], ["creative", "title"]];
  const problem = owned[step]?.map((key) => fields[key]).find(Boolean) ?? "";
  const firstProblemStep = owned.findIndex((keys) => keys.some((key) => fields[key]));

  function edit<K extends keyof Form>(key: K, value: Form[K]) { setForm((draft) => ({ ...draft, [key]: value })); }
  function editDetails(patch: Partial<Form["details"]>) { setForm((draft) => ({ ...draft, details: { ...draft.details, ...patch } })); }

  function toPayload(f: Form): AdDraft {
    const start = f.start_at.trim();
    const validCreative = f.creative_type === "post" ? !!f.post || !!metaLink(f.creative_url, page?.platform) : f.creative_url.startsWith("ads-creatives/");
    const provider = amount(f.provider_budget);
    const dayCount = whole(f.duration_days);
    const details: Form["details"] = {};
    if (f.objective === "messages") {
      details.message_destination = f.details.message_destination ?? defaultDestination(page?.platform);
      if (f.details.welcome_message?.trim()) details.welcome_message = f.details.welcome_message.trim().slice(0, 300);
      const replies = (f.details.quick_replies ?? []).map((reply) => reply.trim()).filter(Boolean).slice(0, 3);
      if (replies.length) details.quick_replies = replies;
    }
    if (f.objective === "leads" && f.details.privacy_url?.trim()) details.privacy_url = f.details.privacy_url.trim();
    if (f.objective === "traffic" && f.details.utm?.trim()) details.utm = f.details.utm.trim();
    return {
      page_id: f.page_id, title: f.title.trim() || autoTitle(f), product_id: f.product_id, creative_type: f.post ? "post" : f.creative_type,
      creative_url: validCreative ? f.post?.permalink ?? f.creative_url.trim() : "", body: f.body.trim(), headline: f.headline.trim(),
      objective: f.objective, destination: destinationFor(f), region: f.region.trim(),
      budget: instant ? 0 : Number.isFinite(amount(f.budget)) ? amount(f.budget) : 0,
      duration_days: Number.isInteger(dayCount) && dayCount > 0 ? dayCount : 1, mode: f.mode,
      placements: f.mode === "advanced" ? f.placements : [],
      start_at: f.mode === "advanced" && start && Date.parse(start) > Date.now() ? new Date(start).toISOString() : null,
      audience: f.mode === "advanced" ? f.audience.trim() || null : null,
      budget_type: f.budget_type, provider_budget: instant && Number.isFinite(provider) && provider > 0 ? provider : null,
      objective_details: details, post: f.post,
    };
  }

  // Saving -------------------------------------------------------------------------------------------------------
  async function persist(intent: WizardIntent, approval?: WizardApproval) {
    if (saving.current) await saving.current.catch(() => null);
    // A cancelled draft takes no saves (the server refuses them): nothing is sent, so no retry loop starts.
    if (discarded.current) return draftRef.current;
    const snapshot = form;
    const before = draftRef.current;
    const run = onSave(toPayload(snapshot), before, intent, approval);
    saving.current = run;
    if (intent === "auto") setAutoState({ kind: "saving" });
    try {
      const saved = await run;
      const id = saved?.id ?? null;
      const sent = JSON.stringify(snapshot);
      if (saved) {
        draftRef.current = saved.id;
        baseRef.current = saved.version;
        savedRef.current = sent;
        // The server has it now: the copy on the phone goes, unless she kept typing while it was in flight (then
        // it stays, under the draft's id and the version this save made, until the next save carries those edits).
        // Only this draft's copy goes: the new-ad copy too only when this was the new ad's save (savedCopies). This
        // runs even if the wizard has closed meanwhile, so a save that lands after she left still clears its copy.
        if (afterSave(sent, JSON.stringify(latest.current.form)) === "drop") void dropLocal(owner, savedCopies(before, saved.id));
        else void moveLocal(owner, localKey(before), saved.id, saved.version);
      }
      if (!alive.current) return id;
      if (saved) {
        setDraftId(saved.id);
        setSavedJson(sent);
        setAutoState({ kind: "saved", at: Date.now() });
        setAutoFailures(0);
        // Saved, but the sending after it failed: that failure keeps its message and retry by the buttons.
        setFailed(saved.done || intent === "auto" ? undefined : { intent, json: sent, saved: true });
      } else if (intent === "auto") {
        setAutoState({ kind: "failed" });
        setAutoFailures((count) => count + 1);
      } else setFailed({ intent, json: sent, saved: false });
      // An explicit save or send that failed answers on the phones with the error notification, with its message by the
      // buttons (failure below); the quiet save stays quiet.
      if (intent !== "auto" && (!saved || !saved.done)) notify(false);
      return id;
    } finally { if (saving.current === run) saving.current = null; }
  }

  const formJson = JSON.stringify(form);
  const dirty = formJson !== savedJson;
  const savable = !fields.page && !fields.title;
  const autosave = useEffectEvent(() => { void persist("auto"); });
  useEffect(() => {
    if (!dirty || !savable || busy || uploading || sending || cancelled) return;
    const timer = setTimeout(autosave, AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [dirty, savable, busy, uploading, sending, cancelled, form]);
  // A failed quiet save tries again by itself, backing off (3 s, 6 s … 30 s), until it lands or she edits (the
  // debounce above then saves sooner). Without this the failure waited for her next keystroke and was lost on leaving.
  useEffect(() => {
    if (autoState.kind !== "failed" || !dirty || !savable || busy || uploading || sending || cancelled) return;
    const timer = setTimeout(autosave, autosaveRetryMs(autoFailures));
    return () => clearTimeout(timer);
  }, [autoState.kind, autoFailures, dirty, savable, busy, uploading, sending, cancelled]);

  // The copy on the phone ----------------------------------------------------------------------------------------
  /** Writes what is on screen as this draft's copy, unless it is what the server already holds. Refs only, so the
   * unmount cleanup can call it after the last render. */
  const keepCopy = useCallback(async () => {
    const { form: current, step: at, restoring: waiting } = latest.current;
    if (waiting || discarded.current || JSON.stringify(current) === savedRef.current) return true;
    const kept = await keepLocal(owner, draftRef.current, { v: 1, form: current, step: at, at: Date.now(), base: baseRef.current });
    if (alive.current) setLocalFailed(!kept);
    return kept;
  }, [owner]);
  // Unsaved edits reach the phone shortly after she types, savable or not: a draft with no identity yet (which the
  // server cannot take) survives too.
  useEffect(() => {
    if (restoring || !dirty) return;
    const timer = setTimeout(() => void keepCopy(), LOCAL_MS);
    return () => clearTimeout(timer);
  }, [form, step, dirty, restoring, keepCopy]);
  // Closing (and the wallet lock unmounting «إعلاناتي» when the app goes to the background) writes the last edits at
  // once; the write outlives the component on localDrafts' chain.
  useEffect(() => () => { void keepCopy(); }, [keepCopy]);

  // Restore unsaved edits, the step she left and the tour offer --------------------------------------------------
  /** Puts a form on screen with what derives from it at opening (the platform tab, the pasted-link field). */
  function showForm(next: Form) {
    setForm(next);
    setPlatform(identities.find((p) => p.id === next.page_id)?.platform ?? identities[0]?.platform ?? "facebook");
    setPasting(!!next.creative_url && next.creative_type === "post" && !next.post);
  }
  const clampStep = (value: unknown, mode: Form["mode"]) =>
    Number.isInteger(value) ? Math.min(Math.max(value as number, 0), (mode === "quick" ? quickSteps : advancedSteps).length - 1) : 0;
  const restore = useEffectEvent(async (isCurrent: () => boolean) => {
    try {
      const [stored, seen, local] = await Promise.all([campaign?.id ? AsyncStorage.getItem(stepKey(campaign.id)) : null,
        AsyncStorage.getItem(tourKey), readLocal(owner, campaign?.id ?? null, campaign)]);
      if (!isCurrent()) return;
      const key = localKey(campaign?.id ?? null);
      // Nothing to restore: the copy is the form on screen, or (a saved campaign) saving it would change nothing on the
      // server, compared as the wizard sends both, since its save did land. A new ad compares as typed: next to a blank
      // form, an input the payload leaves out (half a link) is still hers to get back.
      const unchanged = (entry: LocalEntry) => {
        const copy = restoredForm(initial, entry.form);
        return sameForm(copy, initial) || !!campaign && sameDraft(toPayload(copy), toPayload(initial), copy.title);
      };
      let aside = local.older && !unchanged(local.older) ? local.older : null;
      if (local.older && !aside && campaign) void dropLocal(owner, [olderKey(campaign.id)]);
      const plan = local.copy ? copyPlan(local.copy, campaign, unchanged(local.copy)) : null;
      // Her unsaved edits come back over the server's copy. savedJson stays the server's, so the form is dirty and
      // the quiet save sends them as soon as it can.
      if (local.copy && plan === "restore") {
        const restored = restoredForm(initial, local.copy.form);
        showForm(restored);
        setStep(clampStep(local.copy.step, restored.mode));
        setRecovered(local.copy.at);
      } else {
        if (plan === "drop") void dropLocal(owner, [key]);
        // The server's draft is newer than the copy: she sees the newer one, and the copy waits aside (replacing an
        // older one set aside before) until she restores it or lets it go.
        if (plan === "older" && campaign) { aside = local.copy; void moveLocal(owner, key, olderKey(campaign.id)); }
        if (stored) {
          const value = JSON.parse(stored) as { mode?: string; step?: number };
          if (value.mode === initial.mode) setStep(clampStep(value.step, initial.mode));
        }
      }
      setOlder(aside);
      if (!seen && !campaign?.id) setTourOffer(true);
    } catch { /* A missing preference only means starting at the first step. */ }
    finally { if (isCurrent()) setRestoring(false); }
  });
  useEffect(() => {
    alive.current = true;
    let current = true;
    // Started after the commit (as AdsRoot's first refresh): every state it sets comes after awaited reads anyway.
    void Promise.resolve().then(() => restore(() => current));
    return () => { current = false; alive.current = false; };
  }, [campaign?.id, initial.mode]);
  /** «تجاهليها»: back to the server's version (or a blank draft), and the copy goes. */
  function discardRecovered() {
    setRecovered(null);
    showForm(initial);
    setDirection("peer");
    setStep(0);
    void dropLocal(owner, [localKey(draftRef.current)]);
  }
  /** «رجّعي تعديلات جهازكِ»: she chose the copy over the newer version, so it goes on screen as a restored copy (dirty:
   * the quiet save writes it over the newer version, as she asked), and the copy set aside has done its job. */
  function restoreOlder() {
    if (!older || !draftRef.current) return;
    const restored = restoredForm(initial, older.form);
    showForm(restored);
    setDirection("peer");
    setStep(clampStep(older.step, restored.mode));
    setRecovered(older.at);
    setOlder(null);
    void dropLocal(owner, [olderKey(draftRef.current)]);
  }
  function discardOlder() {
    setOlder(null);
    if (draftRef.current) void dropLocal(owner, [olderKey(draftRef.current)]);
  }
  useEffect(() => {
    if (draftId && !restoring) void AsyncStorage.setItem(stepKey(draftId), JSON.stringify({ mode: form.mode, step })).catch(() => {});
  }, [draftId, form.mode, step, restoring]);
  useEffect(() => { scroller.current?.scrollTo({ y: 0, animated: false }); }, [step]);

  // Navigation ---------------------------------------------------------------------------------------------------
  const goTo = useCallback((next: number) => {
    Keyboard.dismiss();
    setChecked(false);
    setDirection(next > step ? "forward" : "back");
    setStep(next);
  }, [step]);
  /** Every way out (Back on the first step, «العودة لإعلاناتي», «إعلاناتي»'s own Back) comes here. Unsaved edits are
   * saved first; when that save fails she is asked, instead of the wizard closing on edits only it held. */
  async function leave() {
    if (dirty && !savable) { Keyboard.dismiss(); setExitReview(true); return; }
    if (dirty) setLeaving(true);
    const savedId = dirty ? await persist("auto") : draftRef.current;
    if (!alive.current) return;
    setLeaving(false);
    const outcome = leaveOutcome({ dirty, savable, savedId });
    if (outcome === "failed") { Keyboard.dismiss(); setLeaveRetried(false); setLeaveFailed(true); return; }
    onClose();
  }
  async function retryLeave() {
    setLeaveSaving(true);
    const id = await persist("auto");
    if (!alive.current) return;
    setLeaveSaving(false);
    if (id) { setLeaveFailed(false); onClose(); } else setLeaveRetried(true);
  }
  /** «اخرجي واحتفظي بها»: the copy is written before closing, so reopening the draft finds it. */
  async function keepAndLeave() {
    setLeaveSaving(true);
    const kept = await keepCopy();
    if (!alive.current) return;
    setLeaveSaving(false);
    // The phone refused too: stay, and the sheet now says so instead of promoting a copy that does not exist.
    if (!kept) return;
    setLeaveFailed(false);
    setExitReview(false);
    onClose();
  }
  /** «اتركيها بالقائمة», the scrim or Back once the draft is cancelled but still listed: the wizard closes, and the
   * list shows the cancelled draft, which she can archive from its details. */
  function leaveCancelled() {
    discarded.current = true;
    setDeleteReview(false);
    onClose();
  }
  /** «اخرجي دون حفظ»: she chose to lose the edits, so the phone forgets them too. */
  function leaveWithout() {
    discarded.current = true;
    void dropLocal(owner, [localKey(draftRef.current)]);
    onClose();
  }
  useEffect(() => {
    registerBack(() => {
      if (uploading || busy || sending || leaveSaving || leaving) return true;
      if (tour !== null) { setTour(null); return true; }
      if (cancelled) { leaveCancelled(); return true; }
      if (modeSwitch || deleteReview || exitReview || leaveFailed) {
        setModeSwitch(undefined); setDeleteReview(false); setExitReview(false); setLeaveFailed(false); return true;
      }
      if (step > 0) { goTo(step - 1); return true; }
      void leave();
      return true;
    });
    return () => registerBack(null);
  });
  function advance() {
    Keyboard.dismiss();
    setNow(Date.now());
    setChecked(true);
    if (problem || uploading) return;
    tick();
    goTo(step + 1);
  }
  /** Quick → advanced loses nothing and switches at once; advanced → quick asks only when quick would leave something
   * she filled out of the draft (owner item O-4), and the sheet names it. */
  function switchMode(next: AdDraft["mode"]) {
    const plan = modeSwitchPlan(form, next);
    if (plan === "same") return;
    if (plan === "confirm") { Keyboard.dismiss(); setModeSwitch(next); return; }
    applyMode(next);
  }
  function applyMode(next: AdDraft["mode"]) {
    setModeSwitch(undefined);
    setChecked(false);
    setDirection("peer");
    setForm((previous) => ({ ...previous, mode: next }));
    setStep(0);
  }

  // Pricing ------------------------------------------------------------------------------------------------------
  const [price, setPrice] = useState<AdPrice>();
  const [priceError, setPriceError] = useState("");
  const [pricingBusy, setPricingBusy] = useState(false);
  const priceTurn = useRef(0);
  const budgetStep = 2;
  const pricedStep = step >= budgetStep;
  const priceInput = instant && Number.isFinite(providerBudget) && providerBudget >= sliderMin && Number.isInteger(days) && days >= 1 && days <= maxDays
    ? { budget_type: form.budget_type, provider_budget: providerBudget, duration_days: days } : null;
  const priceKey = priceInput ? JSON.stringify(priceInput) : "";
  async function refreshPrice() {
    if (!priceKey) { setPrice(undefined); return undefined; }
    const turn = ++priceTurn.current;
    setPricingBusy(true);
    setPriceError("");
    try {
      const next = await readAdPrice(JSON.parse(priceKey));
      if (alive.current && turn === priceTurn.current) setPrice(next);
      return next;
    } catch (reason) {
      if (alive.current && turn === priceTurn.current) { setPrice(undefined); setPriceError(reason instanceof Error ? reason.message : "تعذّر حساب الملخص."); }
      return undefined;
    } finally { if (alive.current && turn === priceTurn.current) setPricingBusy(false); }
  }
  const reprice = useEffectEvent(() => { void refreshPrice(); });
  useEffect(() => {
    if (!pricedStep || !instant) return;
    const timer = setTimeout(reprice, 350);
    return () => clearTimeout(timer);
  }, [pricedStep, instant, priceKey, wallet?.available]);

  async function submit() {
    Keyboard.dismiss();
    setNow(Date.now());
    setChecked(true);
    if (firstProblemStep >= 0) { if (firstProblemStep !== step) goTo(firstProblemStep); setChecked(true); return; }
    if (busy || uploading || sending) return;
    setSending("submit");
    try {
      if (!instant) { await persist("submit"); return; }
      const fresh = await refreshPrice();
      if (!fresh || fresh.shortfall > 0) return;
      await persist("submit", { approved_total: fresh.total, pricing_version: fresh.pricing_version });
    } finally { if (alive.current) setSending(undefined); }
  }
  async function saveDraft() {
    Keyboard.dismiss();
    setChecked(true);
    if (!savable || busy || uploading) return;
    setSending("draft");
    try { await persist("draft"); } finally { if (alive.current) setSending(undefined); }
  }

  // Media --------------------------------------------------------------------------------------------------------
  async function pick(type: "image" | "video") {
    setMediaError("");
    setUploading(true);
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: [type === "image" ? "images" : "videos"], quality: 1 });
      if (picked.canceled) return;
      const reference = await uploadAdsCreative(owner, picked.assets[0], type);
      if (alive.current) { setForm((previous) => ({ ...previous, creative_type: type, creative_url: reference, post: null })); setPasting(false); }
    } catch (reason) { if (alive.current) setMediaError(reason instanceof Error ? reason.message : "تعذّر رفع الملف."); }
    finally { if (alive.current) setUploading(false); }
  }
  function choosePage(next: AdPage) {
    setForm((previous) => ({ ...previous, page_id: next.id, placements: previous.placements.filter((code) => code.startsWith(next.platform + "_")),
      post: previous.post && next.id !== previous.page_id ? null : previous.post,
      creative_url: previous.creative_type === "post" && next.id !== previous.page_id ? "" : previous.creative_url,
      details: { ...previous.details, message_destination: previous.details.message_destination === "whatsapp" ? "whatsapp" : defaultDestination(next.platform) } }));
  }
  function choosePost(post: AdPost) {
    tick();
    setPasting(false);
    setForm((previous) => ({ ...previous, post, creative_type: "post", creative_url: post.permalink,
      title: previous.title.trim() ? previous.title : post.caption.replace(/\s+/g, " ").slice(0, 60) }));
  }

  // Connecting from here ----------------------------------------------------------------------------------------
  async function connect(target: AdPlatform) {
    // A second tap while the draft is being saved waits for the first instead of saving it twice.
    if (connecting.current) return;
    connecting.current = true;
    setConnectingTo(target);
    try {
      const id = dirty && savable ? (await persist("auto")) ?? draftRef.current : draftRef.current;
      // The Facebook round trip can unmount this screen (the wallet lock): whatever the save did not carry is on the
      // phone before she goes, under the id it returns to (or the new-draft copy, when there is no id yet).
      await keepCopy();
      if (alive.current) onConnect(target, { draftId: id, step });
    } finally { connecting.current = false; if (alive.current) setConnectingTo(undefined); }
  }
  // The identity she just connected is chosen once it appears in her list (adjusting state while rendering, not in an effect).
  const [appliedSelect, setAppliedSelect] = useState<string>();
  // Not while restoring: the restored copy would replace the identity just chosen.
  if (select && select !== appliedSelect && !restoring) {
    const connected = identities.find((candidate) => candidate.id === select);
    if (connected) {
      setAppliedSelect(select);
      if (form.page_id !== select) { setPlatform(connected.platform); choosePage(connected); }
    }
  }
  const chosen = useEffectEvent(() => onSelected?.());
  useEffect(() => { if (appliedSelect) chosen(); }, [appliedSelect]);

  // Sections -----------------------------------------------------------------------------------------------------
  const disabled = busy || uploading || !!sending;
  const identitySection = <IdentitySection identities={identities} platform={platform} setPlatform={setPlatform} value={form.page_id}
    onChoose={choosePage} disabled={disabled} onConnect={(target) => void connect(target)} connectingTo={connectingTo}
    error={checked ? fields.page : ""} linkOnly={linkOnly} />;
  const creativeSection = <Card style={styles.group}>
    <Txt kind="heading" accessibilityRole="header">شو بدك تروّجي؟</Txt>
    {page ? <PostPicker page={page} selected={form.post} onChoose={choosePost} disabled={disabled} /> : <Txt kind="small" tone="soft">اختاري الهوية أولاً لتظهر منشوراتها.</Txt>}
    <View style={styles.wrap}>
      <Chip title="الصقي رابط منشور" active={pasting} testID="ads-creative-post" disabled={disabled} onPress={() => {
        setPasting(true); setForm((old) => ({ ...old, creative_type: "post", post: null, creative_url: old.post ? "" : old.creative_url }));
      }} />
      <Button title="صورة جديدة" icon={ImagePlus} small variant="secondary" disabled={disabled} testID="ads-upload-image" onPress={() => void pick("image")} />
      <Button title="فيديو جديد" icon={Video} small variant="secondary" disabled={disabled} testID="ads-upload-video" onPress={() => void pick("video")} />
    </View>
    {pasting && form.creative_type === "post" && <Field label="رابط المنشور" testID="ads-creative-url" value={form.creative_url} ltr autoCapitalize="none"
      keyboardType="url" maxLength={2048} error={checked ? fields.creative : undefined} onChangeText={(text) => edit("creative_url", text)} />}
    {form.creative_type !== "post" && <Txt kind="small" tone="success">{form.creative_type === "image" ? "الصورة جاهزة للمعاينة" : "الفيديو جاهز للمعاينة"}</Txt>}
    {uploading && <AdWait label="جارٍ رفع مادة الإعلان…" />}
    {mediaError ? <AdOutcome meaning="problem" label={mediaError} /> : null}
    {checked && !pasting && fields.creative ? <Txt kind="small" tone="danger">{fields.creative}</Txt> : null}
    <Field label="اسم الإعلان" hint="اختياري · يظهر لكِ فقط في قائمة إعلاناتكِ" testID="ads-title" value={form.title} maxLength={120}
      error={checked ? fields.title : undefined} onChangeText={(text) => edit("title", text)} />
    {form.creative_type !== "post" && <Field label="نص الإعلان" value={form.body} maxLength={1000} multiline onChangeText={(text) => edit("body", text)} />}
    {form.mode === "advanced" && <Field label="العنوان الظاهر في الإعلان" value={form.headline} maxLength={120} onChangeText={(text) => edit("headline", text)} />}
    {catalog.products.length > 0 && <ProductLink catalog={catalog} value={form.product_id} onChoose={(product) => setForm((previous) => ({ ...previous, product_id: product?.id ?? null }))} />}
  </Card>;
  const objectiveSection = <Card style={styles.group}>
    <Txt kind="heading" accessibilityRole="header">شو بدك تحققي؟</Txt>
    <ObjectiveCards objectives={objectives} value={form.objective} disabled={disabled} onChange={(objective) => edit("objective", objective)} />
    {form.objective === "messages" && <>
      <Txt kind="small" tone="soft">وين بتوصلكِ الرسائل؟</Txt>
      <Segmented label="وجهة الرسائل" value={messageDestination} onChange={(value) => editDetails({ message_destination: value })}
        options={(page?.platform === "instagram" ? ["instagram_direct", "whatsapp"] as const : ["messenger", "whatsapp"] as const)
          .map((key) => ({ key, label: destinationName[key], testID: "ads-destination-" + key }))} />
      {messageDestination === "whatsapp" && <Field label="رقم واتساب" testID="ads-whatsapp" value={form.phone} ltr keyboardType="phone-pad"
        maxLength={20} hint="مع رمز البلد، مثل ‎+963912345678" error={checked ? fields.destination : undefined} onChangeText={(text) => edit("phone", text)} />}
      <Field label="رسالة الترحيب" hint="أول رسالة بتشوفها الزبونة" testID="ads-welcome" value={form.details.welcome_message ?? "أهلاً! كيف فينا نساعدكِ؟"}
        maxLength={300} multiline onChangeText={(text) => editDetails({ welcome_message: text })} />
      <QuickReplies value={form.details.quick_replies ?? []} onChange={(quick_replies) => editDetails({ quick_replies })} />
    </>}
    {form.objective === "traffic" && <Field label="رابط الصفحة" testID="ads-destination" value={form.destination} ltr autoCapitalize="none" keyboardType="url"
      maxLength={500} error={checked ? fields.destination : undefined} onChangeText={(text) => edit("destination", text)} />}
    {form.objective === "leads" && <>
      <Field label="رابط سياسة الخصوصية" hint="اختياري الآن · مطلوب قبل التشغيل" value={form.details.privacy_url ?? ""} ltr autoCapitalize="none"
        keyboardType="url" maxLength={500} onChangeText={(text) => editDetails({ privacy_url: text })} />
      <Txt kind="small" tone="soft">نموذج العملاء المحتملين بيتجهّز مع الفريق بحساب Meta قبل التشغيل.</Txt>
    </>}
    {form.objective === "sales" && <Txt kind="small" tone="soft">المبيعات بتحتاج حدث تحويل مثبت بالمتجر. الفريق بيتأكد منه قبل التشغيل.</Txt>}
  </Card>;
  const regionSection = <Card style={styles.group}>
    <Txt kind="heading" accessibilityRole="header">لمين يظهر الإعلان؟</Txt>
    <RegionPicker value={form.region} onChange={(region) => edit("region", region)} error={checked ? fields.region : ""} disabled={disabled} />
    {form.mode === "quick" && page && <Row label="وين يظهر الإعلان؟" value={`${platformName[page.platform]} · المواضع التلقائية`} stacked />}
  </Card>;
  const audienceSection = <>
    {regionSection}
    <Card style={styles.group}>
      <Field label="مواصفات الجمهور" hint="اختياري · العمر والاهتمامات" value={form.audience} multiline maxLength={500} onChangeText={(text) => edit("audience", text)} />
      <Txt kind="small" tone="soft">وين يظهر الإعلان؟</Txt>
      <View style={styles.wrap}>{placementsOf(page?.platform).map((item) => <Chip key={item.key} title={item.label} active={form.placements.includes(item.key)}
        testID={"ads-placement-" + item.key} disabled={disabled}
        onPress={() => edit("placements", form.placements.includes(item.key) ? form.placements.filter((value) => value !== item.key) : [...form.placements, item.key])} />)}</View>
      {!form.placements.length && <Txt kind="caption" tone="soft">بدون اختيار، بتختار Meta المواضع الأنسب تلقائياً.</Txt>}
      <Field label="موعد البدء" hint="اختياري · مثال 2026-12-10T12:00+03:00" value={form.start_at} ltr autoCapitalize="none"
        error={checked ? fields.start : undefined} onChangeText={(text) => edit("start_at", text)} />
    </Card>
  </>;
  const budgetSection = <Card style={styles.group}>
    <Txt kind="heading" accessibilityRole="header">قديش ولكم يوم؟</Txt>
    {instant ? <>
      <Segmented label="نوع الميزانية" value={form.budget_type} options={budgetTypes} disabled={disabled}
        onChange={(budget_type) => setForm((previous) => ({ ...previous, budget_type, provider_budget: "" }))} />
      <RangeSlider label={form.budget_type === "daily" ? "الميزانية اليومية" : "الميزانية الإجمالية"} min={sliderMin} max={Math.max(sliderMax, sliderMin + 1)} step={1}
        value={Number.isFinite(providerBudget) ? Math.min(Math.max(providerBudget, sliderMin), Math.max(sliderMax, sliderMin + 1)) : sliderMin}
        format={(value) => `${formatAmount(value)} ${providerCurrency}`} disabled={disabled} testID="ads-budget-slider"
        onChange={(value) => edit("provider_budget", String(value))} />
      <Field label={form.budget_type === "daily" ? "الميزانية اليومية على Meta" : "الميزانية الإجمالية على Meta"} testID="ads-budget" value={form.provider_budget}
        keyboardType="decimal-pad" ltr suffix={providerCurrency} maxLength={12} error={checked ? fields.budget : undefined}
        hint={`الحد الأدنى ${formatAmount(minDaily)} ${providerCurrency} باليوم`} onChangeText={(text) => edit("provider_budget", text)} />
    </> : <Field label="ميزانية الإعلان الإجمالية" testID="ads-budget" value={form.budget} keyboardType="decimal-pad" ltr suffix={currency}
      maxLength={18} error={checked ? fields.budget : undefined} onChangeText={(text) => edit("budget", text)} />}
    <DurationPicker value={form.duration_days} max={maxDays} onChange={(value) => edit("duration_days", value)} error={checked ? fields.duration : ""} disabled={disabled} />
  </Card>;
  const moneySection = instant ? <MoneyCard price={price} loading={pricingBusy} error={priceError} hidden={hidden}
    waiting={!priceInput} onAdjust={() => goTo(budgetStep)} onRetry={() => void refreshPrice()} />
    : <Card tone="gold"><Txt kind="small" tone="soft">التسعير الفوري غير مفعّل لحسابكِ بعد. بتشوفي عرض التكلفة بعد مراجعة الإدارة، والحجز بيبدأ بعد موافقتكِ.</Txt></Card>;
  const preview = <AdCreativePreview type={form.post ? "post" : form.creative_type} reference={form.post?.permalink ?? form.creative_url} page={page}
    title={form.headline || form.title} body={form.body} post={form.post} />;
  const summary = <Card style={styles.group}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: summaryOpen }} testID="ads-summary-toggle" onPress={() => setSummaryOpen((open) => !open)}
      style={({ pressed }) => [postStyles.summaryHead, pressTint(pressed, color.surfaceAlt)]}>
      <Txt kind="heading">ملخص الطلب</Txt>
      <Txt kind="small" tone="brand">{summaryOpen ? "إخفاء" : "عرض وتعديل"}</Txt>
    </Pressable>
    {summaryOpen && <View style={styles.group}>
      {[
        ["الهوية", page ? `${page.label} · ${platformName[page.platform]}` : "—", form.mode === "quick" ? 0 : 0],
        ["المادة", form.post ? form.post.caption.slice(0, 60) : form.creative_type === "post" ? form.creative_url || "—" : form.creative_type === "image" ? "صورة جديدة" : "فيديو جديد", form.mode === "quick" ? 0 : 3],
        ["الهدف", objectiveInfo[form.objective].title, form.mode === "quick" ? 1 : 0],
        ["الوجهة", destinationFor(form) || "—", form.mode === "quick" ? 1 : 0],
        ["المنطقة", form.region || "—", form.mode === "quick" ? 2 : 1],
        ["الميزانية", instant ? `${form.provider_budget || "—"} ${providerCurrency}${form.budget_type === "daily" ? " باليوم" : " إجمالاً"}` : `${form.budget || "—"} ${currency}`, 2],
        ["المدة", `${form.duration_days || "—"} يوم`, 2],
      ].map(([label, value, target]) => <View key={label as string} style={styles.summaryRow}>
        <View style={styles.flex}><Row label={label as string} value={value as string} stacked /></View>
        {target !== step && <Button title="تعديل" small variant="ghost" onPress={() => goTo(target as number)} />}
      </View>)}
    </View>}
  </Card>;
  const finalActions = <View style={styles.group}>
    {instant && price && <View style={styles.capLine} testID="ads-cap">
      <Txt kind="small" tone="soft">سقف الخصم الذي توافقين عليه</Txt>
      <Txt kind="heading" tone="brand" selectable numeric>{hidden ? "••••" : `${formatAmount(price.total)} ${price.wallet_currency}`}</Txt>
    </View>}
    {page && page.status !== "verified" && <AdOutcome meaning="info" label="الحجز بعد اكتمال التفويض"
      detail="بنحفظ موافقتكِ الآن، وبنتحقق من الرصيد والشروط ونحجز مرة واحدة بعد ما تصير الهوية جاهزة." />}
    <AdButton title={instant ? "إرسال الطلب والموافقة على الحجز" : "أرسلي للمراجعة"} mark="send" testID="ads-submit"
      loading={sending === "submit"} disabled={disabled && sending !== "submit" || (instant && (!price || price.shortfall > 0 || pricingBusy))}
      onPress={() => void submit()} />
  </View>;

  const quick = [
    <>{identitySection}{creativeSection}{page && (form.post || form.creative_url) ? preview : null}</>,
    <>{objectiveSection}</>,
    <>{regionSection}{budgetSection}{moneySection}{summary}{finalActions}</>,
  ];
  const advanced = [
    <>{objectiveSection}{identitySection}</>,
    <>{audienceSection}</>,
    <>{budgetSection}{moneySection}</>,
    <>{creativeSection}{preview}{summary}{moneySection}{finalActions}</>,
  ];
  const content = (form.mode === "quick" ? quick : advanced)[Math.min(step, last)];
  const tourSteps = useMemo(() => tourScript(form.mode), [form.mode]);

  // An explicit save or submit that failed: its message stays by the buttons she pressed (not only at the top of the
  // scroll, out of sight), with a retry, until she edits the form it tried.
  const failure = failed && failed.json === formJson && error && !operation ? failed.intent : undefined;
  // The message grows above the button she pressed, which can push its bottom past the screen edge (a narrow phone,
  // larger text): it is brought into view once, by the least scroll that shows it (instant under reduced motion).
  useEffect(() => {
    if (!failure) return;
    const frame = requestAnimationFrame(() => {
      const node = failureRef.current;
      if (!node) return;
      if (Platform.OS === "web") {
        (node as unknown as HTMLElement).scrollIntoView?.({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
        return;
      }
      node.measureInWindow((_x, y, _w, h) => {
        const over = y + h + space.lg - Dimensions.get("window").height;
        if (over > 0) scroller.current?.scrollTo({ y: scrollY.current + over, animated: !reduced });
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [failure, reduced]);
  const keptNote = failed?.saved ? "مسودتكِ محفوظة، بس الطلب ما انبعت."
    : localFailed ? "كل ما أدخلتِه باقٍ هنا." : "كل ما أدخلتِه باقٍ، ومحفوظ على جهازكِ.";

  if (restoring) return <View style={styles.body}><Skeleton height={44} /><Skeleton height={220} /></View>;
  return <View style={styles.flex}>
    <AdScroll scroll={scroller} contentContainerStyle={styles.body} onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}>
      <View style={styles.group}>
        <Segmented label="نوع الترويج" value={form.mode} options={modes} onChange={switchMode} disabled={disabled} />
        <View style={styles.statusRow}>
          <AutoSaveNote state={autoState} dirty={dirty} savable={savable} kept={!localFailed} />
          {autoState.kind === "failed" && dirty && savable && <Button title="أعيدي الحفظ" icon={RefreshCw} small variant="ghost" testID="ads-autosave-retry"
            disabled={disabled} onPress={() => void persist("auto")} />}
          {tour === null && !tourOffer && <Button title="جرّبي جولة سريعة" icon={Sparkles} small variant="ghost" testID="ads-tour-start" onPress={() => { setTourOffer(false); setTour(0); }} />}
        </View>
      </View>
      {recovered !== null && <View style={styles.group} testID="ads-recovered">
        <AdOutcome meaning="info" label="رجّعنا تعديلاتكِ اللي ما انحفظت" detail={"من نسخة جهازكِ · " + formatDate(new Date(recovered).toISOString())} />
        <View style={styles.wrap}>
          {/* Only while nothing has been saved since: afterwards the server holds these edits, and there is no
              earlier version left to return to. */}
          {savedJson === initialJson && <Button title="تجاهليها" small variant="ghost" testID="ads-recovered-discard" disabled={disabled}
            onPress={discardRecovered} />}
          <Button title="تمام" small variant="ghost" testID="ads-recovered-ok" onPress={() => setRecovered(null)} />
        </View>
      </View>}
      {older && <View style={styles.group} testID="ads-older-copy">
        <AdOutcome meaning="attention" label="عندكِ تعديلات أقدم على جهازكِ"
          detail={"المسودة تغيّرت بعدها، فهي مفتوحة هلق بآخر نسخة · " + formatDate(new Date(older.at).toISOString())} />
        <View style={styles.wrap}>
          <Button title="رجّعي تعديلات جهازكِ" small variant="ghost" testID="ads-older-restore" disabled={disabled} onPress={restoreOlder} />
          <Button title="احذفيها" small variant="ghost" testID="ads-older-discard" disabled={disabled} onPress={discardOlder} />
        </View>
      </View>}
      <AdStepper labels={steps} step={step} />
      {tourOffer && tour === null && <Card tone="gold" style={styles.group}>
        <Txt kind="small">أول مرة؟ جولة قصيرة بتعرّفكِ على الخطوات قبل أي إجراء مالي.</Txt>
        <View style={styles.wrap}>
          <Button title="جرّبي جولة سريعة" small testID="ads-tour-offer" onPress={() => { setTourOffer(false); setTour(0); }} />
          <Button title="لاحقاً" small variant="ghost" onPress={() => { setTourOffer(false); void AsyncStorage.setItem(tourKey, "1").catch(() => {}); }} />
        </View>
      </Card>}
      {error && !operation && !failure ? <AdOutcome meaning="problem" label={error} /> : null}
      <AdScene key={form.mode + step} direction={direction} style={styles.body}>
        {content}
        <View style={styles.group}>
          {!!(checked && problem) && <AdOutcome meaning="attention" label={problem} />}
          {failure && <View ref={failureRef} style={styles.group} testID="ads-save-failed">
            <AdOutcome meaning="problem" label={error} detail={keptNote} />
            <AdButton title="أعيدي المحاولة" mark="retry" variant="secondary" small testID="ads-save-retry" disabled={disabled}
              onPress={() => void (failure === "draft" ? saveDraft() : submit())} />
          </View>}
          {step < last && <AdButton title="التالي" mark="forward" disabled={disabled} testID="ads-next" onPress={advance} />}
          <AdButton title="احفظي واخرجي" mark="save" testID="ads-save" variant="secondary" loading={sending === "draft"}
            disabled={disabled && sending !== "draft" || !savable} onPress={() => void saveDraft()} />
          {step > 0 ? <AdButton title="الخطوة السابقة" mark="back" variant="ghost" small disabled={disabled} onPress={() => goTo(step - 1)} />
            : <AdButton title="العودة لإعلاناتي" mark="back" variant="ghost" small loading={leaving} disabled={disabled || leaving} onPress={() => void leave()} />}
          {draftId && <Button title="حذف المسودة" small variant="ghost" testID="ads-delete-draft" disabled={disabled} onPress={() => { setDeleteTried(false); setDeleteReview(true); }} />}
        </View>
        {/* While the tour card floats over the bottom, the step ends that much lower, so its last actions can be scrolled
            clear of the card (at the largest text size too, where the card grows). A spacer inside the step, not the
            scroll's padding: the step's own box is what the scroll measures on the web. */}
        {tour !== null && tourHeight > 0 && <View style={{ height: tourRoom(tourHeight) }} testID="ads-tour-room" aria-hidden />}
      </AdScene>
    </AdScroll>
    {tour !== null && <TourCard index={tour} steps={tourSteps} onHeight={setTourHeight} onStep={(next) => {
      if (next >= tourSteps.length) { setTour(null); void AsyncStorage.setItem(tourKey, "1").catch(() => {}); return; }
      setTour(next);
      if (tourSteps[next].step !== step) { setDirection(tourSteps[next].step > step ? "forward" : "back"); setStep(tourSteps[next].step); }
    }} onSkip={() => { setTour(null); void AsyncStorage.setItem(tourKey, "1").catch(() => {}); }} />}
    {modeSwitch && <Sheet title="التحويل إلى الترويج السريع" onClose={() => setModeSwitch(undefined)} footer={
      <View style={styles.group}>
        <AdButton title="حوّلي للسريع" mark="forward" testID="ads-mode-confirm" onPress={() => applyMode(modeSwitch)} />
        <AdButton title="ابقي بالمتقدّم" mark="back" variant="ghost" testID="ads-mode-stay" onPress={() => setModeSwitch(undefined)} />
      </View>
    }><Txt testID="ads-mode-lost">{`بترجعي للخطوات الثلاث. ${quickModeSentence(form)} باقي ما أدخلتِه بيبقى بنفس المسودة، وإذا رجعتِ للمتقدّم قبل ما تطلعي بترجعلكِ.`}</Txt></Sheet>}
    {deleteReview && draftId && <Sheet title={cancelled ? "انلغت المسودة" : "حذف المسودة"} busy={busy}
      onClose={() => { if (cancelled) leaveCancelled(); else setDeleteReview(false); }} footer={
      <View style={styles.group}>
        <AdButton title={cancelled ? "أعيدي المحاولة" : "احذفي المسودة"} mark={cancelled ? "retry" : "cancel"} testID="ads-delete-confirm"
          loading={busy && (operation === "cancel" || operation === "archive")} disabled={busy}
          onPress={async () => {
            setDeleteTried(true);
            const result = await onDelete(draftId);
            if (result === "failed") { notify(false); return; }
            // Cancelled from here on, whatever the archive did: the edits on screen and on the phone are of no use.
            discarded.current = true;
            void AsyncStorage.removeItem(stepKey(draftId)).catch(() => {});
            void dropLocal(owner, [draftId, olderKey(draftId)]);
            if (result === "cancelled") { setCancelled(true); notify(false); return; }
            setDeleteReview(false); onClose();
          }} />
        {cancelled
          ? <AdButton title="اتركيها بالقائمة" mark="back" variant="ghost" testID="ads-delete-leave" disabled={busy} onPress={leaveCancelled} />
          : <AdButton title="تراجعي" mark="back" variant="ghost" testID="ads-delete-back" disabled={busy} onPress={() => setDeleteReview(false)} />}
      </View>
    }>
      <Txt testID="ads-delete-body">{cancelled
        ? "انلغت المسودة، بس ما قدرنا نشيلها من قائمتكِ. أعيدي المحاولة، أو اتركيها ملغاة بالقائمة وأرشفيها بعدين من تفاصيلها."
        : "بتنحذف المسودة من قائمتكِ. ما في حجز أو خصم عليها."}</Txt>
      {/* A failed step keeps the sheet open with its reason (a cancelled draft that could not leave the list says so). */}
      {deleteTried && !busy && !!error && <AdOutcome meaning="problem" label={error} />}
    </Sheet>}
    {exitReview && <Sheet title="الخروج من الإعلان" busy={leaveSaving} onClose={() => setExitReview(false)} footer={
      <View style={styles.group}>
        <AdButton title="أكملي التعبئة" mark="forward" disabled={leaveSaving} onPress={() => setExitReview(false)} />
        {!localFailed && <AdButton title="اخرجي واحتفظي بها على الجهاز" mark="save" variant="secondary" testID="ads-exit-keep"
          loading={leaveSaving} disabled={leaveSaving} onPress={() => void keepAndLeave()} />}
        <AdButton title="اخرجي دون حفظ" mark="back" variant="ghost" testID="ads-exit-discard" disabled={leaveSaving} onPress={leaveWithout} />
      </View>
    }><Txt>{fields.page ? "بنحفظ المسودة على الخادم بعد اختيار الهوية." : "اسم الإعلان لازم يكون حرفين أو أكثر، أو فارغاً، لنحفظ المسودة على الخادم."}
      {localFailed ? " وما قدرنا نحفظها على جهازكِ كمان." : " وهلق فيكِ تحتفظي فيها على جهازكِ وتكمّليها بعدين."}</Txt></Sheet>}
    {leaveFailed && <Sheet title="ما انحفظت تعديلاتكِ على الخادم" busy={leaveSaving} onClose={() => setLeaveFailed(false)} footer={
      <View style={styles.group}>
        <AdButton title="أعيدي المحاولة" mark="retry" testID="ads-leave-retry" loading={leaveSaving} disabled={leaveSaving} onPress={() => void retryLeave()} />
        <AdButton title={localFailed ? "اخرجي دون حفظ" : "اخرجي واحتفظي بها على الجهاز"} mark={localFailed ? "back" : "save"} variant="secondary" testID="ads-leave-keep"
          disabled={leaveSaving} onPress={() => void (localFailed ? leaveWithout() : keepAndLeave())} />
        <AdButton title="ابقي هنا" mark="back" variant="ghost" testID="ads-leave-stay" disabled={leaveSaving} onPress={() => setLeaveFailed(false)} />
      </View>
    }>
      <View style={styles.group}>
        <Txt>{localFailed ? "وما قدرنا نحفظها على جهازكِ كمان، فإذا خرجتِ هلق بتضيع. تحققي من الاتصال وأعيدي المحاولة."
          : "تعديلاتكِ محفوظة على جهازكِ، وبترجعلكِ لما تفتحي الإعلان. تحققي من الاتصال وأعيدي المحاولة."}</Txt>
        {leaveRetried && <AdOutcome meaning="problem" label="لسا ما انحفظت." detail="تحققي من الاتصال وجرّبي مرة ثانية." />}
      </View>
    </Sheet>}
  </View>;
}

/** A name for her list when she leaves it empty: the objective and the day it was started. */
function autoTitle(f: Form) {
  const caption = f.post?.caption.replace(/\s+/g, " ").trim().slice(0, 60);
  return caption && caption.length >= 2 ? caption : `${objectiveInfo[f.objective].title} · ${formatDate(new Date().toISOString())}`;
}
function defaultDestination(platform?: AdPlatform): MessageDestination {
  return platform === "instagram" ? "instagram_direct" : "messenger";
}
function placementsOf(platform?: AdPlatform) {
  return platform === "instagram"
    ? [{ key: "instagram_feed", label: "موجز إنستغرام" }, { key: "instagram_stories", label: "قصص إنستغرام" }, { key: "instagram_reels", label: "ريلز إنستغرام" }]
    : [{ key: "facebook_feed", label: "موجز فيسبوك" }, { key: "facebook_stories", label: "قصص فيسبوك" }, { key: "facebook_reels", label: "ريلز فيسبوك" }];
}

function AutoSaveNote({ state, dirty, savable, kept }: { state: { kind: string; at?: number }; dirty: boolean; savable: boolean; kept: boolean }) {
  // «بنعيد المحاولة» is true now (the retry effect in the wizard), and so is «على جهازكِ» unless the phone failed too.
  const text = state.kind === "saving" ? "جارٍ الحفظ…"
    : state.kind === "failed" ? kept ? "تعذّر الحفظ، محفوظة على جهازكِ وبنعيد المحاولة" : "تعذّر الحفظ، وبنعيد المحاولة"
    : dirty && !savable ? "بنحفظ بعد اختيار الهوية" : state.kind === "saved" && !dirty ? "محفوظة كمسودة" : dirty ? "تغييرات غير محفوظة" : "";
  return <View style={styles.flex} testID="ads-autosave" accessibilityLiveRegion="polite">
    {text ? <Txt kind="caption" tone={state.kind === "failed" ? "danger" : "soft"}>{text}</Txt> : null}
  </View>;
}

function IdentitySection({ identities, platform, setPlatform, value, onChoose, disabled, onConnect, connectingTo, error, linkOnly }: {
  identities: AdPage[]; platform: AdPlatform; setPlatform: (platform: AdPlatform) => void; value: string; onChoose: (page: AdPage) => void;
  disabled: boolean; onConnect: (platform: AdPlatform) => void; connectingTo?: AdPlatform; error: string; linkOnly: boolean;
}) {
  const shown = identities.filter((page) => page.platform === platform);
  return <Card style={styles.group}>
    <Txt kind="heading" accessibilityRole="header">من أي هوية يظهر الإعلان؟</Txt>
    <Segmented label="المنصة" value={platform} onChange={setPlatform} disabled={disabled}
      options={[{ key: "facebook", label: "فيسبوك", testID: "ads-wizard-facebook" }, { key: "instagram", label: "إنستغرام", testID: "ads-wizard-instagram" }]} />
    {shown.length ? <ChoiceCards label="هوية الإعلان" value={value || null}
      onChange={(id) => { const page = shown.find((candidate) => candidate.id === id); if (page) onChoose(page); }}
      options={shown.map((page) => ({ key: page.id, title: page.label, testID: "ads-identity-" + page.id, disabled,
        detail: page.status === "verified" ? "جاهزة للإعلان" : `${pageState[page.status][0]} · الحجز بعد اكتمال التفويض` }))} />
      : <Txt kind="small" tone="soft">{platform === "facebook" ? "ما في صفحة فيسبوك مضافة بعد." : "ما في حساب إنستغرام مهني مضاف بعد."}</Txt>}
    <Button title={connectWording(platform, linkOnly).wizard} icon={Link2} small variant="secondary"
      loading={connectingTo === platform} disabled={disabled || !!connectingTo}
      testID={"ads-wizard-connect-" + platform} onPress={() => onConnect(platform)} />
    {error ? <Txt kind="small" tone="danger">{error}</Txt> : null}
  </Card>;
}

const mediaIcon = { image: Images, video: Film, text: Type, carousel: Images } as const;
function PostPicker({ page, selected, onChoose, disabled }: { page: AdPage; selected: AdPost | null; onChoose: (post: AdPost) => void; disabled: boolean }) {
  const [state, setState] = useState<{ page: string; posts: AdPost[]; next: number | null; synced: string | null; error: string; loading: boolean }>(
    { page: "", posts: [], next: 0, synced: null, error: "", loading: true });
  const color = usePalette();
  const s = usePostStyles();
  const load = useCallback(async (offset: number) => {
    setState((old) => ({ ...old, page: page.id, loading: true, error: "", posts: old.page === page.id && offset ? old.posts : [] }));
    try {
      const result = await readAdPosts(page.id, offset, 6);
      setState((old) => ({ page: page.id, posts: offset ? [...old.posts, ...result.posts] : result.posts, next: result.next_offset, synced: result.synced_at, error: "", loading: false }));
    } catch (reason) {
      setState((old) => ({ ...old, loading: false, error: reason instanceof Error ? reason.message : "تعذّر تحميل المنشورات." }));
    }
  }, [page.id]);
  useEffect(() => { void load(0); }, [load]);
  const own = state.page === page.id;
  return <View style={styles.group} testID="ads-posts">
    <View style={styles.statusRow}>
      <Txt kind="small" tone="soft" style={styles.flex}>منشورات {page.label}</Txt>
      {own && state.synced && <Txt kind="caption" tone="soft">آخر مزامنة {formatDate(state.synced)}</Txt>}
    </View>
    {own && state.posts.map((post) => {
      const active = selected?.meta_post_id === post.meta_post_id;
      const Icon = mediaIcon[post.media_type] ?? Images;
      return <View key={post.meta_post_id} style={[s.post, active && s.postActive, !post.eligible && s.postOff]} testID={"ads-post-" + post.meta_post_id}>
        {post.thumbnail_url ? <Image source={{ uri: post.thumbnail_url }} style={s.thumb} accessibilityIgnoresInvertColors aria-hidden />
          : <View style={[s.thumb, s.thumbEmpty]} aria-hidden><Icon size={20} color={color.inkSoft} /></View>}
        <View style={styles.flex}>
          <Txt kind="small" numberOfLines={2}>{post.caption}</Txt>
          <Txt kind="caption" tone="soft">{formatDate(post.posted_at)}{post.simulated ? " · تجريبي" : ""}</Txt>
          {!post.eligible && post.reason ? <Txt kind="caption" tone="warning">{post.reason}</Txt> : null}
        </View>
        {post.eligible ? <Button title={active ? "مختار" : "روّجي"} small variant={active ? "primary" : "secondary"} disabled={disabled}
          testID={"ads-promote-" + post.meta_post_id} onPress={() => onChoose(post)} /> : <Badge title="غير متاح" tone="neutral" />}
      </View>;
    })}
    {state.loading && <><Skeleton height={72} /><Skeleton height={72} /></>}
    {own && !state.loading && !state.error && !state.posts.length && <Txt kind="small" tone="soft">
      ما في منشورات متزامنة لهالهوية بعد. الصقي رابط المنشور أو ارفعي مادة جديدة.</Txt>}
    {own && state.error ? <View style={styles.group}><AdOutcome meaning="problem" label={state.error} />
      <Button title="أعيدي التحميل" small variant="ghost" onPress={() => void load(0)} /></View> : null}
    {own && !state.loading && state.next !== null && state.posts.length > 0 && <Button title="عرض منشورات أقدم" small variant="ghost" testID="ads-posts-more"
      onPress={() => void load(state.next ?? 0)} />}
  </View>;
}

function ObjectiveCards({ objectives, value, onChange, disabled }: { objectives: AdObjective[]; value: AdObjective; onChange: (objective: AdObjective) => void; disabled: boolean }) {
  const color = usePalette();
  return <ChoiceCards label="هدف الإعلان" value={value} onChange={onChange} options={objectives.map((key) => {
    const Icon = objectiveIcons[key];
    return { key, title: objectiveInfo[key].title, detail: "الأنسب لـ: " + objectiveInfo[key].example, disabled, testID: "ads-objective-" + key,
      icon: <Icon size={19} color={color.brand} aria-hidden /> };
  })} />;
}

function QuickReplies({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  const rows = [...value, "", "", ""].slice(0, 3);
  return <View style={styles.group}>
    <Txt kind="small" tone="soft">ردود سريعة (اختياري)</Txt>
    {rows.map((reply, i) => <Field key={i} label={`الرد ${i + 1}`} hideLabel placeholder={["شو السعر؟", "في توصيل؟", "بدي أطلب"][i]} value={reply} maxLength={40}
      onChangeText={(text) => { const next = [...rows]; next[i] = text; onChange(next.filter((item, index) => item || index < next.length - 1)); }} />)}
  </View>;
}

function RegionPicker({ value, onChange, error, disabled }: { value: string; onChange: (value: string) => void; error: string; disabled: boolean }) {
  const chosen = value.split(/[،,]/).map((part) => part.trim()).filter(Boolean);
  const toggle = (name: string) => onChange((chosen.includes(name) ? chosen.filter((item) => item !== name) : [...chosen, name]).join("، "));
  return <View style={styles.group}>
    <View style={styles.wrap}>{regionSuggestions.map((name) => <Chip key={name} title={name} active={chosen.includes(name)} disabled={disabled}
      testID={"ads-region-" + name} onPress={() => toggle(name)} />)}</View>
    <Field label="المنطقة المستهدفة" hint="اختاري من الاقتراحات أو اكتبي مدينة أو منطقة" testID="ads-region" value={value} maxLength={120}
      error={error || undefined} onChangeText={onChange} />
  </View>;
}

function DurationPicker({ value, max, onChange, error, disabled }: { value: string; max: number; onChange: (value: string) => void; error: string; disabled: boolean }) {
  const choices = durationChoices.filter((n) => n <= max);
  const [custom, setCustom] = useState(() => !!value && !choices.includes(Number(value)));
  return <View style={styles.group}>
    <Txt kind="small" tone="soft">المدة</Txt>
    <View style={styles.wrap}>
      {choices.map((n) => <Chip key={n} title={`${n} أيام`} radio grow active={!custom && value === String(n)} disabled={disabled} testID={"ads-days-" + n}
        onPress={() => { setCustom(false); onChange(String(n)); }} />)}
      <Chip title="مدة أخرى" radio grow active={custom} disabled={disabled} testID="ads-days-custom" onPress={() => setCustom(true)} />
    </View>
    {custom && <Field label="المدة بالأيام" testID="ads-duration" value={value} keyboardType="number-pad" ltr maxLength={3} hint={`من يوم إلى ${max} يوماً`}
      error={error || undefined} onChangeText={onChange} />}
    {!custom && error ? <Txt kind="small" tone="danger">{error}</Txt> : null}
  </View>;
}

function ProductLink({ catalog, value, onChoose }: { catalog: Catalog; value: string | null; onChoose: (product: Catalog["products"][number] | null) => void }) {
  const [search, setSearch] = useState<string | null>(null);
  const product = catalog.products.find((item) => item.id === value);
  const matches = search === null ? [] : catalog.products.filter((item) => item.name.includes(search.trim())).slice(0, 5);
  return <View style={styles.group}>
    {product ? <View style={styles.statusRow}><Txt kind="small" style={styles.flex}>المنتج المرتبط: {product.name}</Txt>
      <Button title="إزالة" small variant="ghost" onPress={() => onChoose(null)} /></View>
      : <Button title={search === null ? "اربطي الإعلان بمنتج (اختياري)" : "إغلاق البحث"} small variant="ghost" onPress={() => setSearch((old) => old === null ? "" : null)} />}
    {search !== null && <>
      <Field label="اسم المنتج" value={search} onChangeText={setSearch} />
      {matches.map((item) => <Button key={item.id} title={item.name} small variant="ghost" onPress={() => { onChoose(item); setSearch(null); }} />)}
      {!matches.length && <Txt kind="small" tone="soft">لا منتجات مطابقة.</Txt>}
    </>}
  </View>;
}

/** The live money card: every figure comes from the server's price (smallest unit, fixed rounding). */
function MoneyCard({ price, loading, error, hidden, waiting, onAdjust, onRetry }: {
  price?: AdPrice; loading: boolean; error: string; hidden: boolean; waiting: boolean; onAdjust: () => void; onRetry: () => void;
}) {
  // Figures are isolated left to right, so a negative balance keeps its minus beside the number inside Arabic text.
  const show = (value: number, unit: string) => hidden ? "••••" : `\u2066${formatAmount(value)}\u2069 ${unit}`;
  // On a narrow phone or with larger text, each figure takes its own line under its label.
  const { width, fontScale } = useWindowDimensions();
  const textScale = useTextScale();
  const narrow = width / (Math.max(fontScale, 1) * textScale) < 360;
  const color = usePalette();
  return <View testID="ads-money"><Card style={styles.group}>
    <View style={styles.statusRow}>
      <Txt kind="heading" accessibilityRole="header" style={styles.flex}>ملخص الدفع</Txt>
      {loading && <Txt kind="caption" tone="soft">جارٍ الحساب…</Txt>}
    </View>
    {waiting && !price ? <Txt kind="small" tone="soft">حددي الميزانية والمدة ليظهر السقف والرسوم والرصيد بعد الحجز.</Txt> : null}
    {error ? <View style={styles.group}><AdOutcome meaning="problem" label={error} /><Button title="أعيدي الحساب" small variant="ghost" onPress={onRetry} /></View> : null}
    {!price && loading && <><Skeleton height={20} /><Skeleton height={20} /><Skeleton height={20} /></>}
    {price && <View style={[styles.group, loading && styles.stale]} accessibilityLiveRegion="polite">
      <Row stacked={narrow} selectable numeric label={price.budget_type === "daily" ? `ميزانية Meta لـ ${price.duration_days} أيام` : "ميزانية Meta الإجمالية"} ltr
        value={price.budget_type === "daily" ? `${formatAmount(price.daily_budget ?? 0)} × ${price.duration_days} = ${formatAmount(price.provider_budget)} ${price.provider_currency}`
          : `${formatAmount(price.provider_budget)} ${price.provider_currency}`} />
      <Row stacked={narrow} selectable numeric label="سعر الصرف المثبت" value={`1 ${price.provider_currency} = ${formatAmount(price.fx_rate)} ${price.wallet_currency}`} ltr />
      <Row stacked={narrow} selectable numeric label="ميزانية الإعلان بعملة محفظتكِ" value={show(price.media_budget, price.wallet_currency)} />
      <Row stacked={narrow} selectable numeric label={`رسوم الخدمة (${formatAmount(Math.round(price.fee_rate * 10000) / 100)}٪)`} value={show(price.fee, price.wallet_currency)} />
      {price.tax_rate > 0 && <Row stacked={narrow} selectable numeric label={`الضريبة (${formatAmount(Math.round(price.tax_rate * 10000) / 100)}٪)`} value={show(price.tax, price.wallet_currency)} />}
      <View style={[styles.divider, { backgroundColor: color.line }]} />
      <Row stacked={narrow} selectable numeric label="سقف الخصم" value={show(price.total, price.wallet_currency)} strong tone="brand" />
      <Row stacked={narrow} selectable numeric label="رصيدكِ المتاح" value={show(price.balance, price.wallet_currency)} />
      <Row stacked={narrow} selectable numeric label="المتاح بعد الحجز" value={show(price.after_hold, price.wallet_currency)} tone={price.after_hold < 0 ? "danger" : "success"} />
      <Txt kind="caption" tone="soft">صالح حتى {formatDate(price.expires_at)}. بنحجز السقف فقط، وبنخصم الصرف الفعلي عند الإقفال، والباقي بيرجع لرصيدكِ. ما في خصم فوق السقف.</Txt>
      {price.shortfall > 0 && <View style={styles.group}>
        <AdOutcome meaning="attention" label={`ينقصكِ ${show(price.shortfall, price.wallet_currency)} للحجز`} detail="خففي الميزانية أو المدة، أو اشحني رصيدكِ." />
        <AdButton title="عدّلي الميزانية" mark="back" variant="secondary" small testID="ads-adjust-budget" onPress={onAdjust} />
      </View>}
    </View>}
  </Card></View>;
}

type TourStep = { step: number; title: string; body: string };
function tourScript(mode: AdDraft["mode"]): TourStep[] {
  return mode === "quick" ? [
    { step: 0, title: "الهوية", body: "اختاري صفحة فيسبوك أو حساب إنستغرام. لو لسا قيد التفويض، فيكِ تكملي والحجز بيصير بعدين." },
    { step: 0, title: "المادة", body: "روّجي منشوراً موجوداً بكبسة «روّجي»، أو الصقي رابطه، أو ارفعي صورة أو فيديو جديد." },
    { step: 1, title: "الهدف", body: "كل بطاقة بتقلكِ الأنسب لشو. الحقول تحتها بتتغير حسب الهدف." },
    { step: 2, title: "الجمهور والميزانية", body: "اختاري المنطقة، والميزانية اليومية بالشريط أو بالرقم، والمدة." },
    { step: 2, title: "ملخص الدفع", body: "السقف والرسوم والرصيد بعد الحجز بيتحدثوا مباشرة. الجولة بتوقف هون: الإرسال والحجز قراركِ أنتِ." },
  ] : [
    { step: 0, title: "الهدف والهوية", body: "ابدئي بالهدف، وبعدين الهوية اللي بيظهر منها الإعلان." },
    { step: 1, title: "الجمهور والمواقع", body: "المنطقة والجمهور ومواضع الظهور والجدولة. بدون اختيار مواضع بتختار Meta الأنسب." },
    { step: 2, title: "الميزانية والجدولة", body: "يومية أو إجمالية، والمدة، وملخص الدفع المباشر." },
    { step: 3, title: "المادة والإرسال", body: "اختاري المنشور أو المادة وشوفي المعاينة. الجولة بتوقف هون قبل أي إجراء مالي." },
  ];
}

/** The room under a step's last action while the tour card floats over the bottom: the card's height and its offset
 * from the bottom (the step's gap before this room and its bottom padding add the clearance above the card). */
const tourRoom = (height: number) => height + space.lg;
function TourCard({ index, steps, onStep, onSkip, onHeight }: { index: number; steps: TourStep[]; onStep: (next: number) => void; onSkip: () => void;
  onHeight: (height: number) => void }) {
  const s = usePostStyles();
  const item = steps[index];
  return <View style={s.tour} testID="ads-tour" accessibilityViewIsModal accessibilityLiveRegion="polite"
    onLayout={(e) => onHeight(e.nativeEvent.layout.height)}>
    <View style={styles.statusRow}>
      <Txt kind="caption" tone="soft" style={styles.flex}>{index + 1} من {steps.length}</Txt>
      <Button title="تخطي الجولة" small variant="ghost" testID="ads-tour-skip" onPress={onSkip} />
    </View>
    <Txt kind="heading">{item.title}</Txt>
    <Txt kind="small">{item.body}</Txt>
    <View style={styles.wrap}>
      {index > 0 && <Button title="السابق" small variant="ghost" onPress={() => onStep(index - 1)} />}
      <Button title={index === steps.length - 1 ? "انتهت الجولة" : "التالي"} small testID="ads-tour-next" onPress={() => onStep(index + 1)} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  body: { paddingBottom: space.lg, gap: space.lg },
  group: { gap: space.md },
  wrap: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  flex: { flex: 1, minWidth: 0 },
  statusRow: { ...rtlRow, gap: space.sm, minHeight: 32 },
  summaryRow: { ...rtlRow, gap: space.sm, alignItems: "flex-start" },
  capLine: { gap: 2 },
  stale: { opacity: 0.6 },
  divider: { height: StyleSheet.hairlineWidth },
});

const usePostStyles = themedStyles((color, corners) => StyleSheet.create({
  post: { ...rtlRow, gap: space.md, padding: space.sm, borderRadius: corners.md, ...continuous, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  postActive: { borderColor: color.brand, borderWidth: 1.5, backgroundColor: color.brandSoft },
  postOff: { opacity: 0.75 },
  thumb: { width: 56, height: 56, borderRadius: corners.sm, ...continuous, backgroundColor: color.surfaceAlt },
  thumbEmpty: { alignItems: "center", justifyContent: "center" },
  tour: { position: "absolute", left: space.lg, right: space.lg, bottom: space.lg, padding: space.lg, gap: space.sm, borderRadius: corners.lg,
    ...continuous, backgroundColor: color.surface, borderWidth: 1, borderColor: color.brand, ...shadow.raised },
  // A row-sized tint target: the pressed tint reaches a little past the words instead of hugging them.
  summaryHead: { ...rtlRow, justifyContent: "space-between", minHeight: 44, marginHorizontal: -space.sm, paddingHorizontal: space.sm,
    borderRadius: corners.sm, ...continuous },
}));
