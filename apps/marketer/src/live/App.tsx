import { SalesLeaderHome } from "./management/LeaderHome";
import { destination } from "./AccountDownloadPolicy";
import { AccountDownload, finishDownload, requestedDownload } from "./AccountDownload";
import { PersonalShop } from "./screens/PersonalShop";
import { personalOrders } from "./personalOrders";
import { personalShopOpen } from "./personalAccess";
import { watchSalesWindow } from "./windowHealth";
import { DiagnosticBoundary } from "../diagnostics";
import { supervisorApp } from "./variant";
import { sharedSalesWeb } from "./salesPlatform";
import { supervisorWorkspace } from "./web/salesAccess";
import { activeSupervisor, sellerWorkspace } from "./supervisor/storefront";
import type { SupervisorSession } from "./supervisor/data";
import { SupervisorApp, SupervisorWaiting } from "./supervisor/SupervisorApp";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  BackHandler,
  Platform,
  ScrollView,
  View,
} from "react-native";
import { useFonts } from "expo-font";
import { installWebFontFallback } from "../design/webFontFallback";
import { installEnteringCleanup } from "./web/enteringCleanup";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { Chrome, ChromeTop } from "../design/Chrome";
import { ThemeProvider, usePalette } from "../design/Theme";
import { StatePanel } from "@naturecare/ui";
import { KitBridge } from "../design/KitBridge";
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { createClient, type Session } from "@supabase/supabase-js";
import { appTiming, client, server, service, ServerError, rpc } from "./api";
import { photoScope, REFERENCE_MS, rewardScope, resetSalesReferences } from "./referenceReads";
import { type Catalog, type Profile, type Order } from "./model";
import { Banner, Button, Txt } from "../design/kit";
import { ChevronRight, ShoppingBag } from "lucide-react-native";
import { IconButton } from "./storefront/controls";
import { AdsEntry } from "./ads/Presentation";
import { AdsRootEntry } from "./ads/AdsRootEntry";
import { adsMetaHandoff } from "./ads/metaHandoff";
import { legacyVaultCleared, requestDurableStorage, vault, vaultIsEphemeral } from "./vault";
import { criticalEntry } from "./vaultCore";
import { keepsSnapshot } from "./authStatus";
import { cachedWorkspaceUsable, createCopyFollowUp, createWaitRetries, createWorkspaceRequests, fillParts, finishPart, idleParts, roleConfirmed, startParts, workspaceSessionId, type ConfirmedRole, type WorkspacePart, type WorkspaceParts, type WorkspaceReloadOptions } from "./workspaceLoad";
import { readStorefrontOptions, type InvestLayout, type StorefrontOptions } from "./storefront/preferences";
import { color, space } from "../design/tokens";
import { WEB_COLUMN } from "../design/webColumn";
import { defaultAppearance, readAppearance, type AppearanceOptions } from "../design/appearance";
import { ShellTemplate } from "./storefront/LoadingTemplates";
import { CatalogSkeleton } from "./storefront/CatalogSkeleton";
import { BrandLoading } from "../design/BrandLoading";
import { Shell } from "./Shell";
import { plusPlaceKey } from "./plus/place";
import { forgetPlusPlace } from "./screens/Programme";
import { LeaderInvestEntry } from "./invest/Hub";
import { InvestRoot } from "./invest/InvestRoot";
import { forgetInvest } from "./invest/session";
import { forgetGoals, useResource } from "./goals/useResource";
import { loadChallengesPage } from "./goals/ChallengeParts";
import { LeaderHome } from "./goals/LeaderHome";
import { loadGoalsHome } from "./goals/api";
import { leaderDestinations, leaderMasked } from "./goals/leaderGoals";
import { UpdateNotice, UpdateProvider } from "./updates/Updates";
import { tracking } from "./tracking";
import { observeFollowTaps } from "./supervisor/FollowOrder";
import { push } from "./push";
import { AccessGate } from "./AccessGate";
import { AccountLoadError, ChangePasswordScreen, WaitingScreen } from "./AuthScreen";
import { reportInstallationOnce, syncCampaigns } from "./programme";
import { boundaryFired, catalogueStart, confirmedKey, confirmedStamp, copyAtCursor, createResumeGate, createSyncCursors, keptAt, keptCursor, nextChangeTimer, readWorkspace, unchangedWorkspace } from "./workspaceSync";
import { acceptSyncedLabels, confirmSyncedLabels, forgetAvailabilityCatalogue } from "./storefront/availabilityService";
import { stateFromCatalog, type CatalogueState, type LabelState } from "./catalogueSync/merge";
import { CATCH_UP, failedWaitPlan, nextWaitPlan, type WaitPlan } from "./catalogueSync/sync";
import { completedEntry } from "./transitionAccess";
import { AuthPages, SessionEntry } from "./AuthPages";
import { OtpScreen } from "./OtpScreen";
import { otp, sessionCheck, trustKey } from "./otpService";
import { PreviewTools } from "./preview/PreviewTools";
import { clearUnlock, confirmOnDevice, disableBiometricLogin, enableBiometricLogin, hasBiometricLogin, noLocks, unlockBiometricLogin, webReviewLocks, type LocalLocks } from "./authProtection";
import { completeGoogleReturn, forgetGoogleSettings, googleAvailable, googleError, GoogleCancelled, GoogleReturnError, googleReturnPending, holdGoogleLinkResult, signInWithGoogle, takeGoogleLinkResult } from "./google";
import { loginError, sessionError } from "./authErrors";
import type { AuthNotice } from "./AuthScreen";
import { SessionNotice } from "./SessionNotice";
import { finishBoot, paintBrowserChrome } from "./web/pwa";
import { InstallInvite } from "./web/InstallInvite";
import { PushSheetHost } from "./web/PushSheet";
import { validateSyrianMobile } from "./syrianMobile";
void SplashScreen.preventAutoHideAsync().catch(() => undefined);
/** Shown once on the sign-in page of a browser that had a session in the earlier vault (vault.web.ts). */
const VAULT_UPDATED = "حدّثنا طريقة حفظ دخولك على هذا المتصفح لتبقي مسجّلة بعد إغلاقه وفي كل نافذة. ادخلي مرة واحدة الآن، ولن نطلب ذلك مجدداً على هذا الجهاز.";
const VAULT_ORDERS = "إن كان لديكِ طلب محفوظ دون اتصال، فراجعي «طلباتي» بعد الدخول.";
/** A browser that refuses storage (Safari's «Block All Cookies», some private windows): said on the sign-in page. */
const STORAGE_BLOCKED = "هذا المتصفح يمنع حفظ الدخول، فستحتاجين إلى الدخول في كل مرة تفتحين فيها التطبيق. للبقاء مسجّلة، اسمحي بحفظ البيانات من إعدادات المتصفح.";
const GOOGLE_LINKED = "رُبط حساب Google. يمكنك الدخول به من شاشة تسجيل الدخول.";
/** Runs once when it appears (after the sibling Shell read its first state). */
function OnMount({ run }: { run: () => void }) {
  const first = useRef(run);
  useEffect(() => { first.current(); }, []);
  return null;
}
/** Her phone, the name she signs in with (accounts are <phone>@sales.naturecare.local), for the password manager. */
const phoneOf = (session: Session | null) => session?.user.email?.split("@")[0] ?? "";
type Snapshot = { profile: Profile; catalog: Catalog; orders: Order[] };
/** `catalogue`: the change-only sync's cursor and labels (catalogueSync/), absent in a copy of an earlier version. */
type CatalogueMeta = { cursor: string | null; labels: LabelState | null; nextChangeAt: string | null };
const catalogueMeta = (state: CatalogueState): CatalogueMeta => ({ cursor: state.cursor, labels: state.labels, nextChangeAt: state.nextChangeAt });
type CachedWorkspace = { supervisorSale?: boolean; at: number; sessionId?: string; snapshot: Snapshot; catalogue?: CatalogueMeta | null; cursor?: string | null };
/** What the copy on the phone was written from, compared part by part before the next write (unchangedWorkspace). */
type SavedWorkspace = Snapshot & { sessionId: string | undefined; supervisorSale: boolean; labels: LabelState | null };
const cacheKey = (owner: string) => "workspace." + owner;
/** Per account: when the catalogue and the full order history were last read, and the day of the installation report
 *  (workspaceSync.ts). Forgotten with the account. */
const syncCursors = createSyncCursors(vault);
/** The same object when its contents did not change, so nothing downstream re-renders or is written again. */
const same = <T,>(previous: T | undefined, next: T): T => (previous !== undefined && JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
const empty: Catalog = {
  categories: [],
  products: [],
  provinces: [],
  areas: [],
};
/** A part that could not load says so in its own region, with a retry there. */
function partProblem(part: WorkspacePart, problem: unknown) {
  const what = part === "catalog" ? "المنتجات" : "الطلبات";
  return problem instanceof ServerError && !problem.connection && problem.message
    ? problem.message : `تعذّر تحميل ${what}. تحققي من الاتصال ثم أعيدي المحاولة.`;
}
function Home() {
  useEffect(observeFollowTaps, []);
  const [downloadRequested, setDownloadRequested] = useState(requestedDownload);
  const downloadRef = useRef(downloadRequested);
  const [downloadProof, setDownloadProof] = useState<{ owner: string; profile: Profile; at: number; promoted: boolean }>();
  const [session, setSession] = useState<Session | null>(null),
    [authReady, setAuthReady] = useState(false),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const passwordLogin = useRef(false);
  const [cachedAt, setCachedAt] = useState<number>();
  const [savedLogin, setSavedLogin] = useState(false);
  const [googleSignupUser, setGoogleSignupUser] = useState<string | null>(null);
  const [biometricReady, setBiometricReady] = useState(false);
  const [preferPassword, setPreferPassword] = useState(false);
  const biometricOwner = useRef<string | undefined>(undefined);
  const [locks, setLocks] = useState<LocalLocks | null>(null);
  const [locked, setLocked] = useState(false);
  const [gateAppearance, setGateAppearance] = useState<AppearanceOptions>(defaultAppearance);
  const sessionRef = useRef<Session | null>(null);
  const sessionId = useMemo(() => workspaceSessionId(session?.access_token), [session?.access_token]);
  const currentSessionId = useRef<string | undefined>(undefined);
  const lockRef = useRef(noLocks);
  const [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  // A message for the sign-in page that is not about her last attempt (the session ended, Google came back, the
  // browser's vault was updated); a message in the signed-in app (Google linked from «حسابي»).
  const [notice, setNotice] = useState<AuthNotice | null>(null);
  const [sessionNotice, setSessionNotice] = useState<AuthNotice | null>(null);
  const [googleOpening, setGoogleOpening] = useState(false);
  const [googleReturning, setGoogleReturning] = useState(googleReturnPending);
  const [signupGoogleNotice, setSignupGoogleNotice] = useState("");
  const signupLink = useRef<string | null>(null);
  // Two-factor sign-in (owner's request, 9 December 2026): a new session waits for its code before her account is read.
  // Right after sign-up or a reset the code she just confirmed counts instead (its ticket is claimed for the session).
  const [otpGate, setOtpGate] = useState<{ phone: string | null } | null>(null);
  const [gateLeaving, setGateLeaving] = useState(false);
  const claimTicket = useRef<string | null>(null);
  const existingProof = useRef(false);
  // «تحديث الحالة» on the approval waiting screen: its own waiting state and the time of the last answer.
  const [refreshing, setRefreshing] = useState(false);
  const [checkedAt, setCheckedAt] = useState<number>();
  // A refresh that could not reach the server, and the last time her account was read successfully (sign-in counts).
  const [failedAt, setFailedAt] = useState<number>();
  const [loadedAt, setLoadedAt] = useState<number>();
  // «إعادة تحميل الحساب» when the account could not be read at all: its own waiting state, not the sign-in flag.
  const [retrying, setRetrying] = useState(false);
  // A browser that refuses storage keeps the session in memory only: the sign-in page says so (vault.web.ts).
  const [ephemeral, setEphemeral] = useState(false);
  // Where the signed-in app opens after Google came back to «حسابي › الأمان» (production web).
  const [landing, setLanding] = useState<"settings">();
  const snapshotRef = useRef<Snapshot | null>(null);
  useEffect(() => { snapshotRef.current = snapshot; }, [snapshot]);
  const owner = useRef(""), signing = useRef(false);
  const [workspaceRequests] = useState(createWorkspaceRequests);
  // The last successful load (any kind), for the return-to-the-app gate; what was last written to the phone.
  const lastSyncAt = useRef<number | undefined>(undefined);
  // `at`: the time written into that copy; `written`: the vault took it (a confirmation stamp names only such a copy).
  const savedWorkspace = useRef<{ owner: string; record: SavedWorkspace; at: number; written: boolean } | undefined>(undefined);
  // The parts the server last answered for the account, kept as they land (the rendered snapshot reaches snapshotRef only
  // after a commit): what a light sync keeps or merges into.
  const confirmed = useRef<{ owner: string; catalog?: Catalog; orders?: Order[] }>({ owner: "" });
  // The change-only catalogue sync's state for the account (catalogueSync/merge.ts): her cards by key, their order, the
  // top-level keys, the cursor and the availability labels. Each sync asks only what changed since the cursor.
  // `at`: when the server last confirmed the catalogue at that cursor (a wide event's wait confirms nothing).
  const catalogueSync = useRef<{ owner: string; state: CatalogueState; at: number } | null>(null);
  // The catalogue's next offer, campaign or collection boundary (a foreground sync then, catalogue-delta spec §10.3).
  const [nextChangeAt, setNextChangeAt] = useState<string | null>(null);
  const [changeTick, setChangeTick] = useState(0);
  // The server's clock minus the phone's, from the last sync's answer: the boundary timer plans on the server's clock.
  const clockOffset = useRef(0);
  const changeFired = useRef<string | null>(null);
  // A wide event's page not ready yet (catalogueSync/sync.ts `wait`): the next try of the catalogue, and how many in a row,
  // and the retries' timer (workspaceLoad.ts createWaitRetries). Kept out of React state: a retry that brings nothing new
  // re-renders nothing (review of the app, acceptance round 5: the storefront re-rendered every 2-3 s for five minutes).
  const waitPlan = useRef<WaitPlan | null>(null);
  const waitRetries = useRef<ReturnType<typeof createWaitRetries> | null>(null);
  // The one ask after the copy of several pages is written (workspaceLoad.ts createCopyFollowUp).
  const copyFollowUp = useRef(createCopyFollowUp());
  // When the server last confirmed the prices on screen, while they wait for a new confirmation: the copy kept on the
  // phone until the server answers, a wide event being prepared, a check that got no answer, several pages read one after
  // the other until the ask that follows them is answered in one. Undefined: confirmed. The
  // shell says so (PriceCheckNotice), and never gives them the time of a sync that did not confirm them.
  const [unconfirmedAt, setUnconfirmedAt] = useState<number>();
  const [resumeGate] = useState(() => createResumeGate());
  // When the return's light sync landed: the shell moves every lane with it, as for its own syncs (workspaceSync.ts).
  const [resumedAt, setResumedAt] = useState<number>();
  // What is on screen for the account, per part (workspaceLoad.ts): a part shown is never sent back to its template, and
  // `kept` names the copy kept on the phone while the server has not confirmed it.
  const shown = useRef<{ owner: string; catalog: boolean; orders: boolean; kept?: number }>({ owner: "", catalog: false, orders: false });
  const [parts, setParts] = useState<WorkspaceParts>(idleParts);
  // The role the server confirmed in this run: the copy kept on the phone may name an older one (workspaceLoad.ts).
  const [confirmedRole, setConfirmedRole] = useState<ConfirmedRole>();
  const loadWorkspace = useCallback(async (signal: AbortSignal, options?: WorkspaceReloadOptions) => {
    const user = owner.current;
    if (!user) return;
    const id = currentSessionId.current;
    const current = () => !signal.aborted && user === owner.current && id === currentSessionId.current;
    const onScreen = () => (shown.current.owner === user ? shown.current : { owner: user, catalog: false, orders: false, kept: undefined });
    let cache: Promise<CachedWorkspace | null> | undefined;
    // The copy carries the time the server last confirmed it (its stamp), not only the time it was written.
    const getCache = () => (cache ??= Promise.all([
      vault.get<CachedWorkspace>(cacheKey(user)).catch(() => null), vault.get<unknown>(confirmedKey(user)).catch(() => null),
    ]).then(([kept, stamp]) => (kept && typeof kept.at === "number" ? { ...kept, at: keptAt(kept, stamp), cursor: keptCursor(kept, stamp) } : kept)));
    // The copy kept on the phone becomes the sync's starting point: the next sync asks only what changed since its
    // cursor (a relaunch is a delta, not a full download), and its labels are shown with it.
    const adoptKept = (kept: CachedWorkspace) => {
      if (catalogueSync.current?.owner === user) return;
      const meta = kept.catalogue ?? null;
      catalogueSync.current = { owner: user, state: stateFromCatalog(kept.snapshot.catalog, kept.cursor ?? null, meta?.labels ?? null, meta?.nextChangeAt ?? null), at: kept.at };
      setUnconfirmedAt(kept.at);
      // As old as the copy: the notice that the labels may have changed stays until a sync confirms them.
      if (meta?.labels) acceptSyncedLabels(meta.labels, kept.at);
    };
    // One catalogue sync (catalogueSync/sync.ts) from what she holds: the state of the last sync, or the catalogue on
    // screen with no cursor (a complete set follows). Its labels go to the availability labels; a server without the sync
    // is read the old way, and the labels then keep their own read.
    // `retry`: a wide event's wait retry (the wait timer below), which never starts a wait budget of its own.
    const syncCatalog = async (light: boolean, sale: boolean, retry = false): Promise<Catalog> => {
      const known = () => (catalogueSync.current?.owner === user ? catalogueSync.current.state : null);
      const onScreen = () => (confirmed.current.owner === user ? confirmed.current.catalog : undefined);
      // Nothing held yet: the copy on the phone gives its cursor even when it is not shown (read slower than the
      // profile, an unverified session, the supervisor's shared web), so a relaunch asks only what changed.
      const kept = !known() && !onScreen() ? await getCache().catch(() => null) : null;
      if (!current()) throw Object.assign(Error("Request cancelled"), { name: "AbortError" });
      const start = catalogueStart({ held: known(), onScreen: onScreen(), kept, supervisorSale: sale });
      const follow = copyFollowUp.current, started = Date.now();
      follow.started();
      const out = await service.catalogueSync(start, { supervisorSale: sale, signal, light }).catch((problem: unknown) => { follow.failed(); throw problem; });
      // Several pages: all of them are right as of the moment the first was asked for, and one more ask is owed.
      const several = out.mode !== "wait" && out.stats.pages > 1;
      const copied = follow.landed(several);
      if (current()) {
        const before = catalogueSync.current?.owner === user ? catalogueSync.current.at : kept?.at;
        catalogueSync.current = { owner: user, state: out.state, at: out.mode === "wait" && before !== undefined ? before : several ? started : Date.now() };
        setUnconfirmedAt(out.mode === "wait" || several ? catalogueSync.current.at : undefined);
        // A wait retry that brought no new label draws none again: only the time they were confirmed moves.
        if (retry && out.state.labels === start.labels) { if (out.mode !== "legacy") confirmSyncedLabels(out.state.labels); }
        else acceptSyncedLabels(out.mode === "legacy" ? null : out.state.labels);
        if (out.clockOffset !== null) clockOffset.current = out.clockOffset;
        setNextChangeAt(out.state.nextChangeAt);
        // A wait: its narrow parts are on screen and her cursor kept; the same sync is asked again after the server's
        // hint, in a row until WAIT.budget of waiting is spent (only an event starts another). Any other answer ends it.
        waitPlan.current = nextWaitPlan(waitPlan.current, out, retry, Math.random, copied);
        waitRetries.current?.plan(waitPlan.current ? waitPlan.current.delay : null);
        if (several && !waitPlan.current) follow.spent();
      }
      return out.state.catalog;
    };
    const keepCopy = (record: SavedWorkspace, meta: CatalogueMeta | null, at: number) => {
      const entry = { owner: user, record, at, written: false };
      savedWorkspace.current = entry;
      const follow = copyFollowUp.current, pages = follow.writing();
      // Do not persist team codes, pending applications or team permissions in the sales cache.
      void vault.set(cacheKey(user), { at, sessionId: record.sessionId, supervisorSale: record.supervisorSale,
        snapshot: { profile: { ...record.profile, supervision: undefined }, catalog: record.catalog, orders: record.orders }, catalogue: meta })
        .then(() => { entry.written = true; }).catch(() => {})
        .then(() => {
          // The copy of several pages took its time: one more ask, unless one is out or planned already.
          if (!follow.ended(pages) || user !== owner.current || follow !== copyFollowUp.current || waitPlan.current) return;
          waitPlan.current = CATCH_UP;
          waitRetries.current?.plan(CATCH_UP.delay);
        });
    };
    // A wide event's wait retry (the wait timer below): the catalogue sync alone, from the state held for her, on the
    // storefront of the workspace on screen, and only its catalogue lands. No session check, profile, orders or sync
    // cursors (it never counts toward ORDERS_FULL_EVERY): the event that started the wait read those. The retry that ends
    // the wait writes the copy on the phone, with the orders that event read. A retry that lost its answer is asked again within
    // the same budget (failedWaitPlan); a refused one ends the wait, and the next event asks again.
    if (options?.waitRetry) {
      const held = catalogueSync.current?.owner === user ? catalogueSync.current.state : null;
      const profile = snapshotRef.current?.profile;
      const parts = onScreen();
      if (!held || !profile || downloadRef.current || !parts.catalog || parts.kept !== undefined) {
        if (current()) { waitPlan.current = null; waitRetries.current?.plan(null); }
        return;
      }
      // The storefront the load below syncs: the supervisor's shared sale or hers; the leaders' shop its own.
      const sale = supervisorWorkspace(supervisorApp, sharedSalesWeb, profile.role);
      const storefront = sellerWorkspace(sale, profile) ? sale : supervisorApp;
      const catalog = await syncCatalog(true, storefront, true).catch((problem: unknown) => {
        if (current()) {
          waitPlan.current = failedWaitPlan(waitPlan.current, problem, Math.random);
          waitRetries.current?.plan(waitPlan.current ? waitPlan.current.delay : null);
          setUnconfirmedAt(catalogueSync.current?.at);
        }
        throw problem;
      });
      if (!current()) return;
      if (confirmed.current.owner === user && confirmed.current.catalog !== undefined) confirmed.current = { ...confirmed.current, catalog };
      setSnapshot((s) => (s && s.catalog !== catalog ? { ...s, catalog } : s));
      // The event is over: until now the copy was hers at the cursor before it (copyAtCursor). As old as its orders.
      const ended = catalogueSync.current, saved = savedWorkspace.current;
      if (ended?.owner === user && !ended.state.wait && saved?.owner === user) {
        const at = lastSyncAt.current ?? ended.at;
        // The sync that follows a set of several pages usually finds nothing: the copy just written stays (its stamp takes
        // the new cursor), so a first download is not written twice.
        if (unchangedWorkspace(saved.record, { ...saved.record, profile, catalog, labels: ended.state.labels })) {
          const stamp = confirmedStamp(saved, at, ended.state.cursor);
          if (stamp) void vault.set(confirmedKey(user), stamp).catch(() => {});
          copyFollowUp.current.unchanged();
        } else keepCopy({ ...saved.record, profile, catalog, labels: ended.state.labels }, catalogueMeta(ended.state), at);
      }
      return;
    }
    if (downloadRef.current) { setDownloadProof(undefined); fail(""); }
    // The ordinary workspace predates this session RPC and supports legacy servers.
    // The download path needs an explicit decision, even on a partially upgraded server.
    const checkGate = async () => {
      if (!downloadRef.current) return sessionCheck(signal);
      const rejected = () => new ServerError("تعذّر تأكيد جلسة التنزيل. أعيدي فتح الحساب وحاولي من جديد.", false);
      if (!id) throw rejected();
      const answer = await rpc<{ otp_required?: unknown; phone?: unknown } | null>("marketer_session_check", {}, signal)
        .catch(() => { throw rejected(); });
      if (!answer || typeof answer.otp_required !== "boolean") throw rejected();
      return { otp_required: answer.otp_required, phone: typeof answer.phone === "string" ? answer.phone : null };
    };
    let sessionVerified = false;
    // The sign-in code comes first. If this check is offline, only a copy saved by this same Auth session is eligible.
    try {
      let check = await checkGate();
      if (!current()) return;
      if (check.otp_required && claimTicket.current) {
        const held = claimTicket.current;
        claimTicket.current = null;
        const verifiedPassword = existingProof.current;
        existingProof.current = false;
        await otp.claim(held, signal, verifiedPassword).catch(() => undefined);
        if (!current()) return;
        check = await checkGate();
      }
      // A remembered device («تذكّري هذا الجهاز»): its token verifies this session without a code. A token the server
      // refuses (expired, a password reset, another account) is forgotten; a lost connection keeps it for next time.
      if (check.otp_required) {
        const token = await vault.get<string>(trustKey(user)).catch(() => null);
        if (!current()) return;
        if (typeof token === "string" && token) {
          const trusted = await otp.trust(token, signal).then(() => true, (problem: { connection?: boolean }) => {
            if (current() && !problem?.connection) void vault.remove(trustKey(user)).catch(() => {});
            return false;
          });
          if (!current()) return;
          if (trusted) check = await checkGate();
        }
      }
      if (!current()) return;
      if (check.otp_required) { setOtpGate({ phone: check.phone }); return; }
      sessionVerified = true;
      setOtpGate(null);
    } catch (problem) {
      if (!current()) return;
      if (!(problem instanceof ServerError && problem.connection)) {
        fail((problem as Error).message);
        throw problem;
      }
    }
    const usableCache = (kept: CachedWorkspace | null): kept is CachedWorkspace =>
      !downloadRef.current && !(sharedSalesWeb && kept?.snapshot?.profile?.role === "supervisor") && cachedWorkspaceUsable(kept, {
      expiresAt: sessionRef.current?.expires_at, id, verified: sessionVerified, supervisorBuild: supervisorApp,
    }, Date.now());
    let showKept = true;
    // Nothing on screen yet: the copy kept on the phone opens the workspace at once while the server is asked, with a
    // light refresh indicator; a part the server already answered is never replaced by the older copy.
    if (!onScreen().catalog && !onScreen().orders) {
      void getCache().then((kept) => {
        const now = onScreen();
        if (!showKept || !current() || now.catalog || now.orders || !usableCache(kept)) return;
        shown.current = { owner: user, catalog: true, orders: true, kept: kept.at };
        adoptKept(kept);
        setSnapshot((s) => (s ? { ...s, catalog: kept.snapshot.catalog, orders: kept.snapshot.orders } : kept.snapshot));
        setParts(startParts({ catalog: true, orders: true }, true));
      }).catch(() => {});
    }
    let p: Profile | null;
    try {
      p = await service.profile(signal);
      if (p?.role === "supervisor" && supervisorWorkspace(supervisorApp, sharedSalesWeb, p.role) && !p.must_change_password) {
        if (!current()) return;
        if (sharedSalesWeb && !sessionVerified) throw new ServerError("تعذّر تأكيد الجلسة. أعيدي المحاولة.", false, true);
        const assignment = await rpc<SupervisorSession>("supervisor_session", {}, signal);
        p = { ...p, supervision: assignment, team: assignment.teams?.find(t => t.primary)?.name ?? p.team };
      }
      if (!p || !["marketer","supervisor","manager","deputy"].includes(p.role))
        throw new ServerError(
          "يتطلب حساب فريق مبيعات فعّالاً. راجعي نوع الحساب والاشتراك في اللوحة.",
          true,
        );
    } catch (e) {
      showKept = false;
      if (!current()) return;
      if (e instanceof ServerError && !e.connection) resetSalesReferences();
      // «تحديث الحالة» that cannot reach the server keeps the screen she sees; the caller says it failed and when.
      if (options?.keepSnapshot && snapshotRef.current && keepsSnapshot(e)) throw e;
      const kept = e instanceof ServerError && e.connection ? await getCache() : null;
      if (current()) {
        if (usableCache(kept)) {
          shown.current = { owner: user, catalog: true, orders: true, kept: kept.at };
          adoptKept(kept);
          setSnapshot(kept.snapshot);
          setParts(idleParts);
          setCachedAt(kept.at);
          fail("");
        } else {
          shown.current = { owner: user, catalog: false, orders: false };
          setSnapshot(null);
          setParts(idleParts);
          setCachedAt(undefined);
          if (e instanceof ServerError && e.definitive) {
            savedWorkspace.current = undefined;
            catalogueSync.current = null;
            void vault.remove(cacheKey(user)).catch(() => {});
            void vault.remove(confirmedKey(user)).catch(() => {});
          }
          fail((e as Error).message);
        }
      }
      throw e;
    }
    if (!current()) return;
    const previous = snapshotRef.current?.profile;
    const profile = same(previous, p);
    const viewer = [server.url, user, profile.role, profile.membership, profile.team, profile.refs?.team,
      profile.supervision?.state, profile.supervision?.teams?.map((t) => t.id).sort(), profile.must_change_password];
    if (profile.must_change_password || (profile.role === "marketer" && profile.membership !== "approved")
        || (profile.role === "supervisor" && !activeSupervisor(profile))) {
      resetSalesReferences();
    } else {
      photoScope.update(JSON.stringify([...viewer, profile.refs?.photos]));
      rewardScope.update(JSON.stringify([...viewer, profile.refs?.places]));
    }
    setConfirmedRole({ owner: user, role: profile.role });
    const supervisorSale = supervisorWorkspace(supervisorApp, sharedSalesWeb, profile.role);
    const seller = sellerWorkspace(supervisorSale, profile);
    const roleChanged = sharedSalesWeb && previous && previous.role !== profile.role;
    if (downloadRef.current && sessionVerified && !profile.must_change_password && !destination(profile)
        && !(profile.role === "marketer" && profile.membership !== "approved")
        && !(profile.role === "supervisor" && !activeSupervisor(profile))) {
      finishDownload();
      downloadRef.current = false;
      setDownloadRequested(false);
    }
    if (downloadRef.current && sessionVerified && destination(profile)) {
      const title = (item: Profile) => (item as Profile & { sales_title?: unknown }).sales_title;
      const promoted = !!previous && (previous.role !== profile.role || title(previous) !== title(profile));
      // The download must not wait for her catalogue or record a store visit.
      showKept = false;
      shown.current = { owner: user, catalog: false, orders: false };
      setSnapshot({ profile, catalog: empty, orders: [] });
      setParts(idleParts);
      setDownloadProof({ owner: user, profile, at: Date.now(), promoted });
      return;
    }
    if (roleChanged) {
      showKept = false;
      shown.current = { owner: user, catalog: false, orders: false };
      setSnapshot(null);
    }
    const keepLocal = seller || (!supervisorSale && profile.membership === "approved" && !profile.must_change_password);
    const save = (catalog: Catalog, orders: Order[]) => {
      setCachedAt(undefined);
      setLoadedAt(Date.now());
      lastSyncAt.current = Date.now();
      fail("");
      if (keepLocal) {
        void reportInstallationOnce(user, syncCursors).catch(() => {});
        void syncCampaigns(user).catch(() => {});
        // The copy on the phone is written only when what it holds changed (workspaceSync.ts): a light sync that found
        // nothing new writes nothing. A failed write is not retried until something changes (the web's vault refuses a
        // copy over its limit every time; the next change or catalogue read writes again).
        // Unchanged, only a tiny stamp says the server confirmed that copy now, so an offline launch shows the time of the
        // last sync rather than of the last change (workspaceSync.ts confirmedStamp).
        // The catalogue sync's cursor and labels go with the copy (catalogueSync/). Only the labels count as a change: a
        // new cursor alone rides on the stamp, so an idle sync writes nothing but the stamp.
        const synced = catalogueSync.current?.owner === user && catalogueSync.current.state.catalog === catalog ? catalogueSync.current.state : null;
        // A wide event still waits: the copy at her cursor, not the screen that is ahead of it (copyAtCursor).
        const held = synced ? copyAtCursor(synced) : null;
        const meta = held ? catalogueMeta(held) : null;
        const record = { catalog: held?.catalog ?? catalog, orders, profile, sessionId: id, supervisorSale, labels: meta?.labels ?? null };
        const saved = savedWorkspace.current?.owner === user ? savedWorkspace.current : undefined;
        // Nothing to write, and nothing the server confirmed as of now: the retry that ends the event writes the copy.
        if (held !== synced && unchangedWorkspace(saved?.record, record)) return;
        if (unchangedWorkspace(saved?.record, record)) {
          const stamp = confirmedStamp(saved, Date.now(), meta?.cursor);
          if (stamp) void vault.set(confirmedKey(user), stamp).catch(() => {});
          copyFollowUp.current.unchanged();
          return;
        }
        // Written for its new orders or profile while the event waits, it is still as old as its catalogue.
        keepCopy(record, meta, held !== synced ? catalogueSync.current!.at : Date.now());
      } else {
        savedWorkspace.current = undefined;
        tracking.clear();
        void vault.remove(cacheKey(user)).catch(() => {});
        void vault.remove(confirmedKey(user)).catch(() => {});
      }
    };
    if (!keepLocal) {
      showKept = false;
      shown.current = { owner: user, catalog: false, orders: false };
      setSnapshot({ profile, catalog: empty, orders: [] });
      setParts(idleParts);
      save(empty, []);
      return;
    }
    // The leader shop only receives the catalogue. A marketer's shell opens with her profile and each part lands independently.
    if (!seller) {
      try {
        const catalog = await syncCatalog(!!options?.light, supervisorApp);
        if (!current()) return;
        shown.current = { owner: user, catalog: true, orders: true };
        setSnapshot({ profile, catalog, orders: [] });
        setParts(idleParts);
        save(catalog, []);
      } catch (problem) {
        showKept = false;
        if (current() && !onScreen().catalog) fail(partProblem("catalog", problem));
        throw problem;
      }
      return;
    }
    // A cached catalogue must never overwrite a fresh denial or a change of team.
    showKept = false;
    const before = onScreen();
    if (roleChanged || confirmed.current.owner !== user) confirmed.current = { owner: user };
    if (roleChanged) catalogueSync.current = null;
    setSnapshot((s) => (s && !roleChanged ? (s.profile === profile ? s : { ...s, profile }) : { profile, catalog: empty, orders: [] }));
    setParts((x) => same(x, startParts(before, before.kept !== undefined)));
    // The copy kept on the phone may be read after her profile answered (a large catalogue, a weak phone). It still fills
    // each part the server has not answered yet, with the light refresh indicator: never an answered part, never the copy
    // of another role or team.
    let connectionLost = false;
    if (!roleChanged && !before.catalog && !before.orders) {
      void getCache().then((kept) => {
        const now = onScreen();
        if (!current() || (now.catalog && now.orders) || !usableCache(kept)
          || kept.snapshot.profile.role !== profile.role || kept.snapshot.profile.team !== profile.team) return;
        shown.current = { owner: user, catalog: true, orders: true, kept: kept.at };
        adoptKept(kept);
        setSnapshot((s) => (s ? { ...s, ...(now.catalog ? {} : { catalog: kept.snapshot.catalog }), ...(now.orders ? {} : { orders: kept.snapshot.orders }) } : s));
        setParts((x) => fillParts(x, now));
        // The reads already ended without a connection: the offline mode starts with this copy (its banner, its recheck).
        if (connectionLost) setCachedAt(kept.at);
      }).catch(() => {});
    }
    const load = <K extends WorkspacePart>(part: K, fetch: () => Promise<Snapshot[K]>) => fetch().then((value) => {
      if (current()) {
        shown.current = { ...onScreen(), [part]: true };
        confirmed.current = { ...confirmed.current, owner: user, [part]: value };
        setSnapshot((s) => (s ? (s[part] === value ? s : { ...s, [part]: value }) : s));
        setParts((x) => same(x, finishPart(x, part)));
      }
      return value;
    }, (problem: unknown) => {
      if (current()) setParts((x) => finishPart(x, part, partProblem(part, problem)));
      throw problem;
    });
    // A background sync of what is already on screen is light (workspaceSync.ts readWorkspace): the catalogue only when
    // due, the first page of orders merged by id (the full history for a notified order the page does not hold).
    // Everything else reads the whole workspace, as before.
    const { catalog, orders, cursors } = await readWorkspace(options, {
      cursors: syncCursors.current(user), shown: before,
      confirmed: () => (confirmed.current.owner === user ? confirmed.current : {}),
    }, {
      catalog: (light) => syncCatalog(!!light, supervisorSale), orders: () => service.orders(signal), orderPage: () => service.orderPage(signal),
    }, { catalog: (fetch) => load("catalog", fetch), orders: (fetch) => load("orders", fetch) }, Date.now());
    if (current()) syncCursors.update(user, cursors(syncCursors.current(user)));
    if (!current()) return;
    if (catalog.status === "fulfilled" && orders.status === "fulfilled") {
      shown.current = { owner: user, catalog: true, orders: true };
      save(catalog.value, orders.value);
      return;
    }
    const problem = catalog.status === "rejected" ? catalog.reason : (orders as PromiseRejectedResult).reason;
    // Opened from the copy kept on the phone and the server is out of reach: the offline mode takes over (its banner,
    // its check every 15 seconds), as when the profile itself could not be read.
    if (problem instanceof ServerError && problem.connection) {
      connectionLost = true;
      const kept = onScreen().kept;
      if (kept !== undefined) setCachedAt(kept);
    }
    throw problem;
  }, []);
  const reload = useCallback((options?: WorkspaceReloadOptions) =>
    workspaceRequests.run((signal) => appTiming.measure("open", () => loadWorkspace(signal, options), signal), options?.background), [loadWorkspace, workspaceRequests]);
  // The catalogue's next boundary she can see (an offer, a campaign or a collection starting or ending): one light sync
  // then, plus a random 0–5 minutes, only in the foreground; due in the background, it fires on the return. A boundary
  // fires once (workspaceSync.ts nextChangeTimer): a sync that answers the same one (a wide event's wait, a failure)
  // arms nothing more, and the next event or the safety check asks instead. A fire that only joined a load already in
  // flight is not counted: it is asked again once that load ends. A far boundary is looked at again within a day
  // (changeTick). The time is the server's (the last answer's server_time), so a phone clock ahead of the server does
  // not sync before the boundary.
  useEffect(() => {
    const plan = nextChangeTimer(nextChangeAt, Date.now() + clockOffset.current, changeFired.current);
    if (!plan) return;
    let due = false;
    const fire = () => {
      if (!owner.current) return;
      const joined = workspaceRequests.busy();
      if (!joined) changeFired.current = nextChangeAt;
      void reload({ background: true, light: true, catalogue: true }).catch(() => {}).then(() => {
        if (joined) { setChangeTick((n) => n + 1); return; }
        // A fire that reached the server before the boundary (the phone's clock changed after the last answer set the
        // offset) is not counted: the timer is armed again on the clock that sync just corrected.
        if (changeFired.current === nextChangeAt && boundaryFired(nextChangeAt, Date.now() + clockOffset.current) === null) {
          changeFired.current = null;
          setChangeTick((n) => n + 1);
        }
      });
    };
    const timer = setTimeout(() => {
      if (!plan.sync) { setChangeTick((n) => n + 1); return; }
      if (AppState.currentState === "active") fire();
      else due = true;
    }, plan.delay);
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active" && due) { due = false; fire(); }
    });
    return () => { clearTimeout(timer); appState.remove(); };
  }, [nextChangeAt, changeTick, reload, workspaceRequests]);
  // A wide event's page not ready yet (a store-wide offer, a margin or tier change): the catalogue is asked again after
  // the server's hint (each sync's outcome plans the next try, syncCatalog above), only in the foreground. Leaving the
  // app stops the timer and the return arms it again; a retry that joined a load in flight is asked again once that load
  // ends with no answer of its own (workspaceLoad.ts createWaitRetries). No periodic sync: the tries end with the event
  // or once WAIT.budget of waiting is spent.
  useEffect(() => {
    const waits = createWaitRetries({
      requests: workspaceRequests,
      retry: (signal) => (owner.current ? loadWorkspace(signal, { waitRetry: true }) : Promise.resolve()),
      active: () => AppState.currentState === "active",
    });
    waitRetries.current = waits;
    const appState = AppState.addEventListener("change", (next) => {
      if (next === "active") waits.resume();
      else waits.pause();
    });
    return () => {
      waits.stop();
      appState.remove();
      if (waitRetries.current === waits) waitRetries.current = null;
      waitPlan.current = null;
    };
  }, [loadWorkspace, workspaceRequests]);
  useEffect(() => {
    let active = true;
    void Promise.all([hasBiometricLogin(server.sessionKey),vault.get("biometric-appearance")]).then(([enabled,appearance]) => { if (active) {setSavedLogin(enabled);if(enabled) setGateAppearance(readAppearance(appearance));} }).catch(() => {}).finally(() => { if (active) setBiometricReady(true); });
    const { data } = client.auth.onAuthStateChange((_event, next) => {
      if (!active) return;
      const id = next?.user.id || "";
      const nextSession = workspaceSessionId(next?.access_token);
      if (owner.current !== id || currentSessionId.current !== nextSession) {
        resetSalesReferences();
        if (owner.current !== id) adsMetaHandoff.clear(owner.current);
        // Left without «تسجيل الخروج» (a revoked session, the Google link's other account): the web's notifications of
        // the earlier account stop here too (push.ts forget; nothing changes on the phone).
        if (owner.current && owner.current !== id) { tracking.clear(); void push.forget(); }
        // The sync cursors and the availability labels belong to the account that left (workspaceSync.ts).
        if (owner.current && owner.current !== id) { void syncCursors.forget(owner.current).catch(() => {}); void forgetAvailabilityCatalogue(); }
        savedWorkspace.current = undefined;
        confirmed.current = { owner: id };
        catalogueSync.current = null;
        setNextChangeAt(null);
        waitPlan.current = null;
        waitRetries.current?.stop();
        copyFollowUp.current = createCopyFollowUp();
        lastSyncAt.current = undefined;
        workspaceRequests.cancel();
        owner.current = id;
        currentSessionId.current = nextSession;
        // Back from linking Google during registration (browser): the waiting screen keeps the Google step.
        setGoogleSignupUser(id && signupLink.current === id ? id : null);
        shown.current = { owner: id, catalog: false, orders: false };
        setParts(idleParts);
        snapshotRef.current = null;
        setSnapshot(null);
        setCachedAt(undefined);
        setUnconfirmedAt(undefined);
        setCheckedAt(undefined);
        setFailedAt(undefined);
        setLoadedAt(undefined);
        setConfirmedRole(undefined);
        setDownloadProof(undefined);
        setLocks(null);
        setGateAppearance(defaultAppearance);
        setLocked(false);
        lockRef.current = noLocks;
        setOtpGate(null);
        fail("");
      }
      if (id && passwordLogin.current) biometricOwner.current = id;
      if (id) setNotice(null);
      sessionRef.current = next;
      setSession(next);
      setAuthReady(true);
    });
    // A saved session that cannot be restored is told on the sign-in page itself, not only after a new attempt.
    client.auth
      .getSession()
      .then(({ error }) => {
        if (error && active) {
          setNotice({ tone: "warning", message: sessionError(error) });
          setAuthReady(true);
        }
      })
      .catch((e) => {
        if (active) {
          setNotice({ tone: "warning", message: sessionError(e) });
          setAuthReady(true);
        }
      });
    // The browser's earlier vault could not keep a session after the tab closed: she is asked once, with a reason.
    void legacyVaultCleared().then((names) => {
      if (!active || !names.includes(server.sessionKey) || sessionRef.current) return;
      // An order kept offline that could not be carried over: she is asked to check «طلباتي» once she is in.
      const orders = names.some((name) => criticalEntry(name) === "outbox" || criticalEntry(name) === "send");
      setNotice({ tone: "info", message: orders ? VAULT_UPDATED + " " + VAULT_ORDERS : VAULT_UPDATED });
    }).catch(() => {});
    void vaultIsEphemeral().then((value) => { if (active) setEphemeral(value); }).catch(() => {});
    // Back from Google's page (production web): finish what she started there.
    void completeGoogleReturn().then((started) => {
      if (!active || !started) return;
      void requestDurableStorage();
      if (started.purpose === "link" && started.from === "signup") {
        signupLink.current = started.account;
        if (owner.current === started.account) setGoogleSignupUser(started.account);
      } else if (started.purpose === "link") {
        // Back where she started: «حسابي › الأمان», the result on the «حساب Google» row (GoogleAccount.tsx).
        holdGoogleLinkResult({ tone: "success", message: GOOGLE_LINKED });
        setLanding("settings");
      }
    }).catch(async (problem: unknown) => {
      if (!active) return;
      const started = problem instanceof GoogleReturnError ? problem.intent : null;
      const message = googleError((problem as Error).message || "");
      // A link from «حسابي» that failed while she is still signed in (the saved session is restored first): back on
      // «الأمان», the reason on the «حساب Google» row. Signed out meanwhile: the sign-in page says it.
      const signedIn = started?.purpose === "link" && started.from === "account"
        && !!(await client.auth.getSession().catch(() => null))?.data.session;
      if (!active) return;
      if (started?.purpose === "link" && started.from === "signup") {
        signupLink.current = started.account;
        if (owner.current === started.account) setGoogleSignupUser(started.account);
        setSignupGoogleNotice(message);
      } else if (signedIn) {
        holdGoogleLinkResult({ tone: "warning", message });
        setLanding("settings");
      }
      else setNotice({ tone: /أُلغي/.test(message) ? "info" : "danger", message });
    }).finally(() => { if (active) setGoogleReturning(false); });
    client.auth.startAutoRefresh();
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") {
        client.auth.startAutoRefresh();
        // Back in the app: a light sync only after 60 s away, or when the last sync is a whole safety cycle (15 minutes)
        // old (workspaceSync.ts); it was a full reload with the catalogue on every return, even after 5 s.
        if (resumeGate.back(lastSyncAt.current) && owner.current) void reload({ background: true, light: true }).then(() => setResumedAt(Date.now())).catch(() => {});
      } else {
        resumeGate.left();
        client.auth.stopAutoRefresh();
        if (st === "background" && lockRef.current.app) {
          adsMetaHandoff.suspend(owner.current);
          setLocked(true);
        }
      }
    });
    return () => {
      active = false;
      workspaceRequests.cancel();
      data.subscription.unsubscribe();
      sub.remove();
      client.auth.stopAutoRefresh();
    };
  }, [reload, workspaceRequests, resumeGate]);
  useEffect(() => {
    if (!session?.user.id) return;
    // Started from a callback: reload sets state, and an effect body must not set state synchronously.
    let active = true;
    const current = session.user.id;
    void Promise.all([
      Platform.OS === "web" ? Promise.resolve(webReviewLocks()) : vault.get<LocalLocks>("locks." + current),
      vault.get("appearance." + current),
    ]).then(([options, savedAppearance]) => {
        if (!active) return;
        const configured = { ...noLocks, ...options };
        setGateAppearance(readAppearance(savedAppearance));
        lockRef.current = configured;
        setLocks(configured);
        setLocked(configured.app && biometricOwner.current !== current);
        biometricOwner.current = undefined;
      }).catch(() => {
        if (active) fail("تعذّر قراءة حماية الحساب على هذا الجهاز.");
      });
    void Promise.resolve()
      .then(() => (active ? reload({ background: true }) : undefined))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [session?.user.id, sessionId, reload]);
  async function login(normalized: string, password: string) {
    if (signing.current) return null;
    // Keep every historical Auth email/password identity intact. Both requested
    // input forms resolve to its existing local alias; no public lookup is added.
    const identity = validateSyrianMobile(normalized, { allowLegacyPrefix: true });
    if (!identity.valid) { fail(identity.message!); return null; }
    passwordLogin.current = true;
    signing.current = true;
    setBusy(true);
    fail("");
    try {
      const credentials = { email: identity.local + "@sales.naturecare.local", password };
      if (await hasBiometricLogin(server.sessionKey)) {
        const verifier = createClient(server.url, server.key, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "nc-marketer-verify" },
        });
        const { data, error } = await verifier.auth.signInWithPassword(credentials);
        if (error || !data.session) throw Error(loginError(error ?? "تعذّر تسجيل الدخول."));
        await disableBiometricLogin(server.sessionKey);
        setSavedLogin(false);
        const restored = await client.auth.setSession(data.session);
        if (restored.error) throw Error(loginError(restored.error));
        return restored.data.session?.user.id ?? null;
      }
      // The error object, not only its text: Safari words a lost connection "Load failed" (authErrors.ts).
      const { data, error } = await client.auth.signInWithPassword(credentials);
      if (error) throw Error(loginError(error));
      // The browser is asked to keep the saved session under storage pressure (Safari's 7-day purge).
      void requestDurableStorage();
      return data.session?.user.id ?? null;
    } catch (e) {
      fail(loginError(e as Error));
      return null;
    } finally {
      signing.current = false;
      passwordLogin.current = false;
      setBusy(false);
    }
  }
  async function loginAfterRegistration(phone: string, password: string, withGoogle: boolean, ticket: string) {
    existingProof.current = false;
    claimTicket.current = ticket;
    const user = await login(phone, password);
    if (!user) claimTicket.current = null;
    if (withGoogle && user && owner.current === user) setGoogleSignupUser(user);
    return !!user;
  }
  // After «نسيتِ كلمة المرور؟»: signed in with the new password, the code she just confirmed verifies this session.
  async function loginAfterReset(phone: string, password: string, ticket: string, existing = false) {
    existingProof.current = existing;
    claimTicket.current = ticket;
    const user = await login(phone, password);
    if (!user) { claimTicket.current = null; existingProof.current = false; }
    return !!user;
  }
  // Google sign-in for an account the marketer already linked (google.ts). Hidden until the server offers Google.
  const [google, setGoogle] = useState<boolean>();
  useEffect(() => {
    if (session) return;
    let active = true;
    const refresh = () => {
      if (AppState.currentState !== "background") void googleAvailable().then((on) => { if (active && on !== undefined) setGoogle(on); });
    };
    refresh();
    const timer = setInterval(refresh, REFERENCE_MS);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => { active = false; clearInterval(timer); sub.remove(); };
  }, [session]);
  async function loginWithGoogle() {
    if (signing.current) return;
    signing.current = true;
    setBusy(true);
    setGoogleOpening(true);
    fail("");
    setNotice(null);
    try {
      await signInWithGoogle();
      void requestDurableStorage();
    } catch (e) {
      // Shown on the page itself: the form's error banner belongs to her last password attempt.
      if (!(e instanceof GoogleCancelled)) {
        forgetGoogleSettings();
        void googleAvailable().then((on) => { if (!owner.current && on !== undefined) setGoogle(on); });
        setNotice({ tone: "danger", message: googleError((e as Error).message || "") });
      }
    } finally {
      signing.current = false;
      setGoogleOpening(false);
      setBusy(false);
    }
  }
  async function logout() {
    const current = owner.current;
    try {
      // Stop notifications for this account on this phone before the session ends.
      await push.disable();
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) throw error;
      setSavedLogin(false);
      setPreferPassword(false);
      await vault.remove("biometric-appearance").catch(()=>{});
      if (current) { await vault.remove(cacheKey(current)).catch(() => {}); await vault.remove(confirmedKey(current)).catch(() => {}); }
      // The sync cursors and the availability labels leave with the account.
      if (current) await syncCursors.forget(current).catch(() => {});
      await forgetAvailabilityCatalogue();
      // NatureCare Plus remembers the last place per account; it leaves with the account.
      if (current) { forgetPlusPlace(current); forgetGoals(current); await vault.remove(plusPlaceKey(current)).catch(() => {}); }
      // Nothing of this account's investment wallet stays in memory for the next account on this phone.
      if (current) forgetInvest(current);
    } catch (e) {
      throw Error(loginError(e as Error));
    }
  }
  async function loginWithBiometric() {
    if (signing.current) return;
    signing.current = true;
    setBusy(true);
    fail("");
    try {
      const tokens = await unlockBiometricLogin(server.sessionKey);
      const result = await client.auth.setSession(tokens);
      if (result.error || !result.data.session) throw Error("تعذّرت استعادة الجلسة. تحققي من الاتصال أو ادخلي بكلمة المرور.");
      biometricOwner.current = result.data.session.user.id;
    } catch (problem) {
      clearUnlock();
      const message = (problem as Error).message;
      fail(/cancel/i.test(message) ? "أُلغيت المصادقة. يمكنكِ استخدام كلمة المرور." : message);
    } finally {
      signing.current = false;
      setBusy(false);
    }
  }
  async function rememberLogin(enabled: boolean) {
    const { data } = await client.auth.getSession();
    if (!data.session || data.session.user.id !== owner.current) throw Error("أعيدي تسجيل الدخول أولاً.");
    const body = JSON.stringify(data.session);
    if (enabled) { await enableBiometricLogin(server.sessionKey, body); await vault.set("biometric-appearance",gateAppearance); }
    else {
      if (!await confirmOnDevice("تأكيد إيقاف حفظ الدخول بالبصمة")) throw Error("أُلغي التحقق.");
      await disableBiometricLogin(server.sessionKey, body);
    }
    setSavedLogin(enabled);
  }
  async function changeLock(scope: keyof LocalLocks, enabled: boolean) {
    const key = owner.current;
    if (!key || !await confirmOnDevice("التحقق لتغيير إعدادات القفل")) throw Error("أُلغي التحقق أو رمز الجهاز غير متاح.");
    if (key !== owner.current) throw Error("تغيّر الحساب.");
    const updated = { ...lockRef.current, [scope]: enabled };
    await vault.set("locks." + key, updated);
    lockRef.current = updated;
    setLocks(updated);
  }
  const leaveGate = () => { void logout().catch((problem: Error) => fail(problem.message)); };
  // «تحديث الحالة»: the button waits for the answer, then the screen says what it found and when.
  // A refresh that cannot reach the server keeps the screen and says so in the same line (authStatus.ts).
  const refreshStatus = () => {
    if (refreshing) return;
    setRefreshing(true);
    void reload({ keepSnapshot: true }).then(() => setCheckedAt(Date.now())).catch(() => setFailedAt(Date.now()))
      .finally(() => setRefreshing(false));
  };
  // «إعادة تحميل الحساب» when her account could not be read at all (AccountLoadError).
  const retryLoad = () => {
    if (retrying) return;
    setRetrying(true);
    void reload().catch(() => {}).finally(() => setRetrying(false));
  };
  // The result of linking Google is shown on its row; if the row does not appear (Google turned off meanwhile), it is
  // shown over the app instead, so it is never lost.
  const landed = () => {
    setLanding(undefined);
    setTimeout(() => { const left = takeGoogleLinkResult(); if (left) setSessionNotice(left); }, 4000);
  };
  const notedSession = useRef<string | undefined>(undefined);
  useEffect(() => {
    const p = snapshot?.profile;
    if (!session || !sessionId || !p || p.must_change_password || otpGate || locked || !locks ||
        (supervisorWorkspace(supervisorApp, sharedSalesWeb, p.role) && p.supervision && !activeSupervisor(p)) ||
        (session.user.id === googleSignupUser && p.role === "marketer") ||
        confirmedRole?.owner !== session.user.id || confirmedRole.role !== p.role ||
        (supervisorApp && p.role !== "supervisor") || (p.role === "marketer" && p.membership !== "approved") ||
        notedSession.current === sessionId) return;
    notedSession.current = sessionId;
    completedEntry();
  }, [session, sessionId, snapshot, otpGate, locked, locks, confirmedRole, googleSignupUser]);

  if (googleReturning) return <BrandLoading label="جارٍ إكمال الدخول بحساب Google…" />;
  if (!authReady || !biometricReady) return <BrandLoading />;
  if (session && otpGate)
    return <OtpScreen key={session.user.id} purpose="login" phone={otpGate.phone ?? phoneOf(session)} continueBusy={gateLeaving}
      onContinue={({ remember }) => {
        setGateLeaving(true);
        const user = session.user.id;
        // Remembering the device is a convenience: if it fails she is signed in all the same and asked next time.
        const kept = remember ? otp.remember().then((r) => vault.set(trustKey(user), r.token)).catch(() => {}) : Promise.resolve();
        void kept.then(() => reload()).catch(() => {}).finally(() => setGateLeaving(false));
      }}
      backLabel="تسجيل الخروج" onBack={leaveGate} />;
  if (session && snapshot?.profile.must_change_password)
    return <ChangePasswordScreen name={snapshot.profile.name} phone={phoneOf(session)} onDone={() => reload().catch(() => {})} onLogout={leaveGate} />;
  // «مشرفة NatureCare» is for team supervisors only: anyone else is told which app is hers, with sign-out.
  if (supervisorApp && session && snapshot && snapshot.profile.role !== "supervisor")
    return <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.lg, gap: space.md }}>
      <StatePanel testID="supervisor-only" title="هذا التطبيق لمشرفات الفرق"
        body={snapshot.profile.role === "marketer" ? "حسابكِ حساب مسوّقة: استخدمي تطبيق «مسوّقة NatureCare» لطلباتكِ وأرباحكِ." : "حسابكِ يعمل من تطبيق «مسوّقة NatureCare» أو من لوحة الإدارة."} />
      <Button title="تسجيل الخروج" variant="ghost" onPress={leaveGate} testID="supervisor-only-logout" />
    </ScrollView>;
  const membership = snapshot?.profile.membership;
  const finishingGoogleSignup = !!session && session.user.id === googleSignupUser
    && (membership === "pending" || membership === "approved");
  if (session && snapshot?.profile.role === "marketer" && (membership !== "approved" || finishingGoogleSignup)) {
    return (
      <WaitingScreen
        key={session.user.id}
        name={snapshot.profile.name}
        team={snapshot.profile.team ?? null}
        membership={membership ?? null}
        busy={refreshing}
        error={error}
        checkedAt={checkedAt}
        failedAt={failedAt}
        lastGoodAt={loadedAt}
        googleNotice={signupGoogleNotice}
        onRefresh={refreshStatus}
        onLogout={leaveGate}
        onGoogleContinue={finishingGoogleSignup ? () => { signupLink.current = null; setSignupGoogleNotice(""); setGoogleSignupUser(null); } : undefined}
      />
    );
  }
  if (session && (snapshot?.profile.membership === "approved" || (snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role))) && !locks) return (
    error ? <AccountLoadError phone={phoneOf(session)} error={error} onLogout={leaveGate} /> : <BrandLoading />
  );
  if (session && (snapshot?.profile.membership === "approved" || (snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role))) && locked) return <AccessGate
    appearance={gateAppearance} name={snapshot.profile.name} busy={busy} error={error} logout={leaveGate} unlock={() => {
      if (signing.current) return;
      signing.current = true; setBusy(true); fail("");
      void confirmOnDevice("فتح تطبيق NatureCare").then((ok) => {
        if (ok) { fail(""); setLocked(false); }
        else fail("أُلغي التحقق. يمكنك المحاولة مجدداً.");
      }).catch(() => fail("تعذّر التحقق من حماية الجهاز. أعيدي المحاولة."))
        .finally(() => { signing.current = false; setBusy(false); });
    }} />;
  // Open only from the in-memory profile just verified for the current owner after the OTP and lock gates.
  if (sharedSalesWeb && downloadRequested && session && snapshot && locks && !locked && destination(snapshot.profile)) {
    if (error) return <AccountLoadError phone={phoneOf(session)} error={error} busy={retrying} onRetry={retryLoad} onLogout={leaveGate} />;
    if (!downloadProof || downloadProof.owner !== session.user.id || downloadProof.profile !== snapshot.profile
        || !roleConfirmed(confirmedRole, session.user.id, snapshot.profile.role))
      return <BrandLoading label="جارٍ التحقّق من تطبيق حسابكِ…" />;
    return <AccountDownload key={downloadProof.at} account={session.user.id} sessionId={sessionId} profile={snapshot.profile} appearance={gateAppearance}
      verified={downloadProof.at} promoted={downloadProof.promoted} logout={leaveGate} refresh={retryLoad}
      done={() => {
        finishDownload();
        downloadRef.current = false;
        setDownloadRequested(false);
        setDownloadProof(undefined);
        setSnapshot(null);
        retryLoad();
      }} />;
  }
  const supervisorView = supervisorWorkspace(supervisorApp, sharedSalesWeb, snapshot?.profile.role);
  if (supervisorView && session && snapshot?.profile.supervision && !activeSupervisor(snapshot.profile) && locks)
    return <ThemeProvider value={gateAppearance}><SupervisorWaiting session={snapshot.profile.supervision}
      refresh={() => void reload({ keepSnapshot: true }).catch(() => {})} busy={refreshing} logout={leaveGate} error={error} /></ThemeProvider>;
  if (!supervisorView && session && snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role) && locks)
    return <ThemeProvider value={gateAppearance}><View style={{flex:1}}><LeaderShop salesProfile={sharedSalesWeb && snapshot.profile.sales_title ? snapshot.profile : undefined} key={session.user.id} owner={session.user.id} canRequestAds={roleConfirmed(confirmedRole, session.user.id, "supervisor")} catalog={snapshot.catalog}
      onAdsChanged={() => { void reload({ keepSnapshot: true, background: true, light: true }).catch(() => undefined); }} walletLock={locks.wallet} requireVerification={locks.payout}
      preserveMetaOnBackground={locks.app || locks.wallet} logout={leaveGate} /></View></ThemeProvider>;
  if (session && (snapshot?.profile.membership === "approved" || (snapshot && ["supervisor","manager","deputy"].includes(snapshot.profile.role))) && locks)
    return (
      <View style={{ flex: 1 }}>
        {!!error && <Banner tone="danger" message={error} />}
        {!!sessionNotice && <SessionNotice notice={sessionNotice} onDone={() => setSessionNotice(null)} />}
        {!!landing && <OnMount run={landed} />}
        <SessionEntry><Shell
          key={sharedSalesWeb ? session.user.id + "." + snapshot.profile.role : session.user.id}
          owner={session.user.id}
          landing={landing}
          initialAppearance={gateAppearance}
          onAppearance={(value)=>{setGateAppearance(value);if(savedLogin) void vault.set("biometric-appearance",value).catch(()=>{});}}
          {...snapshot}
          teamSpace={supervisorView && activeSupervisor(snapshot.profile) && snapshot.profile.supervision ? {
            pending: snapshot.profile.supervision.teams?.reduce((total, t) => total + t.pending_members, 0) ?? 0,
            render: (controls) => <SupervisorApp {...controls} key={session.user.id} owner={session.user.id} />,
          } : undefined}
          reload={reload}
          logout={logout}
          cachedAt={cachedAt}
          unconfirmedAt={unconfirmedAt}
          resumedAt={resumedAt}
          parts={parts}
          protection={{ saved: savedLogin, remember: rememberLogin, locks, setLock: changeLock }}
        /></SessionEntry>
      </View>
    );
  if (session && !snapshot) return error
    ? <AccountLoadError phone={phoneOf(session)} error={error} busy={retrying} onRetry={retryLoad} onLogout={leaveGate} />
    : (
      // The app's frame waits in the shell's own place (the same View and SessionEntry, after the same three slots as the
      // shell's banner, notice and landing), so the shell takes over without a second entrance; in the colours she chose
      // on this phone.
      <View style={{ flex: 1 }}>
        {false}{false}{false}
        <SessionEntry><ThemeProvider value={gateAppearance}><ShellTemplate appearance={gateAppearance} /></ThemeProvider></SessionEntry>
      </View>
    );
  if (session)
    return (
      <WaitingScreen
        name={snapshot?.profile.name || ""}
        team={snapshot?.profile.team ?? null}
        membership={membership ?? null}
        busy={(!snapshot && !error) || refreshing}
        error={error}
        checkedAt={checkedAt}
        failedAt={failedAt}
        lastGoodAt={loadedAt}
        onRefresh={refreshStatus}
        onLogout={leaveGate}
      />
    );
  if (savedLogin && !preferPassword) return <AccessGate saved appearance={gateAppearance} busy={busy} error={error}
    unlock={() => void loginWithBiometric()} password={() => { fail(""); setPreferPassword(true); }} />;
  return <View style={{flex:1}}>
    <UpdateNotice />
    <AuthPages googlePending={sharedSalesWeb && google === undefined && !ephemeral} busy={busy} error={error} notice={notice ?? (ephemeral ? { tone: "info", message: STORAGE_BLOCKED } : null)} googleOpening={googleOpening} environment={server.label}
      onLogin={(phone,password)=>void login(phone,password)} onRegistered={loginAfterRegistration} onReset={loginAfterReset}
      onGoogle={google && !ephemeral ? () => void loginWithGoogle() : undefined} />
  </View>;
}
installWebFontFallback();
installEnteringCleanup();
export default function App() {
  useEffect(watchSalesWindow, []);
  const [fontTimeout, setFontTimeout] = useState(false);
  const [loaded, fontError] = useFonts({
    Arabic: require("../../assets/fonts/Arabic-Regular.ttf"),
    ArabicBold: require("../../assets/fonts/Arabic-Bold.ttf"),
    Wordmark: require("../../assets/fonts/PlayfairDisplay-Bold.ttf"),
  });
  // A stalled native font request must not leave the window empty. The
  // fallback uses the same mounted workspace when the font finally arrives.
  const ready = loaded || !!fontError || fontTimeout;
  useEffect(() => {
    if (ready) return;
    const timeout = setTimeout(() => setFontTimeout(true), 5000);
    return () => clearTimeout(timeout);
  }, [ready]);
  // The splash (logo on forest green) stays until the fonts are ready, so the first frame is the real screen.
  // On the web the page's own splash (scripts/build-marketer-web.cjs) fades out at the same moment.
  useEffect(() => {
    if (!ready) return;
    void SplashScreen.hideAsync().catch(() => undefined);
    finishBoot();
  }, [ready]);
  const [chrome, setChrome] = useState({ page: color.ivory as string, dark: false, appearance: defaultAppearance });
  const report = useCallback((page: string, dark: boolean, appearance = defaultAppearance) => setChrome((c) => (
    c.page === page && c.dark === dark && c.appearance.theme === appearance.theme && c.appearance.textSize === appearance.textSize && c.appearance.corners === appearance.corners && c.appearance.icons === appearance.icons && c.appearance.interfaceStyle === appearance.interfaceStyle
      ? c : { page, dark, appearance }
  )), []);
  // The status bar area takes the colour of a brand bar drawn right under it (the catalogue's entry), else the page's.
  const [top, setTop] = useState<string>();
  const reportTop = useCallback((value?: string) => setTop(value), []);
  // The browser's bar (Android Chrome and the installed app, iPhone Safari's tint) takes the same colour on the web.
  useEffect(() => { paintBrowserChrome(top ?? chrome.page); }, [top, chrome.page]);
  return (
    // Gesture Handler's root (owner's decision, 7 December 2026: drags that follow the finger on the UI thread). A
    // gesture inside a React Native Modal needs a root of its own there too, because a Modal is a separate window.
    <DiagnosticBoundary><GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider>
      <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: chrome.page, direction: "ltr" }}>
        <TopInset color={top ?? chrome.page} />
        <StatusBar style={chrome.dark || top ? "light" : "dark"} />
        {ready && <ThemeProvider value={chrome.appearance}><PreviewTools /></ThemeProvider>}
        <ThemeProvider value={chrome.appearance}><KitBridge><Chrome.Provider value={report}><ChromeTop.Provider value={reportTop}>
          {ready ? <UpdateProvider production={server.production}><Home /><InstallInvite /><PushSheetHost /></UpdateProvider> : null}
        </ChromeTop.Provider></Chrome.Provider></KitBridge></ThemeProvider>
      </SafeAreaView>
    </SafeAreaProvider></GestureHandlerRootView></DiagnosticBoundary>
  );
}

/** The status bar's area, painted on its own so a brand bar under it can colour it. */
function TopInset({ color }: { color: string }) {
  const { top } = useSafeAreaInsets();
  return <View style={{ height: top, backgroundColor: color }} />;
}

/** Leaders use this app for personal purchases from the balance (#91): offered while the administration enables
 *  them, or while a held purchase still needs follow-up. A leader for whom the administration opened team challenges
 *  or personal goals gets a home around it (goals/LeaderHome) with a tab for each, then «مشترياتي» (review NC355-113).
 *  Everyone else sees the shop, or its notice. «استثماري» sits above either, once the server opens the section for her.
 *  `hidden`: the supervisor app's own «إخفاء المبالغ», which wins over the preference kept here; `seller`: she also
 *  sells in her name (the supervisor app), so her goals say so. */
function LeaderShop({ salesProfile, owner, canRequestAds, catalog, onAdsChanged, walletLock, requireVerification, preserveMetaOnBackground, logout, hidden, seller }: {
  owner: string; canRequestAds: boolean; catalog: Catalog; onAdsChanged: () => void;
  walletLock: boolean; requireVerification: boolean; preserveMetaOnBackground: boolean; logout: () => void;
  hidden?: boolean; seller?: boolean; salesProfile?: Profile;
}) {
  const palette = usePalette();
  const [access, setAccess] = useState<{ open?: boolean; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const challenges = useResource("challenges", owner, loadChallengesPage);
  // Personal goals are a switch of their own: «أهدافي» opens whether or not team challenges are open (NC355-113).
  const goalsHome = useResource("goals", owner, loadGoalsHome);
  // «استثماري» for a supervisor: its entry shows only once the server opens the section for her; the section then takes
  // the screen with its own header and Back, and the shop (and the sign-out button) return when she leaves it.
  const [investing, setInvesting] = useState(false);
  const leaveInvest = useCallback(() => setInvesting(false), []);
  const [advertising, setAdvertising] = useState(false);
  const adsBack = useRef<(() => boolean) | null>(null);
  const registerAdsBack = useCallback((handler: (() => boolean) | null) => { adsBack.current = handler; }, []);
  const goBackFromAds = useCallback(() => { if (!adsBack.current?.()) setAdvertising(false); }, []);
  useEffect(() => {
    if (!advertising) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { goBackFromAds(); return true; });
    return () => listener.remove();
  }, [advertising, goBackFromAds]);
  // The same rules as a marketer's shell: her «hide amounts» setting applies here too, the wallet lock hides the
  // figure on the entry, and under that lock the section closes when the app goes to the background.
  const [hideAmounts, setHideAmounts] = useState(false);
  // Her «طريقة عرض الاستثمار» is kept with the same preferences, so the section opens on the view she chose last.
  const [investLayout, setInvestLayout] = useState<InvestLayout | null>(null);
  useEffect(() => {
    let current = true;
    void vault.get<{ hideAmounts?: boolean; storefront?: Partial<StorefrontOptions> }>("prefs." + owner).then((prefs) => {
      if (!current) return;
      setHideAmounts(!!prefs?.hideAmounts);
      setInvestLayout(readStorefrontOptions(prefs?.storefront).investLayout);
    }).catch(() => { if (current) setInvestLayout("cards"); });
    return () => { current = false; };
  }, [owner]);
  // One write after the other (each reads, decrypts and encrypts her preferences): two quick changes never land in the
  // wrong order, so the view she chose last is the one kept.
  const layoutWrites = useRef<Promise<void>>(Promise.resolve());
  const saveInvestLayout = useCallback((next: InvestLayout) => {
    setInvestLayout(next);
    const key = "prefs." + owner;
    layoutWrites.current = layoutWrites.current
      .then(() => vault.get<{ storefront?: Partial<StorefrontOptions> } & Record<string, unknown>>(key))
      .then((saved) => vault.set(key, { ...saved, storefront: { ...saved?.storefront, investLayout: next } }))
      .catch(() => {});
  }, [owner]);
  useEffect(() => {
    if (!walletLock) return;
    const listener = AppState.addEventListener("change", (state) => {
      if (state !== "background") return;
      adsMetaHandoff.suspend(owner);
      setInvesting(false);
      setAdvertising(false);
    });
    return () => listener.remove();
  }, [owner, walletLock]);
  const openAds = () => {
    void (walletLock ? confirmOnDevice("فتح التمويل الإعلاني") : Promise.resolve(true)).then((ok) => { if (ok) setAdvertising(true); }).catch(() => {});
  };
  const openInvest = () => {
    void (walletLock ? confirmOnDevice("فتح محفظة استثماراتي") : Promise.resolve(true)).then((ok) => { if (ok) setInvesting(true); }).catch(() => {});
  };
  useEffect(() => {
    let current = true;
    void personalOrders.access().then((context) => { if (current) setAccess({ open: personalShopOpen(context) }); })
      .catch((problem: Error) => { if (current) setAccess({ open: false, error: problem.message }); });
    return () => { current = false; };
  }, [owner, attempt]);
  if (advertising && canRequestAds) return <View style={[{ flex: 1 }, leaderColumn]}>
    <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.sm }}>
      <IconButton icon={ChevronRight} label="رجوع" onPress={goBackFromAds} />
      <Txt kind="title" accessibilityRole="header" testID="ads-section-title">إعلاناتي</Txt>
    </View>
    <AdsRootEntry owner={owner} catalog={catalog} hidden={hidden ?? hideAmounts} requireVerification={requireVerification}
      preserveMetaOnBackground={preserveMetaOnBackground}
      registerBack={registerAdsBack} onChanged={onAdsChanged} />
  </View>;
  if (investing) return <InvestRoot owner={owner} initial={{ k: "hub" }} hidden={hidden ?? hideAmounts} requireVerification={requireVerification} onExit={leaveInvest}
    layout={investLayout} onLayout={saveInvestLayout} />;
  // The frame (entries, sign-out) draws at once; what is still being read waits in place, shaped like what comes (SA-14).
  const shop = access.open === undefined ? <CatalogSkeleton kind="categories" />
    : access.open ? <PersonalShop owner={owner} walletLock={walletLock} requireVerification={requireVerification} />
      : (
        // A designed state (the kit's panel), not a bare banner: what is closed, why, and the one next step.
        // Scrolls on a short screen (a phone turned sideways), so the panel never spills over the tabs or the sign-out.
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.lg }}>
          <StatePanel testID="leader-shop-closed" tone={access.error ? "problem" : "neutral"}
            icon={<ShoppingBag size={26} color={access.error ? palette.danger : palette.brand} strokeWidth={1.8} aria-hidden />}
            title={access.error ? "تعذّر فتح مشترياتي" : "الشراء من الرصيد مغلق الآن"}
            // Closed is not a failure: who opens it and what stays as it is, and a quiet «تحديث» rather than a retry.
            body={access.error || "بتفتحه إدارة NatureCare لفريقكِ، وبيظهر هون أول ما ينفتح. رصيدكِ محفوظ، وباقي الأقسام شغّالة متل العادة."}
            action={<Button title={access.error ? "إعادة المحاولة" : "تحديث"} variant="ghost" testID="leader-shop-recheck"
              onPress={() => { setAccess({}); setAttempt((n) => n + 1); }} />} />
        </ScrollView>
      );
  // The first answers about challenges and goals decide which she sees (until then the region waits in place); a read
  // that failed leaves her where she was.
  const deciding = (challenges.data === undefined && challenges.loading) || (goalsHome.data === undefined && goalsHome.loading);
  const sponsor = challenges.data?.enabled && challenges.data.role === "sponsor";
  const goalsOn = goalsHome.data?.enabled === true;
  const destinations = leaderDestinations({ challenge: !!sponsor, goals: goalsOn });
  // Either her «إخفاء المبالغ» or the wallet lock masks the money in her goals, spoken labels and details included (NC355-114).
  const masked = leaderMasked(hidden ?? hideAmounts, walletLock);
  const body = (
    <>
      {salesProfile && <SalesLeaderHome owner={owner} profile={salesProfile} catalog={catalog} locked={walletLock} requirePayout={requireVerification} onChange={onAdsChanged}
        hidden={investLayout === null || (hidden ?? hideAmounts)} hide={value => {
          setHideAmounts(value);
          const key = "prefs." + owner;
          layoutWrites.current = layoutWrites.current.then(()=>vault.get<Record<string,unknown>>(key))
            .then(p=>vault.set(key,{...p,hideAmounts:value})).catch(()=>{});
        }}/>}
      {canRequestAds && <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm }}><AdsEntry owner={owner} open={openAds} turn={attempt} /></View>}
      {(destinations.length > 0 || access.open !== undefined) && <LeaderInvestEntry owner={owner} hidden={masked} onOpen={openInvest} />}
      <View style={{ flex: 1 }}>
        {deciding ? <CatalogSkeleton kind="categories" />
          : destinations.length ? <LeaderHome owner={owner} resource={challenges} walletLock={walletLock} requireVerification={requireVerification} shop={shop}
            destinations={destinations} hidden={masked} seller={!!seller} /> : shop}
      </View>
      {/* Embedded supervisors already have sign-out in the shared account. */}
      {!seller && <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}><Button title="تسجيل الخروج" variant="ghost" onPress={logout} /></View>}
    </>
  );
  // A wide browser window: the supervisor's screens read in the same centred column as the marketer's (design/webColumn).
  return Platform.OS === "web" ? <View style={leaderColumn}>{body}</View> : body;
}
const leaderColumn = Platform.OS === "web" ? ({ flex: 1, width: "100%", maxWidth: WEB_COLUMN, alignSelf: "center" } as const) : null;
