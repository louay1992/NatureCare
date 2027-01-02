import {groupSearch,searchMarkup,relatedSearch,wireSearchKeys,sectionResults,commandResults,filterResults,stepResults,askedNumber,rankNumber,orderResult,orderResults,heldOrders,settled} from './console-daily-search.js';
import {askAsTyped,askPeople,plainTyped,searchNumber} from './console-search.js';
import {freshenPostponed,postponedSaid} from './console-postponed.js';
import {closeContacts,contactLine,watchContacts} from './console-contact.js';
import {mountWorkHome} from './console-daily-home.js';
import {preferredRoute,lightSection} from './console-daily-nav.js';
import {setupWorkTables,markWorkRecord} from './console-daily-tables.js';
import {mountViews,syncViews} from './console-daily-views.js';
import {filterKeeper,forgetFilters} from './console-filters.js';
import { applyStyle, readStyle, presentationForm, setupRail, paintSections, enterSection, continueSection, orderShortcut, bloom, forgetQueues } from './console-presentation.js';
import {practice,accountForm} from './console-practice.js';
import {ROUTES,sectionOf,ORDER_STATES,blankData,narrowBoot,catchUpOnArrival,escapeHTML as E,money,date,attention,searchResults,areaReady,orderActions,priceDecision,lookup,dayKey,counted,number as N,latinDigits,canPostpone} from './console-model.js';
import {ConsoleBackend} from './console-data.js';
import {blankCash,cashAnswer,cashAwaited,cashMatters} from './console-pickup-cash.js';
import {icon,button,empty,readError,sheetHead,shell,renderPage,partFailure,pickupSheet,sidebarToggle,captainAccountSheet} from './console-views.js';
import {watchTabs,watchRailTips,watchCutText,watchDropZones,watchWaits,watchDigits,hideRailTip,forgetWhole} from './console-ui.js';
import {onPhone,watchPhoneSheets} from './console-phone-lists.js';
import {watchSheets} from './console-sheets.js';
import {watchResults} from './console-results.js';
import {recordKind,recordHash,readAddress} from './console-links.js';
import {wayTo} from './console-way.js';
import {createNotices} from './console-notices.js';
import {blankWaitingWork,waitingItems,waitingKey,waitingReader} from './console-waiting.js';
import {trendsPanel,paintTrends,paintToday} from './console-charts.js';
import {paintPassLine,passReader} from './console-pass.js';
import {EVENING_ROUTE,EVENING_TITLE,eveningFrame,paintEveningLine} from './console-evening.js';
import {SPLIT_ROUTES,desktop,phone,calm,byHand,afterPaint,watchFolds,paintTabbar,setMenuExpanded,createNavigator,watchViewport,watchBars,markCurrent,holdList,stepRecord,openerOf,recordOpeners,pressed,focusKey,findByKey,keepFocus} from './console-shell.js';
import {sectionPermissions,grantedRoutes,isSectionWriteControl} from './console-grants.js';
import {attentionCount,syncAttention,unfoldAttention,paintHomeFaults,todaySlot,paintPendingInvoices,PENDING_INVOICE_PAGE_SIZE,OPEN,HOME_ORDERS,homeOrders,setHomeOrders} from './console-home.js';
import {captainSummary,requestsSummary,peerSummary} from './console-home-work.js';
import {recordBar,watchRecordBar} from './console-record-bar.js';
import {paintHomeLive} from './console-home-live.js';
import {pageTarget,lastOffset,PAGE_SIZES,pagerSpots,settlePagers,pagerFocus,restorePagerFocus,revealPaged} from './console-pager.js';
import {consoleLive,patchHTML} from './console-live-view.js';
import {validateSyrianMobile} from './syrian-mobile.js';
import {limitedFetch} from './packages/naturecare-ui/src/limited-fetch.js';
import {arabicError,arabicFailure,arabicFetch,missingFunction,noAnswer,unknownOutcome,rawText,createMessages,createDialogs,createLeaveGuard,withBusy,working,showFieldErrors,clearFieldErrors,fieldErrors,tellForm,watchInvalid,watchProblems,watchDoublePress} from './console-feedback.js';
// What only a section or a tool needs is empty until its part is here (console-parts.js).
import {have,bring,arrived,later,partOf,faultOf,bringQuietly,
 cursor,showSequence,watchOrderPage,COMING,numberOrders,bindUserProfile,refreshGallery,prepareGallery,appendGallery,transitionController,otpWindowController,profitabilityController,peerTransfersController,
 financialStatementsController,custodyReconciliationController,diagnosticsController,excelReport,excelRead,cancelExcelJobs,inventoryChangesFromCells,movementTable,invoiceStates,packSheet,packSync,
 packMax,packPaint,packDone,editStockInvoice,drawInvoiceDetails,invoiceDetails,drawTransfer,daysWait,openProposal,daysEntry,transferDetails,transferStatus,shippingController,coverageEditor,coverageMode,editCoverageBands,readCoverageEditor,
 updateCoverageEditor,investController,thresholdForm,thresholdValues,thresholdProblem,showThresholdProblem,thresholdSync,manageMarketerHomeCards,createClubCentre,createGoalsAdmin,createAdFunding,createTsa,createDownloadStudio,createNatureLab,createIntroCenter,createBackupCenter,expressPanel,launchCentre,pricingSheet,bindPlans,
 createTelecom,watchSpeed,createPartnerSpace,inviteFields,invitePayload,inviteResult,copyLink,choosePartner,partnerRequest,manageAppLogos,manageAmbience,syncSupervisorLimits,tiersSheet,bindTiers,guidanceSheet,
 bindGuidance,editForm,leaderOptions,syncSalesParent,mediaRow,orderSheet,productSheet,orderEditLine,syncPaymentCap,userSheet,adminInviteForm,ADMIN_SCOPES,readPermissions,paintPermissions,chooseSet,restoreLevels,chosenLevels,accountLevels,accessPreview,accessSaid,teamSheet,readTeamDirectory,teamWorkAction,teamWorkInput,
 leadershipController,teamRequestsController,inviteSheet,SALES_ROLES,productStudio,studioMediaRow,studioIssues,readinessView,phonePreview,collectionForm,collectionItem,inspectMedia,filteredProducts,
 catalogueSlice,showResults,catalogueResults,catalogueBulk,catalogueRows,catalogueLines,allSelected,familyMarks,filterCounts,ISSUES,rankingsSheet,rankingsPreview,rankingsProblem,rankingsField,offerForm,
 offerQueueOf,offerValues,offerPending,offerProblem,offerField,showOfferProblem,offerSync,filterOfferPicker,offerSpan,offerPreviewView,offerMatches,sortOffers,offerWhere,offerEffect,offerGiven,
 studioSideController,famOf,reportBody,reportRange,reportMessage,damascusToday,dateKey,saleState,importTemplateData,parseImportCells,importSignature,importRequestId,
 importSheet,importList,importProgress,importActions,importStatusCell,IMPORT_PAGE,createAdminAi,revisionsBlock,captainOps,captainRequestsController,incentivesController,incentiveSettingsController,
 phoneProblem,readOrderDraft,draftPayload,orderCreateSheet,syncOrderPhone,priceRequest,summaryState,summaryView,totalView,createLabel,CALL,callerPhone,mayBePostponed,fillFromCustomer,withdrawFilled,knownView,
 oldNoteView,areaHint,areaOptions,whoView,linesView,lineStock,pickSource,watchPickers,createListSteps,createOrderSteps,createPriceTable,personalReturnDialog,exchangeDesk,orderReturnDialog,
 availabilityController,inquiriesController,waitSupplyController,localPhone,staffRoleFields,areaFields,syncStaffTeam,
 payAll,runoutRow,underOf,fillable,fillTo,readAudit,productHistory,historyView,createQueue,createDecisions,createEvening,createPass,createPush,pickupChoice,assignedWords} from './console-parts.js';
import {STATUS_FILTERS,blankRunout,runoutQuery,hasRunout,RUNOUT_STATES,RUNOUT_SIZE,blankAudit,DECISION_SECTIONS,
 blankPeerTransfers,PEER_ROUTES,FINANCIAL_STATEMENTS_ROUTE,CUSTODY_AUDIT_ROUTE,blankDiagnostics,blankStock,blankInvoices,STOCK_PAGE_SIZE,blankTransfers,blankShipping,blankInvest,blankUsers,PAGE_SIZE,USER_KINDS,
 blankTeams,TEAM_PAGE,LEADERSHIP_ROUTE,blankCatalogue,blankOrders,blankOrderFilters,serverFilters,activeFilters,QUICK_VIEWS,stockQuery,stockRead,stockPage,fillTarget,rememberOrderFilters,rememberOrderPageSize,ORDER_PAGE,blankCaptainOps,OPS_ROUTES,OPS_PAGE,blankCaptainRequests,REQUESTS_ROUTE,
 REQUEST_PAGE,blankIncentives,INCENTIVES_ROUTE,blankIncentiveSettings,INCENTIVE_SETTINGS_ROUTE,blankInquiries,blankWaitSupply,WAIT_ROUTE} from './console-state.js';
import {newOrderDraft,newLine,orderDrafts,forgetTypedReturns} from './console-drafts.js';
import {createAccessWatch} from './console-access.js';
import {createListWork,orderItem} from './console-list-work.js';
import {createVersion} from './console-version.js';
import {createSorts,sortField} from './console-sort.js';
import {stepOpen} from './console-step-window.js';
import {openShortcuts,shortcutRows,searchField,typing as inField,wireShortcuts} from './console-shortcuts.js';

const $=id=>document.getElementById(id), root=$('root'), sheet=$('sheet'), command=$('command');
const RAIL_KEY='naturecare-console-sidebar';
const adminAiOrigin=document.querySelector('meta[name="naturecare-admin-ai-origin"]')?.content;
const adminAiEnabled=DELIVERY_CONFIG.adminAi===true||adminAiOrigin===location.origin;
const consoleSessionKey=DELIVERY_CONFIG.sessionNamespace?DELIVERY_CONFIG.sessionNamespace+'-console-auth':'naturecare-console-auth';
// While the account cannot be checked the strip says so and every request waits for a fresh check (recheckAccess below).
const access=createAccessWatch({recheck:()=>recheckAccess(),changed(known,back){setOnline(known);if(!back||!state.user)return;visibleReferences(known,true);if(state.error&&!busy)void refresh();else rereadOrder();}});
// The console's own addresses (the training accounts, the download page) take the same session, so they wait for the same check.
const gatedFetch=access.gate((...a)=>fetch(...a));
const client=supabase.createClient(DELIVERY_CONFIG.supabaseUrl,DELIVERY_CONFIG.supabaseAnonKey,{auth:{storageKey:consoleSessionKey},
 global:{fetch:access.gate(arabicFetch(limitedFetch((...a)=>fetch(...a))))}});
const authGate=new DeliverySession(consoleSessionKey);
const backend=new ConsoleBackend(client);
// Messages, questions and the leave question of the whole console (console-feedback.js). Every section is given `feedback`
// and takes what it needs of it.
watchDoublePress();
const messages=createMessages(),{notify,setOnline}=messages,dialogs=createDialogs(),{ask,confirmAction,promptAction}=dialogs,leaveGuard=createLeaveGuard(confirmAction);
const feedback={notify,ask,leaveGuard};
/** A failed action, said once: its reason in Arabic, or the caller's own words. */
const failed=(error,fallback)=>notify(arabicError(error,fallback,{write:true}),{kind:'error'});
// The files of a section or a window that is opened for the first time (console-parts.js). A section asks for its own as it is
// drawn without them (render), and says itself when they do not come.
let sectionComing='';
function bringSection(again=false){
 const part=partOf(state.route);
 if(have(part)||sectionComing===part||faultOf(part)&&!again)return;
 sectionComing=part;
 const drawn=()=>{
  if(sectionComing===part)sectionComing='';
  if(partOf(state.route)!==part)return;
  render();
  if(document.activeElement===document.body)$('main')?.focus({preventScroll:true});
  if(state.loaded)bringNext();
 };
 bring(part).then(drawn,drawn);
}
// A window that another section or a command opens: its files first, then the same step goes on, unless the person has gone on
// to something else meanwhile, and only the newest of several presses. → what `step` answers, or `none` when it was not taken.
let needed=0;
function need(part,step,none){
 if(have(part))return step();
 const turn=++needed,session=generation,route=state.route,modal=modalGeneration,here=()=>turn===needed&&session===generation&&route===state.route&&modal===modalGeneration;
 let said=null;const slow=setTimeout(()=>{if(here())said=notify('جارٍ الفتح…',{kind:'info',key:'part',stay:Infinity});},400);
 return bring(part).then(()=>{clearTimeout(slow);said?.();return here()?step():none;},({fault})=>{
  clearTimeout(slow);said?.();
  if(here())notify(fault==='failed'?'تعذّر تحميل ملفات هذه النافذة. يلزم التحقق من الاتصال.':fault==='renewed'?'صدر تحديث للوحة، ويلزم تحميلها من جديد لفتح هذه النافذة.':'تعذّر تحميل ملفات هذه النافذة مرة أخرى. يلزم تحميل اللوحة من جديد.',
   {kind:'error',key:'part',action:fault==='failed'?{label:'إعادة المحاولة',run:()=>void need(part,step,none)}:{label:'إعادة التحميل',run:renewPage}});
  return none;
 });
}
// The press that waited for its files goes on. The page may have been drawn again meanwhile: then the button in its place, or
// else the same one, is what was pressed.
function pressAgain(b){
 if(b.isConnected)return b.click();
 const twin=[...document.querySelectorAll('[data-action]')].find(x=>x.dataset.action===b.dataset.action&&x.dataset.value===b.dataset.value&&x.dataset.id===b.dataset.id&&!x.disabled);
 if(twin)return twin.click();
 b.hidden=true;$('page').append(b);b.click();b.remove();
}
// The page is loaded again only when the person says so, and only after she is asked about what is typed.
async function renewPage(){if(!leaveGuard.dirty()||await leaveGuard.ask())location.reload();}
// What is likely opened next comes while nothing else is asked for: what the section on screen opens, then the tabs of the bar.
function bringNext(){
 const on=partOf(state.route),session=generation;
 const next=on==='catalogue'?['studio']:['orders','captains'].includes(on)?['new-order']:state.route==='home'?['decisions']:[];
 bringQuietly([...next,'orders','captains'].filter(part=>canRead({studio:'catalogue',captains:'followups'}[part]||'orders')),()=>session===generation&&!!state.user);
}
// The work of a question (`run` in console-feedback.js): it stays open with what was typed until the server has answered,
// and the rest of the console waits with it.
const holding=work=>async values=>{busy=true;try{return await work(values);}finally{busy=false;}};
// Downloads are part of the full console. No section grants or partner shells can expose the editor.
const fullRoutes=ROUTES.flatMap(r=>r[0]==='settings'?[r,['downloads','إدارة صفحة تحميل التطبيقات','download-simple','النظام']]:[r]);
// Separate owner controls on the live dashboard from the isolated lab.
const aiRoutes=DELIVERY_CONFIG.preview===true&&DELIVERY_CONFIG.appOrigin===location.origin
 ? [['nature-ai','مختبر NatureCare AI','leaf','النظام']]
 : !DELIVERY_CONFIG.preview&&location.origin==='https://dashboard.nature-care.net'
 ? [['nature-ai','إعدادات زَهرة ووَردة','leaf','النظام']]:[];
const ownerRoutes=fullRoutes.flatMap(r=>r[0]==='settings'?[r,['intros','مقدّمات التطبيقات','device-mobile','النظام'],['backups','النسخ الاحتياطي','archive','النظام'],...aiRoutes]:r[0]==='financial-statements'?[r,['tsa','حوالات شام كاش','wallet','المتابعة'],['telecom','خدمات الاتصالات','device-mobile','المتابعة']]:[r]);
// Their files are here by the time render() mounts them (console-parts.js).
let downloadStudio;
function clearDownloads(){
 downloadStudio?.destroy();
 downloadStudio=null;
}
function mountDownloads(page){
 const first=!downloadStudio;
 downloadStudio??=createDownloadStudio({client,send:gatedFetch,icon,bloom,verifyAccess,confirm:confirmAction,...feedback});
 if(downloadStudio.root.parentElement!==page)page.replaceChildren(downloadStudio.root);
 if(first)void downloadStudio.reload();
}
let natureLab;
function leaveNatureLab(){
 natureLab?.destroy();
 natureLab=null;
}
function mountNatureLab(page){
 const first=!natureLab;
 natureLab??=createNatureLab({client,bloom,verifyAccess,confirm:confirmAction,verifyOwner:()=>OwnerMfa.ensure(()=>{}),
  revisionsBlock,canRead,openSource:(link,current)=>openAdminAiSource(link,{}, {current,leave:current})});
 if(natureLab.root.parentElement!==page)page.replaceChildren(natureLab.root);
 if(first)void natureLab.reload();
}
let introCenter;
function leaveIntros(){
 introCenter?.destroy();
 introCenter=null;
 identity={};
}
function mountIntros(page){
 if(!ownerKnown(page))return;
 const first=!introCenter;
 introCenter??=createIntroCenter({client,confirm:confirmAction,verifyOwner:()=>OwnerMfa.ensure(()=>{})});
 if(introCenter.root.parentElement!==page)page.replaceChildren(introCenter.root);
 if(first)void introCenter.reload();
}
let backupCenter;
function leaveBackups(){
 backupCenter?.destroy();
 backupCenter=null;
}
function mountBackups(page){
 const first=!backupCenter;
 backupCenter??=createBackupCenter({backend,icon,verifyAccess,verifyOwner:report=>OwnerMfa.ensure(report),leaveGuard});
 if(backupCenter.root.parentElement!==page)page.replaceChildren(backupCenter.root);
 if(first)void backupCenter.reload();
}
// A section only the owner opens asks for the identity when its button is pressed, never by itself: a card says what the
// section holds and why it asks. A confirmed session goes straight in. What the server requires stays as it was.
const OWNER_SECTIONS={
 tsa:['حوالات شام كاش','الحوالات الواردة إلى محفظة الشركة، والقرار في كل واحدة منها، وحدّ الاعتماد التلقائي.','اعتماد الحوالة يغيّر رصيد صاحبها، لذلك يُطلب رمز تطبيق المصادقة قبل فتح القسم.'],
 telecom:['خدمات الاتصالات','طلبات شحن الهاتف، وحسابات المزوّدين ودفعاتهم، وأسعار الخدمات.','القسم يسجّل دفعات ويكشف أرقام هواتف، لذلك يُطلب رمز تطبيق المصادقة قبل فتحه.'],
 intros:['مقدّمات التطبيقات','أفلام المقدّمة ومكتبتها، والتطبيق الذي تظهر فيه وموعدها.','المقدّمة تظهر لكل من يفتح التطبيق، لذلك يُطلب رمز تطبيق المصادقة قبل فتح القسم.']
};
let identity={};
function ownerKnown(page){
 if(identity.route!==state.route){identity={route:state.route};void askIdentity(()=>OwnerMfa.confirmed());}
 if(identity.known)return true;
 const [title,holds,why]=OWNER_SECTIONS[state.route],name=`<h1 class="sr-only">${E(title)}</h1>`;
 if(!identity.asked)page.innerHTML=name+'<p class="owner-card-wait" role="status">جارٍ فتح القسم…</p>';
 else if(identity.failed)page.innerHTML=name+readError(identity.failed,'owner-check');
 else if(!page.querySelector('.owner-card'))page.innerHTML=`${name}<section class="panel owner-card" aria-labelledby="owner-card-title"><span class="empty-icon">${icon('shield-check')}</span>
  <h2 id="owner-card-title">يلزم تأكيد الهوية لفتح «${E(title)}»</h2><p>${E(holds)}</p><p>${E(why)} يكفي التأكيد مرة واحدة حتى تسجيل الخروج.</p>
  <p class="form-error" role="alert" data-owner-card-error></p><button type="button" class="button primary" data-action="owner-identity">${icon('shield-check')}<span>تأكيد الهوية</span></button></section>`;
 return false;
}
async function askIdentity(ask){
 const mine=identity;let problem='';
 try{mine.known=await ask(text=>{problem=text;})===true;}catch(e){mine.failed=arabicError(e,'تعذّر التحقق من الهوية. يمكن إعادة المحاولة.');}
 if(mine!==identity||state.route!==mine.route)return;
 const box=document.querySelector('[data-owner-card-error]');if(box)box.textContent=problem;
 if(mine.known||!mine.asked){mine.asked=true;render();}
}
let treasury=null,telecomPlace=null,tsaPlace=null;
function leaveTsa(){treasury?.destroy();treasury=tsaPlace=null;identity={};}
function mountTsa(page){
 if(!ownerKnown(page))return;
 const init=!treasury;
 treasury??=createTsa({backend,verifyOwner:()=>OwnerMfa.ensure(()=>{}),refused:(form,field,text)=>showFieldErrors(form,[[field,text]]),leaveGuard,kept:tsaPlace?.status?{status:tsaPlace.status}:keptFilters.of('tsa-transfers'),links:tsaPlace?.section==='links'});tsaPlace=null;
 if(treasury.root.parentElement!==page)page.replaceChildren(treasury.root);
 if(init)void treasury.reload();
}
let telecom=null;
function leaveTelecom(){telecom?.destroy();telecom=telecomPlace=null;identity={};}
function mountTelecom(page){
 if(!state.isOwner||state.route!=='telecom'||!ownerKnown(page))return;
 const init=!telecom;
 telecom??=createTelecom({backend,broker:false,verifyOwner:()=>OwnerMfa.ensure(()=>{}),leaveGuard,kept:tab=>keptFilters.of('telecom-'+tab),place:telecomPlace,waits:()=>state.waitingWork.known===true});telecomPlace=null;
 if(telecom.root.parentElement!==page)page.replaceChildren(telecom.root);
 if(init)void telecom.reload();
}
const financialStatements=later('statements',()=>financialStatementsController({backend}));
// The person whose statement was asked for before the files of the section came, also when they failed and were asked for again.
// Another section forgets the person (navigate).
let statementOf=null;
function pickStatement(...person){if(have('statements'))void financialStatements.select(...person);else statementOf=person;}
arrived('statements',()=>{const person=statementOf;statementOf=null;if(person)void financialStatements.select(...person);});
const profitability=later('profitability',()=>profitabilityController({backend,openOrder:id=>showOrder(id),canOpenOrder:()=>canRead('orders'),leaveGuard}));
const custodyAudit=later('custody',()=>custodyReconciliationController({backend,canWrite:()=>canEdit(CUSTODY_AUDIT_ROUTE),canReadStatements:()=>canRead(FINANCIAL_STATEMENTS_ROUTE),openStatement:p=>{pickStatement('captain~'+p.captain_id,p.name);navigate(FINANCIAL_STATEMENTS_ROUTE);}}));
const adminAi=later('assistant',()=>createAdminAi({
 dialog:$('admin-ai'),
 request:(body,signal)=>backend.adminAi(body,signal),
 allowed:()=>Boolean(state.user&&state.adminAi&&!authGate.blocked),
 canManage:()=>state.isOwner===true,
 openSource:openAdminAiSource,
}),{isOpen:()=>false});
const blankPaymentStats=()=>({result:null,loading:false,error:''});
// What the pass over what waits has to say to the home page (console-pass.js).
const blankPass=()=>({account:()=>state.user&&!state.adsOnly&&!state.partnerOnly?{canEdit,full:()=>!state.scoped}:null,waits:null,kept:{},open:null});
const state={pass:blankPass(),waitingWork:blankWaitingWork(),rail:readRail(),trends:{result:null,loading:false,error:''},route:'home',coverageOptions:null,coverageError:'',diagnostics:blankDiagnostics(),pickups:{result:null,loading:false,error:''},pickupCash:blankCash(),paymentStats:blankPaymentStats(),data:blankData(),query:'',filters:{},loaded:false,error:'',synced:null,name:'',loading:false,user:null,compact:false,users:blankUsers(),teams:blankTeams(),orders:blankOrders(),catalogue:blankCatalogue(),audit:blankAudit(),stock:blankStock(),runout:blankRunout(),invoices:blankInvoices(),transfers:blankTransfers(),pendingInvoices:null,captainOps:blankCaptainOps(),captainRequests:blankCaptainRequests(),incentives:blankIncentives(),incentiveSettings:blankIncentiveSettings(),peerTransfers:blankPeerTransfers(),shipping:blankShipping(),invest:blankInvest(),waitSupply:blankWaitSupply(),inquiries:blankInquiries()};
const transition=later('settings',()=>transitionController({state,backend,render,verifyAccess,confirm:confirmAction,verifyOwner:report=>OwnerMfa.ensure(report)}));
const otpWindow=later('settings',()=>otpWindowController({state,backend,render,verifyAccess,confirm:confirmAction,verifyOwner:report=>OwnerMfa.ensure(report)}));
function readRail(){try{return localStorage.getItem(RAIL_KEY)==='rail';}catch{return false;}}
let generation=0,modalGeneration=0,accessTimer,busy=false,dirty=false,editor=null,searchQuery='',returnFocus=null,sheetOrigin=null,preferenceKey='';
// Records (an order, a follow-up) open full screen on phones and beside their list on desktop; each record level is a
// history step so the phone's back returns to the previous level, then to the list at the same place (console-shell.js).
const nav=createNavigator({resume:hash=>{const route=routeFromHash(hash);if(route!==state.route)navigate(route,{},{motion:'fade'});}});let sheetDepth=0,sheetStack=[],clickInSheet=false,stepped=false,returnKey=null,listScroll=0,scrolledList='',currentRecord=null;
// A tool with its own levels inside the sheet («الأجواء الموسمية»: a scene full screen on a phone) adds a history step;
// the phone's back then returns to its list through `sheetInner` instead of closing the sheet.
let sheetInner=null;
const sheetLevel={push(back){sheetInner=back;stepIn(++sheetDepth);},pop(){if(sheetInner&&sheetDepth>1)history.back();}};
// The open record when it has an address (console-links.js), and the address of the step it stands on. A form opened from inside
// a record is none itself, and leaves the step its address: a reload opens the record.
let linked=null,stepHash='';
const addressOf=record=>{const of=recordKind(record);return of&&canRead(of.section)?recordHash(record):'';};
const stepIn=depth=>nav.push({ncSheet:depth,on:state.route,...(onList()&&{list:onList()})},stepHash||'#'+state.route);
// What the home page and the menu say of three sections, before any of them is opened (console-home-work.js).
const captainHome=captainSummary({state,backend,session:()=>generation,homeChanged:()=>homeChanged()});
const requestsHome=requestsSummary({state,backend,session:()=>generation,homeChanged:()=>homeChanged(),render:()=>render()});
const peerHome=peerSummary({state,backend,session:()=>generation,homeChanged:()=>homeChanged(),routesChanged:()=>paintSections(openRoutes(),menuRoute())});
// What the sections tell the pass over what waits, once it is there (console-pass-page.js).
let passWork=null;
const passHooks=Object.fromEntries(['holds','decided','settled','failed'].map(name=>[name,(...x)=>passWork?.hooks[name](...x)]));
// Captain operations (follow-ups, decisions, rounds): screens in console-captain-ops.js, wired to the console's session.
const captainWork=later('captains',()=>captainOps({state,backend,summary:captainHome,sheet,render:()=>render(),homeChanged:()=>homeChanged(),...feedback,navigate:r=>navigate(r),closeSheet:()=>closeSheet(),verifyAccess:()=>verifyAccess(),
 openSheet:(html,at=null)=>{editor=null;dirty=false;openSheet(html,{at});},openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},session:()=>generation,isBusy:()=>busy,held:()=>held(false),setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;},live:()=>live,
 // What a call to a customer ended with: who may record it, and where it goes on from (the record in place of another, the
 // row a phone goes back to, the page of the order).
 canReceive:()=>canEdit('finance'),receive:(round,b)=>receiveInRound(round,b),beside:()=>state.route===EVENING_ROUTE||!!passWork?.open(),drawing:()=>modalGeneration,
 // The page «ما بقي قبل نهاية اليوم», when it is the one behind the record.
 pass:passHooks,again:()=>{if(state.route===EVENING_ROUTE)evening?.soon();},
 canEdit:route=>canEdit(route),leaveGuard,reading:route=>{if(route==='followups')void learnOrderSteps();},replaceRecord:(html,record)=>{clickInSheet=false;openSheet(html,{record});},returnTo:el=>{returnFocus=el;returnKey=focusKey(el);},
 // open: the order is still what is open; the lists are read again either way.
 async readOrder(id,{saved=false,open=true}={}){const session=generation,shown=modalGeneration;if(saved)await refreshAfterWrite('orders');if(open&&session===generation&&sheet.open&&shown===modalGeneration)await showOrder(id,{again:true});}}),{loadSummary:captainHome.loadSummary,quietSummary:captainHome.quietSummary});
// «تأكيد الدفعات والمصاريف» (console-captain-requests.js): what captains declared, decided here; also the gate before a receipt.
const requestsWork=later('requests',()=>captainRequestsController({state,backend,summary:requestsHome,sheet,render:()=>render(),homeChanged:()=>homeChanged(),...feedback,closeSheet:()=>closeSheet(),verifyAccess:()=>verifyAccess(),
 openSheet:html=>{editor=null;dirty=false;openPayment(html);},openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},session:()=>generation,isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;},
 pass:passHooks,live:()=>live,drawing:()=>modalGeneration,edit:v=>edit(v),afterDecision:()=>{if(state.route==='finance'||sheet.querySelector('[data-captain-account]'))void refreshAfterWrite('orders');}}),{loadSummary:requestsHome.loadSummary,quietSummary:requestsHome.quietSummary});
// A payment received inside a captain's round (console-captain-ops.js): what comes before its form, and the form, stand over the round.
// Back brings the round again, and so does the receipt once it is recorded. depth: how deep the round itself stands.
let paying=null;
const payingFor=captain=>paying?.round.captain_id===captain&&sheet.open&&sheetStack.length>=paying.depth?paying:null;
function openPayment(html){const over=!!paying&&sheet.open&&sheetStack.length===paying.depth;if(over)paying.free();openSheet(html,{inside:over});
 // In the round it is a step of the record: its name is read first, and no keyboard covers a phone.
 if(paying)$('sheet-title')?.focus({preventScroll:true});}
// round: null for the payment alone, from a line of «ما بقي قبل نهاية اليوم».
async function receiveInRound(round,b,captain=round?.captain_id){
 if(busy||!canEdit('finance'))return;
 const session=generation,modal=modalGeneration,id=captain,free=working(b,'جارٍ التحميل…'),here=()=>session===generation&&modal===modalGeneration&&(round?sheet.open:state.route===EVENING_ROUTE);
 try{
  // His balances now: a limited account reads them with the section they belong to.
  const balances=(state.scoped?await backend.loadSection('finance'):await backend.captainAccounts()).balances;
  if(!here())return;
  state.data.balances=balances;
  if(!balances.some(x=>x.captain_id===id&&Number(x.balance)>0)){notify('لا مبلغ مطلوب من الكابتن الآن.',{kind:'info'});free();await (round?captainWork.roundAgain(round):evening?.read());return;}
  paying=round&&{round,depth:sheetStack.length,free};await edit('payment:'+id);
 }catch(e){if(here())failed(e,'تعذّرت قراءة رصيد الكابتن. يمكن إعادة المحاولة.');}
 finally{free();}
}
// Decisions one after another (console-queue.js): a section opens it with its list and says what is decided and how.
const queueWork=later('decisions',()=>createQueue({sheet,...feedback,working,openRecord:(html,record)=>{editor=null;openSheet(html,{record});},replaceRecord:(html,record)=>{clickInSheet=false;openSheet(html,{record});},
 showing:()=>!!sheet.querySelector('[data-queue]'),session:()=>generation,verifyAccess:()=>verifyAccess(),isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;}}));
// What is decided that way (console-decisions.js): decisions.open('price'|'pickup'|'membership'|'team', id) from anywhere.
const whole=()=>!!state.user&&!state.scoped&&!state.adsOnly;
const decisions=later('decisions',()=>createDecisions({state,backend,queue:queueWork,notify,failed:(e,words)=>failed(e,words),canEdit:route=>canEdit(route),canRead:route=>canRead(route),navigate:route=>navigate(route),session:()=>generation,
 full:whole,async changed(kind){
  if(kind==='price'||kind==='pickup')return refreshAfterWrite('orders');
  if(kind==='membership'){await refreshAfterWrite('members');if(state.route==='staff')await loadUsers();return;}
  bootStale=true;await Promise.all([teamRequests?.reload(),state.route==='teams'?loadTeams():null,refreshLeadershipSummary()]);if(state.route==='home')render();
 }}),{can:kind=>canEdit(DECISION_SECTIONS[kind])&&(kind!=='membership'||whole())});
// A line of the home page opens the first of its decisions. What this account does not decide, or a list where nothing waits for
// the administration, opens as the list it is.
const DECIDED={pricing:'price',withdrawals:'pickup',memberships:'membership',pending:'membership','team-requests':'team'};
// The pressed button is locked while the first is read: Back gives the focus to it all the same.
async function decide(b,kind,id=''){const yes=await need('decisions',()=>decisions.open(kind,id));if(yes&&b){returnFocus=b;returnKey=focusKey(b);}return yes;}
function openDecided(b,id,list){
 const kind=DECIDED[id],session=generation;if(!decisions.can(kind))return list();
 void withBusy(b,async()=>{if(await decide(b,kind)===false&&kind==='pickup'&&session===generation&&state.route==='home')await list();},'جارٍ التحميل…');
}
// The operational sections change by themselves (console-live.js, docs/console-realtime.ar.md): each one names its list,
// how to read the same page again without touching the screen, and how to open its first page.
const typing=()=>[...sheet.querySelectorAll('textarea,input')].some(x=>x.value!==x.defaultValue||x.checked!==x.defaultChecked);
const opsSection=(route,attr,field,plain,read)=>({route,attr,slice:()=>state.captainOps[route],size:()=>OPS_PAGE,offset:()=>state.captainOps[route].offset,
 key:()=>JSON.stringify([state.captainOps[route][field],state.captainOps[route].offset]),total:r=>Number(r.counts?.[state.captainOps[route][field]])||0,
 plain:()=>state.captainOps[route][field]===plain,read:()=>read(state.captainOps[route]),first(){state.captainOps[route].offset=0;void captainWork.load(route);}});
// The inventory lists (console-stock.js, console-transfers.js). One that stands inside a warehouse is read with the
// warehouse's own counts above it.
const inside=()=>state.route==='stock'&&!!state.stock.warehouse;
const pageSlice=(model,field)=>({get result(){return model()[field];},set result(page){model()[field]=page;},get loading(){return model().loading;}});
const inventorySection=({model,field='page',offset='offset',rpc,params,ask=()=>[rpc,params()],size=()=>STOCK_PAGE_SIZE,...section})=>({
 slice:(slice=>()=>slice)(pageSlice(model,field)),size,offset:()=>Number(model()[field]?.offset)||0,key:()=>JSON.stringify(ask()),total:page=>Number(page.total)||0,
 async read(){
  const [rpc,asked]=ask(),[page,counts]=await Promise.all([backend.rpc(rpc,asked),inside()?backend.directoryRead('warehouses'):null]);
  if(!Array.isArray(page?.rows))throw Error('تعذّر قراءة الصفحة من الخادم.');
  return {...inventoryRows(stockPage(page)),offset:asked.p_offset||0,asked:askedOf(rpc,asked),extra:counts};
 },
 // The proposed transfer of the warehouse is counted again with them (its number stands beside theirs).
 extra(counts){if(counts){state.stock.warehouses=counts;void readDays({again:true})?.then(()=>{if(inside())paintInventory();});}},first(){model()[offset]=0;void loadInventory({paging:1});},...section});
const inventorySections={
 invoices:inventorySection({route:'invoices',attr:'data-invoice-row',active:()=>invoiceRoute(),model:()=>state.invoices,rpc:'inventory_invoice_page',params:()=>invoiceQuery(),
  plain:()=>!state.invoices.search&&state.invoices.status==='all'&&(inside()||!state.invoices.warehouse)}),
 transfers:inventorySection({route:'transfers',attr:'data-transfer-row',active:()=>transferRoute(),model:()=>state.transfers,rpc:'stock_transfer_page',params:()=>transferQuery(),
  plain:()=>state.transfers.status==='all'&&(inside()||!state.transfers.warehouse)}),
 // Every change of stock is told by its warehouse: another warehouse's touches neither of these two.
 stock:inventorySection({route:'stock',attr:'data-stock-row',active:()=>inside()&&state.stock.tab==='inventory',model:()=>state.stock,ask:()=>stockRead(state),
  size:()=>state.stock.pageSize||STOCK_PAGE_SIZE,hears:signal=>thisWarehouse(signal),gapMs:5000,plain:()=>!state.stock.search&&!state.stock.category&&state.stock.availability==='all'}),
 movements:inventorySection({route:'stock',topics:['stock'],attr:'data-movement-row',active:()=>inside()&&state.stock.tab==='movements',model:()=>state.stock,field:'movements',offset:'movementOffset',
  rpc:'admin_inventory_movements',params:()=>({p_warehouse:state.stock.warehouse,p_offset:state.stock.movementOffset}),hears:signal=>thisWarehouse(signal),gapMs:5000,plain:()=>true}),
 // The directory of warehouses is whole: no pages, and the supply panel above it.
 warehouses:{route:'stock',topics:['stock'],attr:'data-warehouse-row',active:()=>state.route==='stock'&&!state.stock.warehouse&&!runoutRoute(),gapMs:5000,
  slice:(slice=>()=>slice)({page:null,get result(){const rows=state.stock.warehouses;if(!rows)return null;if(this.page?.rows!==rows)this.page={rows,total:rows.length,offset:0};return this.page;},
   set result(page){this.page=page;state.stock.warehouses=page.rows;},get loading(){return state.stock.loading;}}),
  size:()=>Infinity,offset:()=>0,key:()=>'',total:page=>page.total,plain:()=>true,first(){},
  async read(){const [rows,supply]=await Promise.all([backend.directoryRead('warehouses'),backend.stockAttention()]);if(!Array.isArray(rows))throw Error('تعذّر قراءة المستودعات.');return {rows,total:rows.length,offset:0,extra:supply};},
  extra(supply){if(supply)state.data.stockAttention=supply;}}};
const thisWarehouse=signal=>signal.kind==='stock'&&(signal.id==null||signal.id===state.stock.warehouse);
// The home page is many small reads (console-home-live.js): each answers with what it puts in the state. How often each
// is read while its section is busy, and while the live line is down, follows what it costs the server
// (docs/console-realtime.ar.md): the two heavy ones, what needs attention and today's numbers, wait the longest.
const putData=async(key,read)=>{const data=state.data,value=await read();return ()=>{if(state.data===data)data[key]=value;};};
const LIGHT={gapMs:15000,restMs:60000},QUIET={gapMs:30000,restMs:60000},HEAVY={gapMs:60000,restMs:5*60000};
const homeSection={route:'home',attr:'data-home-order',active:()=>state.route==='home'&&!state.scoped,topics:['orders','followups','decisions','captain-requests','invoices','stock','home'],
 every:'دقيقة',pace:'تُحدَّث الطلبات والمهام كل دقيقة، وأرقام اليوم والتنبيهات كل 5 دقائق',hints:{live:'تصل الطلبات والمهام لحظة حفظها. أرقام اليوم والتنبيهات تُحدَّث مرة كل دقيقة على الأكثر.'},
 slice:(slice=>()=>slice)({get result(){return state.loaded?homeOrders(state):null;},set result(page){setHomeOrders(state,page);},get loading(){return state.loading;}}),
 size:()=>HOME_ORDERS,offset:()=>0,key:()=>'',total:page=>Number(page.total)||0,plain:()=>true,first(){},
 read:()=>backend.orders({...blankOrderFilters(),statuses:OPEN,sort:'newest'},0,HOME_ORDERS),
 counters:{
  sources:{
   open:{...LIGHT,list:true},
   trends:{...HEAVY,async read(){const read=trendsRead,result=await backend.homeTrends(14);if(!Array.isArray(result?.series))throw Error('تعذّر تحميل الرسوم.');
    return ()=>{if(read===trendsRead)Object.assign(state.trends,{result,error:'',at:new Date().toISOString()});};}},
   attention:{...HEAVY,async read(){const data=state.data,value=await backend.attention();return ()=>{if(state.data===data){state.attention=value;state.attentionFailed=false;}};}},
   invoices:{...LIGHT,async read(){const read=pendingInvoiceRequest,page=await readPendingInvoices(state.pendingInvoices?.offset||0);return ()=>{if(read===pendingInvoiceRequest)state.pendingInvoices=page;};}},
   requests:{...LIGHT,read:()=>requestsWork.quietSummary()},
   peer:{...LIGHT,read:()=>peerWork.quietSummary()},
   captains:{...QUIET,read:()=>captainWork.quietSummary()},
   cash:{...QUIET,read:()=>captainHome.quietCash()},
   supply:{...QUIET,read:()=>putData('stockAttention',()=>backend.stockAttention())},
   waiting:{...QUIET,read:()=>putData('waitSupply',()=>backend.waitSupplyDrafts())},
   inquiries:{...QUIET,read:()=>putData('inquiriesOpen',()=>backend.openInquiryCount())},
   leadership:{...QUIET,read:()=>putData('leadership',()=>backend.rpc('admin_leadership_summary'))}
  },
  feeds:{orders:{order:['open','trends','attention','waiting']},followups:{followup:['captains']},decisions:{decision:['captains']},'captain-requests':{request:['requests','attention','cash']},
   invoices:{invoice:['invoices']},stock:{stock:['attention'],supply:['supply','waiting']},
   home:{peer:['peer'],inquiries:['inquiries'],attention:['attention'],leadership:['leadership']}}},
 paint(put){const said=paintHomeLive(state,put);homeChanged({still:true});return said;}};
// «ما بقي قبل نهاية اليوم» listens where the home page listens, and reads itself. heardAt: the last signal, which a reading that
// began after it holds already. closedAt: the last one that told of a round, which its other readings leave out.
let heardAt=0,closedAt=0;
const eveningSection={route:EVENING_ROUTE,attr:'data-evening-row',topics:['decisions','captain-requests','home'],every:'دقيقة',hints:{live:'تصل الدفعات والقرارات وإغلاق الجولات لحظة حفظها. المبالغ تُحدَّث كل دقيقة.'},
 slice:(slice=>()=>slice)({result:null,loading:false}),size:()=>0,offset:()=>0,key:()=>'',total:()=>0,plain:()=>true,first(){},read:async()=>null,
 hears(signal){heardAt=Date.now();if(signal.kind==='rounds')closedAt=heardAt;return true;},
 counters:{sources:{all:{gapMs:3000,restMs:5*60000,async read(){if(evening&&(evening.readAt()<=heardAt||Date.now()-evening.readAt()>30000))await evening.again();return null;}},
   rounds:{gapMs:3000,restMs:5*60000,async read(){if(evening&&evening.roundsAt()<=closedAt)await evening.again(true);return null;}}},
  feeds:{decisions:{decision:['all']},'captain-requests':{request:['all']},home:{rounds:['rounds']}}}};
const live=consoleLive({state,canRead,html:()=>renderPage(state),render:()=>render(),drawn:()=>{redrawn();work.painted();},busy:()=>busy,drawing:()=>modalGeneration,
 heard(topic,id){if(topic==='orders')numberLine.changed(id);},listed(name,rows){if(name==='orders')numberLine.listed(rows);},
 // An invoice waiting for its approval is being reviewed by its numbers: they never change under the reader.
 held:()=>!!editor||dirty||busy||$('confirm').open||typing()||!!(state.captainRequests.confirming||state.captainRequests.rejecting)||!!sheet.querySelector('[data-transfer-form],[data-invoice-approve]'),
 current:()=>{if(!sheet.open)return null;const decision=sheet.querySelector('#ops-decision-form')?.dataset.id,invoice=sheet.querySelector('[data-invoice-open]')?.dataset.invoiceOpen;
  return decision?{kind:'decision',id:decision}:invoice?{kind:'invoice',id:invoice}:currentRecord||(editor?.kind.startsWith('order-')?{kind:'order',id:editor.id}:null);},
 async reopen(kind,id){
  if(busy||leaveGuard.dirty('sheet')&&!await leaveGuard.ask('sheet'))return;
  dirty=false;editor=null;clickInSheet=false;
  if(kind==='order')await showOrder(id);
  else if(kind==='creq')await requestsWork.click('creq-open',id);
  else if(kind==='invoice')await showStockInvoice(id);
  else if(kind==='transfer')await showStockTransfer(id);
  else await captainWork.click(kind==='followup'?'ops-followup':'ops-decision',id);
 },
 sections:{
  orders:{route:'orders',attr:'data-row-order',slice:()=>state.orders,size:()=>state.orders.pageSize||ORDER_PAGE,offset:()=>Number(state.orders.result?.offset)||0,
   key:()=>JSON.stringify([state.orders.filters,state.orders.offset,state.orders.pageSize]),total:r=>Number(r.total)||0,
   plain:()=>!activeFilters(state.orders.filters).length&&!state.orders.filters.statuses?.length,
   read:()=>backend.orders(serverFilters(state.orders.filters),state.orders.offset,state.orders.pageSize||ORDER_PAGE),first(){state.orders.offset=0;void loadOrders({paging:1});}},
  followups:opsSection('followups','data-ops-followup','filter','postponed',s=>backend.followups(s.filter,s.offset)),
  decisions:opsSection('decisions','data-ops-decision','status','open',s=>captainWork.decisionPage(s)),
  [REQUESTS_ROUTE]:{route:REQUESTS_ROUTE,attr:'data-creq-row',slice:()=>state.captainRequests,size:()=>REQUEST_PAGE,offset:()=>state.captainRequests.offset,
   key:()=>{const s=state.captainRequests;return JSON.stringify([s.status,s.kind,s.method,s.captain,s.q,s.offset]);},
   total:r=>{const s=state.captainRequests;return s.kind||s.method||s.captain||s.q?0:Number(r.counts?.[s.status])||0;},
   plain:()=>{const s=state.captainRequests;return s.status==='pending'&&!s.kind&&!s.method&&!s.captain&&!s.q;},
   read:()=>requestsWork.quiet(),first(){state.captainRequests.offset=0;void requestsWork.load();}},
  ...inventorySections,home:homeSection,[EVENING_ROUTE]:eveningSection
 }});
// Several orders at once (console-list-work.js): what is ticked, the bar of its actions, and «تراجع».
// orderSteps: whether the server has the steps (20261231035000_order_batches.sql), null until it said so. The captains are a
// read of the same migrations for the same accounts, so asking for them changes nothing.
let orderSteps=null,orderStepsAsked=null;
async function learnOrderSteps(){
 if(orderSteps!==null||!canEdit('orders')||orderStepsAsked===generation)return;
 const session=orderStepsAsked=generation,current=()=>session===generation;
 try{const answer=await backend.orderCaptains();if(current())orderSteps=Array.isArray(answer?.captains);}
 // Any other failure is asked again with the next read of the list.
 catch(e){if(current()&&(missingFunction(e)||e.code==='PT403'))orderSteps=false;}
 if(orderStepsAsked===session)orderStepsAsked=null;
 if(current()&&orderSteps!==null&&state.route==='followups')render();
 if(current()&&orderSteps!==null)ordersLater();
 // An order opened by its link may be drawn before the answer: it gets the steps it lacks.
 const open=orderSteps&&current()&&sheet.open&&!busy&&!dirty&&editor===null&&currentRecord?.kind==='order'&&state.orders.details;
 if(open&&open.id===currentRecord.id&&canPostpone(open))await showOrder(open.id,{again:true});
}
const work=createListWork({...feedback,working,held:()=>held(),setBusy:v=>{busy=v;},session:()=>generation,verifyAccess:()=>verifyAccess(),
 here:()=>state.user&&!state.partnerOnly?state.route:null,repaint:()=>render(),record:()=>sheet.open?currentRecord:null,undo:request=>listSteps.undo(request)??backend.undoOrders(request),
 async open(name,id){
  if(!await clearWay())return;
  clickInSheet=false;if(name==='teams')return showTeam(id);
  // A follow-up that is not on this page any more: the order it was of.
  if(name==='followups'&&findFollowup(id))return captainWork.click('ops-followup',id);
  await showOrder(name==='followups'?listSteps.followups.order(id):id);
 },
 // As after one order: the list and the counts are read again, and the open order when it is one of them.
 async after(name,ids){
  // These two are read again where they stand; the summaries of the other sections when they are opened.
  if(name==='followups'){bootStale=true;void captainWork.loadSummary();return live.changed('followups',null,null);}
  if(name==='teams'){
   bootStale=true;void loadTeamDirectories(state.data);await loadTeams({stay:true});
   if(sheet.open&&!editor&&!dirty&&!busy&&ids.includes(shownTeam?.id)&&sheet.querySelector(`[data-action=edit][data-value="team:${CSS.escape(shownTeam.id)}"]`))await showTeam(shownTeam.id);
   return;
  }
  await refreshAfterWrite('orders');
  if(sheet.open&&!editor&&!dirty&&!busy&&currentRecord?.kind==='order'&&ids.includes(currentRecord.id))await showOrder(currentRecord.id,{again:true});
 },
 lists:{orders:{noun:'طلب',many:'الطلبات',kind:'order',row:'data-row-order',open:'order',ready:()=>canEdit('orders')&&orderSteps,key:()=>state.orders.listed||'',
  rows:()=>state.orders.result?.rows||[],item:orderItem,find:id=>findOrder(id),actions:()=>orderWork.actions},
 followups:{noun:'طلب',many:'المتابعات',kind:'followup',row:'data-ops-followup',open:'ops-followup',ready:()=>listSteps.followups.ready(),key:()=>state.captainOps.followups.filter,
  rows:()=>state.captainOps.followups.result?.rows||[],item:f=>listSteps.followups.item(f),find:id=>findFollowup(id),actions:()=>listSteps.followups.actions()},
 teams:{noun:'فريق',many:'الفرق',kind:'team',row:'data-team-row',open:'team-details',ready:()=>listSteps.teams.ready(),key:()=>state.teams.listed||'',
  rows:()=>state.teams.result?.rows||[],item:t=>listSteps.teams.item(t),find:id=>state.teams.result?.rows.find(t=>t.id===id),actions:()=>listSteps.teams.actions()}}});
const findFollowup=id=>state.captainOps.followups.result?.rows?.find(f=>f.id===id);
state.picks=name=>work.picks(name);
// Sorting from the headings (console-sort.js): how each list is read, or drawn, again from its first page. A list that is whole in
// the browser asks the server nothing.
const SORTED={
 orders(sort){const o=state.orders;clearTimeout(ordersTimer);o.filters={...o.filters,sort};o.offset=0;keepOrderFilters();return loadOrders({paging:1});},
 teams(){state.teams.offset=0;return loadTeams({stay:true});},
 users(){clearTimeout(usersTimer);state.users.offset=0;return loadUsers();},
 transfers(){state.transfers.offset=0;return loadInventory({paging:1});},
 invoices(){clearTimeout(stockTimer);state.invoices.offset=0;return loadInventory({paging:1});},
 stock(sort){clearTimeout(stockTimer);Object.assign(state.stock,{sort,offset:0});return loadInventory({paging:1});},
 runout(sort){clearTimeout(stockTimer);Object.assign(state.runout,{sort,offset:0});return loadInventory({paging:1});},
 warehouses:()=>paintInventory(),finance:()=>render(),collections:()=>paintCatalogue(),categories:()=>paintCatalogue(),
 products(){paintCatalogueResults();const field=document.querySelector('#page .nc-sort-field');if(field)field.outerHTML=sortField(state,'products');},
 joins(){state.teams.memberships.offset=0;paintTeams();},practice(){state.teams.practice.offset=0;paintTeams();}
};
const sorts=createSorts({probe:()=>backend.listsSort(),reveal:revealPaged,own:{orders:()=>state.orders.filters.sort,stock:()=>stockQuery(state.stock).p_sort,'stock:days':()=>state.stock.sort,runout:()=>state.runout.sort},read:(list,value)=>SORTED[list.split(':')[0]](value),
 learned(){if(state.route==='orders')ordersLater();else if(state.route==='teams')paintTeams();else if(state.route==='staff')paintUsers();else if(inventoryRoute())paintInventory();}});
state.sorts=sorts;
// «صدرت نسخة جديدة» (console-version.js). Whatever a reload would lose holds the update back: what the browser itself would ask
// about (unsaved), what is being saved, a form that is open, and rows that are ticked. Products stay ticked in the other sections,
// where nothing says so: there they travel with the update.
const occupied=()=>unsaved()||leaveGuard.saving()||investWork.uploading()||adminAi.held||editor!==null&&sheet.open||work.held||state.route==='catalogue'&&state.catalogue.selected.length>0;
const version=createVersion({notify,state,user:()=>state.user?.id||'',held:occupied,
 ticked:{of:()=>state.catalogue.selected,put(ids){state.catalogue.selected=ids;}},
 record:()=>sheet.open&&!linked?returnKey:null,moved(y){if(sheet.open)listScroll=y;},spot:route=>({profitability,telecom,tsa:treasury,[FINANCIAL_STATEMENTS_ROUTE]:financialStatements,[CUSTODY_AUDIT_ROUTE]:custodyAudit}[route]?.spot),sorts,
 page:{of:route=>route==='catalogue'&&state.catalogue.page?.offset||0,put(route,offset){const c=state.catalogue;if(route==='catalogue')arrived('catalogue',()=>{c.page={offset,query:catalogueSlice(c,[],sorts.of('products')).query};});}}});
// What those steps are, the state in the row, and the next order that waits (console-order-steps.js).
const orderWork=later('steps',()=>createOrderSteps({backend,work,...feedback,promptAction,working,on:()=>canEdit('orders')&&orderSteps===true,find:id=>findOrder(id),act:value=>orderAction(value),
 areaCaptain(id){const area=state.data.areas.find(a=>a.id===id),captain=area&&state.data.captains.find(c=>c.id===area.captain_id);return captain?{id:captain.id,name:captain.name,ready:areaReady(area,state.data)}:null;},
 record:()=>sheet.open?currentRecord:null,free:()=>!held()&&!dirty&&editor===null,busy:()=>held(),verifyAccess:()=>verifyAccess(),session:()=>generation,
 restore:(id,captain,reason)=>backend.rpc('admin_restore_reassign_order',{p_order:id,p_captain:captain,p_reason:reason}),
 async refresh(id){const shown=modalGeneration,session=generation;await refreshAfterWrite('orders');if(session===generation&&sheet.open&&shown===modalGeneration)await showOrder(id,{again:true});},
 async shown(order){
  // It takes the place of the one on screen, from its top, and the list marks it when it is on this page.
  clickInSheet=false;if(!await showOrder(order.id,{from:order})||!sheet.open)return;
  returnKey={action:'order',value:order.id};returnFocus=findByKey(returnKey);markWorkRecord(returnFocus);
  if(desktop())returnFocus?.scrollIntoView({block:'nearest',behavior:'instant'});listScroll=scrollY;
 }}));
// What is done to several follow-ups and to several teams (console-list-steps.js).
const listSteps=later('steps',()=>createListSteps({backend,ask:feedback.ask,postpone:orderWork.actions.find(a=>a.id==='postpone'),canPostpone:()=>canEdit('orders')&&orderSteps,
 canCall:()=>canEdit('followups')&&state.captainOps.results,canSwitch:()=>state.teams.tab==='live'&&canEdit('teams')}),{undo:()=>null,followups:{ready:()=>false,actions:()=>[]},teams:{ready:()=>false,actions:()=>[]}});
// «تعديل الأسعار» (console-product-prices.js): the ticked products, or a whole category, in one table of prices.
const priceWork=later('catalogue',()=>createPriceTable({sheet,backend,...feedback,verifyAccess:()=>verifyAccess(),closeSheet:()=>closeSheet(),level:sheetLevel,openSheet:html=>{editor=null;dirty=false;openSheet(html);},
 setDirty:v=>{dirty=v;},setBusy:v=>{busy=v;},held:()=>held(),session:()=>generation,canEdit:()=>canEdit('catalogue'),catalogue:()=>state.catalogue.data,settings:()=>state.data.settings,
 order:()=>catalogueLines(state),painted:()=>catalogueLater(),
 // What was in the table is done with: its ticks go, those of its options too, and the list shows the new prices.
 async saved(ids,tabled){
  const c=state.catalogue,done=new Set(tabled);
  c.selected=c.selected.filter(id=>!done.has(id)&&!done.has(c.data?.products.find(p=>p.id===id)?.family_id));
  await refreshAfterWrite('catalogue');
  if(document.activeElement===document.body)document.querySelector('#page [data-select-all]')?.focus({preventScroll:true});
 }}),{ready:()=>false});
state.canPrice=()=>priceWork.ready();
// «إعدادات حوافز التوصيل» (console-incentive-settings.js): the tier plans and switching incentives on.
const incentiveSettingsWork=later('incentives',()=>incentiveSettingsController({state,backend,render:()=>render(),...feedback,verifyAccess:()=>verifyAccess(),
 openSheet:html=>{editor=null;dirty=false;openSheet(html);},session:()=>generation,isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;}}));
// «حوافز التوصيل» (console-incentives.js): the cycles board, review, approval and payouts.
const incentivesWork=later('incentives',()=>incentivesController({state,backend,sheet,render:()=>render(),...feedback,closeSheet:()=>closeSheet(),verifyAccess:()=>verifyAccess(),
 openSheet:html=>{editor=null;dirty=false;openSheet(html);},openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},session:()=>generation,isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;}}));
const peerWork=later('peers',()=>peerTransfersController({state,backend,summary:peerHome,sheet,routesChanged:()=>paintSections(openRoutes(),menuRoute()),render:()=>render(),homeChanged:()=>homeChanged(),...feedback,navigate:(r,ready)=>navigate(r,{},{ready}),closeSheet:()=>closeSheet(),verifyAccess:()=>verifyAccess(),
 openSheet:(html,at=null)=>{editor=null;dirty=false;openSheet(html,{at});},openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},session:()=>generation,isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;}}),{loadSummary:peerHome.loadSummary,quietSummary:peerHome.quietSummary});
const shippingWork=later('delivery',()=>shippingController({state,backend,sheet,render:()=>render(),...feedback,closeSheet:()=>closeSheet(),verifyAccess:()=>verifyAccess(),
 openSheet:html=>{editor=null;dirty=false;openSheet(html);},openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},session:()=>generation,isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;}}));
// «إدارة توفّر المنتج» (console-availability.js): one product's decision, scan, preview and save, opened from the
// catalogue list, its cards, the studio's publish tab and the inquiries.
const productCard=id=>{const p=state.catalogue.data?.products?.find(x=>x.id===id)||state.data.products?.find(x=>x.id===id);if(!p)return null;
 const m=(p.media||[]).find(x=>x.role==='card'&&x.kind==='image')||(p.media||[]).find(x=>x.kind==='image');return {name:p.name,price:p.offer?.admin_price??p.price,thumb:m?(m.thumb_url||m.url):''};};
const availabilityWork=later('catalogue',()=>availabilityController({state,backend,sheet,openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},closeSheet:()=>closeSheet(),...feedback,
 verifyAccess:()=>verifyAccess(),canEdit:()=>canEdit('catalogue'),session:()=>generation,isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;},
 product:productCard,provinces:()=>(state.data.provinces||[]).filter(p=>p.active!==false).map(p=>({id:p.id,name:p.name})),
 saved:(id,r)=>{const c=state.catalogue;const entry={...r.label,demand:r.demand};c.availability={...(c.availability||{}),[id]:entry};if(c.data)c.data.availability=c.availability;notify('حُفظ قرار التوفّر ونُشر للمسوّقات.');if(state.route==='catalogue')paintCatalogue();},
 inquiries:async id=>{dirty=false;await closeSheet();state.inquiries.product=id||'';state.catalogue.tab='inquiries';if(state.route!=='catalogue')navigate('catalogue');else {paintCatalogue();void inquiriesWork.load();}}}));
const inquiriesWork=later('catalogue',()=>inquiriesController({state,backend,render:()=>{if(state.route==='catalogue')paintCatalogue();},...feedback,verifyAccess:()=>verifyAccess(),setBusy:v=>{busy=v;},homeChanged:()=>homeChanged()}));
// «طلبات انتظار المنتجات» (console-wait-supply.js): shipping drafts, direct pickup lists and the wait settings.
const waitWork=later('wait-supply',()=>waitSupplyController({state,backend,sheet,render:()=>render(),...feedback,openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},
 closeSheet:()=>closeSheet(),verifyAccess:()=>verifyAccess(),confirm:confirmAction,session:()=>generation,canEdit:()=>canEdit(WAIT_ROUTE),setBusy:v=>{busy=v;},homeChanged:()=>homeChanged()}));
let availabilityRead=0;
async function loadAvailability(){
 const c=state.catalogue,r=++availabilityRead,snapshot=generation;
 try{const o=await backend.availabilityOverview();if(r!==availabilityRead||snapshot!==generation)return;c.availability=o;c.availabilityAt=new Date().toISOString();c.availabilityError=false;}
 catch{if(r===availabilityRead&&snapshot===generation){c.availability=c.availability||{};c.availabilityError=true;}}
 finally{if(r===availabilityRead&&snapshot===generation){if(c.data)c.data.availability=c.availability;catalogueLater();}}
}
// Investment centre (console-invest.js): wallets, deposits, participations and settlements of the investment section.
const investWork=later('invest',()=>investController({state,backend,sheet,render:()=>render(),...feedback,closeSheet:()=>closeSheet(),verifyAccess:()=>verifyAccess(),
 openSheet:(html,at=null)=>{editor=null;dirty=false;openSheet(html,{at});},session:()=>generation,isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{dirty=v;},
 openProduct:async id=>{await edit('product:'+id);studioTab('invest');}}),{terms:{dirty:()=>false,dismiss(){}}});
// The studio's «الخيارات والعلب» tab (console-catalogue.js): options and the box link save on their own calls.
const studioSide=later('catalogue',()=>studioSideController({sheet,backend,verifyAccess:()=>verifyAccess(),isBusy:()=>busy,setBusy:v=>{busy=v;},confirm:confirmAction,
 ...feedback,catalogue:()=>state.catalogue.data,canEdit:()=>canEdit(),calm:()=>calm(),saved:()=>{if(state.route==='catalogue')void loadCatalogue();}}));
// The studio's tabs stick just under the sheet's own sticky head, whatever its height (long names, large type, phones).
const studioHead=typeof ResizeObserver==='function'?new ResizeObserver(([e])=>sheet.style.setProperty('--sheet-head-h',Math.ceil(e.target.getBoundingClientRect().height)+'px')):null;
// NatureCare Plus (the club centre): one page controller for the whole session, re-attached after each page repaint (console-club-centre.js).
let club=null;
const clubCentre=()=>club??=createClubCentre({backend,...feedback,data:()=>state.data,canManageRewardWheels:()=>state.isOwner===true,verifyOwner:onFailure=>OwnerMfa.ensure(onFailure),setDirty:v=>{dirty=v;},setBusy:v=>{busy=v;},kept:list=>keptFilters.of('club-'+list)});
// «أهدافي وتحدّي الفريق» (console-goals-admin.js): the same pattern. Its unsaved settings stay in its own form, so
// they never trigger the sheet's «leave the edit?» question; leaving the site asks through goalsAdmin.dirty below.
let goalsAdmin=null;
// «طلبات المشرفات والتعيينات» and «فرق قيد المراجعة» (console-leadership.js): built on first use, dropped at sign-out.
let leadership=null,teamRequests=null;
const leadershipPage=()=>leadership??=leadershipController({backend,...feedback,canWrite:()=>canEdit(LEADERSHIP_ROUTE),canOpenOrder:()=>canRead('orders'),
 pushEntry:()=>{if(!history.state?.ncLeadership)nav.push({nc:'route',route:LEADERSHIP_ROUTE,ncLeadership:true});},popEntry:()=>{if(history.state?.ncLeadership)history.back();},
 kept:list=>keptFilters.of('leadership-'+list)});
const teamRequestsPage=()=>teamRequests??=teamRequestsController({backend,...feedback,canWrite:()=>canEdit('teams'),decide:id=>decide($('page').querySelector(`[data-tr="open"][data-id="${CSS.escape(id)}"]`),'team',id)});
// A decision on the teams page changes the home rows; the summary is read again on its own, counts only.
async function refreshLeadershipSummary(){const data=state.data,session=generation;try{const summary=await backend.rpc('admin_leadership_summary');if(session===generation&&state.data===data)data.leadership=summary;}catch{}}
const goalsAdminPage=()=>goalsAdmin??=createGoalsAdmin({backend,...feedback,setBusy:v=>{busy=v;},kept:keptFilters.of('goals-challenges')});
let adFunding=null,partnerSpace=null,exchanges=null;
const adFundingPage=()=>adFunding??=createAdFunding({backend,setBusy:v=>{busy=v;},leaveGuard,kept:list=>keptFilters.of('ads-'+list)});
const diagnosticWork=later('diagnostics',()=>diagnosticsController({
 model:state.diagnostics,rpc:(name,args)=>backend.rpc(name,args),render:()=>render(),
 active:()=>!!state.user&&state.route==='diagnostics'&&!authGate.blocked,
 isOwner:()=>state.isOwner,verifyOwner:onFailure=>OwnerMfa.ensure(onFailure),leaveGuard,
}));
// Desktop sidebar: full width or an icon rail, kept per browser. Labels fade back in when it expands.
function toggleRail(){
 const w=document.querySelector('.workspace');if(!w)return;
 state.rail=!state.rail;hideRailTip();
 w.classList.add('rail-moving');clearTimeout(toggleRail.timer);toggleRail.timer=setTimeout(()=>w.classList.remove('rail-moving'),300);
 w.classList.toggle('rail',state.rail);
 const old=w.querySelector('.sidebar-toggle'),focused=document.activeElement===old;
 old?.insertAdjacentHTML('afterend',sidebarToggle(state.rail));old?.remove();
 if(focused)w.querySelector('.sidebar-toggle')?.focus({preventScroll:true});
 try{localStorage.setItem(RAIL_KEY,state.rail?'rail':'full');}catch{/* private window: the choice lasts for this page only */}
}
// The sections in the menu: a server without the captains' transfers has no such sections (console-peer-transfers.js).
const openRoutes=(routes=state.routes||ROUTES)=>routes.filter(([id])=>state.peerTransfers.available!==false||!PEER_ROUTES.includes(id));
// «ما بقي قبل نهاية اليوم» is a page of the home page, not a section: no menu has it, and its reads need several sections, so it is for
// a full account only.
const openEvening=()=>!!state.user&&!state.scoped&&!state.adsOnly&&!state.partnerOnly;
const menuRoute=()=>state.route===EVENING_ROUTE?'home':state.route;
function canRead(route){return route===EVENING_ROUTE?openEvening():(state.routes||ROUTES).some(([id])=>id===route);}
const sectionTitle=route=>fullRoutes.find(([id])=>id===route)?.[1]||'';
function canEdit(route=state.route){return !state.scoped||state.permissions.get(sectionOf(route))==='write';}
// Inside the pass over what waits, the right is that of the item on the screen: the home page has none of its own. A payment that
// stands over a captain's statement follows the right to the collection.
const mayWrite=el=>passWork?.holds(el)?passWork.may():canEdit(paying&&sheet.contains(el)?'finance':undefined);
function canApproveMembership(){return !!state.user&&state.route==='staff'&&!state.scoped&&!state.adsOnly;}
// The section of an address, or of this step in the history: a record may stand over another section than its own (an order opened
// from the home page), and its step says which.
function routeFromHash(hash){const on=hash===undefined?history.state?.on:null,{route}=readAddress(hash??location.hash);return on&&canRead(on)?on:canRead(route)?route:(state.routes||ROUTES)[0]?.[0]||'home';}
function paintSectionControls(){
 for(const area of [$('page'),sheet]){
  // A record follows the right to its own section, whichever section it stands over.
  const readOnly=area===sheet&&(paying||passWork?.holds(sheet))?!mayWrite(sheet):!canEdit(area===sheet?recordKind(currentRecord||linked)?.section:undefined);
  for(const control of area?.querySelectorAll('[data-action],button[type="submit"],[data-transfer-operation],[data-cat-bulk],[data-select-all],[data-select-product],[data-select-family],[data-toggle-practice]')||[]){
   const hidden=(readOnly&&isSectionWriteControl(control))||
    (state.scoped&&control.dataset.action==='route'&&!canRead(control.dataset.value));
   control.classList.toggle('console-permission-hidden',hidden);
  }
 }
}
const scopedControls=new MutationObserver(()=>{if(state.scoped)paintSectionControls();});
scopedControls.observe(root,{childList:true,subtree:true});
scopedControls.observe(sheet,{childList:true,subtree:true});
let displayPrefs=readStyle({}),disposeRail,disposeTables;
function applyPreferences(p){
 displayPrefs=applyStyle(p);
 state.compact=displayPrefs.density==='compact';
}
function resetSessionReads(){
 invalidateSearch();
 if(command.open)command.close();
 command.replaceChildren();
 backend.cancelReads();
 cancelExcelJobs?.();
 lastBoot=null;bootStale=false;
}
function clean(){
 messages.clear();
 work.reset();orderWork.reset();listSteps.reset();orderSteps=null;sorts.reset();priceWork.reset();keptFilters.stop();
 access.reset();
 orderDraft=null;passWork?.leave();state.pass=blankPass();evening?.reset();captainHome.reset();captainWork.reset();closeContacts();numberLine.forget();orderLists.clear();
 live.stop();
 forgetWhole();
 disposeTables?.();disposeTables=null;disposeRail?.();disposeRail=null;applyPreferences({});
 otpWindow.reset();
 ++generation;
 resetSessionReads();
 backend.kept.stop();
 transition.reset();
 state.brokerGrants=null;
 clearDownloads();leaveNatureLab();leaveIntros();leaveBackups();leaveTelecom();leaveTsa();financialStatements.reset();profitability.reset();
 custodyAudit.reset();
 state.paymentStats=blankPaymentStats();
 state.attentionFailed=false;
 waitingWork.reset();notices.reset();push.reset();state.waitingWork=blankWaitingWork();state.attentionOpen=false;telecomPlace=tsaPlace=null;
 state.coverageOptions=null;state.coverageError='';lastNotice=null;forgetQueues();adminAi.reset();queueWork.reset();decisions.reset();state.adminAi=false;partnerSpace?.destroy();partnerSpace=null;state.partnerOnly=false;club?.destroy();club=null;goalsAdmin?.destroy();goalsAdmin=null;leadership?.destroy();leadership=null;teamRequests?.destroy();teamRequests=null;adFunding?.destroy();adFunding=null;state.adsOnly=false;state.isOwner=false;state.scoped=false;state.permissions=undefined;state.routes=undefined;searchServer=null;++searchRead;state.trends={result:null,loading:false,error:''};peerWork.reset();peerHome.reset();state.peerTransfers=blankPeerTransfers();shippingWork.reset();state.shipping=blankShipping();investWork.reset();state.invest=blankInvest();diagnosticWork.reset();OwnerMfa.reset();state.attention=null;state.pendingInvoices=null;state.pickups={result:null,loading:false,error:''};state.pickupCash=blankCash();state.users=blankUsers();state.teams=blankTeams();state.orders=blankOrders();state.catalogue=blankCatalogue();state.audit=blankAudit();importer=null;state.stock=blankStock();state.runout=blankRunout();state.invoices=blankInvoices();state.transfers=blankTransfers();state.captainOps=blankCaptainOps();state.captainRequests=blankCaptainRequests();requestsWork?.reset();state.incentives=blankIncentives();incentivesWork?.reset();state.incentiveSettings=blankIncentiveSettings();incentiveSettingsWork?.reset();state.waitSupply=blankWaitSupply();waitWork?.reset();state.inquiries=blankInquiries();inquiriesWork?.reset();availabilityRead++;stockRevision++;clearTimeout(accessTimer);state.user=null;state.loaded=false;state.data=blankData();state.error='';state.name='';state.synced=null;busy=false;dirty=false;editor=null;dialogs.reset();for(const d of document.querySelectorAll('dialog[open]'))d.close();sheet.replaceChildren();state.loading=false;root.innerHTML='';
}
function loginView(message=''){
 root.innerHTML=`<main class="login-page"><section class="login-intro"><a class="brand" href="/console">${bloom()}<span dir="ltr">NatureCare<small>مركز الإدارة</small></span></a><div><span class="eyebrow">A CLEARER WAY TO WORK.</span><h1>أقرب لتفاصيل العمل.<br>أوسع في الرؤية.</h1><p>المنتجات والفرق والطلبات والتوصيل.<br>مساحة واحدة لإدارة NatureCare.</p></div><span class="login-plant" aria-hidden="true">${icon('plant')}</span><small>من الطبيعة، نبدأ.</small></section><section class="login-form-panel"><div><span class="eyebrow">مرحبًا بعودتك</span><h2>دخول الإدارة</h2><p>يلزم استخدام حساب الإدارة في نظام NatureCare الجديد.</p><form id="login-form"><label class="field"><span>البريد الإلكتروني</span><input name="email" type="email" required autocomplete="username" dir="ltr"></label><label class="field"><span>كلمة المرور</span><input name="password" type="password" required autocomplete="current-password" dir="ltr"></label><div id="login-error" class="form-error" role="alert">${E(message)}</div><button type="submit" class="button primary">تسجيل الدخول ${icon('arrow-left')}</button></form><button class="button text recovery-link" type="button" data-action="recover">نسيت كلمة المرور؟</button><a class="button text" href="/console/practice">دخول حساب تجريبي</a><p id="account-ready" role="status"></p><div class="login-note">${icon('shield-check')} يظهر العمل المسموح لحسابك بعد التحقق من الخادم.</div></div></section></main>`;
}
// Every way a session ends on this page comes here: what was written for a customer never stays on the device behind the login page.
function endSession(message=''){clean();version.forget();forgetFilters();void backend.kept.erase();newOrders.forget();forgetTypedReturns();loginView(message);}
// The one page of a partner has no menu around it: what does not come takes the whole of it.
async function partnerFiles(part,snapshot){
 try{await bring(part);}catch{}
 if(snapshot!==generation)return false;
 if(!have(part))root.innerHTML=`<main class="partner-files">${partFailure(part)}</main>`;
 return have(part);
}
async function readBrokerAccess(snapshot,ask=call=>call.catch(()=>null)){
 const profile=await ask(backend.rpc('telecom_access'));
 if(snapshot!==generation||authGate.blocked||profile?.active!==true||!profile.provider_id)return false;
 const grants=JSON.stringify([profile.provider_id,profile.allow_payments===true,profile.allow_phone===true]);
 if(state.user&&state.brokerGrants!==grants)throw Error('تغيّرت صلاحيات الوسيط. يلزم تسجيل الدخول مجددًا.');
 state.brokerGrants=grants;state.partnerOnly=true;state.adsOnly=false;state.isOwner=false;state.routes=[];
 return true;
}
// Before a write and every minute. It throws when the server refuses the account, and also when no answer came (noAnswer): only
// a refusal ends the session, and until the server answers nothing else is sent (console-access.js).
async function verifyAccess(){
 const snapshot=generation;
 try{
  const allowed=await readAccess(snapshot);
  if(allowed)access.heard();
  return allowed;
 }catch(error){if(snapshot===generation&&noAnswer(error))access.lost();throw error;}
}
async function readAccess(snapshot){
 // A session that could not be renewed would ask as a stranger and be refused as one.
 const signed=await client.auth.getSession();if(signed.error)throw signed.error;
 if(!signed.data?.session)throw Error('انتهت جلسة الدخول. يلزم تسجيل الدخول من جديد.');
 if(snapshot!==generation)return false;
 if(state.user&&signed.data.session.user.id!==state.user.id){clean();void boot();return false;}
 // A part of the check that got no answer is undefined: it decides nothing, and only what the others say by themselves counts.
 let unheard=null;const ask=call=>call.catch(error=>{if(!noAnswer(error))return null;unheard??=error;return undefined;});
 if(state.brokerGrants){
  if(await readBrokerAccess(snapshot,ask))return true;
  if(snapshot!==generation||authGate.blocked)return false;
  if(unheard)throw unheard;
  throw Error('تعذّر تأكيد وصول وسيط الاتصالات. يلزم تسجيل الدخول مجددًا.');
 }
 const [subscription,access]=await Promise.all([backend.rpc('subscription_access').catch(error=>({failed:error})),ask(backend.rpc('my_access'))]);
 if(snapshot!==generation||authGate.blocked)return false;
 // What this browser kept of the large lists is a full administrator's: any other answer erases it.
 if(access&&access.role!=='full')void backend.kept.erase();
 if(rawText(subscription?.failed)==='TELECOM_SCOPE'){
  if(await readBrokerAccess(snapshot,ask))return true;
  if(snapshot!==generation||authGate.blocked)return false;
  if(unheard)throw unheard;
  throw Error('تعذّر تأكيد وصول وسيط الاتصالات. يلزم التحقق من التفعيل أو التواصل مع المالك.');
 }
 if(subscription?.failed||!access||access.role==='none'){
  // An ads funding agency's representative is not a NatureCare administrator: the server answers its own space only.
  const partner=await ask(backend.rpc('ads_partner_access'));
  if(snapshot!==generation||authGate.blocked)return false;
  if(unheard&&partner===undefined&&state.partnerOnly)throw unheard;
  if(partner?.partner){
   if(state.user&&!state.partnerOnly)throw Error('تغيّرت صلاحيات الحساب. يلزم تسجيل الدخول مجددًا لتظهر صلاحياتك الحالية.');
   state.partnerOnly=true;state.adsOnly=false;state.isOwner=false;state.routes=[];return true;
  }
  if(await readBrokerAccess(snapshot,ask))return true;
  if(snapshot!==generation||authGate.blocked)return false;
  if(unheard&&!state.user)throw unheard;
  if(subscription?.failed)throw subscription.failed;
 }
 if(state.partnerOnly)throw Error('تغيّرت صلاحيات الحساب. يلزم تسجيل الدخول مجددًا لتظهر صلاحياتك الحالية.');
 if(subscription?.schema!==1||subscription.allowed!==true)throw Error(subscription?.reason==='maintenance'?'النظام متوقف مؤقتًا للصيانة.':'الاشتراك غير متاح. يلزم مراجعة مالك النظام ثم إعادة تسجيل الدخول.');
 const isOwner=access?.role==='full'&&access.is_owner===true;
 const sections=sectionPermissions(access?.perms);
 const scoped=access?.role==='staff'&&sections.size>0;
 let adsOnly=!scoped&&access?.role==='staff'&&Array.isArray(access.perms)&&access.perms.some(p=>p==='ads_operations'||p==='ads_finance');
 if(access?.role!=='full'&&!scoped&&!adsOnly&&(location.hash==='#ad-funding'||state.adsOnly)){
  // The subscription owner can manage policy through this route even when they aren't a company administrator.
  const ads=await ask(backend.rpc('ads_admin_workspace'));
  if(snapshot!==generation||authGate.blocked)return false;
  if(unheard&&ads===undefined&&(state.adsOnly||!state.user))throw unheard;
  adsOnly=ads?.can_settings===true;
 }
 if(access?.role!=='full'&&!scoped&&!adsOnly)throw unheard&&access===undefined?unheard:Error('هذا الحساب غير مخوّل بالدخول إلى لوحة الإدارة.');
 const grants=JSON.stringify([...sections]);
 if(state.user&&(scoped||state.scoped)&&grants!==state.grants){
  clean();void boot();return false;
 }
 if(state.user&&(Boolean(state.adsOnly)!==adsOnly||Boolean(state.isOwner)!==isOwner))throw Error('تغيّرت صلاحيات الحساب. يلزم تسجيل الدخول مجددًا لتظهر صلاحياتك الحالية.');
 state.adsOnly=adsOnly;state.isOwner=isOwner;state.scoped=scoped;state.permissions=sections;state.grants=grants;
 state.adminAi=access?.role==='full'&&adminAiEnabled;
 state.routes=scoped?grantedRoutes(sections):adsOnly?ROUTES.filter(([id])=>id==='ad-funding'):isOwner?ownerRoutes:fullRoutes;
 clearTimeout(accessTimer);
 if(subscription.configured){const until=Date.parse(subscription.expires_at),checked=Date.parse(subscription.checked_at);if(!Number.isFinite(until)||!Number.isFinite(checked)||until<=checked)throw Error('انتهى اشتراك الشركة.');const remaining=until-checked;accessTimer=setTimeout(()=>endSession('انتهت مدة الوصول. يلزم الاتصال بالإنترنت وتسجيل الدخول بعد التجديد.'),Math.min(remaining,2147483647));}
 return true;
}
// The login page stands there only because nobody answered: the console opens by itself once somebody does (recheckAccess).
let unopened=false;
async function boot(){
 const snapshot=++generation;unopened=false;
 resetSessionReads();
 try{
   if(authGate.blocked){authGate.clearSession();return endSession();}
   const {data,error}=await client.auth.getSession();if(error)throw error;
   if(snapshot!==generation)return;
   if(!data.session)return endSession();
   // The files of the section it opens on come beside the answers, whatever they are.
   void bring(partOf(location.hash.slice(1).match(/^[a-z-]*/)[0]||preferredRoute('naturecare-console-appearance:'+data.session.user.id,ROUTES))).catch(()=>{});
   // Before anything is known of this account: one the server refuses every answer (a broker, a customer) still ends another's lists.
   void backend.kept.only(data.session.user.id);newOrders.of(data.session.user.id);forgetTypedReturns(data.session.user.id);
   if(!await verifyAccess()||snapshot!==generation)return;
   // An account that may not write orders has no form to see or erase an earlier draft in.
   if(!canRead('orders')||!canEdit('orders'))newOrders.forget();
   // A full administrator the server has just confirmed: from here the large lists are read as changes only.
   if(!state.partnerOnly&&!state.adsOnly&&!state.scoped)backend.kept.start(data.session.user.id);else void backend.kept.erase();
   state.user=data.session.user;state.name=data.session.user.email?.split('@')[0]||'إدارة NatureCare';preferenceKey='naturecare-console-appearance:'+state.user.id;state.orders=blankOrders(preferenceKey);if(!state.partnerOnly)keptFilters.start(preferenceKey);if(state.orders.filters.search){state.orders.filters.search='';keepOrderFilters();}
   if(state.partnerOnly){
    try{applyPreferences(JSON.parse(localStorage.getItem(preferenceKey)||'{}'));}catch{applyPreferences({});}
    if(state.brokerGrants){
     state.route='telecom';history.replaceState(null,'','#telecom');
     document.title='حساب وسيط الاتصالات · NatureCare';
     if(!await partnerFiles('telecom',snapshot))return;
     partnerSpace=createTelecom({backend,broker:true,onLogout:()=>void logout(),leaveGuard});
     root.replaceChildren(partnerSpace.root);await partnerSpace.reload();return;
    }
    state.route='ad-partner';if(location.hash!=='#ad-partner')history.replaceState(null,'','#ad-partner');
    document.title='ربط الحسابات الإعلانية · NatureCare';
    if(!await partnerFiles('ad-partner',snapshot))return;
    partnerSpace=createPartnerSpace({backend,onLogout:()=>void logout()});root.replaceChildren(partnerSpace.root);await partnerSpace.reload();
    return;
   }
   if(state.isOwner){
    state.users.role='admin';
    OwnerMfa.activate(client,()=>snapshot===generation&&state.isOwner&&!authGate.blocked,
      message=>showInviteError($('admin-invite-form'),message));
   }
   try{applyPreferences(JSON.parse(localStorage.getItem(preferenceKey)||'{}'));}catch{applyPreferences({});}
   // An address of a record opens its section first. After a reload the record keeps the step it stood on; a link gets the list under it.
   const came=readAddress(location.hash),kept=came.record&&canRead(recordKind(came.record).section)&&history.state?.ncSheet||0;
   state.route=location.hash?routeFromHash():routeFromHash('#'+preferredRoute(preferenceKey,state.routes||ROUTES));if(!kept&&state.routes&&location.hash!=='#'+state.route)history.replaceState(null,'','#'+state.route);root.innerHTML=shell(state);disposeRail?.();disposeRail=setupRail(preferenceKey,notify,icon,state.routes||ROUTES);disposeTables?.();disposeTables=setupWorkTables(preferenceKey,state);if(!kept)nav.stamp(state.route);if(!state.adsOnly)void live.start(client).catch(e=>console.error(e));if(told())void notices.bell();listOf(came.record);Object.assign(state,keptFilters.arrive(state.route));version.back();const read=refresh().catch(e=>{console.error(e);const page=$('page');if(page&&snapshot===generation)page.innerHTML=pageFailure(e);});entering=read;if(!openPressed())void follow(came,{entry:kept});await read;
   if(snapshot===generation&&pushAllowed())idle(()=>void push.resume());
 }catch(e){
  if(snapshot!==generation)return;
  const said=arabicError(e,'تعذّر التحقق من الدخول. يلزم التحقق من الإنترنت ثم إعادة المحاولة.');
  // No answer refuses nobody: the console opens by itself once there is one, and what waits on the device waits for it.
  if(noAnswer(e)){clean();loginView(said);unopened=true;access.lost();}else endSession(said);
 }
}
// The page is drawn from a string, and the last one is kept: an answer that comes over its own list ({stay:true}) changes only what
// it says (patchHTML), so its rows are not built, measured and laid out again. Whoever changes the page by hand calls redrawn().
// `data-from-top`: drawn with its top on screen, so what is under the screen may wait to be laid out (console-phone-lists.css). A
// page drawn again further down, or returned to, is laid out whole: no guessed height may move the rows she reads.
let drawn={route:'',html:''},returning=false,down=0;
const redrawn=()=>{drawn.html='';},drawnHere=()=>drawn.route===state.route;
// The rest of the rows, a few at a time while the browser has nothing else to do: a screen reader has no words for a row that was
// never laid out, so none is left waiting for the finger.
const idle=run=>globalThis.requestIdleCallback?requestIdleCallback(run,{timeout:500}):setTimeout(run,60);
let layTimer=0;
function layRest(page){
 clearTimeout(layTimer);
 const turn=layTimer=setTimeout(function next(){
  if(turn!==layTimer)return;
  const rows=[...page.querySelectorAll('.order-card:not([data-laid]),.cat-lines>.cat-line:not([data-laid])')];
  if(!rows.length){page.removeAttribute('data-from-top');return;}
  for(const row of rows.slice(0,8))row.dataset.laid='';
  idle(next);
 },400);
}
// Several small answers that come together (who the captains are, how a list is sorted, what is on offer) are drawn at once, in
// place, before the next frame.
const waitingToDraw=new Map();let drawFrame=0;
function drawSoon(route,paint){
 const all=()=>{drawFrame=0;for(const [to,draw] of [...waitingToDraw])if(waitingToDraw.delete(to)&&to===state.route)draw({stay:true,still:true});};
 waitingToDraw.set(route,paint);
 if(document.hidden)return all();
 if(!drawFrame)drawFrame=requestAnimationFrame(all);
}
// An answer that comes while the list itself is read again is drawn with it; over grey rows the bar shows it at once.
const ordersLater=()=>{if(!state.orders.result||!state.orders.loading)drawSoon('orders',paintOrders);};
const catalogueLater=()=>{const c=state.catalogue;if(!c.loading||c.tab!=='products')drawSoon('catalogue',paintCatalogue);};
addEventListener('scroll',()=>{down=scrollY;},{passive:true});
function render({stay=false}={}){if(!state.user||state.partnerOnly)return;waitingToDraw.delete(state.route);let stood=false;if(state.loaded&&have(partOf(state.route)))timeAnswers();const page=$('page');$('main')?.setAttribute('data-route',state.route);if(page){let now='';try{if(!have(partOf(state.route))){bringSection();if(page.firstElementChild?.dataset.partWait!==state.route||faultOf(partOf(state.route)))page.innerHTML=renderPage(state);}else if(state.route==='downloads'&&canRead('downloads'))mountDownloads(page);else if(state.isOwner&&state.route==='nature-ai'&&canRead('nature-ai'))mountNatureLab(page);else if(state.isOwner&&state.route==='intros')mountIntros(page);else if(state.isOwner&&state.route==='backups')mountBackups(page);else if(state.isOwner&&state.route==='telecom')mountTelecom(page);else if(state.isOwner&&state.route==='tsa')mountTsa(page);else if(state.route===EVENING_ROUTE&&page.querySelector('[data-evening-slot]')){/* it is brought up to date where it stands: a refresh rebuilds none of its rows */stood=true;continueSection();}else{const html=renderPage(state);stood=stay&&drawnHere()&&!!drawn.html&&patchHTML(page,drawn.html,html);if(!stood){const top=!returning&&down<8;page.toggleAttribute('data-from-top',top);page.innerHTML=html;if(top)layRest(page);}now=html;continueSection();}}catch(e){console.error(e);page.innerHTML=pageFailure(e);}drawn={route:state.route,html:now};if(!stood&&state.scoped&&!canEdit())page.insertAdjacentHTML('afterbegin','<p class="info-note console-read-note">قراءة فقط</p>');if(state.route==='catalogue')for(const box of page.querySelectorAll('[data-select-family][data-partial]'))box.indeterminate=true;if(state.route==='home'&&!state.scoped){paintTrends(page,state.trends);paintToday(page);syncAttention(state);mountWorkHome(state,backend,canRead);}const clubSlot=state.route==='points'&&page.querySelector('[data-club-slot]');if(clubSlot)clubCentre().mount(clubSlot);if(state.route==='investments'&&have('invest'))investWork.painted(page);const profitSlot=page.querySelector('[data-profitability-slot]');if(profitSlot)profitability.mount(profitSlot);const financialSlot=page.querySelector('[data-finance-statement-slot]');if(financialSlot)financialStatements.mount(financialSlot);const custodySlot=page.querySelector('[data-custody-audit-slot]');if(custodySlot)custodyAudit.mount(custodySlot);const goalsSlot=state.route==='my-goals'&&page.querySelector('[data-goals-admin-slot]');if(goalsSlot)goalsAdminPage().mount(goalsSlot);const adsSlot=state.route==='ad-funding'&&page.querySelector('[data-ad-funding-slot]');if(adsSlot)adFundingPage().mount(adsSlot);const leadershipSlot=state.route===LEADERSHIP_ROUTE&&page.querySelector('[data-leadership-slot]');if(leadershipSlot){const tab=state.filters.tab;if(tab){state.filters={...state.filters};delete state.filters.tab;}leadershipPage().mount(leadershipSlot,tab);}const requestsSlot=state.route==='teams'&&page.querySelector('[data-team-requests-slot]');if(requestsSlot){const focus=state.filters.focus==='requests';if(focus){state.filters={...state.filters};delete state.filters.focus;}teamRequestsPage().mount(requestsSlot,{focus});}}if(stood)syncViews(page);else mountViews(page,state,preferenceKey,{apply:applyDirectoryView,notify,confirmAction,icon,leaveGuard});keptFilters.sync();const eveningSlot=page?.querySelector('[data-evening-slot]');if(eveningSlot)evening?.mount(eveningSlot);paintSections(openRoutes(),menuRoute());document.title=`${state.route===EVENING_ROUTE?EVENING_TITLE:(state.routes||ROUTES).find(r=>r[0]===state.route)?.[1]||'الإدارة'} · NatureCare`;paintHomeBadge();paintTabbar(menuRoute(),{home:homeCount(),followups:Number(state.captainOps?.summary?.overdue)||0});markCurrent(currentRecord);nav.painted(listPlace());work.painted();learnPickupCash();version.drawn(state.route);const crumb=document.querySelector('.breadcrumbs b');if(crumb)crumb.textContent=state.route===EVENING_ROUTE?EVENING_TITLE:(state.routes||ROUTES).find(r=>r[0]===state.route)?.[1];if($('sync-label'))$('sync-label').textContent=state.synced?'آخر تحديث '+date(state.synced):'بانتظار تحميل البيانات';live.painted();ringBell();}
async function logout(){const ok=await confirmAction('تسجيل الخروج؟','تنتهي الجلسة على هذا المتصفح، وتمسح بيانات العمل من هذه الواجهة.','تسجيل الخروج'),notified=pushAllowed();if(ok)await authGate.logout({auth:client.auth,detach:()=>Promise.all([backend.kept.erase(),notified&&push.leave()]),lock:()=>endSession(),reload:()=>location.reload()});}
function homeCount(){return attentionCount(state);}
// A home source finished painting its rows: recount the list, name what failed, and update the menu badges.
function homeChanged({still=false}={}){if(state.route==='home'){paintPassLine(state,homeOpen());paintEveningLine(state);syncAttention(state,{still});paintHomeFaults(state);}paintHomeBadge();paintTabbar(menuRoute(),{home:homeCount(),followups:Number(state.captainOps?.summary?.overdue)||0});passWork?.hooks.changed();}
const homeOpen=()=>state.loaded&&!state.scoped?homeOrders(state):null;
// A section that fails to draw shows its own error; the session and the rest of the console stay usable.
function pageFailure(e){return `<section class="panel page-failure" role="alert"><span class="round-icon red">${icon('warning-circle')}</span><div><h2>تعذّر عرض هذا القسم</h2><p>بقية اللوحة تعمل كالمعتاد. يمكن إعادة المحاولة، وإن تكرر الخطأ يلزم إرسال التفاصيل التقنية إلى الدعم.</p><div class="button-row">${button('إعادة المحاولة','refresh','','primary','arrows-clockwise')}${button('الرئيسية','route','home','secondary')}</div><details><summary>التفاصيل التقنية</summary><code dir="ltr">${E(e?.message||String(e))}</code></details></div></section>`;}
function paintHomeBadge(){
 const homeLink=document.querySelector('.nav-item[href$="#home"]');
 if(!homeLink)return;
 const count=homeCount();
 const marker=homeLink.querySelector('b');
 if(!state.loaded||!count){marker?.remove();return;}
 if(marker)marker.textContent=String(count);
 else homeLink.insertAdjacentHTML('beforeend','<b>'+count+'</b>');
}
// The bell rings once when a notice newer than the newest one known has come, never for those of the first reading.
let lastNotice=null;
function ringBell(){
 if(!state.loaded)return;
 const newest=(state.data?.notifications||[]).reduce((a,n)=>n.created_at>a?n.created_at:a,''),bell=document.querySelector('[data-action=notifications]');
 if(lastNotice!==null&&newest>lastNotice&&bell){bell.classList.remove('is-ringing');void bell.offsetWidth;bell.classList.add('is-ringing');bell.addEventListener('animationend',()=>bell.classList.remove('is-ringing'),{once:true});}
 lastNotice=newest||lastNotice||'';
}
let pendingInvoiceRequest=0;
async function readPendingInvoices(offset){
 let result=await backend.pendingCaptainInvoices(offset);
 if(offset>0&&result?.total<=offset){
  offset=Math.max(0,Math.floor((result.total-1)/PENDING_INVOICE_PAGE_SIZE)*PENDING_INVOICE_PAGE_SIZE);
  result=await backend.pendingCaptainInvoices(offset);
 }
 if(!Number.isSafeInteger(result?.total)||result.total<0||!Array.isArray(result.rows))throw Error('تعذّر قراءة الفواتير.');
 return {...result,offset};
}
async function loadPendingCaptainInvoices({offset=state.pendingInvoices?.offset||0}={}){
 if(!state.user)return;
 const session=generation,request=++pendingInvoiceRequest,pending=await readPendingInvoices(offset).catch(()=>({...state.pendingInvoices,error:true}));
 if(session!==generation||request!==pendingInvoiceRequest)return;
 const changed=Boolean(pending.total)!==Boolean(state.pendingInvoices?.total)||Boolean(pending.error)!==Boolean(state.pendingInvoices?.error);
 state.pendingInvoices=pending;
 if(state.route==='home')paintPendingInvoices(pending);
 if(changed)homeChanged();
}
// The time of slow answers is kept from the first section that is ready to use, and never before it (console-speed.js).
let timed=false;
function timeAnswers(){
 if(timed)return;timed=true;
 const start=()=>{bring('speed').then(()=>watchSpeed({route:()=>state.route}),()=>{});bringNext();};
 globalThis.requestIdleCallback?requestIdleCallback(start,{timeout:4000}):setTimeout(start,1500);
}
let sectionRead=0;
async function refreshScoped(){
 const route=state.route,session=generation,request=++sectionRead;
 const current=()=>session===generation&&request===sectionRead&&route===state.route;
 if(['shipping','incentives'].includes(route))waitingWork.ask();
 state.loading=true;state.error='';render();
 try{
  const data=route==='profitability'?blankData():await backend.loadSection(sectionOf(route));
  if(!current())return;
  state.data=data;state.loaded=true;state.synced=new Date().toISOString();render();
  if(!have(partOf(route)))await bring(partOf(route));
  if(!current())return;
  const loaders={
   home:()=>readPass(),
   [CUSTODY_AUDIT_ROUTE]:()=>custodyAudit.refresh(),
   orders:()=>Promise.all([loadOrders(),loadOrderLeaders()]),
   catalogue:loadCatalogue,teams:()=>Promise.all([loadTeams(),loadTeamOptions(),teamRequests?.reload()]),coverage:()=>loadCoverageOptions(false),
   stock:()=>loadInventory({overview:true}),invoices:loadInventory,transfers:loadInventory,
   shipping:shippingWork.load,finance:loadPaymentStats,pickups:loadPickups,
   rewards:async()=>{const earnings=await backend.rpc('earnings_admin_overview');if(current())state.data.earnings=earnings;},
   profitability:()=>profitability.reload(),
   goals:checkProgramme,'my-goals':()=>goalsAdminPage().reload(),points:()=>clubCentre().reload(),[LEADERSHIP_ROUTE]:()=>leadershipPage().reload(),
   investments:investWork.load,'ad-funding':()=>adFundingPage().reload(),
   staff:loadUsers,activity:loadAudit,diagnostics:diagnosticWork.load,
   followups:()=>captainWork.load(route),decisions:()=>captainWork.load(route),[REQUESTS_ROUTE]:()=>requestsWork.load(),[INCENTIVES_ROUTE]:()=>incentivesWork.load(),[INCENTIVE_SETTINGS_ROUTE]:()=>incentiveSettingsWork.load(),[WAIT_ROUTE]:()=>Promise.all([waitWork.load(),state.waitSupply.tab==='settings'?waitWork.loadSettings():null]),
   rounds:()=>captainWork.load(route),versions:()=>captainWork.load(route),
   'peer-stock':()=>peerWork.load(route),'peer-cash':()=>peerWork.load(route),
  };
  await loaders[route]?.();
  if(current())rereadOrder();
 // The section says itself that its files did not come.
 }catch(error){if(current()&&!error.part)state.error=arabicError(error,'تعذّر تحميل القسم.');}
 finally{if(current()){state.loading=false;render();}}
}
// The work outside the orders list (console-waiting.js), beside the other sources and never waited for. An account whose home
// page is not there has no use for its rows.
const waitingWork=waitingReader({state,read:()=>backend.waitingWork(),missing:missingFunction,failure:e=>{const said=arabicError(e,'');return said?'بقية بنود المتابعة: '+said:'تعذّر تحميل بقية بنود المتابعة.';},session:()=>generation,
 drawn:()=>state.route==='home'&&state.loaded&&!state.loading,
 paint(put){if(state.route==='home'&&!state.scoped&&!state.loading){paintHomeLive(state,put);homeChanged({still:true});return;}
  // The lists that can be narrowed to what waits offer it once the server is known to.
  const known=state.waitingWork.known;put();if(!state.scoped)homeChanged({still:true});
  if(known!==state.waitingWork.known&&['shipping','incentives'].includes(state.route)&&!state.loading)render();}});
// Who has the bell: every account of the console's own sections.
const told=()=>!!state.user&&!state.partnerOnly&&!state.adsOnly;
const readPass=passReader({state,backend,session:()=>generation,changed:()=>homeChanged()});
backend.invalidated=keys=>{
 if(keys.includes('leaders')){
  state.orders.leaders=state.teams.options=null;
  if(['teams','orders'].includes(state.route))void loadOrderLeaders();
 }
 if(keys.includes('live')||keys.includes('practice')){
  const data=state.data;
  if(data){
   delete data.teamDirectories;delete data.teamDirectoryRequest;
   if(state.route==='teams'&&!state.scoped)void loadTeamDirectories(data).then(()=>{if(state.data===data&&state.route==='teams')paintTeams();});
  }
 }
 if(keys.includes('programme')&&['catalogue','goals','points'].includes(state.route))void checkProgramme();
 if(keys.includes('coverage'))state.coverageOptions=null;
};
backend.wrote=name=>{passWork?.hooks.wrote(name);if(!told()||name==='admin_notifications_read'||/_push_/.test(name))return;notices.soon();if(!state.scoped)waitingWork.soon();if(state.route===EVENING_ROUTE)evening?.soon();};
// «تحديث», the arrival and every full reading of the page.
backend.refreshed=()=>{state.waitingWork.late=false;void waitingWork.load();notices.again(2000);};
function refreshDirectory(route,inquiries){
 const loaders={
  [EVENING_ROUTE]:()=>withEvening(page=>page.read()),
  settings:()=>{void transition.load();return otpWindow.load();},
  'ad-funding':()=>adFunding?.reload(),points:()=>club?.reload(),'my-goals':()=>goalsAdmin?.reload(),[LEADERSHIP_ROUTE]:()=>leadership?.reload(),
  profitability:()=>profitability.reload(),shipping:shippingWork.load,coverage:()=>loadCoverageOptions(false),investments:investWork.load,
  diagnostics:diagnosticWork.load,staff:loadUsers,teams:()=>Promise.all([loadTeams(),loadTeamOptions(),teamRequests?.reload()]),
  orders:()=>Promise.all([loadOrders(),loadOrderLeaders()]),catalogue:()=>loadCatalogue(inquiries),activity:loadAudit,
  pickups:loadPickups,finance:loadPaymentStats,[REQUESTS_ROUTE]:requestsWork.load,[INCENTIVES_ROUTE]:incentivesWork.load,[INCENTIVE_SETTINGS_ROUTE]:incentiveSettingsWork.load,
  [WAIT_ROUTE]:()=>Promise.all([waitWork.load(),state.waitSupply.tab==='settings'?waitWork.loadSettings():null]),
 };
 if(PEER_ROUTES.includes(route))return peerWork.load(route);
 if(OPS_ROUTES.includes(route))return captainWork.load(route);
 return loaders[route]?.();
}
// After a write the console reads again what that write can change (PR 10 of the performance plan), never the whole
// console: a catalogue write the catalogue, an order or money write the orders, balances and summaries, a team or
// membership write the directories. Balances are never patched here, only read again. What a narrow read leaves as it
// was is marked stale and read in full on the next section change; the menu's refresh button and every other write keep
// the full refresh().
let lastBoot=null,bootStale=false;
// The editors whose save changes one area only; every other editor (categories, settings, captains, areas, staff…)
// keeps the full refresh().
const WRITE_SCOPE={product:'catalogue','new-product':'catalogue',collection:'catalogue','order-edit':'orders','order-captain':'orders','order-restore-captain':'orders','order-marketer':'orders',payment:'orders','staff-team':'members',team:'members'};
async function refreshAfterWrite(scope){
 const special=state.partnerOnly||state.adsOnly||state.scoped||(state.isOwner&&['intros','backups','telecom','nature-ai','tsa'].includes(state.route));
 if(special||!lastBoot||!state.loaded||!state.user||!['catalogue','orders','members'].includes(scope))return refresh();
 if(scope==='catalogue'){
  if(state.route!=='catalogue')return refresh();
  bootStale=true;
  return loadCatalogue();
 }
 if(state.loading)return;
 bootStale=true;
 return refresh({boot:scope});
}
// The dashboard payload: the whole load(), or the payload as the page holds it now with the parts a write changed read
// again (load() spreads commerce_admin_data, the teams and memberships among it, at its top level).
async function readBoot(kind){
 if(kind==='all'||!lastBoot)return backend.load();
 const parts=kind==='orders'?await backend.loadOrderParts():await backend.commerce();
 return narrowBoot(lastBoot,state.data,parts);
}
async function refresh({boot:bootKind='all',directory:readDirectory=true}={}){
 if(state.loading||!state.user)return;
 if(state.partnerOnly){await partnerSpace?.reload();return;}
 if(state.route==='downloads'&&downloadStudio){await downloadStudio.reload();return;}
 if(state.isOwner&&state.route==='nature-ai'&&natureLab){await natureLab.reload();return;}
 if(state.isOwner&&state.route==='intros'&&introCenter){await introCenter.reload();return;}
 if(state.isOwner&&state.route==='backups'&&backupCenter){await backupCenter.reload();return;}
 if(state.isOwner&&state.route==='tsa'&&treasury){await treasury.reload();return;}
 if(state.isOwner&&state.route==='telecom'&&telecom){await telecom.reload();return;}
 if(state.scoped)return refreshScoped();
 if(state.adsOnly){render();try{await bring('ads');}catch{return;}await adFundingPage().reload();return;}
 const snapshot=generation,route=state.route;
 state.loading=true;state.error='';
 if(readDirectory)backend.refreshed?.();
 try{
  render();
  document.querySelector('[data-action="refresh"]')?.setAttribute('aria-busy','true');
  const inquiries=route==='catalogue'&&state.catalogue.tab==='inquiries'?backend.availabilityInquiries('open'):null;
  // Directory reads are independent of the dashboard snapshot and scoped to this refresh.
  const teamData={};
  // A catch-up on «الفرق» takes the directories navigate() is reading (or read) for the page instead of reading them twice.
  const prior=state.data,reuse=!readDirectory&&prior?.teamDirectoryRequest;
  const teams=route!=='teams'?null:reuse?Promise.resolve(prior.teamDirectoryRequest).then(()=>{teamData.teamDirectories=prior.teamDirectories;teamData.teamDirectoryErrors=prior.teamDirectoryErrors;}):loadTeamDirectories(teamData);
  // A section change that only catches up on stale data leaves the section's own reads to navigate().
  const directory=readDirectory?Promise.resolve().then(()=>refreshDirectory(route,inquiries)).then(()=>null,error=>({error})):Promise.resolve(null);
  // The catch-up leaves the summaries alone: the narrow read after the write read them, and the section reads its own.
  if(readDirectory){
   void loadPendingCaptainInvoices();
   void captainWork.loadSummary();
   if(route!==REQUESTS_ROUTE)void requestsWork.loadSummary();
   if(route==='home'){void peerWork.loadSummary();void loadTrends();}
  }
  const [fresh,attentionResult,stockAttention,waitSupply,inquiriesOpen]=await Promise.all([
   readBoot(bootKind),
   backend.attention().then(value=>({value,failed:false}),error=>({
    value:null,failed:!missingFunction(error),
   })),
   backend.stockAttention().catch(()=>null),
   backend.waitSupplyDrafts().catch(()=>null),
   (inquiries?inquiries.then(l=>l.length):backend.openInquiryCount()).catch(()=>state.data?.inquiriesOpen??0),
  ]);
  if(snapshot!==generation)return;
  // The clean payload is kept for the next narrow read; the page works on its own copy.
  lastBoot=fresh;if(bootKind==='all')bootStale=false;
  const data={...fresh};
  data.stockAttention=stockAttention;data.waitSupply=waitSupply;data.inquiriesOpen=inquiriesOpen;
  state.data=data;
  state.attention=attentionResult.value;
  state.attentionFailed=attentionResult.failed;
  if(state.route==='teams'){
   if(teams){await teams;Object.assign(data,teamData);}
   else await loadTeamDirectories(data);
  }
  if(snapshot!==generation)return;
  state.loaded=true;state.synced=new Date().toISOString();
  if(route!=='catalogue')void checkProgramme();
  const [directoryResult]=await Promise.all([directory,readDirectory&&inventoryRoute()?loadInventory({overview:true}):null]);
  if(directoryResult&&snapshot===generation&&route===state.route)throw directoryResult.error;
  rereadOrder();
 }
 catch(e){if(snapshot===generation)state.error=arabicError(e,'تعذّر الاتصال. يمكن إعادة المحاولة.');}
 finally{if(snapshot===generation){state.loading=false;document.querySelector('[data-action="refresh"]')?.removeAttribute('aria-busy');render();repaintCaptainAccount();}}
}
let coverageRead = 0;
async function loadCoverageOptions(paint = true) {
  const snapshot = generation, read = ++coverageRead;
  try {
    const options = await backend.directoryRead('coverage');
    if (!options || !['areas', 'companies', 'schedules', 'deadlines'].every(key => Array.isArray(options[key]))) {
      throw Error('تعذّر قراءة إعدادات التوصيل والشحن.');
    }
    if (snapshot === generation && read === coverageRead) {
      state.coverageOptions = options;
      state.coverageError = '';
    }
    return options;
  } catch (error) {
    if (snapshot === generation && read === coverageRead && !error?.obsolete) {
      state.coverageOptions = null;
      state.coverageError = arabicError(error,'تعذّر تحميل إعدادات التغطية.');
    }
    return null;
  } finally {
    if (paint && snapshot === generation && read === coverageRead && state.route === 'coverage') render();
  }
}
async function loadTeamDirectories(data){
 if(data.teamDirectoryRequest)return data.teamDirectoryRequest;
 data.teamDirectoryRequest=(async()=>{
  const sources=['live','practice'];
  const results=await Promise.allSettled([backend.teamDirectory('live',()=>backend.rpc('team_directory')),backend.teamDirectory('practice',()=>practiceAdmin({action:'team-directory'}))]);
  if(results.some(result=>result.reason?.obsolete))return;
  data.teamDirectories={};data.teamDirectoryErrors={};
  results.forEach((result,index)=>{
   const source=sources[index],dir=result.value;
   if(result.status==='fulfilled'&&Array.isArray(dir?.accounts)&&Array.isArray(dir?.teams))data.teamDirectories[source]=dir;
   else data.teamDirectoryErrors[source]='تعذّر تحميل حسابات '+(source==='live'?'التشغيل':'التدريب')+'. يمكن إعادة التحديث.';
  });
 })();
 const request=data.teamDirectoryRequest;
 try{await request;}finally{if(data.teamDirectoryRequest===request)delete data.teamDirectoryRequest;}
}
// Door delivery and Sham Cash (20261202150000): the last 30 days by payment method, for «المالية». Optional: a server
// without it shows nothing extra.
let paymentStatsRead=0;
async function loadPaymentStats(){
 const p=state.paymentStats,read=++paymentStatsRead,snapshot=generation;p.loading=true;p.error='';
 try{const r=await backend.rpc('admin_payment_breakdown',{p_from:null,p_to:null});if(read===paymentStatsRead&&snapshot===generation)p.result=r;}
 catch(e){if(read===paymentStatsRead&&snapshot===generation){p.result=null;p.error=missingFunction(e)?'':arabicError(e,'تعذّر تحميل طرق الدفع. يمكن إعادة المحاولة.');}}
 finally{if(read===paymentStatsRead&&snapshot===generation){p.loading=false;if(state.route==='finance')render();}}
}
function applyDirectoryView(route,filters){
 if(route!==state.route||!canRead(route))return;
 if(route==='orders'){clearTimeout(ordersTimer);state.orders.popover=null;setOrderFilters(filters);return;}
 if(route==='teams'){clearTimeout(teamsTimer);Object.assign(state.teams,{tab:'live',filters,offset:0});void loadTeams();return;}
 if(route==='staff'){
  clearTimeout(usersTimer);
  Object.assign(state.users,filters,{offset:0,result:null,details:null});void loadUsers();return;
 }
 if(route==='finance'){clearTimeout(pageSearchTimer);state.filters.due=filters.due;state.query=filters.query;render();return;}
 if(route==='catalogue'){state.catalogue.filters=filters;state.catalogue.selected=[];paintCatalogue();return;}
 if(route==='activity'){Object.assign(state.audit,{filters,offset:0});void loadAudit();return;}
 if(route==='invoices'||route==='stock'){
  Object.assign(state[route],filters,{offset:0,page:null});void loadInventory();
 }
}
// How each kind of record is opened from its address (console-links.js). `part`: the files of its window. `read` starts at once, beside
// the section's own reads, and tells whether the record is there; `open` answers false when it is not.
const LINKED={
 order:{part:'orders',read:r=>backend.orderFull(r.id),open:(r,read)=>read?.id?showOrder(r.id,{from:read}):false},
 product:{part:'studio',async open(r){if(!state.catalogue.data)await loadCatalogue();const c=state.catalogue;if(!c.data)throw Error(c.error);return c.data.products.some(p=>p.id===r.id)&&edit('product:'+r.id);}},
 team:{part:'teams',read:r=>backend.teamDetails(r.id),open:(r,read)=>read?.id?showTeam(r.id,{read}):false},
 person:{part:'people',read:r=>backend.userDetails(r.role,r.id),open:(r,read)=>read?.id?showUser(r.id,'',r.role,{read}):false},
 followup:{part:'captains',open:r=>captainWork.openById(r.id)},
 transfer:{part:'stock',read:r=>backend.rpc('stock_transfer_details',{p_id:r.id}),open:(r,read)=>read?.id?showStockTransfer(r.id,{read}):false},
 decision:{part:'captains',open:r=>captainWork.openById(r.id,'decisions')},round:{part:'captains',open:r=>captainWork.openById(r.id,'rounds')},
 creq:{part:'requests',read:r=>backend.rpc('admin_captain_payment_request',{p_id:r.id}),open:(r,read)=>read?.id?requestsWork.openRead(read):false},
 pickup:{read:r=>readPickup(r.id),open:(r,read)=>read?showPickup(r.id):false},
 'peer-cash':{part:'peers',open:r=>peerWork.open(r.id)},'peer-stock':{part:'peers',open:r=>peerWork.open(r.id)},deposit:{part:'invest',open:r=>investWork.click('inv-deposit',r.id)},
};
// The people are listed by role: the list under a person is hers.
function listOf(record){
 if(record?.kind!=='person'||state.users.role===record.role||!USER_KINDS.some(([role])=>role===record.role&&role!=='training'))return false;
 Object.assign(state.users,{role:record.role,offset:0,withoutTeam:false,result:null,details:null});return true;
}
let followed=0;
/**
 * The record an address names, over the section on screen: from a link, after a reload or one step forward (`entry`: the step of
 * the history it stands on already). `section`: the read of that section, which may still be on its way. `inside`: over the window
 * that named it, which Back brings again. `allowed`: this account reads it from another section than its own.
 */
async function follow({record,cut},{entry=0,section=entering,inside=false,allowed=false}={}){
 if(!record){if(cut)notify('الرابط غير مكتمل، ففُتح القسم وحده.',{kind:'info',key:'link'});return;}
 const of=recordKind(record),turn=++followed,session=generation;
 if(!allowed&&!canRead(of.section)){notify(`لا يفتح هذا الحساب قسم «${sectionTitle(of.section)}»، فلم يُفتح الرابط.`,{kind:'info',key:'link'});return;}
 if(listOf(record)&&state.route==='staff')void loadUsers();
 const read=LINKED[record.kind].read?.(record),files=bring(LINKED[record.kind].part);read?.catch(()=>{});
 editor=null;dirty=false;clickInSheet=false;
 openSheet(sheetHead(of.name)+'<p class="padded" role="status">جارٍ التحميل…</p>',{record:['order','followup','transfer','pickup','creq'].includes(record.kind)?record:null,at:record,entry,inside});
 const modal=modalGeneration,current=()=>turn===followed&&session===generation&&sheet.open&&modal===modalGeneration;
 try{
  await section;if(!current())return;
  if(!state.loaded)throw Error(state.error);
  const row=await read;await files;if(!current())return;
  // The row it was opened over: marked, in sight, and where the focus goes back to. Known before the record is whole, for a
  // Back that comes while its details are still on their way.
  const stand=()=>{
   const opener=turn===followed&&sheet.open&&(openerOf(record)||[['edit','product:'],['team-details',''],['user-details','']].map(([action,of])=>findByKey({action,value:of+record.id})).find(Boolean));
   if(opener){opener.scrollIntoView({block:'nearest',behavior:'instant'});returnFocus=opener;returnKey=focusKey(opener);listScroll=scrollY;}
  };
  stand();
  if(await LINKED[record.kind].open(record,row)===false)throw Error(of.name+(of.name.endsWith('ة')?' غير موجودة':' غير موجود'));
  stand();
 }catch(e){
  if(!current())return;
  const said=arabicError(e,'تعذّر التحميل. يمكن إعادة المحاولة.');
  if(state.loaded&&said&&!noAnswer(e)&&!e.part){if(sheetStack.length)await stepBack();else await closeSheet();notify('تعذّر فتح الرابط: '+said,{kind:'error',key:'link'});return;}
  sheet.innerHTML=sheetHead(of.name)+`<div class="sheet-body">${readError(said||'تعذّر التحميل. يمكن إعادة المحاولة.','link-retry')}</div>`;
 }
}
// One level back inside the window, once it is on the screen again.
const stepBack=()=>new Promise(done=>{addEventListener('popstate',()=>setTimeout(done),{once:true});history.back();});
// What a section is told before it opens at a target of the server: its page and its filter. A filter the section does not show
// yet has no line here, and the section opens as it is: a list is never narrowed without saying so.
const PLACES={
 orders:w=>{if(w.search)state.orders.filters={...blankOrderFilters(),sort:state.orders.filters.sort,search:w.search};},
 catalogue:w=>{const tab={availability:'inquiries'}[w.page]||w.page;if(tab)Object.assign(state.catalogue,{tab,selected:[]});if(tab==='inquiries'){state.inquiries.product='';void inquiriesWork.load();}},
 stock:w=>{if(w.page==='supply')Object.assign(state.stock,{supplyTab:'requests',view:'',warehouse:''});
  // The list starts from what the way says alone, so that its number is the one she pressed.
  if(w.page==='runout'&&!state.runout.missing){const {missing}=state.runout;Object.assign(state.stock,{view:'runout',warehouse:''});state.runout={...blankRunout(),missing,state:RUNOUT_STATES.includes(w.filter.state)?w.filter.state:'short'};}},
 teams:w=>{state.teams.tab=w.page==='requests'?'requests':'live';},
 shipping:w=>{const s=state.shipping,{tab,waiting}=w.filter;if(tab)s.tab=tab;if(tab==='orders'&&waiting)Object.assign(s.orders,{filters:{...blankShipping().orders.filters,waiting},offset:0,result:null});},
 investments:w=>{const {channel='',status=''}=w.filter;if(w.filter.tab==='deposits'){state.invest.tab='deposits';Object.assign(state.invest.deposits,{filters:{channel,status,q:''},offset:0,rows:[],loaded:false});}},
 telecom:w=>{telecomPlace=w.filter;},tsa:w=>{tsaPlace=w.filter;},
 incentives:w=>{if(STATUS_FILTERS.some(([status])=>status===w.filter.status))Object.assign(state.incentives,{status:w.filter.status,province:'',q:'',offset:0,result:null});},
 staff:w=>{if(USER_KINDS.some(([role])=>role===w.page))Object.assign(state.users,{role:w.page,offset:0,result:null});},
 points:w=>{if(w.page)arrived('plus',()=>clubCentre().show(w.page));},
};
const PLACE_FILTERS={pickups:()=>({status:'pending'}),leadership:w=>({tab:w.page})};
/**
 * The one way to what the server names (console-way.js): from a notice, the activity log, a message or the home page. A record
 * opens over the place she stands on and Back returns there; the others open in their section. False when there is no way.
 */
async function openTarget(target,{kind='',inside=clickInSheet&&sheet.open}={}){
 const way=wayTo(target,{kind,canRead}),session=generation;if(!way)return false;
 if(way.desk)return openExchanges(way.desk.order,way.desk);
 if(way.express)return openExpress(way.express);
 if(leaveGuard.dirty('sheet')&&!await leaveGuard.ask('sheet'))return false;
 // A limited account holds the data of one section at a time: its section first (as the search does).
 const away=state.route!==way.section;
 if(way.record){
  if(state.scoped&&away){if(!await navigate(way.section))return false;inside=false;}
  void follow({record:way.record},{inside,allowed:true,section:state.scoped||!state.loaded?entering:null});return true;
 }
 // The window she followed it from belongs to the place she leaves.
 const {place}=way,ready=()=>{if(away&&sheet.open)sheet.close();PLACES[way.section]?.(place);};
 if(!away&&sheet.open){await closeSheet();if(sheet.open)return false;}
 if(!await navigate(way.section,PLACE_FILTERS[way.section]?.(place)||{},{ready})||session!==generation)return false;
 if(!place.id){
  if(place.page==='supply')pointAt(()=>$('supply-panel'));
  else if(place.search&&way.section!=='orders')pointAt(()=>[...$('page').querySelectorAll('tbody tr,article')].find(x=>x.textContent.includes(place.search)));
  return true;
 }
 if(way.section==='leadership')void need('leadership',()=>leadershipPage().openById(place.id,place.page));
 else if(way.section==='teams')void need('teams',()=>teamRequestsPage().openById(place.id));
 else pointAt(()=>rowOf(place.id));
 return true;
}
// The row of a record in the page, by the id its buttons or it itself carry.
function rowOf(id){
 const inquiry=state.route==='catalogue'&&state.inquiries.list?.find(q=>q.id===id);
 const el=inquiry?$('page').querySelector(`[data-inq-group="${CSS.escape(inquiry.product_id+':'+inquiry.province_id)}"]`)
  :[...$('page').querySelectorAll('[data-value],[data-id],[data-supply],[data-row],[data-ex]')].find(x=>Object.values(x.dataset).some(v=>v===id||v.endsWith(':'+id)));
 return el?.closest('article,tr,li,.list-row')||el;
}
// It is brought to the eye and takes the focus once its section has drawn it, unless she has moved meanwhile.
function pointAt(find){
 const session=generation,route=state.route,until=performance.now()+15000;let moved=false,shown=null;
 const stop=()=>{moved=true;},events=['pointerdown','keydown','wheel'];events.forEach(type=>addEventListener(type,stop,{once:true,capture:true}));
 const end=()=>events.forEach(type=>removeEventListener(type,stop,{capture:true}));
 const look=()=>{
  if(moved||session!==generation||route!==state.route||sheet.open||performance.now()>until)return end();
  if(!shown?.isConnected){
   const el=find();
   if(el){shown=el;for(let fold=el.closest('details:not([open])');fold;fold=fold.parentElement.closest('details:not([open])'))fold.open=true;
    if(el.id==='supply-panel')el.querySelector('details.pl-fold')?.setAttribute('open','');
    el.tabIndex=-1;el.classList.add('way-here');el.scrollIntoView({block:'center',behavior:'instant'});el.focus({preventScroll:true});}
  }
  // The section may draw its rows again right after: the place is held for a moment.
  if(shown?.isConnected&&!look.held)look.held=performance.now()+1500;
  if(look.held&&performance.now()>look.held)return end();
  setTimeout(look,120);
 };
 look();
}
async function copyRecordLink(){
 if(!linked)return;
 const {section,name}=recordKind(linked),url=location.origin+location.pathname+recordHash(linked);
 try{await navigator.clipboard.writeText(url);}catch{notify('تعذّر النسخ. الرابط: '+url,{kind:'error',key:'link'});return;}
 notify(`نُسخ رابط ${name}. يفتحه من له صلاحية قسم «${sectionTitle(section)}».`,{key:'link'});
}
// The search is typed by hand and may be a customer's name or phone: it stays while the console is open and is never written.
// The list of a number (openNumberList) is not hers to keep, neither its filters nor its order.
function keepOrderFilters(){if(!state.orders.list)rememberOrderFilters({...state.orders.filters,search:''},preferenceKey);}
// The filters of every list but the orders' stay by one rule (console-filters.js): kept for the account on this device, over the
// list as chips, and read again from its first page once one of them goes.
const fromFirst=(model,read)=>()=>{model().offset=0;void read();};
const investList=key=>()=>{const l=state.invest[key],[name,value]=Object.entries(l.filters)[0];void investWork.click('inv-filter',[key,name,value].join(':'));};
const keptFilters=filterKeeper({state,page:()=>$('page'),load:{
 catalogue(){clearTimeout(catalogueSearchTimer);state.catalogue.selected=[];paintCatalogue();},offers:()=>paintCatalogue(),
 teams:fromFirst(()=>state.teams,()=>{clearTimeout(teamsTimer);return loadTeams();}),
 staff:fromFirst(()=>state.users,()=>{clearTimeout(usersTimer);return loadUsers();}),admins:()=>paintUsers(),
 activity:fromFirst(()=>state.audit,()=>{clearTimeout(auditTimer);return loadAudit();}),
 ...Object.fromEntries(['stock','runout','invoices','transfers'].map(key=>[key,fromFirst(()=>state[key],()=>{clearTimeout(stockTimer);return loadInventory();})])),
 finance:()=>render(),coverage:()=>render(),pickups:()=>void loadPickups(),
 shipping:fromFirst(()=>state.shipping.orders,()=>shippingWork.load()),
 ...Object.fromEntries(['stock','cash','requests','analytics'].map(key=>['peer-'+key,fromFirst(()=>state.peerTransfers[key],()=>peerWork.load())])),
 ...Object.fromEntries(['followups','decisions','rounds'].map(key=>[key,()=>{Object.assign(state.captainOps[key],{offset:0,result:null});void captainWork.load(key);}])),
 versions:()=>void captainWork.click('ops-tab',state.captainOps.versions.filter),
 'captain-requests':()=>{Object.assign(state.captainRequests,{offset:0,result:null});void requestsWork.load();},
 incentives:fromFirst(()=>state.incentives,()=>incentivesWork.load()),
 'incentive-settings':()=>void incentiveSettingsWork.click('incs-filter',state.incentiveSettings.filter),
 ...Object.fromEntries(['deposits','wallets','transfers','positions','campaigns','sales','log'].map(key=>['invest-'+key,investList(key)])),
 diagnostics:fromFirst(()=>state.diagnostics,()=>diagnosticWork.load()),
},boxes:{custody:[CUSTODY_AUDIT_ROUTE,()=>custodyAudit],profitability:['profitability',()=>profitability],leadership:[LEADERSHIP_ROUTE,()=>leadership],tsa:['tsa',()=>treasury],telecom:['telecom',()=>telecom],
 ads:['ad-funding',()=>adFunding],club:['points',()=>club],goals:['my-goals',()=>goalsAdmin],exchanges:[undefined,()=>exchanges]}});
for(const name of ['custody','profitability'])arrived(name,()=>keptFilters.came(name));
new MutationObserver(()=>keptFilters.sync()).observe(root,{childList:true,subtree:true,attributeFilter:['hidden']});
for(const type of ['focusin','pointerdown'])document.addEventListener(type,()=>keptFilters.moved(),true);
// The desk of exchanges, over the place she stands on: all of them, those of an order, the case `id`, or what `mode` holds.
async function openExchanges(order='',{id='',mode=''}={}){
 if(!canRead('orders')||busy)return false;
 if(!have('exchanges'))return need('exchanges',()=>openExchanges(order,{id,mode}),false);
 const current=generation;
 const result=await exchangeDesk({backend,order,open:id,mode,actor:state.user.id,leaveGuard,
  kept:()=>keptFilters.of('exchanges-list'),drawn:listFilters=>{exchanges=listFilters&&{listFilters};keptFilters.sync();},
  active:()=>current===generation&&canRead('orders'),writable:()=>canEdit('orders')});
 if(current!==generation)return true;
 if(result.changed)await refreshAfterWrite('orders');
 if(current!==generation)return true;
 if(result.order){if(await leaveGuard.ask('sheet'))await showOrder(result.order);}
 else if(result.changed&&order&&sheet.open&&currentRecord?.id===order)await showOrder(order);
 return true;
}
// The window of fast delivery, on its settings, or on the orders to follow by `task`.
async function openExpress(task='',wanted=()=>true){
 return need('express',()=>{
  if(!wanted()||state.scoped||document.querySelector('.ex-dialog'))return false;
  expressPanel(backend,{areas:state.coverageOptions?.areas??state.data.areas,captains:state.data.captains,provinces:state.data.provinces},{confirm:confirmAction,ask,live,leaveGuard,task});
  return true;
 },false);
}
// «ما بقي قبل نهاية اليوم» (console-evening-page.js): the page, its styles and its reads come when it is first opened.
let evening=null;
async function withEvening(run){
 const session=generation,here=()=>session===generation&&state.route===EVENING_ROUTE;
 try{
  await bring('evening');
  evening??=createEvening({state,backend,session:()=>generation,here:()=>state.route===EVENING_ROUTE&&openEvening(),marked:()=>markCurrent(currentRecord),painted:()=>nav.painted(listPlace()),
   known({counts,payments,balances}){captainHome.known(counts);if(payments)requestsHome.known(payments);if(balances){state.data.balances=balances;state.captainOps.cashFailed=null;}homeChanged({still:true});}});
 }catch{
  if(!here())return;
  const slot=document.querySelector('[data-evening-slot]');if(slot)slot.innerHTML=eveningFrame(`<section class="panel">${readError('تعذّر تحميل الصفحة. يمكن إعادة المحاولة.','evening-load')}</section>`);return;
 }
 if(here())return run(evening);
}
// «مرور سريع على ما ينتظر» (console-pass-page.js): loaded by its first «ابدأ». still: started from the keyboard, so nothing moves.
async function withPass(){
 await bring('pass');
 return passWork??=createPass({state,backend,sheet,queue:queueWork,decisions,ops:captainWork,requests:requestsWork,...feedback,working,say:words=>live.say(words),showOrder:(id,x)=>showOrder(id,x),readPickup:id=>readPickup(id),
  openRecord:(html,record)=>{editor=null;dirty=false;openSheet(html,{record});},record:()=>currentRecord,depth:()=>sheetDepth,forward:()=>{clickInSheet=false;},move:kind=>{if(kind)settle(kind);else delete sheet.dataset.motion;},
  docked:()=>sheet.classList.contains('docked'),closeSheet:()=>closeSheet(),isBusy:()=>busy,typed:()=>leaveGuard.dirty('sheet'),session:()=>generation,route:()=>state.route,drawing:()=>modalGeneration,canRead:route=>canRead(route),
  openOrders:homeOpen,homeChanged:()=>homeChanged(),left:()=>void readPass(),
  // The row of the home page itself, or its list when the page does not show it.
  follow(value){const at=value.indexOf(':'),action=value.slice(0,at),id=value.slice(at+1),row=document.querySelector(`#page [data-action="${action}"][data-value="${CSS.escape(id)}"]`);if(row)row.click();}});
}
async function passClick(a,v,b,still){
 if(a!=='pass-start')return passWork?.click(a,v,b,still);
 if(busy||passWork?.open())return;
 if(sheet.open){await closeSheet();if(sheet.open)return;}
 await withBusy(b,async()=>{const session=generation;
  try{const pass=await withPass();if(session===generation&&state.route==='home')await pass.start({still});}
  // Nothing was sent, only read: whatever the reason, she presses again.
  catch{if(session===generation)notify('تعذّر تحميل القرارات. يمكن إعادة المحاولة.',{kind:'error',key:'pass'});}},'جارٍ التحميل…');
}
async function eveningClick(a,v,b){
 if(a==='evening-open'){eveningFrom=nav.position();return navigate(EVENING_ROUTE);}
 // The way back is the step she came by, so the home page stands where she left it.
 if(a==='evening-back'){if(!sheetDepth&&eveningFrom!==null&&nav.position()===eveningFrom+1){eveningFrom=null;history.back();return;}return navigate('home',{},{motion:'back'});}
 if(a==='evening-load')return withEvening(page=>page.enter());
 if(!evening)return;
 if(a==='evening-refresh')return evening.read({clean:true});
 if(a==='evening-retry'){await withBusy(b,()=>evening.retry(v),'جارٍ التحميل…');if(!b.isConnected&&document.activeElement===document.body)evening?.stand(v);return;}
 if(a==='evening-held')return navigate('finance',v?{due:true}:{});
 if(a==='evening-all')return evening.all(v);
 if(a==='evening-receive'){const line=b.closest('[data-evening-row]');eveningPaid=[b.closest('[data-evening]').dataset.evening,line.dataset.eveningRow,a];return receiveInRound(null,b,v);}
 if(a==='evening-record'){
  const x=evening.decision(v);if(!x)return;
  await onLine(b,async()=>{try{await captainWork.openRow(x.row,{stale:!!x.done});}catch(e){failed(e,'تعذّر التحميل. يمكن إعادة المحاولة.');}});
 }
}
// The pressed line says that it loads, where it stands, until its record is here.
async function onLine(b,open){
 if(b.getAttribute('aria-busy')==='true')return;
 b.setAttribute('aria-busy','true');
 try{await open();}finally{b.removeAttribute('aria-busy');}
}
// eveningPaid: the line whose payment was opened last, for the keyboard to come back to.
let eveningFrom=null,eveningPaid=null;
// The page reads itself every minute, so its day turns at 04:00 by itself. A tab that was away is read when it is seen again.
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&state.route===EVENING_ROUTE&&openEvening())void evening?.again();});
// What was open beside the page may have changed it, here or elsewhere.
sheet.addEventListener('close',()=>{
 const paid=eveningPaid;eveningPaid=null;if(sheet.open||state.route!==EVENING_ROUTE||!openEvening())return;
 evening?.soon();
 // After the window's own closing (below), which knows the button alone: the line is there without it.
 queueMicrotask(()=>{if(!sheet.open&&(paid||document.activeElement===document.body))evening?.stand(...(paid||[]));});
});
// The window of a server without the notification centre (console-notices.js): the last hundred notices, as they were.
const oldNotices=()=>openSheet(sheetHead('مركز الإشعارات','آخر 100 إشعار مسموح للحساب.')+`<div class="sheet-body notification-list">${state.data.notifications.map(n=>`<article><span class="round-icon blue">${icon('bell')}</span><div><h3>${E(n.title||'إشعار')}</h3><p>${E(n.body||n.message||'')}</p><small>${date(n.created_at)}</small>${n.kind==='peer_transfer'&&n.peer_transfer_id?button('عرض العملية','peer-notification',n.peer_transfer_id,'text','arrow-left'):''}</div></article>`).join('')||empty('لا إشعارات بعد','تظهر تحديثات العمل هنا بعد وصولها.','','','bell')}</div>`);
const notices=createNotices({sheet,read:(...at)=>backend.notifications(...at),mark:args=>backend.markNotifications(args),canRead,notify,failure:arabicError,session:()=>generation,route:()=>state.route,
 allowed:()=>!state.scoped,open:(target,of)=>openTarget(target,{...of,inside:true}),openSheet:html=>{editor=null;dirty=false;openSheet(html);},old:()=>{editor=null;dirty=false;oldNotices();},shown(){if(have('push')||sheet.querySelector('.notice-centre'))void push.shown();}});
// The notices of this phone (console-push.js): their settings in the centre, and the way from a pressed one to its work.
const push=later('push',()=>createPush({sheet,rpc:(name,args)=>backend.rpc(name,args),keyUrl:DELIVERY_CONFIG.supabaseUrl+DELIVERY_CONFIG.functionsPath+'/send-push',apiKey:DELIVERY_CONFIG.supabaseAnonKey,
 openSheet:(html,at)=>{editor=null;dirty=false;openSheet(html,at);},notify,user:()=>state.user?.id||'',session:()=>generation,failure:arabicError,recheck:()=>recheckAccess(),
 occupied:()=>occupied()||!!passWork?.open()||!!document.querySelector('dialog[open]:not(#sheet,#command)'),
 async clear(){if(busy)return false;if(command.open)command.close();if(sheet.open)await closeSheet();return !sheet.open;},notices,openTarget,openOrders,navigate,canRead,state}));
const pushAllowed=()=>told()&&globalThis.Notification?.permission==='granted';
// The address a pressed notice brought, at the start or from the worker to an open console. It waits for the account.
let pressedNotice='';
function openPressed(){const at=pressedNotice;if(!at||!told())return false;pressedNotice='';void need('push',()=>push.open(at));return true;}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&told())notices.again();});
// The filters change only once the way is clear: a no to the leave question leaves the list as it was.
// A second list of orders stands over hers for a while: the orders of one number (openNumberList, below). Each waits with its
// filters, its page and its rows while the other is on screen, under its key in the history; hers has none. It is over once it is
// no longer searched by its number (toOwnList).
const orderLists=new Map();
function showList(key=null){
 const o=state.orders,was=o.list||null;if(was===key)return;
 orderLists.set(was,{...orderLists.get(was),filters:o.filters,offset:o.offset,result:o.result,listed:o.listed,answers:o.answers});
 // An answer on its way, or a search still being typed, belongs to the list that is left.
 ++ordersRead;clearTimeout(ordersTimer);
 const {filters,offset,result,listed,answers,from}=orderLists.get(key);
 Object.assign(o,{list:key,from:from?.no||'',filters,offset,result,listed,answers,loading:false,error:'',paging:null,pageError:'',failed:null,popover:null});
 // What is ticked goes with the list it was ticked in, as it does with a section.
 work.leave();
}
// Where the page stood is kept for each of them.
const listPlace=(route=state.route)=>route==='orders'&&state.orders.list?'orders '+state.orders.list:route;
const onList=()=>state.route==='orders'&&state.orders.list||null;
// The list a step of the history stands on. One that is not known any more, as after a reload, is her own.
const numberListOf=(route,st)=>route==='orders'&&orderLists.has(st?.list)?st.list:null;
// Back to her own list, with what she chose on the way out of the number's (`change`), which is hers from then on.
function toOwnList(change=null){
 const typing=document.activeElement,search=typing?.dataset?.orderFilter==='search',caret=search&&typing.selectionStart;
 void navigate('orders',{},{motion:search?'none':'back',ready(){
  if(!change)return;const o=state.orders;o.filters={...o.filters,...change};o.offset=0;keepOrderFilters();
 }});
 // The caret stays in the search that is being typed.
 if(search){const field=document.querySelector('#page [data-order-filter=search]');field?.focus({preventScroll:true});field?.setSelectionRange(caret,caret);}
}
const leavesNumber=next=>state.orders.list&&'search' in next&&next.search.trim()!==orderLists.get(state.orders.list).number;
function openOrders(filter){return navigate('orders',{},{ready(){state.orders.filters={...blankOrderFilters(),sort:state.orders.filters.sort,...filter};state.orders.offset=0;keepOrderFilters();}});}
// The other numbers of the home page do the same: a clean search, and that number's own filter alone.
function openCatalogue({tab='products',...filter}={}){return navigate('catalogue',{},{ready(){Object.assign(state.catalogue,{tab,selected:[],filters:{...blankCatalogue().filters,...filter}});}});}
function openTeams({tab='live',...filter}={}){return navigate('teams',{},{ready(){const blank=blankTeams();Object.assign(state.teams,{tab,offset:0,memberships:blank.memberships,filters:{...blank.filters,...filter}});}});}
// Whoever leaves a section with unsaved work is asked first, once for one step (Back and its hash change both arrive here).
// → whether the section was entered: await it before opening anything in it. `ready` runs just before, after a yes.
let leaving=false,entering=null,asked=null,coming='';
function navigate(route,filters={},{ready,...opts}={}){
 coming='';asked=null;
 // Every way into a section is a way to her own list, unless it names the other (list).
 const enter=more=>{const from=state.route,at={...opts,...more,left:listPlace()};showList(opts.list||null);ready?.();if(route!==FINANCIAL_STATEMENTS_ROUTE)statementOf=null;goTo(route,filters,at);notices.moved(from,state.route,!!at.fromHistory);return state.route===route;};
 if(route===state.route||!leaveGuard.dirty())return enter();
 if(leaving)return false;leaving=true;
 return asked=leaveGuard.ask().then(yes=>{
  leaving=false;
  if(!yes){stay();return false;}
  // The record window belongs to the section that is left.
  if(sheet.open)sheet.close();
  const entered=enter({fromHistory:!!opts.fromHistory&&routeFromHash()===route});
  if(history.state===null)nav.stamp(state.route);
  return entered;
 });
}
// A section pressed in the menu or in the bar lights up in the frame of the press, over the page that was there; its own page,
// which a slow phone builds for a good part of a second, comes after it. Another press before that takes its place.
function press(route,opts){
 if(route===state.route||leaveGuard.dirty()){if(coming)lightSection(state.route);navigate(route,{},opts);return;}
 coming=route;lightSection(route);
 // What takes time elsewhere is asked for before the page is built, not after. A section opened for the first time has a moment for
 // its files and its rows, so that its page is built once, with them; on a slow line it says that it waits.
 // An address opened meanwhile, of which the page is told next, is the last word (popstate).
 const from=location.hash,enter=()=>{if(coming===route&&(history.state!==null||location.hash===from))navigate(route,{},opts);};
 afterPaint(()=>{
  if(coming!==route)return;
  const ask=!state.scoped&&{orders:askOrders,catalogue:askCatalogue}[route],first=ask&&!(route==='orders'?state.orders.result:state.catalogue.data);
  askedAhead=null;if(ask)askedAhead=ask();
  const files=bring(partOf(route)).catch(()=>{}),beside=route==='orders'&&ask&&askBeside();
  if(have(partOf(route))&&!first)setTimeout(enter);
  else void Promise.race([Promise.all([files,first&&askedAhead.answer.catch(()=>{}),beside]),new Promise(late=>setTimeout(late,FILES_MS))]).then(enter);
 });
}
const FILES_MS=120,BESIDE_MS=80;
// What a press asked before its page was there: {key, answer, at, here: the answer has come}. Taken once, and only while it is new.
let askedAhead=null,besideOrders=null;
function askOnce(key,read){
 const ahead=askedAhead;askedAhead=null;
 if(ahead?.key===key&&performance.now()-ahead.at<1000)return ahead;
 const mine={key,at:performance.now(),here:false,answer:Promise.resolve(read())};mine.answer.then(()=>{mine.here=true;},()=>{});return mine;
}
function askOrders(){
 const o=state.orders,size=o.pageSize||ORDER_PAGE,filters=serverFilters(o.filters);
 return askOnce(JSON.stringify(['orders',generation,filters,o.offset,size]),()=>backend.orders(filters,o.offset,size));
}
const askCatalogue=()=>askOnce('catalogue'+generation,()=>backend.catalogue());
// What the list of the orders shows besides its rows: the steps of several at once, the sorts and the leaders. Asked together with it.
function askBeside(){
 const session=generation;if(besideOrders?.session===session)return besideOrders.all;
 const mine=besideOrders={session,all:Promise.all([learnOrderSteps(),sorts.learn(),loadOrderLeaders()]).catch(()=>{}).finally(()=>{if(besideOrders===mine)besideOrders=null;})};
 return mine.all;
}
// The address may already be the new one. A fresh link is stepped out of; a step back or forward is taken again.
function stay(){
 if(routeFromHash()===state.route&&(history.state===null||numberListOf(state.route,history.state)===onList()))return;
 if(history.state===null)history.back();else nav.commit(state.route,{list:onList()});
}
function goTo(route,filters={},opts={}){if(!state.user||state.partnerOnly)return;const prev=state.route;keptFilters.sync();
 if(route!==prev){work.leave();sorts.leave();}
 // The list is drawn anew: what had come late takes its place by urgency.
 if(route==='home'&&prev!=='home'&&!state.scoped){state.waitingWork.late=false;waitingWork.fresh();}
 // A section's own window goes with it, unless it is still saving.
 if(route!==prev)for(const d of document.querySelectorAll('.ads-dialog[open],.ex-dialog[open],#exchange-desk[open],.nc-view-dialog[open],.ncdm-editor[open]'))if(!d.matches('[aria-busy=true],:has(form[aria-busy=true])'))d.close();
 if(prev==='downloads'&&route!==prev){
  if(downloadStudio?.dirty)notify('تعديلات صفحة التحميل محفوظة مؤقتًا في هذه الجلسة. يلزم العودة للمحرّر لحفظ المسودة.',{kind:'info'});
  else clearDownloads();
 }
 if(prev==='intros')leaveIntros();
 if(prev===EVENING_ROUTE&&route!==prev)evening?.leave();
 if(prev==='points'&&route!==prev)club?.leave();
 if(prev==='backups')leaveBackups();
 if(prev==='nature-ai')leaveNatureLab();
 if(prev!==route)OwnerMfa.cancel();
 if(prev==='tsa')leaveTsa();
 if(prev==='telecom')leaveTelecom();
 if(prev==='settings'){transition.reset();otpWindow.reset();}
 if(route==='settings')queueMicrotask(()=>void transition.load());
 if(prev===CUSTODY_AUDIT_ROUTE)custodyAudit.leave();
 if(!canRead(route)){route=routeFromHash('');if(route===prev&&state.routes){history.replaceState(null,'','#'+route);return;}}
 // A record's history steps are dropped before the new section is added (the dialog's close event comes too late, after the push).
 if(sheetDepth>0){if(!opts.fromHistory)nav.rewind(sheetDepth);sheetDepth=0;sheetStack=[];}
 // From one list of the orders to the other, what an account with some of the sections read for «الطلبات» stays as well.
 const lists=route===prev&&state.loaded&&!!opts.left&&opts.left!==listPlace();
 if(sheetGoing())sheetGone(goneRecord);
 returning=!!opts.restore;down=0;
 if(state.scoped&&!lists){
  if(sheet.open)sheet.close();
  nav.leave(opts.left||prev);state.route=route;Object.assign(state,keptFilters.arrive(route,filters));state.loaded=false;state.data=blankData();
  document.querySelector('.workspace')?.classList.remove('menu-open');setMenuExpanded(false);
  nav.commit(route,opts);bringSection(true);entering=refreshScoped();if((opts.left||prev)!==listPlace())enterSection(opts.motion||(opts.fromHistory?'back':'forward'));$('main')?.focus({preventScroll:true});nav.arrive(listPlace(),!!opts.restore);
  return;
 }
 if(sheet.open&&sheet.classList.contains('docked')&&!dirty)sheet.close();nav.leave(opts.left||prev);if(state.adsOnly)route='ad-funding';else if(!canRead(route))route='home';state.route=route;if(route==='teams'&&state.loaded){const data=state.data;void loadTeamDirectories(data).then(()=>{if(state.data===data&&state.route==='teams')render();});}Object.assign(state,keptFilters.arrive(route,filters));if(route==='orders'&&filters.status){state.orders.filters={...blankOrderFilters(),sort:state.orders.filters.sort,statuses:STATUS_ROUTES[filters.status]??[filters.status]};state.orders.offset=0;keepOrderFilters();}document.querySelector('.workspace')?.classList.remove('menu-open');setMenuExpanded(false);nav.commit(route,opts);bringSection(true);
 // These two draw themselves as they ask, so the page is built once.
 const asks=have(partOf(route))&&{orders:()=>void loadOrders(),catalogue:()=>void loadCatalogue()}[route];if(asks)asks();else render();
 if((opts.left||prev)!==listPlace()&&opts.motion!=='none')enterSection(opts.motion||(opts.fromHistory?'back':'forward'));if(route==='settings')void otpWindow.load();if(route==='goals')void checkProgramme();if(PEER_ROUTES.includes(route))void peerWork.load(route);if(route==='shipping')void shippingWork.load();if(route==='coverage')void loadCoverageOptions();if(route==='investments')void investWork.load();if(route==='home'){void peerWork.loadSummary();if(!state.trends.result&&!state.trends.loading&&state.loaded)void loadTrends();}if(route==='diagnostics'){void diagnosticWork.load();diagnosticWork.start();}if(route==='catalogue'&&!asks)void loadCatalogue();if(route==='activity')void loadAudit();if(route==='pickups')void loadPickups();if(route==='finance')void loadPaymentStats();if(OPS_ROUTES.includes(route))void captainWork.load(route);if(route===REQUESTS_ROUTE)void requestsWork.load();if(route===INCENTIVES_ROUTE)void incentivesWork.load();if(route===INCENTIVE_SETTINGS_ROUTE)void incentiveSettingsWork.load();if(route===WAIT_ROUTE)waitWork.enter();if(route===EVENING_ROUTE)void withEvening(page=>page.enter());if(route==='finance'||route==='home')void requestsWork.loadSummary();if(route==='staff')void loadUsers();if(route==='orders'&&!asks){void loadOrders();void loadOrderLeaders();}if(route==='teams'){if(filters.teamStatus){state.teams.tab='live';state.teams.filters={...blankTeams().filters,status:filters.teamStatus};state.teams.offset=0;}void loadTeams();void loadTeamOptions();}if(inventoryRoute())void loadInventory();$('main')?.focus({preventScroll:true});nav.arrive(listPlace(),!!opts.restore);
 // A narrow read after a write left the rest of the dashboard as it was: the new section catches up in full (its own
 // reads above stay its own).
 if(catchUpOnArrival(prev,route,{stale:bootStale,loaded:state.loaded,isOwner:state.isOwner}))void refresh({directory:false});}
// Home charts: the server's daily counts, painted into their own slot so a late answer never redraws the page.
let trendsRead=0;
async function loadTrends(){
 if(!state.user)return;
 const read=++trendsRead,session=generation,current=()=>read===trendsRead&&session===generation;
 state.trends.loading=true;state.trends.error='';paintTrendsSlot();
 try{const result=await backend.homeTrends(14);if(!Array.isArray(result?.series))throw Error();if(current())Object.assign(state.trends,{result,at:null});}
 catch{if(current())state.trends.error='تعذّر تحميل الرسوم.';}
 finally{if(current()){state.trends.loading=false;paintTrendsSlot();}}
}
function paintTrendsSlot(){
 if(state.route!=='home')return;
 const today=document.querySelector('[data-today-slot]');
 if(today){
  const html=todaySlot(state);
  if(today.dataset.drawn!==html){
   // Keep the keyboard on the same number when a refresh redraws today's panel.
   const key=today.contains(document.activeElement)?document.activeElement.dataset.today||document.activeElement.dataset.value:null;
   today.dataset.drawn=html;today.innerHTML=html;paintToday(today);mountWorkHome(state,backend,canRead);
   if(key)today.querySelector(`[data-value="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
  }
 }
 const slot=document.querySelector('[data-trends-slot]');
 if(slot){const html=trendsPanel(state.trends);if(slot.dataset.drawn!==html){slot.dataset.drawn=html;slot.innerHTML=html;paintTrends(slot,state.trends);}}
 paintHomeFaults(state);
}
addEventListener('resize',()=>{clearTimeout(paintTrendsSlot.timer);paintTrendsSlot.timer=setTimeout(()=>{const slot=document.querySelector('[data-trends-slot]');if(slot)paintTrends(slot,state.trends);},120);});
let pickupsRead=0;
async function loadPickups(){
 const read=++pickupsRead,session=generation,current=()=>read===pickupsRead&&session===generation;
 state.pickups.loading=true;state.pickups.error='';
 // After an assignment the line about the reading is not to push the row away; after a filter it stands where it is looked for.
 if(state.route==='pickups')currentRecord||sheet.open?holdPickups(render):render();
 const f=state.route==='pickups'?state.filters:{};
 // The cash is read beside the list, which does not wait for it: only «نقد لا يكفي» cannot be drawn without it.
 state.pickupCash.room=!state.pickupCash.result&&cashAwaited(state.pickupCash);
 const cash=cashMatters(f.status)?loadPickupCash():Promise.resolve();
 try{
  // The server knows the pending ones; which of them are short is in the answer about the cash.
  const result=await backend.pickups({captain:f.captain,province:f.province,status:f.status==='short'?'pending':f.status});
  if(!result||!Array.isArray(result.requests)||!Array.isArray(result.captains)||!Array.isArray(result.provinces))throw Error('تعذّر قراءة طلبات القبض.');
  if(f.status==='short')await soon(cash);
  if(current())state.pickups.result=result;
 }catch(e){if(current())state.pickups.error=arabicError(e,'تعذّر تحميل طلبات القبض.');}
 finally{if(current()){state.pickups.loading=false;paintPickups();}}
 // An answer about the cash that comes after the list; nothing else waits for it.
 if(state.pickupCash.reading)void cash.then(()=>current()&&afterPress(()=>{if(current())paintPickups();}));
}
// ---- The cash of the captains beside the pickups (console-pickup-cash.js) ----
const soon=work=>Promise.race([work,new Promise(done=>setTimeout(done,600))]);
/** The cash for the whole list. A server without the function is asked once, and the console stays as it was before it. */
function loadPickupCash(){
 const cash=state.pickupCash,session=generation;if(cash.has===false)return Promise.resolve();
 const reading=(async()=>{
  let next;
  try{const answer=await backend.pickupCash();next=cashAnswer(answer)?{has:true,result:answer,error:''}:{has:false,result:null,error:''};}
  catch(e){next=missingFunction(e)||e.code==='PT403'?{has:false,result:null,error:''}:{result:null,error:arabicError(e)};}
  if(session===generation&&cash.reading===reading)Object.assign(cash,next,{reading:null});
 })();
 return cash.reading=reading;
}
function paintPickups(){
 if(state.pickupCash.has===false&&state.filters.status==='short'&&state.route==='pickups')state.filters={...state.filters,status:'pending'};
 if(state.route==='pickups'){holdPickups(render);repaintPickup();}
}
/** Draws the list anew with the row that is open, or else the first one in sight, where it stood. */
function holdPickups(change){
 const rows=()=>[...document.querySelectorAll('#page [data-pickup-row]')],top=row=>row.getBoundingClientRect().top;
 const row=rows().find(r=>r.hasAttribute('data-current'))||rows().find(r=>top(r)>=0&&top(r)<innerHeight),id=row?.dataset.pickupRow,was=row&&top(row);
 change();
 const now=id&&rows().find(r=>r.dataset.pickupRow===id);const by=now?top(now)-was:0;
 if(Math.abs(by)<1)return;
 window.scrollBy({top:by,behavior:'instant'});
 // A window that is open, or whose close is on its way, gives the list its place back when it goes: that place moved too.
 if((currentRecord||sheet.open)&&phone()&&scrolledList===listPlace())listScroll+=by;
}
// A row that is replaced between the press and the release would lose the press: the drawing waits for the finger.
let pressing=false;
document.addEventListener('pointerdown',()=>{pressing=true;},true);
for(const end of ['pointerup','pointercancel'])document.addEventListener(end,()=>{pressing=false;},true);
const afterPress=async draw=>{if(pressing){await new Promise(done=>{for(const end of ['pointerup','pointercancel'])document.addEventListener(end,done,{once:true});});await new Promise(done=>setTimeout(done));}draw();};
// The balances page asks once whether the server knows the cash, so that its first press opens the right window.
function learnPickupCash(){
 const cash=state.pickupCash;
 if(state.route==='rewards'&&cash.has===null&&!cash.asked&&canEdit()&&state.data.earnings?.withdrawals?.length){cash.asked=true;void loadPickupCash();}
}
let pickupDrawn='',pickupShown=null;
const drawPickup=(row,gone=false)=>pickupSheet(row,{gone,disabled:!!state.pickups.error||state.pickups.loading,cash:state.pickupCash,write:canEdit('pickups')});
// The list that holds a request: the one on screen, or what a link or a notice has read for its own (`opened`).
const pickupBook=id=>[state.pickups.result,state.pickups.opened].find(book=>book?.requests.some(w=>w.id===id))||null;
const pickupRow=id=>pickupBook(id)?.requests.find(w=>w.id===id);
// A request by its id. The server lists them newest first up to a limit; the second read holds every one that waits.
async function readPickup(id){
 const session=generation;
 for(const status of ['pending','']){
  const book=await backend.pickups(status?{status}:{});if(session!==generation)return null;
  if(!Array.isArray(book?.requests))throw Error('تعذّر قراءة طلبات القبض.');
  if(book.requests.some(w=>w.id===id)){state.pickups.opened=book;return pickupRow(id);}
 }
 return null;
}
function showPickup(id){
 const row=pickupRow(id);
 if(!row)return false;
 editor=null;dirty=false;pickupShown=row;pickupDrawn=drawPickup(row);openSheet(pickupDrawn,{record:{kind:'pickup',id}});
}
/** The pickup beside its list says what the list says now. One that the list lost may be decided, or only filtered out: that is
    not guessed, and nothing can be done from it. */
function repaintPickup(){
 if(!sheet.open||currentRecord?.kind!=='pickup'||$('confirm')?.open)return;
 const {result,loading,error}=state.pickups,last=pickupShown?.id===currentRecord.id&&pickupShown;
 // One that a link or a notice read for its own (`opened`) was never of this list, so the list says nothing of it.
 const row=result?.requests.find(w=>w.id===currentRecord.id)||(last&&state.pickups.opened?.requests.includes(last)?last:null);
 if(row)pickupShown=row;else if(!last||!result||loading||error)return;
 const html=row?drawPickup(row):drawPickup(last,true);if(html===pickupDrawn)return;
 const at=sheet.contains(document.activeElement)?document.activeElement:null,key=at&&focusKey(at),top=sheet.scrollTop;
 pickupDrawn=html;sheet.innerHTML=html;sheet.scrollTop=top;
 if(!at)return;
 const title=sheet.querySelector('#sheet-title');title.tabIndex=-1;
 ([...sheet.querySelectorAll('[data-action]')].find(b=>key&&b.dataset.action===key.action&&b.dataset.value===key.value)||title).focus({preventScroll:true});
}
// Who hands a pickup over, from the pickups and from the balances: the same window over the same call as before.
let pickupWindow=null;
async function assignPickup(id){
 const cash=state.pickupCash,route=state.route,session=generation,modal=modalGeneration,value='earn-assign:'+id;
 if(cash.has===null&&cash.reading){
  const free=working(shownButton('edit',value)||findByKey({action:'edit',value}),'جارٍ التحميل…');
  try{await soon(cash.reading);}finally{free();}
  if(session!==generation||modal!==modalGeneration||route!==state.route||busy)return;
 }
 if(cash.has===false)return edit(value);
 const w=findPickup(id);if(w)openPickupChoice(w);
}
function findPickup(id){
 const lists=[pickupBook(id)?.requests,state.data.earnings?.withdrawals];if(state.route==='rewards')lists.reverse();
 const w=lists.map(list=>list?.find(x=>x.id===id)).find(Boolean);if(!w||w.province)return w;
 // The balances say the area alone.
 const province_id=state.data.areas.find(a=>a.id===w.area_id)?.province_id;
 return {...w,province_id,province:state.data.provinces.find(p=>p.id===province_id)?.name};
}
function openPickupChoice(w,{answer=null,chosen}={}){
 const names=(state.route==='rewards'?state.data.earnings:pickupBook(w.id)||state.pickups.result||state.data.earnings)?.captains||[];
 const choice=pickupChoice(w,{names,last:state.pickupCash.result,areas:state.data.areas||[],changed:!!answer});
 // Somebody else gave it to another captain meanwhile: the window again, with what was chosen in it.
 const anew=got=>{const captain_id=got.request.captain_id||null,kept=choice.chosen();clickInSheet=false;
  openPickupChoice({...w,captain_id,captain:captain_id?got.captains.find(c=>c.id===captain_id)?.name||'كابتن آخر':null,stage:null},{answer:got,chosen:kept});if(state.route==='pickups')void loadPickups();};
 // Asked once more right before it is saved. No answer, or none in time, never stops the assignment.
 const moved=async()=>{
  let got;try{got=await Promise.race([backend.pickupCash(w.id),new Promise(done=>setTimeout(done,2500))]);}catch(e){if(e.code==='PT409')throw e;return null;}
  return cashAnswer(got)&&got.request&&choice.moved(got)?()=>{if(here())anew(got);}:null;
 };
 editor={kind:'earn-assign',id:w.id,moved,said:captain=>assignedWords(w,captain&&choice.name(captain))};dirty=false;
 openSheet(choice.html(),{record:{kind:'pickup-assign',id:w.id}});
 const form=$('editor'),session=generation,modal=modalGeneration,here=()=>session===generation&&modal===modalGeneration&&sheet.open&&form.isConnected;
 const read=async()=>{
  try{
   const got=await backend.pickupCash(w.id);if(!here())return;
   if(!cashAnswer(got)||!got.request)return plainAssign(w,choice.chosen());
   state.pickupCash.has=true;
   if(choice.moved(got)){if(!busy)anew(got);return;}
   choice.fill(got);
  }catch(e){
   if(!here())return;
   if(missingFunction(e))return plainAssign(w,choice.chosen());
   if(['PT409','PT400'].includes(e.code)&&!busy)return pickupGone(arabicError(e));
   choice.fail();
  }
 };
 pickupWindow={form,again(){choice.wait();return read();},sort:quiet=>choice.sort(!quiet)};
 choice.ready(form);if(!answer)return void read();
 choice.fill(answer);if(chosen!==undefined)choice.keep(chosen);
}
// The server turned out not to know the cash: the form as it was, with the captain that was chosen meanwhile.
function plainAssign(w,captain){
 state.pickupCash.has=false;if(busy)return;
 delete editor.said;delete editor.moved;sheet.innerHTML=editForm('earn-assign',w.id,{...state.data,pickupDirectory:pickupBook(w.id)});
 if(captain!==undefined)sheet.querySelector('[name=captain_id]').value=captain;
 sheet.querySelector('#sheet-title').tabIndex=-1;sheet.querySelector('#sheet-title').focus({preventScroll:true});
}
// Somebody decided it meanwhile: the window goes, and the list is read again.
async function pickupGone(words){
 editor=null;dirty=false;sheet.close();notify(/[.!؟]$/.test(words)?words:words+'.',{kind:'info'});await refreshAfterWrite();
}
// ---- Orders: one page at a time with integrated filters, all on the server ----
let ordersRead=0,ordersTimer,importer=null,memberTimer,memberRead=0;
// Popovers (statuses, filters, quick views, export/import): one open at a time, kept open across list refreshes.
function closePopovers(){state.orders.popover=null;state.catalogue.popover=null;for(const d of document.querySelectorAll('details.popover[open]'))d.open=false;}
document.addEventListener('toggle',e=>{
 const d=e.target;if(!(d instanceof HTMLDetailsElement)||!d.isConnected||!d.matches('details.popover[data-popover]'))return;
 const name=d.dataset.popover;
 if(d.open){state.orders.popover=name;state.catalogue.popover=name;for(const other of document.querySelectorAll('details.popover[open]'))if(other!==d)other.open=false;}
 else{if(state.orders.popover===name)state.orders.popover=null;if(state.catalogue.popover===name)state.catalogue.popover=null;}
},true);
document.addEventListener('click',e=>{for(const d of document.querySelectorAll('details.popover[open]'))if(!d.contains(e.target)){d.open=false;if(state.orders.popover===d.dataset.popover)state.orders.popover=null;if(state.catalogue.popover===d.dataset.popover)state.catalogue.popover=null;}});
// Before anything inside an open popover changes the list, record it as open from the page itself (the toggle event
// is asynchronous and may arrive after the list has already been redrawn).
for(const type of ['click','change','input'])document.addEventListener(type,e=>{const open=document.querySelector('#page details.popover[open]');if(open&&open.contains(e.target)){state.orders.popover=open.dataset.popover;state.catalogue.popover=open.dataset.popover;}},true);
// Beside its list on a desktop, or in a step of a record, a form with typed text is replaced by the next press: that press
// waits for the leave question, and goes on after a yes. What only changes the list (LIST_ONLY) leaves the form alone.
const LIST_ONLY=/^(popover-close|refresh|menu|sidebar-toggle|search|search-close|route|exchanges|express-panel|order-(status|stale|view|view-menu|filter-clear|filters-reset)|orders-(page|reload|export)|filter-off|filters-off|cat-(status|view|one|select-none|products-page|filters-reset)|(offer-filters|team|incs)-reset|inc-group|[a-z-]+-(tab|page|refresh|reload|clear|retry))$/;
const STEP_AWAY=new Set(['pass-next','pass-later','pass-read','evening-record','evening-receive','order','number-order','number-orders-back','edit','product','user-details','team-details','transfer-view','invoice-view','finance-captain','ops-followup','creq-open','inc-open','wsup-open','creq-cancel-step','queue-back','queue-skip','inc-step-cancel','inc-review-cancel','incs-edit-cancel','incs-step-cancel','peer-detail-back','peer-policy','directory-profile']);
// A press that must wait: another save is on its way, or the last refresh failed and the screen may show what has changed
// since. It says which, with the refresh beside it, and answers true; the silent return looked like a broken button.
const TOOLS={'app-logos':'branding',ambience:'ambience','marketer-home-cards':'home-cards'};
const NEEDS_DATA=new Set(['assign','order-act','price-decide','order-edit-decide','earn-wd','order-new','number-orders-new','order-quote','order-gift','transfer-new','transfer-low','export-inventory','replace-editor']);
const NEEDS_TURN=new Set([...NEEDS_DATA,'close','directory-profile','transfer-view','invoice-view','admin-ai-open','app-logos','ambience','sales-programme','goal-wizard','marketer-home-cards','supply-action','orders-export','exchanges','offer-new','offer-open','cth-new','cth-open','collection-delete','cat-one','cat-launch','cat-gallery-plans','cat-price-guidance','cat-marketer-tiers','cat-rankings']);
function held(data=true){
 if(busy){notify('تجري عملية أخرى الآن. يمكن إعادة المحاولة بعد اكتمالها.',{kind:'info',key:'held'});return true;}
 if(!data||!state.error)return false;
 notify('لم يكتمل آخر تحديث. يلزم تحديث البيانات أولًا.',{kind:'error',key:'held',action:{label:'إعادة المحاولة',async run(){
  const session=generation;await refresh();
  if(session===generation&&!state.loading&&!held())notify('حُدّثت البيانات. يمكن المتابعة.',{key:'held'});
 }}});
 return true;
}
// The rows of tables that open their record wherever they are pressed: the action and the value of the button in each.
const ROW_OPENS=[['rowOrder','order'],['rowProduct','edit','product:'],['opsFollowup','ops-followup'],['opsRound','ops-round'],['creqRow','creq-open'],['incRow','inc-open'],['incsCaptain','incs-open']];
const OPEN_ROWS=ROW_OPENS.map(([key])=>'tr[data-'+key.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+']').join(',');
const rowKey=row=>{const [key,action,before='']=ROW_OPENS.find(([key])=>row.dataset[key]!=null);return {action,value:before+row.dataset[key]};};
// A form on the page itself (data-unsaved) goes when its tab changes or the page is read again.
const PAGE_AWAY=/^(refresh|[a-z-]+-(tab|refresh|reload))$/;
document.addEventListener('click',e=>{
 const b=e.target.closest?.('[data-action]');
 if(b&&!busy&&PAGE_AWAY.test(b.dataset.action)&&!b.closest('dialog,form[data-unsaved]')&&leaveGuard.dirty($('page'))){
  e.preventDefault();e.stopImmediatePropagation();void leaveGuard.ask($('page')).then(yes=>{if(yes)(b.isConnected?b:findByKey(focusKey(b)))?.click();});return;
 }
 if(!sheet.open||busy||!leaveGuard.dirty('sheet'))return;
 const inside=sheet.contains(e.target);
 if(inside?!STEP_AWAY.has(b?.dataset.action):!sheet.classList.contains('docked')||e.target.closest('dialog:not(#command)'))return;
 const row=!b&&!e.target.closest('button,a,input,select,summary,label')&&!getSelection()?.toString()&&e.target.closest(OPEN_ROWS);
 if(!b&&!row||b&&(LIST_ONLY.test(b.dataset.action)||/^(route|filtered-orders):/.test(b.dataset.value||'')))return;
 e.preventDefault();e.stopImmediatePropagation();
 const hit=b||row,key=b?focusKey(b):rowKey(row);
 void leaveGuard.ask('sheet').then(yes=>{if(yes){clickInSheet=inside;(hit.isConnected?hit:findByKey(key))?.click();}});
},true);
// A click anywhere on an order row opens it (the order number stays the keyboard entry point).
document.addEventListener('click',e=>{const row=e.target.closest?.('tr[data-row-product]');if(!row||e.target.closest('button,a,input,select,summary,label'))return;void edit('product:'+row.dataset.rowProduct);});
document.addEventListener('click',e=>{const row=e.target.closest?.('tr[data-report-offer]');if(!row||e.target.closest('button,a,input,select,summary,label,details'))return;if(getSelection()?.toString())return;row.querySelector('[data-action="offer-open"]')?.focus({preventScroll:true});void openOffer(row.dataset.reportOffer);});
document.addEventListener('click',e=>{const row=e.target.closest?.('tr[data-offer-row]');if(!row||e.target.closest('button,a,input,select,summary,label,details'))return;if(getSelection()?.toString())return;void openOffer(row.dataset.offerRow);});
document.addEventListener('click',e=>{const row=e.target.closest?.('article[data-pickup-row]');if(!row||e.target.closest('button,a,input,select,summary,label')||getSelection()?.toString())return;row.querySelector('[data-action="pickup-details"]')?.click();});
document.addEventListener('click',e=>{const row=e.target.closest?.('tr[data-row-order]');if(!row||e.target.closest('button,a,input,select,summary,label'))return;if(getSelection()?.toString())return;void showOrder(row.dataset.rowOrder);});
document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const d=document.querySelector('details.popover[open]'),over=[...document.querySelectorAll('dialog:modal')].at(-1);if(d){if(!over||over.contains(d))e.preventDefault();d.open=false;state.orders.popover=null;state.catalogue.popover=null;d.querySelector('summary')?.focus();}});
async function searchMembers(q,box){
 if(!box)return;const read=++memberRead;
 if(q.length<2){box.innerHTML='<p class="muted">يلزم كتابة حرفين على الأقل.</p>';return;}
 box.innerHTML='<p class="muted" role="status">جارٍ البحث…</p>';
 try{
  const found=await backend.users('marketer',q,0,10);if(read!==memberRead||!box.isConnected)return;
  const current=state.data.orderEdit?.member_id;
  const rows=(found?.rows||[]).filter(r=>r.status==='approved'&&r.team&&r.id!==current);
  box.innerHTML=rows.map(r=>`<label class="check-field member-option"><input type="radio" name="member_id" value="${E(r.id)}" required><span><b>${E(r.name)}</b> · <bdi>${E(r.phone)}</bdi><small>فريق ${E(r.team)} · ${E(r.team_code)}${r.supervisor?' · المشرفة '+E(r.supervisor):''}</small></span></label>`).join('')||'<p class="muted">لا توجد مسوّقة معتمدة مطابقة.</p>';
 }catch(e){if(read===memberRead&&box.isConnected)box.innerHTML=`<p class="form-error">${E(arabicError(e,'تعذّر البحث.'))}</p>`;}
}
function paintOrders(how){
 if(state.route!=='orders')return;
 const active=document.activeElement,key=active?.dataset?.orderFilter,start=key&&active.type!=='number'&&active.type!=='date'?active.selectionStart:null;
 const spots=drawnHere()&&!how?.still?pagerSpots():null,pressed=pagerFocus(active);
 render(how);
 if(spots)settlePagers(spots);
 if(key){const next=document.querySelector('[data-order-filter="'+key+'"]');next?.focus({preventScroll:true});if(start!=null)try{next.setSelectionRange(start,start);}catch{}}
 else restorePagerFocus(pressed);
}
// One page of orders from the server (docs/console-pagination.ar.md). The rows on screen and the highlighted number
// change together, only when the server answers; until then the table stays and the pressed number shows it is
// loading. The newest request wins (ordersRead). A page past the end (the results shrank) lands on the last one; a
// failed fetch keeps the rows on screen and offers a retry of the page that failed.
async function loadOrders({paging=null}={}){
 const o=state.orders,read=++ordersRead,snapshot=generation,current=()=>read===ordersRead&&snapshot===generation,size=o.pageSize||ORDER_PAGE;
 // What is ticked belongs to the list on screen: another order of it, or another page, is the same list, and so is a search in it: what is ticked may be found one by one.
 const {sort:_,...asked}=serverFilters({...o.filters,search:''}),question=JSON.stringify([asked,o.filters.search]);
 const rows=askOrders(),first=!o.result,known=first&&!o.offset&&!besideOrders,beside=askBeside();
 o.loading=true;o.error='';o.paging=paging;o.pageError='';o.failed=null;
 // Rows that are here already are drawn in this same turn, with the page: there is nothing to wait for.
 if(!(known&&rows.here))paintOrders();
 try{
  let result=await rows.answer;
  // The first list has a moment for what stands beside it, so that no tick box comes under the finger after its cards.
  if(first&&!(known&&rows.here))await Promise.race([beside,new Promise(late=>setTimeout(late,BESIDE_MS))]);
  if(current()&&Array.isArray(result?.rows)&&!result.rows.length&&o.offset>0&&Number(result.total)>0){o.offset=lastOffset(result.total,size);result=await backend.orders(serverFilters(o.filters),o.offset,size);}
  if(current()){o.result=result&&Array.isArray(result.rows)?result:{total:0,amount:0,offset:0,rows:[],facets:{}};o.offset=Number(o.result.offset)||0;o.listed=JSON.stringify(asked);o.answers=question;numberLine.listed(o.result.rows);}
 }catch(e){
  // A choice kept from a newer server: dropped, and the list as it always was.
  if(current()&&sorts.refused(e,'orders')){o.filters={...o.filters,sort:sorts.of('orders')};keepOrderFilters();return loadOrders({paging});}
  // Lines that answer another question (a filter, a search) leave: the error stands in their place. Another order of the same lines keeps them.
  if(current()){const message=arabicError(e,'تعذّر تحميل الطلبات. يمكن إعادة المحاولة.');
   if(o.result&&o.answers===question){o.pageError=message;o.failed=paging;o.offset=Number(o.result.offset)||0;}else{o.error=message;o.result=null;}}}
 finally{if(current()){const moved=paging&&!o.failed;o.loading=false;o.paging=null;paintOrders({stay:true});if(moved)revealPaged($('page')?.querySelector('.orders-panel .paged'));}}
}
// A pager press: «السابق»/«التالي» step from the page still loading when she presses again, so quick presses go on.
function pageOrders(value){
 const o=state.orders,res=o.result,size=o.pageSize||ORDER_PAGE;if(!res)return;
 const from=o.loading&&o.paging?(o.paging-1)*size:Number(res.offset)||0;
 const target=pageTarget(value,from,size,res.total);
 if(target==null)return;
 clearTimeout(ordersTimer);o.offset=target;void loadOrders({paging:target/size+1});
}
async function loadOrderLeaders(){
 const snapshot=generation;
 try{
  const options=await backend.teamFilters();
  if(snapshot!==generation)return;
  if(state.orders.leaders!==options||state.teams.options!==options){
   state.orders.leaders=state.teams.options=options;
   if(state.route==='orders')ordersLater();
   if(state.route==='teams')paintTeams();
  }
  return options;
 }catch(error){
  if(snapshot===generation&&!error?.obsolete){
   state.orders.leaders=state.teams.options=null;
   if(state.route==='orders')ordersLater();
   if(state.route==='teams')paintTeams();
  }
 }
}
function setOrderFilters(next,{debounce=false}={}){
 if(leavesNumber(next)){toOwnList(next);return;}
 const o=state.orders;o.filters={...o.filters,...next};o.offset=0;keepOrderFilters();clearTimeout(ordersTimer);
 if(debounce)ordersTimer=setTimeout(()=>void loadOrders(),350);else void loadOrders();
}
// What clears a filter goes away with it: the focus moves to the chip that took its place, and after the last one to the
// button of the filters.
function clearChip(pressed,next){
 const chips=()=>[...document.querySelectorAll('#page .filter-chips [data-action=order-filter-clear]')],at=chips().indexOf(pressed);
 // The number's list has nothing left to show without its number: hers comes back as she left it.
 if(leavesNumber(next))toOwnList();else setOrderFilters(next);
 keptFilters.hold(()=>{const left=chips();(left[at]||left.at(-1)||document.querySelector('#page [data-popover=filters]>summary'))?.focus({preventScroll:true});});
}
const STATUS_ROUTES={all:[],waiting:['waiting'],pricing:['pricing'],followup:['followup']};
function findOrder(id){return state.orders.result?.rows?.find(x=>x.id===id)||state.data.orders.find(x=>x.id===id)||(state.orders.details?.id===id?state.orders.details:null);}
function download(bytes,name){const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);}
async function exportOrders(){
 if(busy)return;busy=true;notify('جارٍ تجهيز ملف الطلبات…',{kind:'info',key:'orders-export'});
 const session=generation, f=structuredClone(state.orders.filters);
 const current=()=>session===generation&&state.route==='orders'&&JSON.stringify(f)===JSON.stringify(state.orders.filters);
 try{
  const data=await backend.orderExport(serverFilters(f),(done,total)=>{if(current())notify('جارٍ تجهيز ملف الطلبات… '+done+' من '+Math.min(total,5000),{kind:'info',key:'orders-export'});});
  if(!current())return;
  const labels={};
  for(const key of ['provinces','areas','warehouses','products','captains']){
   labels[key]=(state.data[key]||[]).map(({id,name})=>({id,name}));
  }
  if(!have('excel'))await bring('excel');
  if(!current())return;
  const filtered=f.supervisor||f.manager||f.deputy;
  const leaders=filtered?await loadOrderLeaders():state.orders.leaders;
  if(!current())return;
  if(filtered&&!leaders)throw Error('تعذّر تحديث أسماء القيادات. يلزم تكرار محاولة التصدير.');
  const bytes=await excelReport('orders',data,f,labels,leaders);
  if(filtered&&leaders!==state.orders.leaders)throw Error('تغيّرت أسماء القيادات. يلزم تكرار محاولة التصدير.');
  if(!current())return;
  download(bytes,'طلبات-NatureCare-'+dayKey()+'.xlsx');
  notify(data.truncated?'صُدّر أحدث '+counted(data.orders.length,'طلب','',{after:true})+' من '+data.total+'؛ يلزم تضييق الفلاتر لتصدير الباقي.':'صُدّر '+counted(data.orders.length,'طلب')+' مع بنودها.',{kind:data.truncated?'info':'success',key:'orders-export'});
 }catch(e){if(current())notify(arabicError(e,'تعذّر التصدير. يمكن إعادة المحاولة.'),{kind:'error',key:'orders-export'});}finally{if(session===generation)busy=false;}
}
const importOpen=()=>importer&&sheet.open&&importer.modal===modalGeneration;
function paintImport(){
 if(!importOpen())return;
 const scroll=sheet.scrollTop;
 sheet.innerHTML=sheetHead('استيراد طلبات من Excel','قالب ثابت؛ كل طلب يُسعَّر ويُسند على الخادم.')+importSheet(importer);
 // Setting the position lays the new sheet out at once; at the top there is nothing to restore.
 if(scroll)sheet.scrollTop=scroll;
}
// Another page of the preview: only the table and its pager are drawn again.
function pageImport(value){
 const list=importOpen()&&sheet.querySelector('[data-import-list]');if(!list)return;
 const target=pageTarget(value,importer.offset||0,IMPORT_PAGE,importer.orders.length);if(target===null)return;
 const before=pagerSpots(list),focus=pagerFocus();
 importer.offset=target;list.innerHTML=importList(importer);
 settlePagers(before,list);restorePagerFocus(focus,list);
 // The new page starts at its first row, below the sheet's sticky title, when the pager was pressed further down.
 const top=list.getBoundingClientRect().top-sheet.getBoundingClientRect().top-(sheet.querySelector('.sheet-head')?.offsetHeight||0);
 if(top<0)sheet.scrollBy({top,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
// While importing, only the order's status cell, the progress line and the actions change.
function paintImportProgress(o){
 if(!importOpen())return;
 const cell=o&&sheet.querySelector(`[data-import-row="${importer.orders.indexOf(o)}"] [data-import-state]`);
 if(cell)cell.innerHTML=importStatusCell(importer,o);
 const progress=sheet.querySelector('[data-import-progress]'),actions=sheet.querySelector('[data-import-actions]');
 if(progress)progress.textContent=importProgress(importer);
 if(actions)actions.innerHTML=importActions(importer);
}
function openImport(){editor=null;dirty=false;openSheet(sheetHead('استيراد طلبات من Excel','قالب ثابت؛ كل طلب يُسعَّر ويُسند على الخادم.')+importSheet(null));importer={modal:modalGeneration,orders:[],stage:'choose',results:{},progress:0};}
async function readImportFile(file){
 if(!importer)return;
 try{
  if(file.size>5*1024*1024)throw Error('حجم الملف أكبر من 5 ميغابايت.');
  const bytes=await file.arrayBuffer(),signature=await importSignature(bytes);
  // The worker reads the cells off the page; the signature above was taken before the bytes moved to it.
  if(!have('excel'))await bring('excel');
  const orders=parseImportCells(await excelRead('orders-import',bytes),state.data);
  Object.assign(importer,{orders,stage:'preview',error:'',results:{},progress:0,signature,offset:0});
  // Draw in the next task, apart from checking 5,000 lines.
  await new Promise(resolve=>setTimeout(resolve,0));
 }catch(e){Object.assign(importer,{orders:[],stage:'choose',error:arabicError(e,'تعذّر قراءة الملف.'),offset:0});}
 paintImport();
}
async function runImport(){
 if(!importer||importer.stage==='running'||busy)return;
 const source=importer,session=generation,ready=source.orders.filter(o=>!o.errors.length),members=new Map();busy=true;importer.stage='running';importer.progress=0;paintImportProgress();
 try{
  const current=()=>session===generation&&source===importer;
  const phones=[...new Set(ready.map(o=>o.memberPhone).filter(Boolean))],failed=new Map();
  for(let i=0;i<phones.length;i+=500){
   if(!current())return;
   const batch=phones.slice(i,i+500);
   try{
    const found=await backend.rpc('admin_marketers_by_phone',{p_phones:batch});
    for(const phone of batch)if(found?.[phone])members.set(phone,found[phone]);
   }catch(error){
    if(error?.code!=='PGRST202'){for(const phone of batch)failed.set(phone,error);continue;}
    // Only the older server lacks this RPC. Keep the lookup unique per phone.
    for(const phone of phones.slice(i)){
     if(!current())return;
     try{
      const found=await backend.users('marketer',phone,0,5);
      const matches=(found?.rows||[]).filter(r=>r.phone===phone&&r.status==='approved');
      if(matches.length===1)members.set(phone,matches[0].id);
     }catch(e){failed.set(phone,e);}
    }
    break;
   }
  }
  for(const o of ready){
   if(!current())return;
   try{
    let member=null;
    if(o.memberPhone){
     if(failed.has(o.memberPhone))throw failed.get(o.memberPhone);
     member=members.get(o.memberPhone);if(!member)throw Error('تعذّر تحديد مسوّقة معتمدة واحدة بهذا الموبايل');
    }
    const items=o.lines.map(l=>member?{product_id:l.product_id,qty:l.qty,profit:l.profit}:{product_id:l.product_id,qty:l.qty});
    const draft={mode:member?'member':'direct',member,province:o.province,area:o.area,customer:o.customer,items};
    const quote=await backend.quoteAdminOrder(draft);
    const requestId=await importRequestId(source.signature,o.ref);
    if(!current())return;
    await backend.submitAdminOrder(requestId,quote.revision,draft);
    if(!current())return;
    source.results[o.ref]={ok:true};
   }catch(e){if(!current())return;source.results[o.ref]={error:arabicError(e,'تعذّر')};}
   importer.progress++;paintImportProgress(o);
  }
 }finally{if(session===generation){busy=false;if(source===importer){importer.stage='done';paintImportProgress();}}}
 await refreshAfterWrite('orders');
}
// ---- Audit log ----
let auditRead=0,auditTimer;
const auditServer={};
async function loadAudit(){
 const a=state.audit,read=++auditRead,snapshot=generation,current=()=>read===auditRead&&snapshot===generation;a.loading=true;a.error='';
 const draw=()=>{
  a.loading=false;if(state.route!=='activity')return;
  // The values that come after the list make its rows taller: the row at the top of the screen stays where it is.
  const active=document.activeElement,key=active?.dataset?.auditFilter,row=scrollY>0&&[...document.querySelectorAll('[data-audit-row]')].find(x=>x.getBoundingClientRect().top>=0),top=row&&row.getBoundingClientRect().top;
  render();if(key)document.querySelector('[data-audit-filter="'+key+'"]')?.focus({preventScroll:true});
  const same=row&&document.querySelector(`[data-audit-row="${CSS.escape(row.dataset.auditRow)}"]`);if(same)scrollBy({top:same.getBoundingClientRect().top-top,behavior:'instant'});
 };
 try{await bring('audit');await readAudit(backend,Object.fromEntries(Object.entries(a.filters).filter(([,v])=>v)),a.offset,result=>{if(current()){a.result=result;draw();}},{model:auditServer});}
 catch(e){if(current()){a.error=arabicError(e,'تعذّر تحميل السجل.');draw();}}
}
// ---- Catalogue centre ----
let catalogueRead=0,studioTimer,studioFiles=new Map(),studioMode='card';
// A successful probe is a navigation hint. A failed one never means the club is disabled.
let programmeRead=0;
async function checkProgramme(){
 const read=++programmeRead,snapshot=generation,c=state.catalogue;
 let available=null,failed=false;
 try{available=await backend.programmeAvailable();}
 catch(error){if(error?.obsolete)return;failed=true;}
 if(snapshot!==generation)return;
 if(read!==programmeRead)return available;
 if(c.programme!==available||c.programmeError!==failed){
  c.programme=available;c.programmeError=failed;
  if(state.route==='catalogue')catalogueLater();
  else if(['goals','points'].includes(state.route))render();
 }
 return available;
}
async function loadCatalogue(inquiries){
 const c=state.catalogue,read=++catalogueRead,snapshot=generation,ask=askCatalogue();c.loading=true;c.error='';if(c.data||!ask.here)paintCatalogue();
 void checkProgramme();void loadOffers();void loadAvailability();if(c.tab==='inquiries')void inquiriesWork.load(inquiries);
 // The cost report on screen is read again with the catalogue (a refresh, an offer saved or changed).
 if(c.tab==='offers'&&c.offerView==='report')void loadOfferReport();
 try{const data=await ask.answer;if(read===catalogueRead&&snapshot===generation){c.data=data&&Array.isArray(data.products)?data:{products:[],collections:[],tags:[]};if(c.availability)c.data.availability=c.availability;if(state.scoped&&state.route==='catalogue')state.data.products=c.data.products;}}
 catch(e){if(read===catalogueRead&&snapshot===generation)c.error=arabicError(e,'تعذّر تحميل المنتجات والأصناف.');}
 finally{if(read===catalogueRead&&snapshot===generation){c.loading=false;c.selected=c.selected.filter(id=>c.data?.products.some(p=>p.id===id));if(state.route==='catalogue')paintCatalogue({stay:true});c.rankPulse=false;}
  if(read===catalogueRead||snapshot!==generation)for(const done of catalogueWaiters.splice(0))done();}
}
function paintCatalogue(how){
 if(state.route!=='catalogue')return;
 const active=document.activeElement,key=active?.dataset?.catFilter,start=active?.type==='search'?active.selectionStart:null,group=active?.type==='radio'?active.name:'';
 // Any other control of the page keeps the focus across the repaint (a tab, an offer's title after its action).
 const control=!key&&active?.closest?.('#page [data-action]'),held=control?focusKey(control):null;
 // A ticked row (a product, or a family's options) keeps the focus on its box.
 // The report's controls (the view switch, the period, the delivered switch, the days) keep the focus by their name.
 const ofr=!key&&active?.dataset?.ofr&&active.name&&active.closest('#page')?`#page [name="${CSS.escape(active.name)}"]${active.type==='radio'?`[value="${CSS.escape(active.value)}"]`:''}`:'';
 const box=!key&&active?.matches?.('#page [data-select-product],#page [data-select-family]')?(active.dataset.selectFamily?'[data-select-family="'+active.dataset.selectFamily+'"]':'[data-select-product="'+active.dataset.selectProduct+'"]'):'';
 // On phones the tabs slide sideways. Their offset is read before the page is drawn again (the layout is still clean),
 // so the redraw never forces a layout on a desktop, where the tabs never scroll.
 const tabs=drawnHere()&&document.querySelector('#page .compact-tabs'),scrolled=tabs?.scrollLeft||0,tabChanged=paintedTab!==state.catalogue.tab;
 clearTimeout(catalogueSearchTimer);catalogueSearchTimer=0;
 render(how);cardsArrived();
 paintedTab=state.catalogue.tab;
 if(held)findByKey(held)?.focus({preventScroll:true});
 if(box)document.querySelector('#page '+box)?.focus({preventScroll:true});
 if(ofr)document.querySelector(ofr)?.focus({preventScroll:true});
 // The offers list arrives with a short movement once (the tab opened, or its first answer), never on later repaints.
 state.catalogue.offers.enter=false;
 // A newly chosen tab is brought into view (without moving the page); the same tab keeps the row where it was.
 const tab=document.querySelector('#page .compact-tabs [aria-selected="true"]'),row=tab?.parentElement;
 if(row&&tabChanged){if(row.scrollWidth>row.clientWidth){const r=tab.getBoundingClientRect(),b=row.getBoundingClientRect();if(r.left<b.left)row.scrollLeft-=b.left-r.left+12;else if(r.right>b.right)row.scrollLeft+=r.right-b.right+12;}}
 else if(row&&scrolled)row.scrollLeft=scrolled;
 // Where its button stands: whether the server has the table of prices, asked after the products came.
 if(!state.catalogue.loading)void priceWork.learn();
 // A ranking option keeps the focus on the chosen option of its own group (the bar or the filters sheet).
 if(key){const next=document.querySelector(group?`[data-cat-filter="${key}"][name="${group}"]:checked`:'[data-cat-filter="'+key+'"]');next?.focus({preventScroll:true});if(start!=null)try{next.setSelectionRange(start,start);}catch{}}
}
// The products list alone (catalogueResults draws it): a keystroke in the search, a filter, a page or a ticked box redraws
// the list slot and the few counts outside it, never the bar, the tabs, the search field or the rest of the console.
let paintedTab=null,catalogueSearchTimer=0;
const cardsArrived=()=>{const c=state.catalogue;if(!c.cardsAt&&document.querySelector('#page [data-cat-results] .product-card'))c.cardsAt=performance.now();};
function paintCatalogueResults(){
 clearTimeout(catalogueSearchTimer);catalogueSearchTimer=0;
 const c=state.catalogue,page=$('page'),slot=page?.querySelector('[data-cat-results]');
 if(state.route!=='catalogue'||c.tab!=='products'||!c.data||!slot)return paintCatalogue();
 const active=document.activeElement,inside=slot.contains(active);
 const held=inside&&active.closest('[data-action]')?focusKey(active.closest('[data-action]')):null;
 const box=inside&&active.matches('[data-select-all],[data-select-product],[data-select-family]')?(active.matches('[data-select-all]')?'[data-select-all]':active.dataset.selectFamily?'[data-select-family="'+CSS.escape(active.dataset.selectFamily)+'"]':'[data-select-product="'+CSS.escape(active.dataset.selectProduct)+'"]'):'';
 let res;
 try{res=catalogueResults(state);}catch(e){console.error(e);return paintCatalogue();}
 slot.innerHTML=res.html;redrawn();cardsArrived();
 for(const partial of slot.querySelectorAll('[data-select-family][data-partial]'))partial.indeterminate=true;
 for(const shown of page.querySelectorAll('[data-cat-shown]'))shown.textContent=showResults(res.shown);
 const counts=filterCounts(c.filters,c.data.rankings);
 for(const label of page.querySelectorAll('[data-cat-count]'))label.textContent=counts[label.dataset.catCount];
 for(const clear of page.querySelectorAll('[data-cat-clear]'))clear.hidden=!(onPhone()?counts.narrow:counts.wide);
 // The ranking choice is drawn twice (the bar and the filters sheet): both groups show the chosen one.
 for(const radio of page.querySelectorAll('input[type=radio][data-cat-filter="rank"]'))radio.checked=radio.value===(c.filters.rank||'');
 syncViews(page);
 if(held)findByKey(held)?.focus({preventScroll:true});
 else if(box)slot.querySelector(box)?.focus({preventScroll:true});
}
// The bulk bar rises from the edge with the first tick and sinks behind it with the last one, for a finger or the pointer; the
// keyboard is not kept waiting. While it leaves the page keeps the height it stands on, so the list does not jump.
const BULK_LEAVE=200;let bulkLeaving=0;
function moveBulk(bulk,html){
 const shown=bulk.childElementCount>0&&!bulk.hasAttribute('data-out'),still=!byHand()||calm();
 bulk.toggleAttribute('data-still',still);
 if(html){
  clearTimeout(bulkLeaving);bulk.style.minHeight='';bulk.removeAttribute('inert');
  if(!bulk.childElementCount){bulk.setAttribute('data-still','');bulk.setAttribute('data-out','');void bulk.offsetHeight;bulk.innerHTML=html;void bulk.offsetHeight;bulk.toggleAttribute('data-still',still);}else bulk.innerHTML=html;
  bulk.removeAttribute('data-out');return;
 }
 if(!shown)return;
 const doc=document.documentElement,spare=Math.max(0,Math.ceil(bulk.offsetHeight-(doc.scrollHeight-innerHeight-scrollY)));
 const end=()=>{bulk.innerHTML='';bulk.style.minHeight=phone()?'':spare+'px';bulk.removeAttribute('data-out');};
 if(still)return end();
 bulk.setAttribute('inert','');bulk.setAttribute('data-out','');bulkLeaving=setTimeout(end,BULK_LEAVE);
}
// A ticked box: the boxes on screen, the bulk bar and the header box follow the selection; nothing else is drawn.
function paintCatalogueSelection(){
 const c=state.catalogue,page=$('page'),slot=page?.querySelector('[data-cat-results]'),bulk=slot?.querySelector('[data-cat-bulk-slot]');
 if(state.route!=='catalogue'||c.tab!=='products'||!c.data||!bulk)return paintCatalogueResults();
 redrawn();
 const selected=new Set(c.selected),products=c.data.products;
 for(const box of slot.querySelectorAll('[data-select-product]'))box.checked=selected.has(box.dataset.selectProduct);
 for(const box of slot.querySelectorAll('[data-select-family]')){
  const marks=familyMarks(products,box.dataset.selectFamily,selected);
  box.checked=marks.checked;box.indeterminate=marks.partial;box.toggleAttribute('data-partial',marks.partial);
 }
 const all=slot.querySelector('[data-select-all]');
 if(all)all.checked=allSelected(catalogueRows(c.data,c.filters),selected);
 const focused=bulk.contains(document.activeElement)?document.activeElement.closest('[data-action],[data-cat-bulk]'):null;
 const key=focused?.matches('[data-action]')?focusKey(focused):null,select=focused?.dataset.catBulk;
 // The bar that was cleared from the keyboard goes: the keyboard is back at the boxes.
 const html=catalogueBulk(state,selected);moveBulk(bulk,html);
 if(focused&&!html)(slot.querySelector('[data-select-all]')||slot.querySelector('[data-select-product],[data-select-family]'))?.focus({preventScroll:true});
 else if(key)findByKey(key)?.focus({preventScroll:true});
 else if(select)bulk.querySelector('[data-cat-bulk="'+CSS.escape(select)+'"]')?.focus({preventScroll:true});
}
// The search follows the keys after a short pause: the filter keeps every key at once (a redraw meanwhile keeps the
// typed text), and only the list is drawn once the typing stops.
function queueCatalogueSearch(input){
 state.catalogue.filters[input.dataset.catFilter]=input.value;
 clearTimeout(catalogueSearchTimer);
 catalogueSearchTimer=setTimeout(()=>{
  catalogueSearchTimer=0;
  if(state.route!=='catalogue')return;
  if(input.dataset.catFilter==='search')paintCatalogueResults();else paintCatalogue();
 },150);
}
// A search still waiting for its pause is drawn first (a ticked box, the header box, a family box, a page or a filter
// choice), so what it acts on is the list on screen. The box's own state is read before, as the drawing replaces it.
function settleCatalogueSearch(){if(catalogueSearchTimer)paintCatalogueResults();}
// ---- Automatic rankings: the settings sheet (console-catalogue.js draws it; the server checks and saves) ----
const rankingValues=form=>Object.fromEntries(['new_days','new_count','popular_days','popular_count'].map(n=>{const v=form.elements[n].value.trim();return [n,/^\d+$/.test(v)?Number(v):NaN];}));
function paintRankingsPreview(form,tick){
 const out=rankingsPreview(state.catalogue.data,rankingValues(form));
 for(const box of form.querySelectorAll('[data-rank-preview]')){
  const html=out[box.dataset.rankPreview];if(box.innerHTML===html)continue;
  box.innerHTML=html;
  if(tick&&!calm()){box.classList.remove('tick');void box.offsetWidth;box.classList.add('tick');}
 }
}
// One message per field (under it, announced, tied to it by aria-describedby), or one for the whole form.
function showRankingsProblem(form,field,message){
 for(const input of form.querySelectorAll('input'))input.removeAttribute('aria-invalid');
 for(const box of form.querySelectorAll('.field-error,[data-rankings-error]'))box.textContent='';
 if(!message)return;
 const input=field&&form.elements[field];
 if(input){input.setAttribute('aria-invalid','true');$('rk-'+field+'-error').textContent=message;input.focus({preventScroll:true});input.scrollIntoView({block:'nearest'});}
 else form.querySelector('[data-rankings-error]').textContent=message;
}
async function openGalleryPlans(trigger){
 if(!have('gallery-plans'))return need('gallery-plans',()=>openGalleryPlans(trigger));
 if(state.route!=='catalogue'||!canRead('catalogue')||busy)return;
 if(trigger?.closest('details.popover'))closePopovers();
 const session=generation,modal=modalGeneration;
 busy=true;
 try{
  const doc=await backend.directoryRead('plans');
  if(session!==generation||modal!==modalGeneration||state.route!=='catalogue')return;
  if(!doc?.revision||doc.percent?.length!==3||doc.amount?.length!==3)throw Error('missing plans');
  editor=null;dirty=false;
  openSheet(pricingSheet());
  const form=$('gallery-plans');
  bindPlans(form,doc,canEdit('catalogue'),value=>{dirty=value;},async p=>{
   if(busy||!canEdit('catalogue')||session!==generation||state.route!=='catalogue'||!form.isConnected)throw Error('تغيّرت الجلسة');
   busy=true;
   try{
    const saved=await backend.rpc('admin_save_pricing_plan',{p});
    if(session!==generation||!form.isConnected)return;
    if(saved?.revision!==p.revision+1)throw Error('التحقق من نسخة الخطط');
    dirty=false;sheet.close();notify('حُفظت الخطة. تظهر عند فتح التسعير مجددًا.');
   }finally{if(session===generation)busy=false;}
  });
 }catch{if(session===generation&&state.route==='catalogue')notify('تعذّر تحميل خطط التسعير. يمكن إعادة المحاولة.',{kind:'error'});}
 finally{if(session===generation)busy=false;}
}
function openPriceGuidance(trigger){
 const data=state.catalogue.data,rule=data?.price_guidance;
 if(!rule||state.route!=='catalogue')return;
 if(trigger?.closest('details.popover'))closePopovers();
 const snapshot=generation,write=canEdit('catalogue');
 editor=null;dirty=false;
 openSheet(guidanceSheet(rule,write));
 const form=$('guidance-form');
 bindGuidance(form,rule,write,data.products,state.data.categories,()=>{dirty=true;},async payload=>{
  if(busy||!canEdit('catalogue')||snapshot!==generation||state.route!=='catalogue')throw Error('يلزم التحقق من صلاحية تعديل المنتجات والأصناف.');
  busy=true;
  try{
   const saved=await backend.rpc('admin_save_price_guidance',{p:payload});
   if(snapshot!==generation)return;
   if(saved?.revision!==payload.revision+1)throw Error('يلزم تحديث القسم للتحقق من النسخة المحفوظة.');
   if(state.catalogue.data)state.catalogue.data.price_guidance=saved;
   if(form.isConnected&&sheet.open){dirty=false;sheet.close();}
   notify('حُفظت قواعد التسعير. تظهر للبائعة مع تحديث المنتجات في تطبيقها.');
   if(state.route==='catalogue')void loadCatalogue();
  }finally{if(snapshot===generation)busy=false;}
 });
}
function openMarketerTiers(trigger){
 const rule=state.catalogue.data?.marketer_tiers;
 if(!rule||state.route!=='catalogue')return;
 const popover=trigger?.closest('details.popover');
 if(popover){closePopovers();popover.querySelector('summary')?.focus({preventScroll:true});}
 const snapshot=generation,write=canEdit('catalogue');
 editor=null;dirty=false;
 openSheet(tiersSheet(rule,write));
 const form=$('tiers-form');
 bindTiers(form,rule,write,()=>{dirty=true;},async payload=>{
  if(busy||!canEdit('catalogue')||snapshot!==generation||state.route!=='catalogue')throw Error('يلزم التحقق من صلاحية تعديل المنتجات والأصناف.');
  busy=true;
  try{
   const saved=await backend.rpc('admin_save_marketer_tiers',{p:payload});
   if(snapshot!==generation)return;
   if(saved?.revision!==payload.revision+1)throw Error('يلزم تحديث القسم للتحقق من النسخة المحفوظة.');
   if(state.catalogue.data)state.catalogue.data.marketer_tiers=saved;
   if(form.isConnected&&sheet.open){dirty=false;sheet.close();}
   notify('حُفظت الشرائح لجميع المنتجات الحالية والجديدة.');
   if(state.route==='catalogue')void loadCatalogue();
  }finally{if(snapshot===generation)busy=false;}
 });
}
function openRankings(trigger){
 const c=state.catalogue;if(!c.data?.rankings)return;
 // From the phone's filters sheet: that sheet steps aside, and closing the settings returns to its button.
 const from=trigger?.closest('details.popover');
 if(from){closePopovers();from.querySelector('summary')?.focus({preventScroll:true});}
 editor=null;dirty=false;
 openSheet(rankingsSheet(c.data,canEdit()));
 const form=$('rankings-form');if(form)paintRankingsPreview(form,false);
}
async function saveRankings(form){
 if(busy||!canEdit()||!state.catalogue.data)return;
 const values=rankingValues(form),problem=rankingsProblem(values);
 showRankingsProblem(form,problem?.field,problem?.message);
 if(problem)return;
 const snapshot=generation,c=state.catalogue,submit=form.querySelector('[type=submit]'),original=submit.innerHTML,inputs=[...form.querySelectorAll('input')];
 busy=true;form.setAttribute('aria-busy','true');submit.disabled=true;submit.innerHTML=icon('arrows-clockwise')+'<span>جارٍ الحفظ…</span>';inputs.forEach(i=>i.readOnly=true);
 let saved=false;
 try{
  const result=await backend.saveRankings(values);
  if(snapshot!==generation)return;
  if(c.data)c.data.rankings={...result};
  saved=true;dirty=false;busy=false;sheet.close();
  notify('حُفظ إعداد التصنيفات. تتبعه شارات المنتجات الآن، وتطبيق المسوّقة عند تحديث كتالوجه.');
  c.rankPulse=true;paintCatalogue();void loadCatalogue();
 }catch(e){
  if(snapshot===generation&&form.isConnected){const message=arabicError(e,'تعذّر الحفظ. بقيت قيمك كما هي؛ يمكن إعادة المحاولة.');showRankingsProblem(form,rankingsField(message),message);}
 }finally{
  if(snapshot===generation&&!saved){busy=false;if(form.isConnected){form.setAttribute('aria-busy','false');submit.disabled=false;submit.innerHTML=original;inputs.forEach(i=>i.readOnly=false);}}
 }
}
// ---- Offers: time-limited discounts (console-catalogue.js draws them; the server checks, saves and prices them) ----
let offersRead=0,offerTimer,offerPreviewRead=0,offerTick=0,offerLast=null,catalogueWaiters=[];
async function loadOffers(){
 const o=state.catalogue.offers,read=++offersRead,snapshot=generation;o.loading=true;
 if(!o.list&&o.error){o.error='';catalogueLater();}
 try{
  const [list]=await Promise.all([backend.offers(),bring('catalogue')]);
  if(read!==offersRead||snapshot!==generation)return;
  // The list arrives with a short movement the first time it is seen on its tab, never on later refreshes.
  if(!o.list&&state.catalogue.tab==='offers')o.enter=true;
  o.list=sortOffers(list);o.provinces=list.provinces||o.provinces||[];o.error='';
 }catch(e){
  if(read!==offersRead||snapshot!==generation)return;
  o.error=arabicError(e,'تعذّر تحميل العروض. يمكن إعادة المحاولة.');
  // A refresh that fails keeps the list on screen and says so once.
  if(o.list&&state.route==='catalogue'&&state.catalogue.tab==='offers')notify('تعذّر تحديث العروض؛ المعروض آخر ما وصل. '+o.error,{kind:'error'});
 }finally{
  if(read===offersRead&&snapshot===generation){o.loading=false;
   // On their own tab they are drawn before whoever waits for them (an offer that was pressed) opens its window over the list.
   if(state.route==='catalogue'&&state.catalogue.tab==='offers')paintCatalogue({stay:true});else catalogueLater();}
 }
}
// ---- «تكلفة العروض»: the offers cost report (console-catalogue.js draws it; admin_offer_report counts) ----
// Each read has its number, so an answer for a period left behind never replaces a newer one; the last answer stays on
// screen (dimmed, aria-busy) while the next period is read.
let reportRead=0,reportTimer;
// Redraws the report's own area when it is on screen, so the period controls keep the focus and the day being typed;
// otherwise (or when `full`) the whole catalogue.
function paintReport(full=false){
 const c=state.catalogue,slot=!full&&state.route==='catalogue'&&c.tab==='offers'&&c.offerView==='report'&&document.querySelector('#page [data-ofr-slot]');
 if(!slot)return paintCatalogue();
 const held=slot.contains(document.activeElement)?focusKey(document.activeElement.closest('[data-action]')):null;
 slot.innerHTML=reportBody(c);redrawn();
 if(held)findByKey(held)?.focus({preventScroll:true});
 // The period's name on the phones' button and the custom days' message follow without redrawing the controls.
 const r=c.report,label=reportRange(r).label;
 for(const el of document.querySelectorAll('#page [data-ofr-label]'))el.textContent=label;
 for(const el of document.querySelectorAll('#page [data-ofr-problem]'))el.textContent=r.problem;
 for(const el of document.querySelectorAll('#page [data-ofr="from"],#page [data-ofr="to"]'))r.problem?el.setAttribute('aria-invalid','true'):el.removeAttribute('aria-invalid');
}
async function loadOfferReport({full=false}={}){
 const r=state.catalogue.report,range=reportRange(r),read=++reportRead,snapshot=generation;
 clearTimeout(reportTimer);
 r.problem=range.problem;r.error='';
 // A custom period without a usable day asks for one (beside the days) and reads nothing.
 if(!range.params){r.loading=false;paintReport(full);return;}
 const key=JSON.stringify(range.params);
 r.loading=true;paintReport(full);
 try{
  const data=await backend.offerReport(range.params);
  if(read!==reportRead||snapshot!==generation)return;
  // The numbers enter with a short movement the first time and for a new period, never when the same period is read again.
  if(r.shown?.key!==key)r.enterAt=performance.now();
  r.data=data;r.shown={key,label:range.label,range:range.range,delivered:!!range.params.delivered_only};
 }catch(e){
  if(read!==reportRead||snapshot!==generation)return;
  r.error=reportMessage(e?.message);
 }finally{
  if(read===reportRead&&snapshot===generation){r.loading=false;if(state.route==='catalogue')paintReport();}
 }
}
// The list or the report: the switch crossfades between them (console.css), and the report is read the first time it
// is opened.
function setOfferView(view){
 const c=state.catalogue;if(c.offerView===view)return;
 c.offerView=view;c.offerSwap={dir:view==='list'?'back':'fwd',at:performance.now()};
 closePopovers();
 if(view==='report'&&!c.report.data&&!c.report.loading)void loadOfferReport({full:true});
 else{paintCatalogue();if(view==='list'&&!c.offers.list&&!c.offers.loading)void loadOffers();if(view==='customer'&&!c.thresholds.list&&!c.thresholds.loading)void loadThresholds();}
}
// «عتبات الزبون» (20261217130000): the list, the editor in the sheet, and pause, resume and delete.
async function loadThresholds(){
 const t=state.catalogue.thresholds,snapshot=generation;
 t.loading=true;t.error='';
 try{const list=await backend.customerThresholds();if(snapshot!==generation)return;t.list=list;}
 catch(e){if(snapshot===generation)t.error=arabicError(e,'تعذّر قراءة العتبات. يمكن إعادة المحاولة.');}
 finally{if(snapshot===generation){t.loading=false;if(state.route==='catalogue')paintCatalogue();}}
}
function openThreshold(id){
 if(busy)return;
 const t=state.catalogue.thresholds,item=id?t.list?.find(x=>x.id===id):null;
 if(id&&!item){notify('هذه العتبة لم تعد في القائمة. يلزم تحديث القائمة.',{kind:'info'});return;}
 closePopovers();editor=null;dirty=false;
 openSheet(thresholdForm(item,canEdit()),{record:{kind:'threshold',id:id||'new'}});
}
async function saveThreshold(form){
 if(busy||!canEdit())return;
 const values=thresholdValues(form),problem=thresholdProblem(values);
 showThresholdProblem(form,problem?.field,problem?.message);
 if(problem)return;
 const id=form.dataset.id||null,snapshot=generation,submit=form.querySelector('[type=submit]'),original=submit.innerHTML,fields=form.querySelector('.cth-fields');
 busy=true;form.setAttribute('aria-busy','true');submit.disabled=true;submit.classList.add('is-busy');submit.innerHTML=icon('arrows-clockwise')+'<span>جارٍ الحفظ…</span>';fields.disabled=true;
 const restore=()=>{busy=false;if(!form.isConnected)return;form.setAttribute('aria-busy','false');submit.disabled=false;submit.classList.remove('is-busy');submit.innerHTML=original;fields.disabled=false;};
 try{
  const saved=await backend.saveCustomerThreshold(id,values);
  if(snapshot!==generation)return;
  const t=state.catalogue.thresholds;t.saved={id:saved.id,at:performance.now()};
  t.list=[...(t.list||[]).filter(x=>x.id!==saved.id),saved].sort((a,b)=>(b.active-a.active)||(a.min_total-b.min_total));
  dirty=false;busy=false;sheet.close();paintCatalogue();
  notify(`حُفظت العتبة «${saved.title}».`);
 }catch(e){if(snapshot===generation){restore();showThresholdProblem(form,'',arabicError(e,'تعذّر حفظ العتبة. بقيت قيمك كما هي؛ يمكن إعادة المحاولة.'));}}
}
async function thresholdAction(id,action,control){
 if(busy||!canEdit())return;
 const t=state.catalogue.thresholds,snapshot=generation,gone=action==='delete',x=gone&&t.list?.find(x=>x.id===id);
 let r;
 // A refused delete stays in its question.
 if(gone&&!(r=await ask({title:`حذف عتبة «${x?.title||'بلا اسم'}»؟`,description:`لا تُطبَّق على الطلبات الجديدة${x?` من ${money(x.min_total)} فما فوق`:''}. الطلبات التي أخذتها تبقى كما هي.`,label:'حذف العتبة',tone:'danger',busy:'جارٍ الحذف…',
  failure:'تعذّر حذف العتبة. يمكن إعادة المحاولة.',run:holding(()=>backend.customerThresholdAction(id,action))})))return;
 busy=true;
 try{
  r=gone?r.result:await withBusy(control,()=>backend.customerThresholdAction(id,action),action==='pause'?'جارٍ الإيقاف…':'جارٍ الاستئناف…');
  if(snapshot!==generation)return;
  t.list=action==='delete'?(t.list||[]).filter(x=>x.id!==id):(t.list||[]).map(x=>x.id===id?r:x);t.saved=action==='delete'?null:{id,at:performance.now()};
  paintCatalogue();
  notify(action==='delete'?'حُذفت العتبة.':action==='pause'?'أُوقفت العتبة: لا تُطبَّق على الطلبات الجديدة.':'استُؤنفت العتبة.');
 }catch(e){if(snapshot===generation)failed(e.message?.replace(/^THRESHOLD:\s*/,''),'تعذّرت العملية على العتبة. يمكن إعادة المحاولة.');}
 finally{busy=false;}
}
// A period, the delivered switch or a custom day changed (data-ofr inputs, drawn in the bar and in the phones' sheet).
function reportControl(el){
 const r=state.catalogue.report,kind=el.dataset.ofr;
 if(kind==='view')return setOfferView(el.value);
 if(kind==='from'||kind==='to'){
  // A day reads a moment after the last change (typing a date changes it digit by digit); the other copy follows.
  r[kind]=el.value;for(const other of document.querySelectorAll(`#page [data-ofr="${kind}"]`))if(other!==el)other.value=el.value;
  clearTimeout(reportTimer);reportTimer=setTimeout(()=>void loadOfferReport(),350);return;
 }
 if(kind==='period'){
  r.period=el.value;
  // A custom period starts as this month so far; the days are then the owner's.
  if(r.period==='custom'&&!r.from&&!r.to){const today=damascusToday();r.from=dateKey({...today,d:1});r.to=dateKey(today);}
 }
 if(kind==='delivered')r.delivered=el.checked;
 void loadOfferReport({full:true});
}
// The editor's product picker needs the catalogue: an offer opened while it is still loading waits for it.
const catalogueReady=()=>state.catalogue.data||!state.catalogue.loading?Promise.resolve():new Promise(r=>catalogueWaiters.push(r));
async function openOffer(id){
 if(busy)return;
 const snapshot=generation;
 await catalogueReady();
 // An offer opened from the cost report may not be in the list yet (still loading, or its read failed): read it first.
 if(id&&snapshot===generation&&!state.catalogue.offers.list?.some(x=>x.id===id))await loadOffers();
 const c=state.catalogue,offer=id?c.offers.list?.find(x=>x.id===id):null;
 if(snapshot!==generation||state.route!=='catalogue')return;
 // The report also lists offers deleted after use (the order lines keep their stamp): those cannot open.
 if(id&&!offer){notify(c.offers.error?'تعذّر فتح العرض: لم تصل قائمة العروض. يمكن إعادة المحاولة.':'هذا العرض لم يعد في قائمة العروض: حُذف بعد استخدامه، وتبقى أرقامه في التقرير.',{kind:c.offers.error?'error':'info'});return;}
 // Closing returns to the row it came from: a menu's button, or the offer's title when the row itself was clicked.
 const menu=document.activeElement?.closest?.('details.popover')?.querySelector('summary');
 closePopovers();
 editor=null;dirty=false;offerLast=null;
 openSheet(offerForm(offer,{...c.data,provinces:c.offers.provinces||[]},state.data,canEdit()),{record:{kind:'offer',id:id||'new'}});
 if(menu)returnFocus=menu;
 else if(!returnFocus?.closest?.('#page'))returnFocus=null;
 if(id&&!menu&&!returnKey)returnKey={action:'offer-open',value:id};
 const form=$('offer-form');if(!form)return;
 // The preview stays in view under the sheet's own header while the fields scroll (desktop).
 sheet.style.setProperty('--sheet-head',(sheet.querySelector('.sheet-head')?.offsetHeight||140)+'px');
 offerSync(form);offerPreview(form,true);
 if(!id&&!phone()&&canEdit())form.elements.title.focus({preventScroll:true});
}
// The server's preview, asked a moment after the last change; while it computes, the last answer stays (dimmed).
function offerPreview(form,now=false){
 clearTimeout(offerTimer);
 const v=offerValues(form),hint=form.dataset.foreign?'معاينة هذا النوع من العروض غير متاحة هنا بعد.':offerPending(v),problem=!hint&&offerProblem(v,{preview:true});
 const paint=p=>{
  const view=offerPreviewView(p,v),box=form.querySelector('[data-offer-preview]'),out=form.querySelector('[data-offer-impact]');
  if(box&&box.innerHTML!==view.html){
   // The rows and their struck prices arrive with a movement only when the list first appears (the editor opened, or the
   // list back after a hint, an error or the wait); a later answer replaces them in place and the list fades back from
   // its dim, so typing never makes forty rows jump.
   const before=box.querySelector('.offer-preview-list'),dimmed=before?.classList.contains('is-loading');
   box.innerHTML=view.html;
   const list=box.querySelector('.offer-preview-list');
   if(list&&!before)list.classList.add('entering');
   else if(list&&dimmed&&!list.classList.contains('is-loading')){list.classList.add('is-loading');void list.offsetWidth;list.classList.remove('is-loading');}
  }
  if(out){out.classList.remove('is-loading');if(out.innerHTML!==view.impact)out.innerHTML=view.impact;}
 };
 if(hint||problem){++offerPreviewRead;offerLast=null;paint(hint?{kind:'idle',hint}:{kind:'error',message:problem.message});return;}
 const list=form.querySelector('.offer-preview-list');
 if(offerLast&&list){list.classList.add('is-loading');list.setAttribute('aria-busy','true');form.querySelector('[data-offer-impact]')?.classList.add('is-loading');}
 else paint({kind:'loaded',result:null});
 const read=++offerPreviewRead,snapshot=modalGeneration;
 offerTimer=setTimeout(async()=>{
  try{
   const result=await backend.offerPreview({...v,id:form.dataset.id||null,title:v.title||'معاينة'});
   if(read!==offerPreviewRead||snapshot!==modalGeneration||!form.isConnected)return;
   offerLast=result;paint({kind:'loaded',result,tick:++offerTick});
  }catch(e){
   if(read===offerPreviewRead&&snapshot===modalGeneration&&form.isConnected){offerLast=null;paint({kind:'error',message:arabicError(e,'تعذّرت معاينة العرض.')});}
  }
 },now?0:350);
}
// After a change: the list keeps the server's order, a filter that would hide the changed offer steps aside, and the
// row is marked for a moment so the eye finds it.
function offerChanged(offer,{remove=false}={}){
 const o=state.catalogue.offers,f=state.catalogue.filters,rest=(o.list||[]).filter(x=>x.id!==offer.id);
 o.list=sortOffers(remove?rest:[offer,...rest]);
 if(remove){o.saved=null;return;}
 o.saved={id:offer.id,at:performance.now()};
 if(!offerMatches(offer,f)){f.offerStatus='';f.offerSearch='';}
}
function revealOffer(id){
 setTimeout(()=>{const row=[...document.querySelectorAll(`#page [data-offer-row="${CSS.escape(id)}"]`)].find(el=>el.getClientRects().length);row?.scrollIntoView({block:'nearest',behavior:calm()?'instant':'smooth'});},60);
}
// What a live offer now does, by kind and channel (offerEffect, offerWhere: a tier proposes its gift or applies its benefits).
const OFFER_SAVED={active:(t,o)=>`حُفظ العرض «${t}» وهو فعّال الآن؛ ${offerEffect(o)} ${offerWhere(o)}.`,scheduled:t=>`حُفظ العرض «${t}» مجدولًا؛ يبدأ في موعده.`,
 draft:t=>`حُفظ العرض «${t}» مسودة؛ لا يراه أحد حتى تفعّله.`,ended:t=>`حُفظ العرض «${t}»؛ موعده مضى فلن يظهر لأحد.`};
async function saveOffer(form){
 if(busy||!canEdit())return;
 const values=offerValues(form),problem=offerProblem(values);
 showOfferProblem(form,problem?.field,problem?.message);
 if(problem)return;
 const id=form.dataset.id||null,snapshot=generation,submit=form.querySelector('[type=submit]'),original=submit.innerHTML,fields=form.querySelector('.offer-fields');
 busy=true;form.setAttribute('aria-busy','true');submit.disabled=true;submit.classList.add('is-busy');submit.innerHTML=icon('arrows-clockwise')+'<span>جارٍ الحفظ…</span>';fields.inert=true;
 // The form comes back to life before a refusal is shown, so its field can take the focus.
 const restore=()=>{busy=false;if(!form.isConnected)return;form.setAttribute('aria-busy','false');submit.disabled=false;submit.classList.remove('is-busy');submit.innerHTML=original;fields.inert=false;};
 let saved=false;
 try{
  const result=await backend.saveOffer(id,values);
  if(snapshot!==generation)return;
  offerChanged(result);
  saved=true;dirty=false;busy=false;returnFocus=null;returnKey={action:'offer-open',value:result.id};
  paintCatalogue();
  shutSheet();
  notify((OFFER_SAVED[result.status]||OFFER_SAVED.draft)(result.title,result));
  revealOffer(result.id);
  void loadCatalogue();
 }catch(e){
  if(snapshot===generation){restore();if(form.isConnected){const message=arabicError(e,'تعذّر حفظ العرض. بقيت قيمك كما هي؛ يمكن إعادة المحاولة.');showOfferProblem(form,offerField(message),message);}}
 }finally{
  if(snapshot===generation&&!saved&&busy)restore();
 }
}
// Activate, pause, end, duplicate and delete, from a row's quick button or its menu.
// Moves a 24-hour offer one place in its queue; the server dates the queue again and answers with the whole list.
async function offerQueue(id,dir){
 const o=state.catalogue.offers;if(busy||!canEdit()||!o.list)return;
 const queue=offerQueueOf(o.list),at=queue.findIndex(x=>x.id===id),to=at+(dir==='up'?-1:1);
 closePopovers();
 if(at<0||to<0||to>=queue.length)return;
 [queue[at],queue[to]]=[queue[to],queue[at]];
 const snapshot=generation,title=queue[to].title;busy=true;
 for(const row of document.querySelectorAll(`#page [data-offer-row="${CSS.escape(id)}"]`))row.setAttribute('aria-busy','true');
 try{
  const list=await backend.dailyQueue(queue.map(x=>x.id));
  if(snapshot!==generation)return;
  o.list=sortOffers(list);o.provinces=list.provinces||o.provinces;busy=false;paintCatalogue();
  findByKey({action:'offer-open',value:id})?.focus({preventScroll:true});revealOffer(id);
  const now=o.list.find(x=>x.id===id);
  notify(`«${title}» صار ${to?`في المكان ${to+1}`:'الأول'} في طابور عرض اليوم${now?.status==='scheduled'?'؛ يبدأ في يومه الجديد تلقائيًا':''}.`);
 }catch(e){
  if(snapshot!==generation)return;
  busy=false;paintCatalogue();failed(e,'تعذّر ترتيب طابور عرض اليوم. يلزم تحديث القائمة وإعادة المحاولة.');
 }
}
async function offerAct(action,id,control){
 const o=state.catalogue.offers,offer=o.list?.find(x=>x.id===id);if(!offer||busy||!canEdit())return;
 const menu=document.querySelector(`#page details.popover[open][data-popover$="-${CSS.escape(id)}"] summary`);
 closePopovers();
 const freeOffer=offer.kind==='bundle'||offer.kind==='gift'||offer.kind==='basket',gifts=offerGiven(offer),where=offerWhere(offer);
 const failure='تعذّرت العملية على العرض. يلزم تحديث القائمة وإعادة المحاولة.',send=()=>backend.offerAction(id,action),snapshot=generation;
 const question=action==='end'?{title:`إنهاء العرض «${offer.title}» الآن؟`,description:`${freeOffer?`تتوقف ${gifts}`:'تعود الأسعار العادية'} فورًا ${where}. يبقى أثره في الطلبات والتقارير، ويمكن نسخه لاحقًا.`,label:'إنهاء العرض',busy:'جارٍ الإنهاء…'}
  :action==='delete'?{title:`حذف العرض «${offer.title}»؟`,description:'لم يُستخدم في أي طلب، فيُحذف نهائيًا ولا يمكن استرجاعه.',label:'حذف العرض',busy:'جارٍ الحذف…'}:null;
 const said=question&&await ask({...question,tone:'danger',failure,run:holding(send)});
 if(question&&!said)return menu?.focus({preventScroll:true});
 if(snapshot!==generation)return;
 busy=true;
 for(const row of document.querySelectorAll(`#page [data-offer-row="${CSS.escape(id)}"]`))row.setAttribute('aria-busy','true');
 try{
  const r=said?said.result:await withBusy(control,send,{activate:'جارٍ التفعيل…',pause:'جارٍ الإيقاف…',duplicate:'جارٍ النسخ…'}[action]);
  if(snapshot!==generation)return;
  const t=offer.title;
  if(action==='delete')offerChanged(offer,{remove:true});else offerChanged(r);
  busy=false;paintCatalogue();
  const focusId=action==='delete'?null:r.id,target=focusId&&findByKey({action:'offer-open',value:focusId});
  (target||document.querySelector('#page [data-cat-filter="offerSearch"]'))?.focus({preventScroll:true});
  if(focusId)revealOffer(focusId);
  notify(action==='activate'?(r.status==='scheduled'?`فُعّل العرض «${t}»؛ يبدأ في موعده.`:`فُعّل العرض «${t}»؛ ${freeOffer?`${offer.kind==='basket'&&gifts==='مزايا الدرجة'?'تسري':'تُضاف'} ${gifts} الآن`:'السعر المشطوب ظاهر الآن'} ${where}.`)
   :action==='pause'?`أُوقف العرض «${t}» وعاد مسودة؛ ${freeOffer?`توقفت ${gifts}`:'عادت الأسعار العادية'}.`
   :action==='end'?`انتهى العرض «${t}»؛ ${freeOffer?`توقفت ${gifts}`:'عادت الأسعار العادية'}.`
   :action==='duplicate'?`نُسخ العرض مسودةً باسم «${r.title}». يلزم تعديلها ثم تفعيلها.`:`حُذف العرض «${t}».`);
  void loadCatalogue();
 }catch(e){
  if(snapshot!==generation)return;
  busy=false;failed(e,failure);
  for(const row of document.querySelectorAll(`#page [data-offer-row="${CSS.escape(id)}"]`))row.removeAttribute('aria-busy');
 }finally{if(snapshot===generation)busy=false;}
}
const studioForm=()=>sheet.querySelector('form.product-studio');
const pendingUrl=row=>studioFiles.get(row)?.url||'';
const mediaInspections=new WeakMap(),batchInspections=new WeakMap();
function inspectStudioRow(row,picker,file){
 const task=inspectMedia(file).then(info=>{
  if(!row.isConnected||mediaInspections.get(row)!==task)return;
  attachPending(row,file,info);studioRefresh();
 });
 mediaInspections.set(row,task);
 task.catch(err=>{
  if(!row.isConnected||mediaInspections.get(row)!==task)return;
  picker.value='';if($('media-progress'))$('media-progress').textContent=arabicError(err);
 }).finally(()=>{if(mediaInspections.get(row)===task)mediaInspections.delete(row);});
}
function studioRefresh(){
 const form=studioForm();if(!form)return;
 refreshGallery(form,pendingUrl,studioRefresh,studioRefresh,args=>backend.rpc('admin_catalogue_cutout',args));
 const issues=studioIssues(form,state.data),count=$('readiness-count');
 $('readiness')&&($('readiness').innerHTML=readinessView(issues));
 if(count){count.hidden=!issues.length;count.textContent=issues.length;}
 const box=$('phone-preview');if(box){box.dataset.mode=studioMode;box.innerHTML=phonePreview(form,state.data,studioMode,pendingUrl,state.catalogue.data?.marketer_tiers);}
}
function studioTab(name,focus){
 const form=studioForm();if(!form)return;
 for(const t of form.querySelectorAll('.studio-tab')){const on=t.dataset.value===name;t.classList.toggle('active',on);t.setAttribute('aria-selected',String(on));}
 for(const panel of form.querySelectorAll('.studio-panel'))panel.hidden=panel.dataset.panel!==name;
 // On phones the tabs scroll sideways in one line: the chosen one comes into view.
 if(phone())form.querySelector('.studio-tab.active')?.scrollIntoView({inline:'nearest',block:'nearest',behavior:calm()?'auto':'smooth'});
 if(focus)form.elements[focus]?.focus();
 if(name==='invest')void investWork.terms.open(form,editor?.createId);
 if(name==='options')void studioSide.open(form);
 if(name==='history'&&form.dataset.id&&!form.dataset.historyLoaded){form.dataset.historyLoaded='1';const box=$('product-history');box.innerHTML='<p class="muted" role="status">جارٍ تحميل السجل…</p>';
  bring('audit').then(()=>productHistory(backend,form.dataset.id,form.elements.name?.defaultValue||'',{log:canRead('activity')})).then(rows=>{if(box.isConnected)box.innerHTML=historyView(rows);}).catch(e=>{if(box.isConnected)box.innerHTML=`<p class="form-error">${E(arabicError(e))}</p>`;});}
}
// A wrong field of the product's file behind another tab (showFieldErrors).
sheet.addEventListener('field-hidden',e=>{const panel=e.target.closest('.studio-panel[hidden]');if(panel)studioTab(panel.dataset.panel);});
function attachPending(row,file,info){
 const old=studioFiles.get(row);if(old?.url)URL.revokeObjectURL(old.url);
 const url=info?.kind==='image'?URL.createObjectURL(file):'';studioFiles.set(row,{file,info,url});row.dataset.pending='1';
 const box=row.querySelector('.media-preview');if(box)box.innerHTML=(url?`<img loading="lazy" decoding="async" width="88" height="88" class="media-thumb" src="${url}" alt="">`:`<span class="media-thumb">${icon(info?.kind==='video'?'video':'image')}</span>`)+`<small>${E([info?.width&&info?.height?info.width+'×'+info.height:'',info?Math.round(info.bytes/1024)+' ك.ب':'',info?.mime||'',info?.warning||''].filter(Boolean).join(' · '))} · بانتظار الحفظ</small>`;
}
async function addMediaFiles(files){
 const form=studioForm();if(!form)return;const progress=$('media-progress');const problems=[];
 for(const file of files){
  try{
   const info=await inspectMedia(file);
   if(!form.isConnected||form!==studioForm())return;
   $('media-rows').insertAdjacentHTML('beforeend',studioMediaRow({kind:info.kind}));
   const row=$('media-rows').lastElementChild;
   const hasCard=[...form.querySelectorAll('[name=media_role]')].some(s=>s.value==='card');
   if(info.kind==='image'&&!hasCard)row.querySelector('[name=media_role]').value='card';
   attachPending(row,file,info);dirty=true;
  }catch(e){problems.push(arabicError(e,'تعذّرت قراءة أحد الملفات.'));}
 }
 if(progress)progress.textContent=problems.join(' ');
 studioRefresh();
}
// Publishing, hiding and the category are the family's terms (docs/product-options.ar.md): an option chosen for them
// sends its family's first product, so the change reaches every option instead of being undone on the option.
const FAMILY_BULK=new Set(['publish','unpublish','set_category']);
async function bulkProducts(action,value){
 const c=state.catalogue,picked=[...c.selected];if(!picked.length||busy)return;
 const ids=FAMILY_BULK.has(action)?[...new Set(picked.map(id=>c.data.products.find(p=>p.id===id)?.family_id||id))]:picked;
 const lifted=ids.length!==picked.length||ids.some(id=>!picked.includes(id));
 const labels={publish:'نشر',unpublish:'إخفاء من التطبيق',stop:'إيقاف البيع',resume:'استئناف البيع',archive:'أرشفة',unarchive:'إلغاء الأرشفة',set_category:'نقل إلى صنف',add_collection:'إضافة إلى مجموعة',remove_collection:'إزالة من مجموعة'};
 const chosen=c.data.products.filter(p=>ids.includes(p.id)),blocked=action==='publish'?chosen.filter(p=>p.issues.length):[];
 const target=action==='set_category'?lookup(state.data.categories,value,''):['add_collection','remove_collection'].includes(action)?(c.data.collections.find(x=>x.id===value)?.name||''):'';
 // With nothing ready the press still leads somewhere: the server answers with what each product lacks.
 const none=blocked.length>0&&blocked.length===ids.length;
 const said=await ask({title:labels[action]+' '+counted(ids.length,'منتج','',{after:true})+(target?' · '+target:'')+'؟',description:(blocked.length?'سيُنشر '+(ids.length-blocked.length)+' ويُتخطى '+blocked.length+' لنواقص: '+blocked.slice(0,5).map(p=>p.name).join('، ')+'. ':'')+(lifted?'الخيارات تتبع منتجها الرئيسي في النشر والصنف، فيُطبَّق على عائلتها كلها. ':'')+'يُسجَّل كل تغيير في سجل المنتج.',label:none?'عرض النواقص':labels[action],
  failure:'تعذّر تعديل المنتجات المحددة. يلزم تحديث القائمة والتحقق منها.',run:holding(()=>backend.productsBulk(ids,action,value||null))});
 if(!said)return;busy=true;
 try{
  const r=said.result;
  notify(labels[action]+': '+counted(r.done?.length||0,'منتج')+(r.skipped?.length?' · تُخطي '+r.skipped.length+' لنواقص':''),{kind:r.skipped?.length?'info':'success'});
  if(r.skipped?.length){editor=null;dirty=false;openSheet(sheetHead('منتجات لم تُنشر')+`<div class="sheet-body"><ul class="issue-list">${r.skipped.map(x=>`<li><span><b>${E(x.name)}</b> — ${E(x.issues.map(i=>(ISSUES[i]||[i])[0]).join('، '))}</span>${button('فتح','edit','product:'+x.id,'text')}</li>`).join('')}</ul></div>`);}
  c.selected=[];await refreshAfterWrite('catalogue');
 }catch(e){failed(e,'تعذّر تعديل المنتجات المحددة. يلزم تحديث القائمة والتحقق منها.');}finally{busy=false;}
}
// One product's sale, stopped or resumed by one press. The server changes «active» and nothing else, so the opposite press
// gives the exact former state back; the message offers it while this press is still the last change of the sale. The
// product's history tells: a press that changed nothing leaves no line with «active», and a newer one is never undone.
const saleHistory=async id=>{const rows=(await backend.productHistory(id)).filter(h=>h.kind==='products');return {last:rows[0],change:rows.find(h=>h.fields?.includes('active'))};};
async function switchSale(action,id,control){
 if(busy)return;
 const stop=action==='stop',snapshot=generation,key='sale:'+id,name=state.catalogue.data?.products.find(x=>x.id===id)?.name||'المنتج';
 await withBusy(control,async()=>{
  let mine='',same=false;busy=true;
  try{
   await backend.productsBulk([id],action,null);
   // Without its history there is no safe way back from the message; the button of the editor still is one.
   const h=await saleHistory(id).catch(()=>null);if(h){same=h.last!==h.change;mine=same?'':h.change?.at||'';}
  }catch(e){if(snapshot===generation)failed(e,'تعذّر تعديل المنتج. يمكن إعادة المحاولة.');return;}
  finally{busy=false;}
  if(snapshot!==generation)return;
  if(same)notify(`بيع «${name}» ${stop?'موقوف':'مستأنف'} من قبل.`,{kind:'info',key});
  else notify((stop?'أُوقف':'استؤنف')+` بيع «${name}».`,{key,action:mine?{label:'تراجع',keys:'Z',run:()=>undoSale(action,id,name,mine)}:null});
  await refreshAfterWrite('catalogue');
 },stop?'جارٍ الإيقاف…':'جارٍ الاستئناف…');
 paintSale(id);
}
async function undoSale(action,id,name,mine){
 const back=action==='stop'?'resume':'stop',snapshot=generation,key='sale:'+id;
 notify('جارٍ التراجع…',{kind:'info',key,stay:Infinity});
 try{
  if((await saleHistory(id)).change?.at!==mine)throw Error(`تغيّرت حالة بيع «${name}» بعد ذلك، فبقيت كما هي الآن.`);
  await backend.productsBulk([id],back,null);
  if(snapshot===generation)notify(back==='resume'?`عاد بيع «${name}» كما كان.`:`عاد بيع «${name}» موقوفًا كما كان.`,{key});
 }catch(e){if(snapshot===generation)notify(arabicError(e,'تعذّر التراجع. يمكن تغيير حالة البيع من ملف المنتج.',{write:true}),{kind:'error',key});}
 if(snapshot!==generation)return;
 await refreshAfterWrite('catalogue');paintSale(id);
}
// The open editor of that product says the new state; everything typed in it stays.
function paintSale(id){
 const p=state.catalogue.data?.products.find(x=>x.id===id),form=studioForm(),box=$('product-sale');
 if(!p||!box||form?.dataset.id!==id)return;
 const focused=box.contains(document.activeElement);
 box.innerHTML=saleState(p);
 const pill=sheet.querySelector('.sheet-head .status-pill');if(pill)pill.outerHTML=box.querySelector('.status-pill').outerHTML;
 if(form.dataset.saleStopped)form.dataset.saleStopped=String(p.active===false);
 if(p.active!==false)clearFieldErrors(form.elements.published.closest('label'));
 delete form.dataset.historyLoaded;studioRefresh();
 if(focused)box.querySelector('button')?.focus({preventScroll:true});
}
// ---- Teams: one page at a time, searched and filtered on the server ----
let teamsRead=0,teamsTimer,pageSearchTimer;
function paintTeams(){
 if(state.route!=='teams')return;
 const active=document.activeElement,focused=active?.matches?.('[data-teams-search]'),start=focused?active.selectionStart:0;
 render();
 if(focused){const next=document.querySelector('[data-teams-search]');next?.focus({preventScroll:true});try{next?.setSelectionRange(start,start);}catch{}}
}
// stay: the same teams in another order, or after a step on them, so the rows on screen stay until the answer is here.
async function loadTeams({stay=false}={}){
 const t=state.teams,read=++teamsRead,snapshot=generation;void sorts.learn();
 t.loading=true;t.stay=stay;t.error='';paintTeams();
 try{if(!have('teams'))await bring('teams');const result=await readTeamDirectory(backend,t,()=>read===teamsRead&&snapshot===generation,sorts.param('teams'));if(read===teamsRead&&snapshot===generation){t.result=result;t.listed=JSON.stringify({...t.filters,search:''});}}
 catch(e){if(read===teamsRead&&snapshot===generation){if(sorts.refused(e,'teams'))return loadTeams({stay});t.error=arabicError(e,'تعذّر تحميل الفرق. يمكن إعادة المحاولة.');}}
 finally{if(read===teamsRead&&snapshot===generation){t.loading=t.stay=false;paintTeams();}}
}
async function loadTeamOptions(){return loadOrderLeaders();}
// The marketer invitation: the web app for iPhone, the Android APK and the ready WhatsApp message (marketer-app-links.js).
let shownTeam=null;
// Opened from a sheet (the team, an account, the temporary password) the invitation is one level deeper: back returns
// to that sheet as it was, the temporary password still shown (it lives only in this page's memory, never stored).
// After creating an account it replaces the finished form instead.
function inviteHead(back){
 return `<header class="sheet-head mk-invite-head">${back?`<button type="button" class="record-back icon-button" data-action="record-back" aria-label="رجوع">${icon('arrow-right')}</button>`:''}<div><span class="eyebrow">NATURECARE</span><h2 id="sheet-title">دعوة إلى تطبيق المسوّقات</h2><p>رابط للآيفون وأي متصفح، وتطبيق أندرويد، ورسالة جاهزة.</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
}
function showInvite(options,{deeper=false}={}){
 const nested=deeper&&sheet.open,content=inviteHead(nested)+inviteSheet(icon,{...options,share:phone()&&typeof navigator.share==='function'});
 editor=null;dirty=false;
 if(!nested){openSheet(content);return;}
 ++modalGeneration;
 sheetStack.push({html:sheetHTML(),top:sheet.scrollTop,record:currentRecord,linked,stepHash});linked=null;
 sheet.innerHTML=content;sheet.scrollTop=0;stepIn(++sheetDepth);settle('forward');
 sheet.querySelector('.mk-invite-head .record-back')?.focus({preventScroll:true});
}
function inviteToTeam(id){
 const t=shownTeam?.id===id?shownTeam:state.teams.result?.rows.find(r=>r.id===id);
 if(!t)return notify('يلزم فتح تفاصيل الفريق أولًا.',{kind:'info'});
 showInvite({kind:'team',team:t.name,code:t.code},{deeper:true});
}
// An existing sales account: the sign-in message (her own password, the way to recover it), with her approval state.
function inviteUser(userId){
 const p=findPerson(userId),d=state.users.details;
 if(p)showInvite({kind:'signin',name:p.name,phone:p.phone||'',status:d?.user_id===userId?d.status||'':''},{deeper:true});
}
async function inviteAction(a,target){
 const box=sheet.querySelector('[data-mk-invite]'),text=box?.querySelector('[data-mk-message]')?.value||'',live=box?.querySelector('[data-mk-live]');
 if(!box)return;
 const say=m=>{if(!live)return;live.textContent='';requestAnimationFrame(()=>{live.textContent=m;});};
 if(a==='mk-share'){try{await navigator.share({text});say('فُتحت المشاركة.');}catch(e){if(e?.name!=='AbortError')say('تعذّرت المشاركة. يلزم نسخ الرسالة بدلًا منها.');}return;}
 const label=target.querySelector('span');
 try{await navigator.clipboard.writeText(text);}
 catch{const area=box.querySelector('[data-mk-message]');area.focus();area.select();if(!document.execCommand?.('copy')){say('حدّدنا الرسالة؛ يلزم نسخها يدويًا.');return;}}
 target.classList.add('is-done');if(label)label.textContent='نُسخت الرسالة';say('نُسخت الرسالة. ألصقها في المحادثة.');
 clearTimeout(inviteAction.timer);inviteAction.timer=setTimeout(()=>{if(target.isConnected){target.classList.remove('is-done');if(label)label.textContent='نسخ الرسالة';}},2400);
}
function attachSequence(route,id){
 if(sheetDepth>1||!canRead(route))return;
 showSequence(sheet,state,route,id,{
  sizes:{orders:state.orders.pageSize||ORDER_PAGE,staff:PAGE_SIZE,teams:TEAM_PAGE},
  blocked:()=>busy||dirty||!state.user||!canRead(route)||editor!==null,
  // What was typed in the record (the note of a call) goes with it, by its buttons and by the letters alike.
  leave:()=>leaveGuard.dirty('sheet')?leaveGuard.ask('sheet'):true,
  notify,load:{orders:loadOrders,staff:loadUsers,teams:loadTeams},
  open:(target,next,action,delta)=>{
   const session=generation,held=sheet.querySelector('.nc-sequence button:focus');
   const place=()=>{
    if(session!==generation||!sheet.open||state.route!==target||!sheet.querySelector('.nc-sequence'))return;
    returnKey={action,value:next};returnFocus=findByKey(returnKey);
    markWorkRecord(returnFocus);
    returnFocus?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    listScroll=window.scrollY;scrolledList=listPlace();
    // The pressed button keeps the focus; the keyboard's steps (below) leave it on the record's title.
    if(!held||(held.isConnected&&!held.disabled))return;
    const control=sheet.querySelector(delta===1?'.nc-sequence button:last-child':'.nc-sequence button:first-child');
    (control?.disabled?sheet.querySelector('.nc-sequence button:enabled'):control)?.focus({preventScroll:true});
   };
   clickInSheet=false;
   // An order takes the place of the last one at once and its details follow; a person or a team is drawn once read.
   if(target==='orders'){const at=sheet.scrollTop;void showOrder(next);sheet.scrollTop=at;return place();}
   return ({staff:showUser,teams:showTeam})[target](next).then(()=>{place();if(session===generation&&sheet.open){settle('swap');sheet.scrollTop=0;}});
  }
 });
}
const productAfter=id=>{const item=cursor(state,'catalogue',id);return item?.result.rows[item.index+1]?.id||'';};
/** Another product takes the place of the open file, in the same tab. controls() → [back, on]: the pressed one takes the focus again. */
async function stepProduct(next,controls,delta=1){
 const session=generation;
 await openFamilyProduct(next+':'+(sheet.querySelector('.studio-tab.active')?.dataset.value||''));
 if(session!==generation||!sheet.open||state.route!=='catalogue'||linked?.id!==next)return;
 // The list goes on behind it: closing the file returns to the row of this product.
 const c=state.catalogue,{query,offset,size}=catalogueSlice(c,catalogueRows(c.data,c.filters,state.sorts),state.sorts?.of('products'));
 const here=Math.floor(catalogueLines(state).indexOf(next)/size)*size;
 if(here>=0&&here!==offset){c.page={query,offset:here};paintCatalogue();}
 returnKey={action:'edit',value:'product:'+next};returnFocus=findByKey(returnKey);
 returnFocus?.scrollIntoView({block:'nearest',behavior:'instant'});listScroll=window.scrollY;
 const [back,on]=controls(),control=delta>0?on:back,at=control?.disabled?(delta>0?back:on):control;
 // The file is drawn anew, so the button is another one: it says whose file this is now.
 at?.setAttribute('aria-describedby','sheet-title');at?.focus({preventScroll:true});
}
/** «حفظ والتالي»: what is typed is saved, then the next product of the list opens in the same tab. Nothing typed, nothing sent. */
async function saveProductNext(pressed){
 const form=studioForm(),next=form&&productAfter(form.dataset.id);if(!form||busy)return;
 if(next&&!dirty&&!investWork.terms.dirty()&&!studioSide.dirty())return stepProduct(next,savesOf);
 await saveEditor(form,pressed,next);
}
const savesOf=()=>{const save=sheet.querySelector('.product-studio .sheet-footer [type=submit]');return [save,sheet.querySelector('[data-action="product-save-next"]')||save];};
// «السابق» and «التالي» of a product walk through the products as they are listed, and keep the open tab. What is typed is asked
// about first (openFamilyProduct). On a desk they stand in the foot of the file, which is always seen.
function attachProductSequence(id){
 if(sheetDepth>1||!canRead('catalogue'))return;
 showSequence(sheet,state,'catalogue',id,{host:studioForm()?.querySelector(phone()?'.studio-main':'.sheet-footer'),
  // openFamilyProduct asks about what is typed, in the words of a product.
  sizes:{},blocked:()=>busy||!state.user||!canRead('catalogue'),leave:()=>true,notify,
  open:(route,next,action,delta)=>stepProduct(next,()=>sheet.querySelectorAll('.nc-sequence button'),delta)});
 const footer=studioForm()?.querySelector('.sheet-footer');
 if(footer&&canEdit('catalogue')&&productAfter(id)&&!footer.querySelector('[data-save-next]')){
  const save=document.createElement('template');save.innerHTML=button('حفظ والتالي','product-save-next','','secondary','arrow-left');
  save.content.firstElementChild.dataset.saveNext='';footer.append(save.content);
 }
}
// The way from an order to its people. The live view keeps it (console-live-view.js), so it is drawn again only for others.
function linkOrderProfiles(o,{passing=false}={}){
 // The result of a call stands on the page of a postponed order: its files come when there is one.
 if(have('captains'))captainWork.orderResult(o);
 else if(o?.postponed&&canEdit('followups')){const modal=modalGeneration;bring('captains').then(()=>{if(modal===modalGeneration&&sheet.open&&currentRecord?.id===o.id)captainWork.orderResult(o);},()=>{});}
 numberLine.sync({passing});
 passWork?.hooks.order(o);
 const people=canRead('staff')?[['marketer',o.member_id||o.membership_id,o.marketer_phone,'ملف المسوّقة'],['captain',o.captain_id,o.captain_phone,'ملف الكابتن']].filter(([,id])=>id):[];
 const next=document.createElement('div');next.className='nc-profile-shortcuts';
 next.innerHTML=people.map(([role,id,phone,label])=>button(label,'directory-profile',[role,id,phone||''].join('~'))).join('');
 const drawn=sheet.querySelector('.nc-profile-shortcuts');
 if(drawn?.isEqualNode(next))return;
 drawn?.remove();if(people.length)(sheet.querySelector('.order-sheet>[data-call-result]')||sheet.querySelector('.order-sheet>.order-first'))?.after(next);
}
async function showTeam(id,{read=null}={}){
 if(!have('teams'))return need('teams',()=>showTeam(id,{read}));
 const row=state.teams.result?.rows.find(r=>r.id===id);
 editor=null;dirty=false;openSheet(sheetHead(row?.name||'تفاصيل الفريق')+teamSheet(null,{loading:true}),{at:{kind:'team',id}});
 const modal=modalGeneration,snapshot=generation;
 try{const d=read||await backend.teamDetails(id);shownTeam=d;if(modal===modalGeneration&&snapshot===generation&&sheet.open){sheet.innerHTML=sheetHead(d.name)+teamSheet(d,{capacity:row?.capacity,staff:canRead('staff')});attachSequence('teams',id);}}
 catch(e){if(modal===modalGeneration&&sheet.open)sheet.innerHTML=sheetHead('تفاصيل الفريق')+teamSheet(null,{error:arabicError(e,'تعذّر تحميل تفاصيل الفريق.')});}
}
function showMarketers(search){if(!canRead('staff'))return;state.users.withoutTeam=false;state.users.result=null;const u=state.users;u.role='marketer';u.query=search||'';u.offset=0;u.details=null;if(sheet.open)sheet.close();navigate('staff');}
// ---- Users: one page of one kind at a time, searched on the server ----
let usersRead=0,usersTimer;
function paintUsers(){
 if(state.route!=='staff')return;
 const selector=state.users.role==='admin'?'[data-admin-users-search]':'[data-users-search]';
 const active=document.activeElement,focused=active?.matches?.(selector),start=focused?active.selectionStart:0;
 render();
 if(focused){const next=document.querySelector(selector);next?.focus({preventScroll:true});try{next?.setSelectionRange(start,start);}catch{}}
}
async function loadUsers(){
 const u=state.users,read=++usersRead,snapshot=generation,role=u.role;
 if(u.role==='training')return loadTraining();
 if(role==='admin'&&!state.isOwner)return;
 u.loading=true;u.error='';if(role!=='admin')void sorts.learn();paintUsers();
 try{
  const result=await (role==='admin'?backend.adminInvites():askPeople(u.query,text=>role==='marketer'&&u.withoutTeam
   ?backend.rpc('admin_marketers_without_team',{p_search:text.trim()||null,p_limit:PAGE_SIZE,p_offset:u.offset})
   :backend.users(role,text,u.offset,PAGE_SIZE,sorts.param('users:'+role))));
  if(read===usersRead&&snapshot===generation){if(role==='admin')u.admins=result;else u.result=result;}
 }
 catch(e){if(read===usersRead&&snapshot===generation){if(role!=='admin'&&sorts.refused(e,'users:'+role))return loadUsers();u.error=arabicError(e,'تعذّر تحميل المستخدمين. يمكن إعادة المحاولة.');}}
 finally{if(read===usersRead&&snapshot===generation){u.loading=false;paintUsers();}}
}
let accessAccount=null;
// The account whose access is changed, and what it has now. The choice and what it means are drawn by console-access-sets.js.
function openAdminInvite(email=''){
 if(!state.isOwner||state.route!=='staff'||state.users.role!=='admin'||busy)return;
 editor=null;dirty=false;
 accessAccount=email?state.users.admins?.find(account=>account.email===email&&account.status!=='deleting'):null;
 if(email&&!accessAccount)return;
 openSheet((accessAccount?sheetHead(accessAccount.name?'صلاحيات '+accessAccount.name:'صلاحيات الحساب'):sheetHead('دعوة مستخدم للوحة','يستلم المستخدم رابطًا لتأكيد بريده وتعيين كلمة مروره.'))+adminInviteForm(accessAccount));
 const form=$('admin-invite-form');paintAccess(form);
 (form.elements.email||form.querySelector('[name="access_set"]:checked')).focus({preventScroll:true});
 syncInviteViewport();
}
function paintAccess(form){
 paintPermissions(form,accessAccount);
 const levels=chosenLevels(form),full=readPermissions(form).mode==='full',before=accessAccount&&accountLevels(accessAccount),beforeFull=accessAccount?.role==='full';
 const open=(sections,all)=>openRoutes(all?fullRoutes:grantedRoutes(sections));
 const choice={levels,full,routes:open(levels,full),before,beforeFull,beforeRoutes:before&&open(before,beforeFull),
  scopes:ADMIN_SCOPES.filter(([id])=>accessAccount?.permissions?.includes(id)).map(([,label])=>label),
  name:accessAccount?accessAccount.name:form.elements.name.value.trim()};
 form.querySelector('[data-access-preview]').innerHTML=accessPreview(choice);
 // Beside the choice on a computer nothing moves the focus to the preview, so what it means is said.
 const said=form.querySelector('[data-access-said]'),text=accessSaid(choice);if(said.textContent!==text)said.textContent=text;
}
// On a phone and a small tablet the preview is a step of its own: Back returns to the choice, where it was left.
const previewIsStep=form=>form.dataset.kind==='admin'&&matchMedia('(max-width:899px)').matches;
function accessStep(form,step,still){
 // On a very low screen the whole form scrolls (console-access-sets.css).
 const body=getComputedStyle(form).overflowY==='auto'?form:form.querySelector('.sheet-body');
 if(step==='preview')form.dataset.at=body.scrollTop;
 form.dataset.step=step;delete form.dataset.move;
 body.scrollTop=step==='preview'?0:Number(form.dataset.at||0);
 if(!still&&!calm())form.dataset.move=step==='preview'?'in':'out';
 (step==='preview'?$('access-side-title'):form.querySelector('.access-next')).focus({preventScroll:true});
}
function showAccess(form,still){
 // What is missing is asked for here, beside its field, and not after the preview was read.
 if(!form.reportValidity())return;
 const back=()=>{if(busy)sheetLevel.push(back);else if(form.isConnected){showInviteError(form,'');accessStep(form,'choose');}};
 accessStep(form,'preview',still);sheetLevel.push(back);
}
// Above the buttons, in both steps. `again`: nothing was refused, so the same choice may be sent once more. `other`:
// someone changed the account first, and its access now is one press away.
function showInviteError(form,message,{again=false,other=false}={}){
 const error=form?.querySelector('.admin-invite-error'),submit=form?.querySelector('button[type="submit"]');
 if(!error||!submit)return;
 error.innerHTML=message?`<span>${E(message)}</span>${other?'<button class="button secondary" type="button" data-access-now>عرض صلاحياته الآن</button>':''}`:'';
 if(submit.dataset.again!==String(again)){
  submit.dataset.again=again;
  submit.innerHTML=icon(again?'arrows-clockwise':accessAccount?'check':'plus')+`<span>${inviteLabel(form)}</span>`;
 }
 if(message)error.focus();
}
const inviteLabel=form=>form.dataset.kind==='partner'?'إنشاء رابط الدعوة':form.querySelector('button[type="submit"]').dataset.again==='true'?'إعادة المحاولة':accessAccount?'حفظ الصلاحيات':'إرسال الدعوة';
// The access someone else gave the account meanwhile takes the place of the one this sheet opened on. The choice is kept.
async function readAccessNow(form){
 if(busy)return;
 const snapshot=generation,modal=modalGeneration,current=()=>snapshot===generation&&modal===modalGeneration&&form.isConnected;
 const now=form.querySelector('[data-access-now]');busy=true;now.disabled=true;now.textContent='جارٍ القراءة…';
 try{
  const admins=await backend.adminInvites();if(!current())return;
  const account=admins.find(row=>row.email===accessAccount.email&&row.status!=='deleting');
  state.users.admins=admins;paintUsers();
  if(!account){showInviteError(form,'لم يعد لهذا الحساب وصول إلى اللوحة، فلا صلاحيات تُحفظ له.');return;}
  accessAccount=account;showInviteError(form,'');paintAccess(form);$('access-side-title').focus({preventScroll:true});
 }catch(error){if(current())showInviteError(form,arabicError(error,'تعذّر تحميل الصلاحيات. يمكن إعادة المحاولة.'),{other:true});}
 finally{if(snapshot===generation)busy=false;}
}
// Choosing «وسيط تمويل إعلاني» swaps the fields in place; the agencies are read once, only by the owner.
async function chooseInviteKind(form,kind){
 const partner=kind==='partner',box=form.querySelector('[data-invite-partner]'),admin=form.querySelector('[data-invite-admin]');
 box.hidden=!partner;box.disabled=!partner;admin.hidden=partner;admin.disabled=partner;form.dataset.kind=kind;
 showInviteError(form,'');form.querySelector('button[type="submit"] span').textContent=inviteLabel(form);
 if(!partner||box.dataset.loaded)return;
 const slot=box.querySelector('[data-invite-partner-fields]');
 try{
  const doc=await backend.rpc('ads_partner_owner_workspace');
  if(!form.isConnected)return;
  slot.innerHTML=inviteFields(doc?.partners);box.dataset.loaded='1';
 }catch(error){
  if(!form.isConnected)return;
  slot.innerHTML=inviteFields([]);box.dataset.loaded='1';
  showInviteError(form,'تعذّر تحميل الجهات الحالية؛ يمكنك دعوة جهة جديدة. '+arabicError(error,''));
 }
 if(form.querySelector('[data-invite-partner] input[name="partner_name"]')&&!box.hidden)form.querySelector('[data-invite-partner] [name="partner_name"]').focus({preventScroll:true});
}
async function submitPartnerInvite(form){
 let payload;
 try{payload=invitePayload(form);}catch(error){showInviteError(form,arabicError(error));return;}
 const snapshot=generation,modal=modalGeneration;
 const current=()=>snapshot===generation&&modal===modalGeneration&&sheet.open&&state.isOwner;
 const submit=form.querySelector('button[type="submit"]'),label=submit.querySelector('span');
 const controls=[...form.querySelectorAll('input,select,button')];
 busy=true;showInviteError(form,'');form.setAttribute('aria-busy','true');
 controls.forEach(control=>{control.disabled=true;});label.textContent='جارٍ التحقق…';
 try{
  if(!await verifyAccess()||!current()||!await OwnerMfa.ensure()||!current())return;
  label.textContent='جارٍ إنشاء الرابط…';
  const result=await backend.rpc('ads_partner_owner',{p_action:'invite',p_payload:payload,p_request_id:partnerRequest()});
  if(!current())return;
  dirty=false;
  form.querySelector('.sheet-body').innerHTML=inviteResult(result.invite);
  form.querySelector('.sheet-footer')?.remove();
  form.querySelector('[data-ap-focus]')?.focus({preventScroll:true});
  notify('جُهّز رابط دعوة '+result.invite.partner_name+'. يلزم نسخه وإرساله بنفسك.');
 }catch(error){if(current())showInviteError(form,arabicError(error,'تعذّر إنشاء الدعوة.'));}
 finally{
  if(snapshot===generation)busy=false;
  if(current()&&submit.isConnected){
   form.removeAttribute('aria-busy');label.textContent=inviteLabel(form);
   controls.forEach(control=>{control.disabled=false;});
   form.querySelector('[data-invite-admin]').disabled=true;
   if(!form.contains(document.activeElement))submit.focus();
  }
 }
}
async function submitAdminInvite(form){
 if(!state.isOwner||busy)return;
 const fields=new FormData(form);
 if(fields.get('invite_kind')==='partner'){await submitPartnerInvite(form);return;}
 // «Go» on the keyboard leads to the preview: nothing is sent before it was seen.
 if(previewIsStep(form)&&form.dataset.step!=='preview'){showAccess(form,true);return;}
 const grants=readPermissions(form),account=accessAccount;
 if(grants.mode==='custom'&&!grants.permissions.length){showInviteError(form,'يلزم اختيار قسم واحد على الأقل.');return;}
 const email=account?.email||String(fields.get('email')).trim().toLowerCase(),name=String(fields.get('name')||'').trim();
 const snapshot=generation,modal=modalGeneration;
 const current=()=>snapshot===generation&&modal===modalGeneration&&sheet.open&&state.isOwner;
 const submit=form.querySelector('button[type="submit"]'),label=submit.querySelector('span');
 const controls=[...form.querySelectorAll('input,button,select')];
 busy=true;showInviteError(form,'');form.setAttribute('aria-busy','true');
 controls.forEach(control=>{control.disabled=true;});label.textContent='جارٍ التحقق…';
 try{
  if(!await verifyAccess()||!current()||!await OwnerMfa.ensure()||!current())return;
  label.textContent=account?'جارٍ حفظ الصلاحيات…':'جارٍ إرسال الدعوة…';
  if(account)await backend.saveAdminPermissions(account,grants);
  else await backend.inviteAdmin(email,name,grants);
  if(!current())return;
  dirty=false;sheet.close();
  notify(account?'حُفظت صلاحيات '+email+'.':'أُرسلت الدعوة إلى '+email+'.');
  if(state.route==='staff'&&state.users.role==='admin'){
   await loadUsers();
   if(snapshot===generation&&state.route==='staff')document.querySelector('[data-action="users-invite-admin"]')?.focus();
  }
 }catch(error){
  if(current()){
   // A refusal is the server's own sentence, and the same choice would be refused again; anything else may be sent again.
   const refused=/^PT4/.test(error?.code||'')||error?.refused===true;
   showInviteError(form,arabicError(error,account?'تعذّر حفظ الصلاحيات. يمكن إعادة المحاولة.':'تعذّر إرسال الدعوة. يمكن إعادة المحاولة.'),{again:!refused,other:Boolean(account)&&error?.code==='PT409'});
  }
 }
 finally{
  if(snapshot===generation)busy=false;
  if(current()){
   form.removeAttribute('aria-busy');submit.querySelector('span').textContent=inviteLabel(form);
   controls.forEach(control=>{control.disabled=false;});
   if(!form.contains(document.activeElement))submit.focus();
  }
 }
}
function syncInviteViewport(){
 const viewport=window.visualViewport;
 if(!viewport||!sheet.querySelector('.admin-invite-form'))return;
 const style=document.documentElement.style,keyboard=innerHeight-viewport.height>80;
 style.setProperty('--invite-visible-height',`${Math.round(viewport.height)}px`);
 style.setProperty('--invite-visible-top',`${Math.round(viewport.offsetTop)+8}px`);
 style.setProperty('--invite-visible-bottom',`${Math.max(0,Math.round(innerHeight-viewport.height-viewport.offsetTop))}px`);
 document.documentElement.toggleAttribute('data-invite-keyboard',keyboard);
}
async function loadTraining(){
 const u=state.users,snapshot=generation;u.trainingError='';
 try{const dir=await practiceAdmin({action:'users'});if(snapshot===generation)u.training=Array.isArray(dir?.users)?dir.users:[];}
 catch{if(snapshot===generation)u.trainingError='تعذّر تحميل حسابات التدريب.';}
 if(snapshot===generation)paintUsers();
}
function findPerson(userId){
 const u=state.users,d=u.details;
 if(d&&d.user_id===userId&&d.role!=='captain')return {id:userId,name:d.name,phone:d.phone};
 const r=u.result?.rows.find(r=>r.user_id===userId);
 return r&&u.result.role!=='captain'?{id:userId,name:r.name,phone:r.phone}:null;
}
async function showUser(id,notice='',selectedRole,{read=null}={}){
 if(!have('people'))return need('people',()=>showUser(id,notice,selectedRole,{read}));
 const role=selectedRole||state.users.result?.role||state.users.role,row=state.users.result?.rows.find(r=>r.id===id);
 editor=null;dirty=false;openSheet(sheetHead(row?.name||'تفاصيل المستخدم')+userSheet(null,{loading:true}),{at:{kind:'person',role,id}});
 const modal=modalGeneration,snapshot=generation;
 try{
  const withCodes=['manager','deputy'].includes(role)&&canRead(LEADERSHIP_ROUTE);
  const [d,codes]=await Promise.all([read||backend.userDetails(role,id),withCodes?
   backend.rpc('admin_user_referrals',{p_user:id}).then(referrals=>({referrals})).catch(()=>({referralError:true})):null]);
  if(codes)Object.assign(d,codes);
  if(role==='manager'&&withCodes){
   const rows=await backend.rpc('sales_titles',{}).catch(()=>null);
   d.salesTitle=rows?.find(p=>p.id===d.user_id);
   d.canFix=state.isOwner&&d.salesTitle&&!d.salesTitle.fixed;
  }
  if(modal!==modalGeneration||snapshot!==generation||!sheet.open)return;
  state.users.details=d;sheet.innerHTML=sheetHead(d.name)+userSheet(d,{notice,canRead,canEdit,canChangePhone:canEdit('staff'),canRotate:canEdit('staff')&&canEdit(LEADERSHIP_ROUTE),canApproveMembership:canApproveMembership(),canReadFinancial:canRead(FINANCIAL_STATEMENTS_ROUTE)});
  attachSequence('staff',id);
  bindUserProfile(sheet,d,{backend,canRead,
   openOrders:f=>{sheet.close();openOrders(f);},
   openOrder:id=>{if(state.scoped){sheet.close();navigate('orders');}return showOrder(id);},
   openTeam:id=>{if(state.scoped){sheet.close();navigate('teams');}return showTeam(id);},
   openActivity:search=>{sheet.close();state.audit.filters={...blankAudit().filters,search};state.audit.offset=0;navigate('activity');}
  });
 }catch(e){if(modal===modalGeneration&&sheet.open)sheet.innerHTML=sheetHead('تفاصيل المستخدم')+userSheet(null,{error:arabicError(e,'تعذّر تحميل التفاصيل.')});}
}
async function approveMarketerMembership(id,control){
 const d=state.users.details,modal=modalGeneration,snapshot=generation;
 if(busy||!canApproveMembership()||d?.id!==id||d.role!=='marketer'||d.status!=='pending'||!d.user_id||!d.team?.active)return;
 if(!await confirmAction('تفعيل عضوية «'+d.name+'»؟','بعد التفعيل تستطيع المسوّقة العمل ضمن فريق «'+d.team.name+'».','تفعيل العضوية'))return;
 if(busy||snapshot!==generation||modal!==modalGeneration||!sheet.open||!canApproveMembership())return;
 busy=true;
 try{await withBusy(control,async()=>{
  await backend.rpc('admin_approve_marketer_membership',{p_member:id,p_expected_team:d.team.id});
  if(snapshot!==generation)return;
  const member=state.data.memberships.find(m=>m.id===id);
  if(member)member.status='approved';
  notify('تم تفعيل عضوية المسوّقة.');
  const details=sheet.open&&modal===modalGeneration&&state.route==='staff'?showUser(id):null;
  await Promise.all([details,state.route==='staff'?loadUsers():null]);
 },'جارٍ التفعيل…');}catch(e){if(snapshot===generation)failed(e,'تعذّر تفعيل العضوية. يمكن إعادة المحاولة.');}
 finally{if(snapshot===generation)busy=false;}
}
async function setMarketerMembershipActive(id,active,control){
 const d=state.users.details,modal=modalGeneration,snapshot=generation;
 const source=active?'suspended':'approved',target=active?'approved':'suspended';
 if(busy||!canApproveMembership()||d?.id!==id||d.role!=='marketer'||d.status!==source||!d.user_id||!d.team||(active&&!d.team.active))return;
 const label=active?'إعادة تفعيل العضوية':'إلغاء تفعيل العضوية';
 const title=(active?'إعادة تفعيل':'إلغاء تفعيل')+' عضوية «'+d.name+'»؟';
 const description=active?'تستعيد المسوّقة العمل ضمن فريق «'+d.team.name+'» بالحساب نفسه وطلباتها وأرصدتها السابقة.':'ستتوقف صلاحيات عضوية المسوّقة ضمن فريق «'+d.team.name+'». تبقى طلباتها السابقة وأرصدتها محفوظة، ويمكن إعادة التفعيل لاحقًا.';
 if(!await confirmAction(title,description,label,active?'primary':'danger'))return;
 if(busy||snapshot!==generation||modal!==modalGeneration||!sheet.open||state.users.details!==d||!canApproveMembership())return;
 const refresh=async()=>Promise.all([sheet.open&&modal===modalGeneration&&state.route==='staff'?showUser(id):null,state.route==='staff'?loadUsers():null]);
 busy=true;
 await withBusy(control,async()=>{try{
  await backend.rpc('admin_set_marketer_membership_active',{p_member:id,p_active:active,p_expected_team:d.team.id,p_expected_decided_at:d.decided_at??null});
  if(snapshot!==generation)return;
  const member=state.data.memberships.find(m=>m.id===id);
  if(member)member.status=target;
  notify(active?'تمت إعادة تفعيل عضوية المسوّقة.':'تم إلغاء تفعيل عضوية المسوّقة.');
  await refresh();
 }catch(e){if(snapshot===generation){failed(e,'تعذّر تغيير حالة العضوية. يمكن إعادة المحاولة.');await refresh();}}
 finally{if(snapshot===generation)busy=false;}},active?'جارٍ التفعيل…':'جارٍ الإلغاء…');
}
// One captain's account. Balances and payments arrive with the full refresh, which sections such as «الشحن» do not run
// (they reload their own data), so the sheet rereads them first: its figures and whether «استلام دفعة» shows (and the
// payment form's caps) follow the server now, not the last full refresh.
let accountRead=0;
async function showCaptainAccount(id){
 editor=null;dirty=false;
 const record={kind:'captain',id},read=++accountRead,snapshot=generation;
 openSheet(captainAccountSheet(state,id,{loading:true}),{record});
 const modal=modalGeneration,data=state.data;
 const showing=()=>read===accountRead&&snapshot===generation&&modal===modalGeneration&&sameRecord(currentRecord,record)&&showsAccount(id);
 try{
  const fresh=await backend.captainAccounts();
  if(read!==accountRead||snapshot!==generation)return;
  // A full refresh that landed meanwhile brought its own copy, as fresh as this one.
  if(state.data===data){
   const changed=JSON.stringify([data.balances,data.payments])!==JSON.stringify([fresh.balances,fresh.payments]);
   data.balances=fresh.balances;data.payments=fresh.payments;
   // The list behind the sheet shows the same figures; its focused row keeps the focus (arrow keys step through it).
   if(changed&&state.route==='finance'){const key=focusKey(document.activeElement?.closest?.('#page [data-action]'));render();if(key)findByKey(key)?.focus({preventScroll:true});}
  }
  if(showing())swapBelowHead(captainAccountSheet(state,id));
 }catch(e){if(showing())swapBelowHead(captainAccountSheet(state,id,{error:arabicError(e,'تعذّر الاتصال. يمكن إعادة المحاولة.')}));}
}
// Whether the open sheet still shows this captain's account: captainAccountSheet marks its body with the captain's id, so
// a sheet that replaced the account (the profile, «تخصيص المظهر», a person, an editor) is never painted over.
const showsAccount=id=>sheet.open&&!editor&&sheet.querySelector(':scope>.sheet-body')?.dataset.captainAccount===id;
// An open captain's sheet follows a full refresh too; one still reading its own copy paints when that arrives.
function repaintCaptainAccount(){const id=currentRecord?.kind==='captain'&&currentRecord.id;if(id&&showsAccount(id)&&!sheet.querySelector('.sheet-body[aria-busy="true"]'))swapBelowHead(captainAccountSheet(state,id));}
// Replace what is below the sheet's header: the header, and the focus on its back or close control, stay in place.
function swapBelowHead(html){
 const head=sheet.querySelector(':scope>.sheet-head'),next=document.createElement('template');next.innerHTML=html;
 if(!head){sheet.innerHTML=html;return;}
 next.content.querySelector('.sheet-head')?.remove();
 while(head.nextSibling)head.nextSibling.remove();
 sheet.append(next.content);
}
// The next order takes this one's place: the header and the bar with «السابق» and «التالي» stay as they are, under the
// finger or the pointer, and nothing moves on the way. False when there is no bar to keep.
function swapBelowBar(html){
 const body=sheet.querySelector(':scope>.sheet-body'),bar=body?.querySelector(':scope>.nc-sequence'),next=document.createElement('template');next.innerHTML=html;
 if(!bar)return false;
 sheet.querySelector('#sheet-title').textContent=next.content.querySelector('#sheet-title').textContent;
 for(const node of [...sheet.children])if(node!==body&&!node.matches('.sheet-head,#toast'))node.remove();
 while(bar.nextSibling)bar.nextSibling.remove();
 bar.after(...next.content.querySelector('.sheet-body').childNodes);
 body.after(...next.content.querySelectorAll('.sheet-footer'));
 return true;
}
// at: the record whose address this is, when it does not open as one (a product, a team, a person). entry: the step it stands on
// already (a reload, one step forward). passing: one of several gone through quickly; the one she stops at takes the address.
// `inside`: over the window that is open, whatever it is; back returns to that one as it was.
function openSheet(content,{record=null,at=record,entry=0,passing=false,inside=false}={}){
 const hash=addressOf(at);
 // A pulled window may still slide out, and takes no focus until it is gone (console-sheets.js).
 ++modalGeneration;let kept=false;orderFrom=null;sheet.inert=false;
 // One opened while the last was still seen to go (shutSheet) takes its place, and comes from where that one had got to.
 if(sheetGoing()){
  const {transform,opacity}=getComputedStyle(sheet),own=sheet.style;clearTimeout(goingTimer);clearTimeout(openSheet.from);
  own.setProperty('--from',transform);own.setProperty('--from-seen',opacity);openSheet.from=setTimeout(()=>{own.removeProperty('--from');own.removeProperty('--from-seen');if(!own.length)sheet.removeAttribute('style');},300);
  delete sheet.dataset.motion;goneRecord=null;sheet.classList.remove('nested','av-open');
 }
 if(!sheet.open){
  // Closed and reopened in one turn (a list reopened in place): the dialog's close event comes after this open, so the
  // closed sheet's history steps are dropped here, and the new step waits for that rewind to land (see the close event).
  if(sheetDepth>0){nav.rewind(sheetDepth);sheetDepth=0;}
  sheetOrigin=returnFocus=document.activeElement;returnKey=focusKey(returnFocus?.closest?.('[data-action]'));listScroll=scrollY;scrolledList=listPlace();sheetStack=[];sheetInner=null;
  const dock=!!record&&desktop()&&(SPLIT_ROUTES.has(state.route)||record.kind==='availability'||!!passWork?.open());
  sheet.classList.toggle('record',!!record);sheet.classList.toggle('docked',dock);holdList(record,()=>document.querySelector('.workspace')?.classList.toggle('has-record',dock),dock);
  currentRecord=record;linked=hash?at:null;stepHash=hash;sheet.innerHTML=content;dock?sheet.show():sheet.showModal();sheetDepth=entry||1;if(!entry)stepIn(1);
 }else if(inside||record&&sheet.classList.contains('record')&&clickInSheet&&!sameRecord(record,currentRecord)){
  // A record opened from inside another (a follow-up's order) is one level deeper; back returns to it.
  sheetStack.push({html:sheetHTML(),top:sheet.scrollTop,record:currentRecord,linked,stepHash,plain:!sheet.classList.contains('record')});sheet.classList.add('record');currentRecord=record;linked=hash?at:null;stepHash=hash;sheet.innerHTML=content;stepIn(++sheetDepth);settle('forward');
 }else{
  linked=hash?at:null;if(hash||!clickInSheet){stepHash=hash;if(!passing)nav.mark(hash||'#'+state.route);}
  kept=record?.kind==='order'&&currentRecord?.kind==='order'&&swapBelowBar(content);
  if(record){if(!kept&&!sameRecord(record,currentRecord))settle('swap');currentRecord=record;sheet.classList.add('record');}
  if(!kept)sheet.innerHTML=content;
 }
 sheet.scrollTop=0;markCurrent(currentRecord);
 // The title takes the focus, so that a screen reader says which record opened. A step from inside the record leaves the
 // focus where it is: the bar says the next one (console-daily-sequence.js). A step in the list keeps the keyboard there.
 const title=sheet.querySelector('#sheet-title');if(title)title.tabIndex=-1;
 const inList=stepped&&document.activeElement?.closest?.('#page');stepped=false;
 if(record){
  if(!inList&&(!kept||!sheet.contains(document.activeElement)))(phone()&&sheet.querySelector('.record-back')||title)?.focus({preventScroll:true});
 }
 else (sheet.classList.contains('docked')&&title||sheet.querySelector('input,select,textarea,button'))?.focus({preventScroll:true});
}
// The record as text, without the messages that may be lying over it (console-feedback.js).
const sheetHTML=()=>{const copy=sheet.cloneNode(true);copy.querySelector('#toast')?.remove();return copy.innerHTML;};
const sameRecord=(a,b)=>!!a&&!!b&&a.kind===b.kind&&a.id===b.id;
// Opening, going deeper, back and swapping records each have their own short movement (console.css); none under reduced motion.
function settle(kind){if(calm())return;sheet.dataset.motion=kind;clearTimeout(settle.timer);settle.timer=setTimeout(()=>{delete sheet.dataset.motion;},360);}

function orderActionText(o,act){
 const app=o.order_source==='marketer_app';
 if(act.kind==='status')return ['تغيير حالة الطلب #'+o.order_no,'ستُسجَّل الحالة «'+(ORDER_STATES[act.param]?.[0]||act.param)+'» في سجل الطلب.'+(act.param==='no_answer'&&sheet.querySelector('[data-call-result]')?' نتيجة الاتصال بالزبون لها أزرارها بجانب الموعد.':'')+(app&&act.param==='in_delivery'?' يحجز النظام كمية الطلب من مستودع الكابتن.':''),'حفظ الحالة'];
 if(act.kind==='deliver')return ['تأكيد تسليم الطلب #'+o.order_no,postponedSaid(o.postponed)+(app?'يُسجَّل التسليم ويتحوّل حجز المخزون إلى خروج بيع، ويُثبَّت المبلغ المستحق على الكابتن، وتُضاف حصص الأرباح إلى أرصدة فريق المبيعات.':'يُسجَّل التسليم ويُخصم المخزون من مستودع الكابتن.'),'تأكيد التسليم'];
 if(act.kind==='cancel')return ['إلغاء الطلب #'+o.order_no,app?'يُلغى الطلب ويُحرَّر مخزونه المحجوز. طلب المسوّقة الملغى لا يُسترجع من هنا.':'يُلغى الطلب، ويمكن استرجاعه لاحقًا.','إلغاء الطلب'];
 if(act.kind==='restore')return ['استرجاع الطلب #'+o.order_no,'يعود الطلب إلى حالة «'+(o.captain_id?'مسند':'جديد')+'».','استرجاع'];
 if(act.kind==='return')return ['تسجيل مرتجع للطلب #'+o.order_no,app?'يُسجَّل الطلب مرتجعًا، وتُعكس كامل حصص أرباحه للمسوّقة والمشرفة ومديرة المبيعات والنائبة في كشوف حساباتهن، حتى لو صار الرصيد سالبًا. يلزم كتابة سبب المرتجع، وتحديد إن كانت البضاعة تعود إلى جرد المستودع.':'يُسجَّل الطلب مرتجعًا. يلزم تحديد إن كانت البضاعة تعود إلى جرد المستودع.','تسجيل المرتجع'];
 return ['ملاحظة الطلب #'+o.order_no,'يراها الكابتن على الطلب، وتراها المسوّقة في سجل طلبها. إن كانت المسوّقة كتبت ملاحظة للكابتن عند الإرسال فالحفظ يستبدلها. تُسجَّل في سجل الطلب. يمكن ترك الحقل فارغًا لحذف الملاحظة.','حفظ الملاحظة'];
}
// Administrator-assisted access recovery. The temporary password appears once in this sheet and is never stored.
let recovered=null;
async function recoverAccess(userId){
 const a=findPerson(userId);
 if(!a||busy)return;
 // Each press is a recovery of its own: a password whose answer was lost was never seen, and a request serves once.
 const snapshot=generation;
 const answer=await ask({title:'استعادة وصول '+a.name,
  description:'يُنشئ النظام كلمة مرور مؤقتة لمرة واحدة ويُخرج الحساب من كل الأجهزة. يلزم تسليمها للشخص مباشرة؛ سيُطلب منه اختيار كلمة جديدة عند الدخول. يُسجَّل الطلب وسببه واسمك في سجل التدقيق.',
  label:'إنشاء كلمة مؤقتة',busy:'جارٍ الإنشاء…',failure:'تعذّر إنشاء الكلمة المؤقتة. يمكن إعادة المحاولة.',
  fields:[{name:'note',id:'prompt-note',problemId:'prompt-error',type:'textarea',label:'سبب الاستعادة (مطلوب)',required:true,problem:'المطلوب سبب الاستعادة أولًا.',check:v=>v.length<5?'المطلوب سبب واضح (5 أحرف على الأقل).':''}],
  run:holding(async v=>await verifyAccess()&&snapshot===generation&&backend.recoverAccess(crypto.randomUUID(),a.id,v.note))});
 const result=answer?.result;
 if(!result||snapshot!==generation)return;
 editor=null;dirty=false;
 openSheet(sheetHead('كلمة المرور المؤقتة')+'<div class="sheet-body mk-temp"><p>للحساب: <b>'+E(a.name)+'</b> '+contactLine(a.phone,a.name)+'</p>'+
   '<p class="temp-password" dir="ltr" style="font:700 1.6rem/1.4 ui-monospace,monospace;letter-spacing:.06em;text-align:center;padding:16px;border:1px dashed currentColor;border-radius:12px">'+E(result.password)+'</p>'+
   '<p>تظهر هذه الكلمة الآن فقط ولا تُحفظ في أي مكان. يلزم تسليمها لصاحبة الحساب مباشرة، وستختار كلمة جديدة عند أول دخول.</p>'+
   '<p class="muted">تدخل من تطبيق المسوّقات: <bdi dir="ltr">web.nature-care.net</bdi> على آيفون وأي متصفح، أو تطبيق أندرويد.</p>'+
   '</div>'+recordBar({next:button('نسخ الكلمة','copy-temp',result.password,'primary','copy'),others:[button('رسالة طريقة الدخول','mk-invite-password',a.id,'secondary','share-network')]}).footer);
 recovered={id:a.id,name:a.name,phone:a.phone||''};
}
// ---- Sales-team earnings: statements, withdrawals and booking of orders delivered before the ledger ----
const ENTRY_KINDS={shamcash_deposit:'إيداع شام كاش',telecom_hold:'حجز اتصالات',telecom_refund:'استرداد اتصالات',telecom_release:'فك حجز اتصالات',exchange_cash:'فرق التبديل',exchange_fee:'أجرة التبديل',exchange_profit:'تسوية ربح التبديل',personal_order_purchase:'شراء منتجات وتوصيل',personal_order_hold:'حجز شراء منتجات وتوصيل',personal_order_release:'فك حجز طلب شخصي',personal_order_refund:'استرداد ثمن منتجات',order_profit:'ربح طلب مسلَّم',order_return:'عكس ربح مرتجع',admin_deduction:'حسم إداري',admin_reward:'مكافأة الإدارة',team_reward_out:'مكافأة لمسوّقة',team_reward_in:'مكافأة من المشرفة',withdrawal:'سحب',withdrawal_release:'إعادة مبلغ سحب مرفوض',invest_transfer_out:'تحويل إلى محفظة الاستثمار',invest_transfer_in:'تحويل من محفظة الاستثمار',challenge_hold:'حجز جائزة تحدّي',challenge_release:'تحرير جائزة تحدّي',challenge_share:'حصة من جائزة تحدّي',ad_campaign_hold:'حجز ميزانية إعلان',ad_campaign_capture:'مصروف حملة إعلانية',ad_campaign_release:'تحرير رصيد حملة إعلانية'};
async function earningsStatement(user){
 editor=null;dirty=false;openSheet(sheetHead('كشف الحساب')+'<p class="padded">جارٍ تحميل الكشف…</p>');
 const modal=modalGeneration;
 try{
  const st=await backend.earningsStatement(user);
  if(modal!==modalGeneration||!sheet.open)return;
  const rows=st.entries.map(e=>`<tr><td>${date(e.at)}</td><td>${E(e.telecom ? [e.telecom.movement,e.telecom.title,e.telecom.ref].join(' · ') : ENTRY_KINDS[e.kind]||e.kind)}${e.order_no?' · #'+E(e.order_no):''}</td><td>${e.telecom ? `${E(e.telecom.state)} · <bdi dir="ltr">${E(e.telecom.phone)}</bdi><small>الباقة ${money(e.telecom.face)} · قبل ${money(e.balance_before)} · بعد ${money(e.balance_after)}</small>` : E(e.reason||'')}</td><td class="amount">${money(e.amount)}</td></tr>`).join('');
  sheet.innerHTML=sheetHead('كشف حساب '+st.name)+`<div class="sheet-body"><p>الرصيد: <b class="amount">${money(st.balance)}</b>${Number(st.held)?' · قيد القبض '+money(st.held):''}${Number(st.telecom_held)?' · محجوز للاتصالات '+money(st.telecom_held):''}</p>${rows?`<div class="table-scroll"><table><thead><tr><th>التاريخ</th><th>الحركة</th><th>السبب</th><th>المبلغ</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p>لا توجد حركات بعد.</p>'}</div>`;
 }catch(e){if(modal===modalGeneration)sheet.querySelector('.padded').textContent=arabicError(e);}
}
async function orderEditDecide(value){
 const [id,verdict]=value.split(':'),approve=verdict==='approve';
 const item=(state.attention?.items||[]).find(x=>x.id==='order_edits'),r=item?.rows?.find(x=>x.id===id);
 if(!r||busy||state.error)return;
 const snapshot=generation,answer=await promptAction({title:(approve?'اعتماد المنتجات المضافة دون ربح — طلب #':'رفض المنتجات المضافة — طلب #')+r.order_no,
  description:approve?'تُضاف المنتجات بسعر المسوّقة دون ربح لها، ويُحدَّث الإجمالي والحجز. يصل إشعار للكابتن والمسوّقة.':'يبقى الطلب كما كان. يصل إشعار للكابتن والمسوّقة.',
  label:approve?'اعتماد دون ربح':'رفض',tone:approve?'primary':'danger',note:'optional',
  failure:'تعذّر تسجيل القرار. يلزم تحديث القائمة والتحقق منه.',run:holding(a=>backend.adminDecideOrderEdit(id,approve,a.note))});
 if(!answer||snapshot!==generation)return;
 notify(approve?'اعتُمدت المنتجات المضافة.':'رُفضت المنتجات المضافة.');await refreshAfterWrite('orders');
}
async function earningsWithdrawal(value){
 const [id,verdict]=value.split(':'),w=pickupRow(id)||state.data.earnings.withdrawals.find(x=>x.id===id),paid=verdict==='paid';
 if(!w||w.status&&w.status!=='pending'||busy||state.error||state.route==='pickups'&&(state.pickups.loading||state.pickups.error))return;
 const snapshot=generation,answer=await promptAction({title:(paid?'تأكيد صرف ':'رفض طلب قبض ')+money(w.amount)+' — '+w.name,
  description:paid?'يُسجَّل الطلب مصروفًا. المبلغ مخصوم من رصيدها منذ تقديم الطلب.'+(w.captain?` الطلب مسند إلى الكابتن ${w.captain}: الصرف من المكتب لا يُخصم من عهدته.`:''):'يُرفض الطلب ويعود المبلغ إلى رصيدها، ويظهر السبب في كشف حسابها.',label:paid?'تأكيد الصرف':'رفض الطلب',tone:paid?'primary':'danger',note:paid?'optional':'required',
  failure:'تعذّر تسجيل القرار. يلزم تحديث السجل والتحقق منه.',run:holding(a=>backend.earningsWithdrawal(id,paid,a.note))});
 if(!answer||snapshot!==generation)return;
 sheet.close();notify(paid?'سُجّل صرف المبلغ.':'رُفض طلب القبض وأُعيد المبلغ.');await refreshAfterWrite('orders');
}
// A decision whose answer was lost may have been taken: once its question is closed, the lists and the open order are read
// again, and what the order is now is said.
const doubted=(work,seen)=>async values=>{seen.lost=false;try{return await work(values);}catch(e){seen.lost=unknownOutcome(e);throw e;}};
async function checkOrder(id,snapshot,modal){
 await refreshAfterWrite('orders');
 if(snapshot!==generation)return;
 if(sheet.open&&modal===modalGeneration)await showOrder(id,{again:true});
 if(snapshot!==generation)return;
 const read=state.orders.details?.id===id?state.orders.details:state.error?null:findOrder(id);
 if(read)notify(`الطلب #${read.order_no}: الحالة الآن «${ORDER_STATES[read.status]?.[0]||'—'}».`,{kind:'info',key:'order-check'});
}
const ORDER_DONE={status:'حُدّثت حالة الطلب.',deliver:'سُجّل تسليم الطلب.',cancel:'أُلغي الطلب.',restore:'استُرجع الطلب.',return:'سُجّل المرتجع.',note:'حُفظت الملاحظة.'};
async function priceDecide(value){
 const [requestId,verdict]=value.split(':'),r=state.data.priceRequests.find(x=>x.id===requestId),o=r&&state.data.orders.find(x=>x.id===r.order_id),decision=o&&priceDecision(o,r);
 const approve=verdict==='approve';
 if(!decision||busy||state.error||(approve?!decision.approve:!decision.reject))return;
 const snapshot=generation,asked=modalGeneration,seen={};
 const answer=await promptAction({title:(approve?'الموافقة على تعديل سعر الطلب #':'رفض تعديل سعر الطلب #')+o.order_no,
  description:approve?(o.order_source==='marketer_app'?'يصبح إجمالي الفاتورة '+money(r.new_total)+' بدل '+money(r.old_total)+'، ويُخصم '+money(Number(r.old_total)-Number(r.new_total))+' من ربح المسوّقة دون تغيير سعر المنتج، ويُسجَّل القرار في سجل الطلب.':'يصبح إجمالي الفاتورة '+money(r.new_total)+' بدل '+money(r.old_total)+'، وتُوزَّع الفروق على بنودها، ويُسجَّل القرار في سجل الطلب.'):'يبقى الإجمالي '+money(r.old_total)+' ويُسجَّل الرفض في سجل الطلب.',
  label:approve?'موافقة':'رفض',tone:approve?'primary':'danger',note:'optional',
  failure:'تعذّر تنفيذ القرار. يلزم تحديث الطلب والتحقق منه.',run:holding(doubted(async a=>{
   if(!await verifyAccess()||snapshot!==generation)return false;
   await backend.decidePrice(r.id,approve,a.note);return true;
  },seen))});
 if(snapshot!==generation)return;
 if(!answer?.result)return seen.lost?checkOrder(o.id,snapshot,asked):undefined;
 const shown=modalGeneration;notify(approve?'اعتُمد تعديل السعر.':'رُفض طلب تعديل السعر.');
 await refreshAfterWrite('orders');
 if(snapshot===generation&&sheet.open&&shown===modalGeneration&&state.data.orders.some(x=>x.id===o.id))await showOrder(o.id,{again:true});
}
async function orderAction(value){
 const [id,kind,param='']=value.split(':'),details=state.orders.details;
 const cached=findOrder(id),o=details?.id===id?{...cached,...details}:cached;
 const act=o&&orderActions(o).run.find(a=>a.kind===kind&&a.param===param);
 if(!act||busy||state.error)return;
 if(kind==='return'&&o.order_source==='personal_wallet'){
  const snapshot=generation,modalSnapshot=modalGeneration;
  const result=await personalReturnDialog({backend,order:o,actor:state.user.id,active:()=>snapshot===generation&&modalSnapshot===modalGeneration});
  if(result&&snapshot===generation){notify('سُجّل المرتجع وأُعيد ثمن القطع إلى الرصيد.');await refreshAfterWrite('orders');if(snapshot===generation)await showOrder(id,{again:true});}
  return;
 }
 if(kind==='return'){
  // Any delivered sales or shipping order: choose the pieces, review the exact effect, then the receipt.
  const snapshot=generation,modalSnapshot=modalGeneration;
  if(!await verifyAccess()||snapshot!==generation)return;
  const result=await orderReturnDialog({backend,order:o,actor:state.user.id,active:()=>snapshot===generation&&modalSnapshot===modalGeneration});
  if(result&&snapshot===generation){notify(result.all_returned?'سُجّل المرتجع وأُغلق الطلب مرتجعًا كاملًا.':'سُجّل المرتجع الجزئي وعُكست حصص القطع المرتجعة.');await refreshAfterWrite('orders');if(snapshot===generation&&findOrder(id))await showOrder(id,{again:true});}
  return;
 }
 const [title,description,label]=orderActionText(o,act);
 const snapshot=generation,asked=modalGeneration,seen={};
 const answer=await promptAction({title,description,label,tone:act.style==='danger'?'danger':'primary',note:kind==='note'?'optional':act.note,initial:kind==='note'?(o.note||''):'',restock:kind==='return',
  busy:{cancel:'جارٍ الإلغاء…',deliver:'جارٍ التسليم…',restore:'جارٍ الاسترجاع…'}[kind],failure:'تعذّر تنفيذ العملية. يلزم تحديث الطلب والتحقق منه.',run:holding(doubted(async a=>{
   if(!await verifyAccess()||snapshot!==generation)return false;
   await backend.orderAction(id,kind,param,a.note,a.restock);return true;
  },seen))});
 if(snapshot!==generation)return;
 if(!answer?.result)return seen.lost?checkOrder(id,snapshot,asked):undefined;
 const shown=modalGeneration;notify(ORDER_DONE[kind]);
 await refreshAfterWrite('orders');
 // It is saved: she may have left the order, or opened something else, while the lists were read again.
 if(snapshot===generation&&sheet.open&&shown===modalGeneration)await showOrder(id,{again:true});
}
// ---- Administrator order creation (see console-order-create.js) ----
let orderDraft=null;
// What is written in a new order waits on this device (orderDrafts): a reload, a closed tab or a cut line does not lose it.
const newOrders=orderDrafts();
const orderKeep=()=>{if(orderDraft&&orderForm())newOrders.keep(state.user?.id,orderDraft);};
const orderForm=()=>sheet.querySelector('#order-create');
const orderError=message=>tellForm($('order-form-error'),message||'');
// Where a problem is said: a product and a marketer that are not chosen yet, at the field that searches for them.
const orderField=p=>{const form=orderForm(),line=p.line===undefined?null:form.querySelectorAll('.order-line')[p.line];
  return p.field==='member'||p.field==='product'&&!line?form.querySelector(`[data-pick="${p.field}"] input`):(line||form).querySelector(`[name="${p.field==='product'?'qty':p.field}"]`);};
// Each problem under its own field, and the form moves to the first (showFieldErrors).
const orderWrong=payload=>{orderError('');if(!showFieldErrors(orderForm(),payload.problems.map(p=>[orderField(p),p.error])))orderError(payload.error);};
function orderSync(){const form=orderForm();if(form&&orderDraft)orderDraft=readOrderDraft(form,orderDraft);}
// Whatever was written: it is kept on the device, an order that was sent and then changed is a new request, and the summary
// is computed again only if the change has a price.
// `byHand`: false for what the console filled in itself, which is no work to lose until she writes something.
function orderChanged({now=false,byHand=true}={}){
  // A field that loses the focus because the window closes has nothing new to keep.
  if(!orderDraft||!sheet.open)return;
  dirty=dirty||byHand;orderSync();orderOldPaint();if(withoutTotal())orderError('');
  if(orderDraft.sent)orderDraft={...orderDraft,sent:false,request:crypto.randomUUID()};
  if(dirty)orderKeep();
  orderPrice({now});
}
function orderPaint(){
  const form=orderForm();if(!form||!orderDraft)return;
  // What is still wrong keeps its words; the lines of the products only while there are as many.
  const scroll=sheet.scrollTop,rows=[...form.querySelectorAll('.order-line')],said=fieldErrors(form).map(([el,text])=>[rows.indexOf(el.closest('.order-line')),el.name,text]);
  sheet.innerHTML=orderCreateSheet(state.data,orderDraft,orderStock.rows);sheet.scrollTop=scroll;
  const next=orderForm(),lines=next.querySelectorAll('.order-line');
  showFieldErrors(next,said.filter(([line])=>line<0||lines.length===rows.length).map(([line,name,text])=>[name&&(line<0?next:lines[line]).querySelector(`[name="${name}"]`),text]),{go:false});
}

// ---- The number brings what is known of her ----
// A server without the lookup (20261231034000) says so once, and is not asked again until the page is read anew.
let orderLookup=Promise.resolve(),orderLookupKnown=true,orderBack=()=>{};
const askNumber=phone=>backend.customerByPhone(phone).catch(e=>{if(missingFunction(e))orderLookupKnown=false;throw e;});
// Writes the draft into the fields, for what the form itself changed. The field being typed in keeps its caret; one that was
// empty and is filled under her hands is selected, so that typing goes over it.
function orderWrite(){
  const form=orderForm();if(!form)return;
  for(const n of ['name','province','address','note']){const el=form.elements[n];if(el.value===orderDraft[n])continue;el.value=orderDraft[n];el.dispatchEvent(new Event('change'));if(el===document.activeElement&&el.value)el.select?.();}
  const area=form.elements.area,html=areaOptions(state.data,orderDraft);area.disabled=!orderDraft.province;area.innerHTML=html;area.value=orderDraft.area;if(area.value)area.dispatchEvent(new Event('change'));
  orderShelf();
}
function orderKnownPaint(){
  const box=$('order-known');if(!box)return;
  const {line,more}=knownView(orderDraft),[said,rest]=box.children;
  if(said.textContent!==line)said.textContent=line;
  box.dataset.state=orderDraft.known?.state||'';
  if(rest.innerHTML!==more){
    const at=rest.contains(document.activeElement)&&document.activeElement.dataset.value;
    rest.innerHTML=more;if(at)rest.querySelector(`[data-value="${CSS.escape(at)}"]`)?.focus({preventScroll:true});
  }
  orderOldPaint();$('order-area-hint').innerHTML=areaHint(orderDraft,state.data);
}
// Offered while it is not written: typed by hand it is there as well.
function orderOldPaint(){const box=$('order-old-note'),html=oldNoteView(orderDraft);if(box&&orderDrawn.get(box)!==html){box.innerHTML=html;orderDrawn.set(box,html);}}
/** Follows the number: a new one takes away what came with the last, and a complete one is looked up. */
function orderCaller({again=false}={}){
  const phone=callerPhone(orderDraft);
  if(!again&&phone===(orderDraft.known?.phone||''))return;
  orderDraft={...withdrawFilled(orderDraft),known:phone&&orderLookupKnown?{phone,state:'asking'}:null};
  orderWrite();orderKnownPaint();
  if(orderDraft.known)orderLookup=orderAsk(phone);
}
async function orderAsk(phone){
  const session=generation,modal=modalGeneration,asked=orderDraft.known;
  // The number may have changed, or the form closed, before the answer came: it belongs to nobody then.
  const current=()=>session===generation&&modal===modalGeneration&&orderForm()&&orderDraft?.known===asked;
  let known={phone,state:'none'},was=orderDraft;
  try{
    const her=await askNumber(phone);if(!current())return;
    if(her?.known&&callerPhone({phone:her.phone})===phone){known={phone,state:'known',answer:her};orderSync();was=orderDraft;orderDraft=fillFromCustomer(orderDraft,her,state.data);}
  }catch(e){
    if(!current())return;
    if(!missingFunction(e))known.state='failed';
  }
  // Only what it filled is a change: a draft that was sent without a reply keeps its request, so it is never made twice.
  const filled=['name','province','area','address'].some(k=>orderDraft[k]!==was[k]);
  if(known.state==='known'&&mayBePostponed(known.answer))known.due='asking';
  orderDraft={...orderDraft,known};orderWrite();orderKnownPaint();if(filled)orderChanged({byHand:false});
  if(known.due)void orderDue(known);
}
// When her running orders go out: the answer about the number does not say that one is postponed, and the orders' list does.
async function orderDue(known){
  const session=generation,modal=modalGeneration,current=()=>session===generation&&modal===modalGeneration&&orderForm()&&orderDraft?.known===known;
  let due='failed';
  try{const page=await backend.orders({...blankOrderFilters(),search:known.phone},0);if(Array.isArray(page?.rows))due=new Map(page.rows.map(o=>[o.id,o.postponed]));}catch{/* said under the orders */}
  if(!current())return;
  // The draft itself is not touched: it may be on its way to the server.
  known.due=due;orderKnownPaint();
}

// ---- What the captain of the area has on the shelf ----
// An account that may not read the stock gets no rows, and nothing is said of it.
let orderStock={warehouse:'',rows:null};
async function orderShelf(){
  const area=state.data.areas.find(a=>a.id===orderDraft?.area),warehouse=area&&state.data.captains.find(c=>c.id===area.captain_id)?.warehouse_id||'';
  if(warehouse===orderStock.warehouse)return;
  const asked=orderStock={warehouse,rows:null};orderShelfPaint();if(!warehouse)return;
  try{
    const rows=await backend.inventory(warehouse);if(asked!==orderStock)return;
    if(rows.length)asked.rows=new Map(rows.map(r=>[r.product_id,Math.max(0,Number(r.qty)-Number(r.reserved))]));
    orderShelfPaint();
  }catch{if(asked===orderStock)orderStock={warehouse:'',rows:null};}
}
function orderShelfPaint(){
  const form=orderForm();if(!form||!orderDraft)return;
  for(const row of form.querySelectorAll('.order-line'))row.querySelector('[data-stock]').innerHTML=lineStock({product:row.querySelector('[name=product]').value,qty:row.querySelector('[name=qty]').value},orderStock.rows);
  orderPickers.refresh('product');
}

// ---- Products and the marketer, chosen by typing (console-picker.js) ----
const orderSearch=()=>orderForm()?.querySelector('[data-pick="product"] input');
let orderPickers=null;
arrived('new-order',()=>{orderPickers=watchPickers(sheet,{
  product:{source:()=>pickSource('product',state.data,orderDraft,orderStock.rows),next:()=>void orderNext(orderSearch()),choose(product){
    orderSync();
    const lines=orderDraft.lines.filter(l=>l.product),at=lines.findIndex(l=>l.product===product.id);
    if(at<0)lines.push({...newLine(),product:product.id});else lines[at]={...lines[at],qty:String((Number(lines[at].qty)||0)+1)};
    orderDraft={...orderDraft,lines};orderLines();
    const row=orderForm().querySelectorAll('.order-line')[at<0?lines.length-1:at];row.scrollIntoView({block:'nearest'});
    // The quantity is next: ready to be written over with a keyboard, and beside the finger, without the phone's keyboard, on a phone.
    if(phone())row.querySelector('[data-value$=":1"]').focus({preventScroll:true});else{const qty=row.querySelector('[name=qty]');qty.focus({preventScroll:true});qty.select();}
  }},
  member:{source:()=>pickSource('member',state.data,orderDraft),next:()=>void orderNext(orderForm().querySelector('[data-pick="member"] input')),choose(member){
    orderSync();orderDraft={...orderDraft,member:member.id};$('order-who').innerHTML=whoView(state.data,orderDraft);orderChanged();
    (orderDraft.lines.some(l=>l.product)?$('order-who').querySelector('button'):orderSearch()).focus({preventScroll:true});
  }}
});});
// The lines are drawn again when one comes or goes; the errors of those that stay are found again by the next press.
function orderLines(){$('order-lines').innerHTML=linesView(state.data,orderDraft,orderStock.rows);orderChanged();}
// A product that is not sold on behalf of a marketer leaves the order when it becomes hers, and the form says which.
function orderMode(){
  const items=new Set(pickSource('product',state.data,orderDraft).items.map(p=>p.id)),gone=orderDraft.lines.filter(l=>l.product&&!items.has(l.product));
  orderDraft={...orderDraft,member:'',lines:orderDraft.lines.filter(l=>!gone.includes(l)).map(l=>({...l,profit:l.profit||'0'}))};
  if(!orderDraft.lines.length)orderDraft.lines=[newLine()];
  $('order-who').innerHTML=whoView(state.data,orderDraft);orderLines();
  if(gone.length)notify('أُزيل من الطلب ما لا يُباع باسم مسوّقة: '+gone.map(l=>state.data.products.find(p=>p.id===l.product)?.name||'منتج').join('، ')+'.',{kind:'info'});
}
/** Enter goes on with the call instead of sending the form: the next thing that is missing, then «إنشاء الطلب». */
async function orderNext(from){
  const form=orderForm(),line=from.closest('.order-line');
  if(line){const profit=from.name==='qty'&&line.querySelector('[name=profit]');(profit||orderSearch()).focus();if(profit)profit.select();return;}
  if(from.name==='phone'){
    if(!syncOrderPhone(form,{force:true}))return;
    // What is known of her may fill the rest: it is waited for, but not for long.
    if(orderDraft.known?.state==='asking')await Promise.race([orderLookup,new Promise(done=>setTimeout(done,1500))]);
    if(orderForm()!==form||document.activeElement!==from)return;
  }
  orderSync();
  const missing=draftPayload(orderDraft,state.data).problems||[],here=CALL.indexOf(from.name||from.closest('[data-pick]')?.dataset.pick);
  const next=missing.find(p=>CALL.indexOf(p.field)>here)||missing[0],to=next?orderField(next):form.querySelector('[type=submit]');
  to?.focus();to?.scrollIntoView({block:'nearest'});
}

function startOrder({number=''}={}){
  if(busy||state.error||!state.loaded)return;
  if(!have('new-order'))return void need('new-order',()=>startOrder({number}));
  const kept=newOrders.of(state.user.id);
  orderBack();editor=null;dirty=false;orderStock={warehouse:'',rows:null};orderDraft=kept||{...newOrderDraft(),phone:number};openSheet(orderCreateSheet(state.data,orderDraft));dirty=Boolean(kept);
  // The call begins with the number. A draft that came back is read first on a phone, whose keyboard would cover it.
  if(!(kept||number)||!phone())orderForm().elements.phone.focus({preventScroll:true});
  orderBegin();
  // The number is there already: what is known of it fills the rest, and the keyboard goes on to what is still missing.
  if(number&&!kept&&!phone())void orderNext(orderForm().elements.phone);
}
// What a form that is drawn anew asks for: who the number is, what is on the shelf, and the price.
function orderBegin(){orderWanted=null;orderCaller();void orderShelf();orderPrice({now:true});}
// The draft that came back is not the order wanted now: an empty form, and the draft one press away until something is written.
function orderFresh(){
  orderSync();const left={...orderDraft,known:null},put=draft=>{orderDraft=draft;dirty=draft===left;clearFieldErrors(orderForm());orderPaint();orderForm().elements.phone.focus({preventScroll:true});orderBegin();};
  newOrders.forget();put(newOrderDraft());
  notify('أُفرغ النموذج.',{kind:'info',action:{label:'تراجع',async run(){
    // The form was closed since: the draft opens it again, unless another one was begun meanwhile.
    if(!sheet.open||!orderForm()){if(!newOrders.of(state.user?.id))newOrders.keep(state.user?.id,left);if(await clearWay())startOrder();return;}
    if(!orderForm()||dirty){notify('كُتب في النموذج بعد إفراغه، فلا تعود المسودة السابقة.',{kind:'info'});return;}
    put(left);orderKeep();
  }}});
}
/** Her open order takes the place of the form, which waits on the device: a message leads back to it. */
async function orderKnownOpen(id){
  orderSync();orderKeep();
  if(!newOrders.of(state.user?.id)&&!await leaveGuard.ask('sheet'))return;
  dirty=false;
  if(!await showOrder(id)){dirty=true;notify('تعذّر فتح الطلب. يمكن إعادة المحاولة.',{kind:'error'});return;}
  orderBack=notify('الطلب الجديد محفوظ على هذا الجهاز.',{kind:'info',stay:20000,key:'order-back',action:{label:'العودة إلى الطلب الجديد',async run(){if(await clearWay())startOrder();}}});
}

// ---- The other orders of the number, under the phone of an open order (console-number-orders.js) ----
// It comes with the page of an order; before that nothing of a number is open, and nothing is asked for its sake.
const numberLine=later('forms',()=>numberOrders(sheet,{may:()=>canEdit('orders'),offered:()=>orderLookupKnown,ask:askNumber}),
 {sync(){},again(){},changed(){},listed(){},opening(){},back(){},forget(){},left:()=>({heard:[],opened:[]})});
/** Where she stands: () → whether she is still there, for an answer that may come after she went on. */
function standing(){
  const at=()=>JSON.stringify([generation,state.route,state.orders.list||null,nav.position()]),was=at();
  return ()=>at()===was;
}
/** One of them opens over the order it is listed in, and back returns to its place. The newest press wins. */
let numberOrderPress=0;
async function openNumberOrder(b,id){
  if(b.getAttribute('aria-busy')==='true')return;
  const press=++numberOrderPress,here=standing(),modal=modalGeneration,name=b.querySelector('bdi').textContent,mine=()=>press===numberOrderPress&&here();
  if(!findOrder(id)){numberLine.opening(id);live.say('جارٍ فتح الطلب '+name);}
  const quiet=()=>{numberLine.opening('');live.say('');};
  const shown=await showOrder(id,{still:mine,ready:quiet});
  if(!shown&&press===numberOrderPress)quiet();
  // It went, or could not be read: what is on the screen stays.
  if(!shown&&mine()&&modal===modalGeneration)notify(`تعذّر فتح الطلب ${name}. يمكن إعادة المحاولة.`,{kind:'error'});
}
/** The open order as she leaves it for a step that leads back to it: itself, where it stood, and what is open under it. */
function leftOrder(){
  if(!sheet.open||currentRecord?.kind!=='order')return null;
  const {id}=currentRecord,order=findOrder(id);
  return {id,order,no:order?.order_no||'',route:state.route,top:sheet.scrollTop,line:numberLine.left(),under:sheetStack.filter(x=>x.record)};
}
/** «كل طلبات الرقم»: a list over hers, with its own entry in the history. Her filters are neither changed nor written over, and
    back returns to where she was with the same order open. `statuses`: only the orders in these states. */
async function openNumberList(number,statuses=[]){
  const from=leftOrder(),filters={...blankOrderFilters(),search:number,statuses};
  if(!await clearWay())return;
  if(state.orders.list&&state.route==='orders'&&!state.orders.offset&&JSON.stringify({...state.orders.filters,sort:filters.sort})===JSON.stringify(filters)){if(sheet.open)await closeSheet();return;}
  // The key is no word of the customer's: it stays in the history of the browser.
  const list=Date.now().toString(36);
  orderLists.set(list,{number,filters,offset:0,result:null,from:from&&{...from,at:nav.position()}});
  void navigate('orders',{},{list});
}
/** The order she left (leftOrder), as it was: from the list of its number, or from a new order that she did not go on with. */
async function reopenOrder({id,order,route,top,line,under}){
  const here=standing();
  if(state.scoped&&!state.loaded){await entering;if(!here()||!state.loaded||sheet.open)return;}
  clickInSheet=false;numberLine.back(line);
  // The records it was opened over come back under it, drawn as they were left; one is read again when she returns to it.
  const levels=route===state.route?under:[],ready=()=>{
    for(const x of levels){openSheet(x.html,{record:{...x.record,left:true}});sheet.scrollTop=x.top;clickInSheet=true;}
  };
  const at=()=>sheet.open&&currentRecord?.kind==='order'&&currentRecord.id===id,opening=showOrder(id,{known:order,still:here,ready});
  if(levels.length)delete sheet.dataset.motion;
  // Its first drawing has most of the page, and the details the rest: the place is found again after each, unless she moved on.
  const watch=new AbortController();for(const sign of ['wheel','touchstart','pointerdown','keydown'])sheet.addEventListener(sign,()=>watch.abort(),{signal:watch.signal,passive:true});
  if(at())sheet.scrollTop=top;
  const shown=await opening,moved=watch.signal.aborted;watch.abort();
  if(!shown&&here()&&!sheet.open)notify('تعذّر فتح الطلب. يمكن إعادة المحاولة.',{kind:'error'});
  else if(at()&&!moved)sheet.scrollTop=top;
}
// The order that a new one was begun from (orderForNumber): it is there again when the form is left.
let orderFrom=null;
/** «طلب جديد بالرقم»: the form with the number in it. An order that waits on the device for another number is asked about first. */
async function orderForNumber(number){
  if(!canEdit('orders'))return;
  // The files of the form first: an order that waits is never deleted for a form that then does not come.
  if(!have('new-order'))return need('new-order',()=>orderForNumber(number));
  const from=leftOrder(),left=newOrders.of(state.user.id),other=left&&callerPhone(left)!==number;
  if(other){
    const whose=left.name.trim()?` باسم «${left.name.trim()}»`:'';
    if(!await confirmAction('بدء طلب جديد بهذا الرقم؟',left.sent?`لم يصل رد الخادم عند إنشاء طلب${whose} من هذا الجهاز، فقد يكون موجودًا في القائمة. يلزم التحقق منها قبل حذف مسودته.`
      :`على هذا الجهاز طلب لم يُرسل${whose}. بدء طلب جديد يحذفه.`,'حذف المسودة وبدء طلب جديد','danger'))return;
  }
  if(!await clearWay())return;
  if(sheet.open)await closeSheet();
  if(sheet.open)return;
  // An account that has some of the sections gets the provinces and the products with «الطلبات» only.
  if(state.scoped&&state.route!=='orders'){
    const session=generation;if(!await navigate('orders'))return;
    await entering;if(session!==generation||state.route!=='orders'||!state.loaded||sheet.open)return;
  }
  if(other)newOrders.forget();
  startOrder({number});
  if(from&&orderForm())orderFrom={...from,still:standing()};
}

// ---- The summary computes itself ----
// A short wait after the last change that has a price, then one question; only the newest answer counts. It holds no other
// work of the console, and «إنشاء الطلب» says that it waits for it.
const PRICE_WAIT=400,orderDrawn=new WeakMap();
let orderWanted=null,orderPriceTurn=0,orderPriceTimer;
// A press on «إنشاء الطلب» that found no total: said until there is one, or until the order changes.
const NO_TOTAL='لم يُنشأ الطلب، لأن المبلغ الإجمالي لم يُحتسب بعد.',withoutTotal=()=>$('order-form-error')?.textContent===NO_TOTAL;
function orderPrice({now=false}={}){
  const ask=priceRequest(orderDraft,state.data),key=ask?JSON.stringify(ask):'';
  if(key===orderWanted&&!now)return;
  orderWanted=key;clearTimeout(orderPriceTimer);++orderPriceTurn;
  if(now)orderDraft={...orderDraft,failed:null};
  // A summary of products that are all gone goes with them; any other stays, dimmed, until the new one.
  if(!orderDraft.lines.some(l=>l.product))orderDraft={...orderDraft,quote:null,quoted:''};
  orderSummary();
  if(summaryState(orderDraft,state.data)==='wait')orderPriceTimer=setTimeout(()=>void quoteOrder(),now?0:PRICE_WAIT);
}
function orderSummary(){
  const form=orderForm();if(!form||!orderDraft)return;
  const at=summaryState(orderDraft,state.data),box=$('order-quote'),total=$('order-total'),submit=form.querySelector('[type=submit]'),stale=Boolean(orderDraft.quote)&&(at==='wait'||at==='short');
  // A gift that was pressed keeps the focus when the summary is written again; one that was taken off gives it to the first.
  const html=summaryView(orderDraft,state.data),gift=box.contains(document.activeElement)&&document.activeElement.dataset.action==='order-gift'?document.activeElement.dataset.value:null;
  if(orderDrawn.get(box)!==html){
    box.innerHTML=html;orderDrawn.set(box,html);
    if(gift!==null)(gift&&box.querySelector(`[data-action="order-gift"][data-value="${CSS.escape(gift)}"]`)||box.querySelector('[data-action="order-gift"]'))?.focus({preventScroll:true});
  }
  for(const el of [box,total])el.classList.toggle('is-loading',stale);
  at==='wait'?box.setAttribute('aria-busy','true'):box.removeAttribute('aria-busy');
  if(total.innerHTML!==totalView(orderDraft))total.innerHTML=totalView(orderDraft);
  if(at==='ready'&&withoutTotal())orderError('');
  if(submit.getAttribute('aria-busy')==='true')return;
  submit.classList.toggle('is-busy',at==='wait');at==='wait'?submit.setAttribute('aria-disabled','true'):submit.removeAttribute('aria-disabled');
  if(submit.dataset.at!==at){submit.dataset.at=at;submit.innerHTML=createLabel(at);}
}
async function quoteOrder(){
  const turn=++orderPriceTurn,session=generation,modal=modalGeneration;
  const current=()=>turn===orderPriceTurn&&session===generation&&modal===modalGeneration&&orderForm()&&orderDraft;
  let ask=current()&&priceRequest(orderDraft,state.data);if(!ask)return;
  try{
    let quote=await backend.quoteAdminOrder(ask);if(!current())return;
    // A basket gift the order no longer reaches is dropped: price it again without the pick, and say so.
    if(quote?.basket?.dropped&&orderDraft.gift){
      orderDraft={...orderDraft,gift:''};ask=priceRequest(orderDraft,state.data);
      quote=await backend.quoteAdminOrder(ask);if(!current())return;
      quote={...quote,basket:quote?.basket?{...quote.basket,dropped:true}:quote?.basket};orderKeep();
    }
    if(!Array.isArray(quote?.items))throw Error('a summary without items');
    orderWanted=JSON.stringify(ask);orderDraft={...orderDraft,quote,quoted:orderWanted,failed:null};
  }catch(e){if(!current())return;orderDraft={...orderDraft,quote:null,quoted:'',failed:{key:JSON.stringify(ask),message:arabicError(e,'تعذّر احتساب الملخص.')}};}
  orderSummary();
  // The summary that failed again is taller than the one that waited: the words go back into sight above the button.
  if(withoutTotal())orderError(NO_TOTAL);
}
async function submitOrder(){
  if(busy||state.error||!orderDraft)return;
  // A tap on a phone leaves the focus in the last field. It is left here, before anything is read: a field that loses it while
  // the form waits for the answer would speak of a change to an order that is already on its way.
  const field=document.activeElement;if(orderForm().contains(field)&&field.matches('input,textarea,select'))orderForm().querySelector('[type=submit]').focus({preventScroll:true});
  syncOrderPhone(orderForm());
  orderSync();const payload=draftPayload(orderDraft,state.data),typed=orderSearch().value.trim();
  if(payload.error){orderWrong(payload);return;}
  // Words left in the search are a product she asked for and nobody chose.
  if(typed){orderWrong({problems:[{field:'product',error:`لم يُختر منتج لكلمة «${typed}». يلزم اختياره أو مسح الكلمة.`}]});return;}
  // The button says that the summary is on its way; after a failure the press asks for it again, and says that nothing was created.
  const at=summaryState(orderDraft,state.data);
  if(at!=='ready'){if(at==='failed'){orderPrice({now:true});orderError(NO_TOTAL);}return;}
  // An answer about the number that comes now is too late to change what is being sent.
  if(orderDraft.known?.state==='asking'){orderDraft={...orderDraft,known:null};orderKnownPaint();}
  const snapshot=generation,modalSnapshot=modalGeneration,draft=orderDraft;busy=true;orderError('');
  // The same order in the same form, whatever else the draft learned meanwhile.
  const mine=()=>snapshot===generation&&modalSnapshot===modalGeneration&&orderDraft?.request===draft.request;
  const submit=orderForm().querySelector('[type="submit"]'),free=working(submit,'جارٍ الإنشاء…'),fields=orderForm().querySelector('.sheet-body');
  fields.inert=true;
  try{
    if(!await verifyAccess()||snapshot!==generation)return;
    // Kept as sent: if the page goes before the reply, the draft comes back with the same request id and says so.
    if(mine())orderDraft.sent=true;
    orderKeep();
    const id=await backend.submitAdminOrder(draft.request,draft.quote.revision,payload);
    if(snapshot!==generation)return;
    newOrders.forget();orderDraft=null;orderFrom=null;dirty=false;notify('أُنشئ الطلب.');
    await refreshAfterWrite('orders');
    if(snapshot===generation){if(state.data.orders.some(o=>o.id===id))await showOrder(id);else sheet.close();}
  }catch(e){
    free();
    if(mine()){
      if(!noAnswer(e)){orderDraft.sent=false;orderKeep();}
      if(/تغيّر السعر/.test(e.message||'')){
        // The summary is computed again by itself; the order waits for her to look at it.
        orderDraft={...orderDraft,quoted:'',request:crypto.randomUUID()};orderPrice({now:true});
        orderError('تغيّر السعر أو أجرة التوصيل، فأُعيد احتساب الملخص. تلزم مراجعته ثم إنشاء الطلب.');
      }else orderError(arabicError(e,'تعذّر إنشاء الطلب.'));
    }
  }finally{free();fields.inert=false;busy=false;}
}
// The record window's own unsaved work. A section adds its own with leaveGuard.add(name,{dirty,discard}).
leaveGuard.add('sheet',{scope:'sheet',dirty:()=>dirty||investWork.terms.dirty()||studioSide.dirty()||leaveGuard.dirty(sheet),discard(){sheet.querySelectorAll('form[data-unsaved]').forEach(leaveGuard.saved);if(orderForm())newOrders.forget();dirty=false;editor=null;investWork.terms.dismiss();studioSide.dismiss();}});
async function closeSheet(){if(busy)return;if(leaveGuard.dirty('sheet')&&!await leaveGuard.ask('sheet'))return;++modalGeneration;peerWork.dismiss();investWork.terms.dismiss();studioSide.dismiss();dirty=false;editor=null;shutSheet();}
// A record is closed first and then seen to go (console.css, data-motion=leave): the list behind it has the next press, the focus
// and the address back at once. The place it stood in goes with it at the end, or stays for the record that is opened meanwhile.
let goingTimer=0;
const sheetGoing=()=>!sheet.open&&/^leave/.test(sheet.dataset.motion||'');
function shutSheet(){
 const leave=calm()||!byHand()?'':phone()?(sheet.classList.contains('record')?'leave':''):sheet.classList.contains('docked')?'leave-dock':'';
 if(leave&&sheet.open){sheet.dataset.motion=leave;clearTimeout(settle.timer);clearTimeout(goingTimer);goingTimer=setTimeout(()=>sheetGone(goneRecord),200);}
 sheet.close();sheet.inert=!!leave;
}
let goneRecord=null;
function sheetGone(record){
 clearTimeout(goingTimer);if(sheet.open)return;
 if(sheetGoing())sheet.inert=false;
 delete sheet.dataset.motion;goneRecord=null;
 // A late close may see the rows of another list. Only the list that opened the record has a row to hold.
 const undock=()=>document.querySelector('.workspace')?.classList.remove('has-record');
 if(scrolledList===listPlace())holdList(record,undock);else undock();
 sheet.classList.remove('record','docked','nested','av-open');
}
async function managePractice(){
 const snapshot=generation;
 editor=null;dirty=false;openSheet(sheetHead('حسابات التدريب')+'<p class="padded">جارٍ قراءة الحسابات…</p>');
 const modal=modalGeneration;
 try{
  const users=await practiceAdmin({action:'users'});
  if(snapshot===generation&&modal===modalGeneration&&sheet.open){
   sheet.innerHTML=sheetHead('حسابات التدريب')+accountForm(users.users);
   sheet.querySelectorAll('[data-team-field] select').forEach(el=>el.required=true);
  }
 }catch(e){if(snapshot===generation&&modal===modalGeneration&&sheet.open)sheet.innerHTML=sheetHead('حسابات التدريب')+'<p class="padded" role="alert">'+E(arabicError(e))+'</p>';}
}
async function practiceAdmin(input){
 const session=generation,{data,error}=await client.auth.getSession();
 if(error||!data.session||session!==generation)throw Error('يلزم تسجيل الدخول مجددًا.');
 const result=await practice(input,data.session.access_token,gatedFetch);
 if(session===generation&&!['users','team-directory'].includes(input.action))backend.referenceWrite('practice');
 return result;
}
async function changePractice(input,control){
 if(busy)return;const modal=modalGeneration,free=working(control);busy=true;sheet.inert=true;
 try{
  await practiceAdmin(input);if(state.route==='staff')await loadTraining();if(modal===modalGeneration&&sheet.open){dirty=false;await managePractice();notify('حُفظ التغيير في بيئة التدريب.');}
 }catch(e){if(modal===modalGeneration&&$('practice-message'))$('practice-message').textContent=arabicError(e);}
 finally{free();busy=false;sheet.inert=false;}
}
// Another product of the family (or the box, or the sachet) from inside the studio: asks first when something typed here
// is unsaved, then opens it, on a given tab when the value names one ('id:media').
async function openFamilyProduct(value){
 const [id,tab]=String(value||'').split(':');if(!id||busy)return;
 if((dirty||investWork.terms.dirty()||studioSide.dirty())&&!await confirmAction('فتح منتج آخر؟','لديك تعديلات لم تُحفظ في هذا المنتج. يمكنك إكمالها أو فتح المنتج الآخر دون حفظها.','فتح دون حفظ'))return;
 investWork.terms.dismiss();studioSide.dismiss();dirty=false;
 await edit('product:'+id);
 if(tab&&studioForm()?.dataset.id===id)studioTab(tab);
}
// What each editor stands on; the plain ones are the forms alone. A receipt asks first about what the captain declared.
const EDITOR_FILES={product:'studio','new-product':'studio',collection:'catalogue',area:'delivery','area-bulk':'delivery','captain-areas':'areas',payment:'receipt','staff-phone':'new-order',
 'order-edit':'orders','order-captain':'orders','order-restore-captain':'orders','order-marketer':'orders'};
async function edit(value){
 if(!state.user||state.error&&held())return;
 if(!state.loaded)return notify('يلزم تحديث البيانات بنجاح قبل التعديل.',{kind:'error'});
 const [kind,id]=value.split(':'),part=EDITOR_FILES[kind]||'forms';
 if(!have(part))return need(part,()=>edit(value));
 dirty=false;
 if(kind==='limits'&&(!canRead('settings')||!canEdit('settings')))return;
 if(!mayWrite(sheet)){
  if(kind==='product'&&id&&canRead('catalogue')){
   const product=state.catalogue.data?.products.find(item=>item.id===id);
   if(product){editor=null;openSheet(productSheet(product,state.data),{at:{kind:'product',id}});attachProductSequence(id);}
  }
  return;
 }
 // With the captains and what each can take (console-captain-choice.js); a server that does not know them keeps the plain form.
 if(['order-captain','order-restore-captain'].includes(kind)&&canEdit('orders')&&orderSteps)return kind==='order-captain'?orderWork.move(id,shownButton('edit',value)):orderWork.restore(id);
 // With each captain's cash beside him (console-pickup-cash.js); a server that does not know it keeps the plain form.
 if(kind==='earn-assign'&&state.pickupCash.has!==false&&!(state.route==='pickups'&&(state.pickups.error||state.pickups.loading)))return assignPickup(id);
 if (kind === 'area' || kind === 'area-bulk') {
  editor=null;
  openSheet(sheetHead('إعداد المنطقة')+'<p class="padded" role="status">جارٍ تحميل إعدادات التغطية…</p>');
  const modal=modalGeneration, session=generation;
  const options=await loadCoverageOptions();
  if(!sheet.open || modal!==modalGeneration || session!==generation) return;
  const area=id ? options?.areas.find(row=>row.id===id) : null;
  if(!options || (id && !area)) {
   sheet.innerHTML=sheetHead('إعداد المنطقة')+'<p class="form-error padded" role="alert">'+E(state.coverageError||'تعذّر العثور على المنطقة. يلزم تحديث الخريطة.')+'</p>';
   return;
  }
  const context={options,area,bulk:kind==='area-bulk',province:state.filters.province||'',createId:crypto.randomUUID()};
  editor={kind,id:id||null,coverage:context};
  sheet.innerHTML=coverageEditor(context,state.data);
  const form=sheet.querySelector('#editor');
  updateCoverageEditor(form,context,state.data);
  (form.elements.name || form.querySelector('input'))?.focus();
  return;
 }
 if(kind==='captain-shamcash'){
  editor=null;openSheet(sheetHead('حساب شام كاش')+'<p class="padded" role="status">جارٍ تحميل الحساب…</p>');
  const modal=modalGeneration;
  try{state.data.paymentAccounts=await backend.rpc('admin_captain_payment_accounts');}catch(e){if(sheet.open&&modal===modalGeneration)sheet.innerHTML=sheetHead('حساب شام كاش')+'<p class="form-error" role="alert">'+E(arabicError(e,'تعذّر تحميل الحساب.'))+'</p>';return;}
  if(!sheet.open||modal!==modalGeneration)return;
 }
 if(kind==='payment'&&(state.loading||!state.data.balances.some(b=>b.captain_id===id&&Number(b.balance)>0)))return notify('يلزم تحديث كشف أرصدة الكباتن.',{kind:'info'});
 // The server refuses a receipt while the captain has declared payments or expenses still pending: show them first.
 if(kind==='payment'){
  const name=state.data.balances.find(b=>b.captain_id===id)?.name||state.data.captains.find(c=>c.id===id)?.name||'الكابتن',modal=modalGeneration;
  try{if(await requestsWork.gate(id,name))return;}catch(e){return failed(e,'تعذّر التحقق من طلبات الكابتن المعلقة. يمكن إعادة المحاولة.');}
  if(modal!==modalGeneration&&sheet.open)return;
 }
 if(kind==='team'||kind==='staff'){
  editor=null;openSheet(sheetHead('حسابات الفريق')+'<p class="padded">جارٍ تحميل الحسابات…</p>');
  const modal=modalGeneration,data=state.data;
  data.ownerSales=state.isOwner===true;
  await Promise.all([loadTeamDirectories(data),backend.reference('titles',()=>backend.rpc('sales_titles',{})).then(rows=>{data.salesTitles=rows;}).catch(()=>{data.salesTitles=null;})]);
  if(!sheet.open||modal!==modalGeneration||data!==state.data)return;
  if(kind==='team'&&id&&!Object.values(data.teamDirectories??{}).some(dir=>dir.teams.some(t=>t.id===id))){
   sheet.innerHTML=sheetHead('إعداد الفريق')+'<p class="form-error">تعذّر تحميل الفريق. يمكن إعادة التحديث.</p>';return;
  }
 }
 if((kind==='product'||kind==='new-product'||kind==='collection')&&!state.catalogue.data){editor=null;openSheet(sheetHead('المنتجات والأصناف')+'<p class="padded" role="status">جارٍ تحميل المنتجات والأصناف…</p>');const modal=modalGeneration;await loadCatalogue();if(!sheet.open||modal!==modalGeneration)return;}
 // The products of an order come with its details: a form opened before them would list none.
 if(kind==='order-edit'&&state.orders.details?.id!==id&&!findOrder(id)?.order_items){
  const modal=modalGeneration;
  try{
   const read=await backend.orderFull(id);
   if(modal!==modalGeneration||!sheet.open||editor)return;
   if(!state.orders.details&&wholeOrder(read))state.orders.details=read;
  }catch(e){return failed(e,'تعذّر تحميل منتجات الطلب. يمكن إعادة المحاولة.');}
 }
 editor={kind,id:id||null,createId:kind==='payment'||kind==='earn-adjust'||(!id&&['staff','new-product','team','warehouse','collection'].includes(kind))?crypto.randomUUID():null};
 if(['order-edit','order-captain','order-restore-captain','order-marketer'].includes(kind)){const o=findOrder(id),d=state.orders.details;state.data.orderEdit=d&&d.id===id?{...o,...d}:{...o,items:(o?.order_items||[])};if(!o)return;}
 if(kind==='sales-code'){
  const d=state.users.details;
  if(!d?.canFix||!state.isOwner||d.user_id!==id){editor=null;return;}
  editor.account=d;
 }
 if(kind==='staff-phone'||kind==='referral'){
  const d=state.users.details,x=d?.referrals?.find(row=>row.assignment_id===id&&row.active);
  if(!d?.user_id||d.role==='captain'||(kind==='staff-phone'?d.user_id!==id:!x||!canEdit(LEADERSHIP_ROUTE))){editor=null;return;}
  editor.account=d;editor.referral=x;
 }
 if(kind==='user-edit'){const [role,uid]=id.split('~'),d=state.users.details;state.data.userEdit=d&&d.role===role&&d.id===uid?d:{role,...state.users.result?.rows.find(r=>r.id===uid)};}
 if(kind==='captain-areas')editor.originalAreas=state.data.areas.filter(a=>a.captain_id===id&&coverageMode(a)==='delivery').map(a=>a.id);
 if(kind==='product'||kind==='new-product'){studioSide.dismiss();studioFiles=new Map();studioMode='card';openSheet(productStudio(kind,id,state.data,state.catalogue.data),{at:kind==='product'?{kind,id}:null});studioHead?.disconnect();const head=sheet.querySelector('.sheet-head');if(head)studioHead?.observe(head);studioRefresh();if(kind==='product')attachProductSequence(id);return;}
 if(kind==='collection'){openSheet(collectionForm(id,state.data,state.catalogue.data));return;}
 if(kind==='earn-assign'&&state.route==='pickups'&&(state.pickups.error||state.pickups.loading))return notify('يلزم تحديث سجل القبض قبل إعادة الإسناد.',{kind:'info'});
 const html=editForm(kind,id,{...state.data,within:kind==='payment'&&!!payingFor(id),userEdit:editor.account||state.data.userEdit,referral:editor.referral,pickupDirectory:pickupBook(id)||state.pickups.result});
 if(kind==='team'){
  sheet.innerHTML=html;
  const form=sheet.querySelector('form');
  if(!id){form.elements.manager_id.disabled=true;form.elements.deputy_id.disabled=true;}
  else {
   syncSalesParent(form,state.data.salesTitles);
   const item=cursor(state,'teams',id);
   if(item?.result.rows[item.index+1]&&canEdit('teams')){
    const next=document.createElement('button');next.type='submit';next.dataset.saveNext='';next.className='button secondary';
    next.textContent='حفظ والانتقال للتالي';form.querySelector('.sheet-footer')?.append(next);
   }
  }
  form.querySelector('#form-error').textContent=Object.values(state.data.teamDirectoryErrors||{}).join(' ');
  form.elements.name.focus();
 }else if(kind==='staff'){
  sheet.innerHTML=html;
  sheet.querySelector('#form-error').textContent=Object.values(state.data.teamDirectoryErrors||{}).join(' ');
  sheet.querySelector('[name=role]').focus();
 }else if(kind==='payment')openPayment(html);else openSheet(html);
 if(kind.startsWith('order-'))live.resume('order',id,liveOrder(id));
 if(kind==='limits'){
  const form=sheet.querySelector('#editor');
  syncSupervisorLimits(form);
  form.querySelector('[data-sp-fit]').addEventListener('click',()=>{
   if(busy||!canEdit('settings'))return;
   dirty=true;syncSupervisorLimits(form,{fit:true});
  });
 }
}
// An order in full comes in three reads; its journey and its edits are read again only when the order itself changed.
const wholeOrder=d=>!!d&&!Array.isArray(d)&&!!d.breakdown;
const orderParts=id=>[backend.orderTrace(id).catch(()=>null),backend.orderRevisions(id).catch(()=>null)];
const withParts=(d,trace,revisions)=>({...d,...(Array.isArray(revisions?.revisions)&&revisions.revisions.length?{revisions:revisions.revisions}:{}),...(trace&&!Array.isArray(trace)?{trace}:{})});
const drawOrder=(o,detail,options)=>orderSheet(o,state.data,detail,state.adminAi,canRead('orders'),{...options,next:canEdit('orders')?orderWork.place({...o,...detail}):'',
 postpone:canEdit('orders')&&orderSteps===true&&canPostpone({...o,...detail})});
/** The open order for the live sections: read again when a signal names it (console-live-view.js). */
function liveOrder(id,html=null,data=null){
 return {section:'orders',html,data,async read(before){
  const now=await backend.orderFull(id);
  if(!wholeOrder(now)||JSON.stringify(now)===JSON.stringify(before))return null;
  const detail=withParts(now,...await Promise.all(orderParts(id))),row={...findOrder(id),...now};
  return {data:now,html:drawOrder(row,detail),
   said:!before?'':[before.status!==now.status&&'الحالة الآن: '+(ORDER_STATES[now.status]?.[0]||now.status),
    (before.captain_id!==now.captain_id||before.captain!==now.captain)&&'الكابتن الآن: '+(now.captain||'بلا كابتن'),
    Number(before.total)!==Number(now.total)&&'الإجمالي الآن: '+money(now.total)].filter(Boolean).join(' · '),
   painted(){
    state.orders.details=detail;
    linkOrderProfiles(row);
   }};
 }};
}
let orderShown=0,orderReads=0;
// `again`: the order that is already open, after a decision or once it can be read. It changes where it stands, and the place
// being read stays under the eye. `from`: the order as a link or another list has just read it. An order that must be read before
// it opens: `known`, the order as it was last seen, opens at once instead; `still`, whether it is still wanted when it comes;
// `ready`, just before it opens.
async function showOrder(id,{again=false,from=null,known:seen=null,still=()=>true,ready}={}){
 if(!canRead('orders'))return false;
 if(!have('orders'))return need('orders',()=>showOrder(id,{again,from,known:seen,still,ready}),false);
 // Its steps are known also where the list of orders was never read («المؤجلة», the search, a link).
 void learnOrderSteps();
 const snapshot=generation, opening=modalGeneration,turn=++orderReads;
 if(editor||!sheet.open||!sameRecord(currentRecord,{kind:'order',id})||!sheet.querySelector('.order-sheet'))again=false;
 let o=from||findOrder(id)||seen;
 if(!o){try{o=await backend.orderFull(id);}catch{ return false; }}
 if(!o?.id||snapshot!==generation||opening!==modalGeneration||!still())return false;
 ready?.();
 // What the list knows and the details never move comes first; they fill in below it.
 const first=drawOrder(o,null,{opening:true}),passing=!again&&performance.now()-orderShown<400;
 if(!again){
  editor=null;dirty=false;state.orders.details=null;live.record('order',id,null);
  openSheet(first,{record:{kind:'order',id},passing});live.record('order',id,{section:'orders',opening:true});linkOrderProfiles(o,{passing});attachSequence('orders',id);
 }
 const modalSnapshot=modalGeneration,current=()=>snapshot===generation&&turn===orderReads&&sheet.open&&modalSnapshot===modalGeneration;
 orderShown=performance.now();
 // Quick steps from order to order read the one she stops at, not those she passes.
 if(passing){await new Promise(done=>setTimeout(done,160));if(!current())return true;if(stepHash)nav.mark(stepHash);numberLine.sync();}
 const draw=(html,o)=>{
  if(!again){if(!patchHTML(sheet,first,html))sheet.innerHTML=html;linkOrderProfiles(o);return;}
  const top=sheet.scrollTop,at=document.activeElement,stood=sheet.contains(at),key=focusKey(at?.closest('[data-action]'));
  const from=at?.getBoundingClientRect().top;
  if(!swapBelowBar(html))sheet.innerHTML=html;
  // What stands above the eye has its height again before the place is found.
  linkOrderProfiles(o);sheet.scrollTop=top;
  // The pressed action takes the focus again, under the finger or the pointer that pressed it; when it is gone, the order's
  // new state takes it.
  if(!stood||sheet.contains(document.activeElement))return;
  const same=key&&sheet.querySelector(`[data-action="${CSS.escape(key.action)}"][data-value="${CSS.escape(key.value)}"]`),to=same||sheet.querySelector('.detail-status');
  if(same)sheet.scrollTop+=same.getBoundingClientRect().top-from;else if(to)to.tabIndex=-1;
  to?.focus({preventScroll:true});
 };
 try{
  const parts=orderParts(id);
  let [read,trace,revisions]=await Promise.all([backend.orderFull(id).catch(()=>null),...parts]);
  const known=wholeOrder(read),detail=known?withParts(read,trace,revisions):{...await backend.orderDetails(id),...withParts({},null,revisions)};
  if(!current()||editor)return true;
  if(known)state.orders.details=detail;
  const html=drawOrder(known?{...o,...detail}:o,detail);
  draw(html,{...o,...detail});attachSequence('orders',id);
  if(known)live.record('order',id,liveOrder(id,html,read));
 }catch(e){
  if(!current()||editor)return true;
  state.orders.details=null;live.record('order',id,null);
  draw(drawOrder(o,undefined,{unread:arabicError(e,'يمكن إعادة المحاولة بعد قليل.')}),o);
  attachSequence('orders',id);
 }
 return true;
}
// An open order whose details did not come is read by itself once the lists were read again or the connection is back.
function rereadOrder(){const id=sheet.open&&!editor&&sheet.querySelector('[data-action="order-reread"]')?.dataset.value;if(id)void showOrder(id,{again:true});}
// Keep only the response for the current field, including when a team or account type changes.
let referralRead=0;
document.addEventListener('input',async e=>{
 const input=e.target;
 if(!input.matches('#editor[data-kind="staff"] [name="referral_code"]'))return;
 const read=++referralRead,box=input.form.querySelector('#referral-result');
 delete input.dataset.revision;delete input.dataset.checked;
 const value=input.value;
 $('form-error').textContent='';
 if(!/^[a-z][a-z0-9٠-٩۰-۹]{7}$/i.test(value.replace(/[\s\u200e\u200f\u202a-\u202e\u2066-\u2069-]/g,''))){
  box.textContent='رمز الإحالة 8 خانات تبدأ بحرف إنكليزي.';return;
 }
 box.textContent='جارٍ التحقق من رمز الإحالة…';
 try{
  const x=await backend.rpc('staff_referral_preview',{p_code:value});
  if(read!==referralRead||!input.isConnected||value!==input.value)return;
  box.textContent='صاحبة الرمز · '+x.holder_name+' ('+x.holder_label+') — المديرة '+x.manager_name+
   (x.deputy_name?' · النائبة '+x.deputy_name:' · بلا نائبة')+
   (x.holder==='deputy'?' · تتبادل المديرة والنائبة حصتيهما لهذا الفريق.':'');
  input.dataset.checked=value;input.dataset.revision=x.revision;
 }catch(error){
  if(read===referralRead&&input.isConnected)box.textContent=arabicError(error,'تعذّر التحقق. يمكن إعادة إدخال الرمز.');
 }
});
// thenProduct: the product to open in place of the saved one («حفظ والتالي»).
async function saveEditor(form,submitter,thenProduct=''){
 const sequence=submitter?.hasAttribute('data-save-next')&&editor?.kind==='team'?cursor(state,'teams',editor.id):null;
 const nextTeam=sequence?.result.rows[sequence.index+1]?.id;
 if(busy||!editor||!form.reportValidity()||!state.user||!mayWrite(sheet))return;
 // «بدون كابتن» is a choice too: nothing chosen is not the same.
 if(editor.said&&!form.querySelector('[name=captain_id]:checked'))return;
 if(held())return;
 const data=Object.fromEntries(new FormData(form));data.active=form.elements.active?.checked??true;
 if(editor.kind==='staff-phone'){
  const next=validateSyrianMobile(data.phone),confirm=validateSyrianMobile(data.confirm);
  const issue=!next.valid?phoneProblem(next):next.local===editor.account.phone?'المطلوب رقم مختلف عن الرقم الحالي.':
    !confirm.valid?phoneProblem(confirm):next.local!==confirm.local?'الرقمان غير متطابقين. يلزم التحقق من الرقم الجديد.':'';
  if(issue){showFieldErrors(form,[[form.elements[!next.valid||next.local===editor.account.phone?'phone':'confirm'],issue]]);return;}
  data.phone=next.local;
 }
 const trainingTeam=editor.kind==='staff'&&data.team_id?.startsWith('practice:');
 if(editor.kind==='staff'){
   if(data.role==='supervisor'&&!data.team_id){
    const input=form.elements.referral_code;
    if(!input?.dataset.revision||input.dataset.checked!==input.value){
     if(!showFieldErrors(form,[[input,'يلزم التحقق من رمز الإحالة وانتظار ظهور اسم صاحبته قبل الحفظ.']]))tellForm($('form-error'),'يلزم التحقق من رمز الإحالة وانتظار ظهور اسم صاحبته قبل الحفظ.');
     return;
    }
    data.referral_revision=input.dataset.revision;
   }
   data.phone=localPhone(data.phone);
   data.areas=new FormData(form).getAll('areas');
   data.previous_areas=Object.fromEntries([...form.querySelectorAll('[name=areas]:checked')].filter(el=>el.dataset.previous).map(el=>[el.value,el.dataset.previous]));
   if(!/^09[0-9]{8}$/.test(data.phone)){showFieldErrors(form,[[form.elements.phone,'رقم موبايل سوري من 10 أرقام يبدأ بـ09، أو ما يعادله بالصيغة الدولية.']]);return;}
   if(data.role==='captain'&&!data.areas.length){const text='يلزم اختيار منطقة توصيل واحدة على الأقل.';if(!showFieldErrors(form,[[form.querySelector('[name=areas]'),text]]))tellForm($('form-error'),text);return;}
 }
 const limits=editor.kind==='limits'&&syncSupervisorLimits(form,{submit:true});
 if(editor.kind==='limits'&&(!limits||!canEdit('settings')))return;
 let coverageRows;
 if (editor.coverage) {
  try { coverageRows=readCoverageEditor(form,editor.coverage); }
  catch(e) { const error=$('form-error'); tellForm(error,arabicError(e)); error.focus({preventScroll:true});return; }
 }
 const product=['new-product','product','price'].includes(editor.kind);
 // Read the studio's lists now: fields are disabled while saving and disabled fields leave the form data.
 const studioExtra=form.classList.contains('product-studio')?{tags:String(data.tags||'').split(/[,،]/).map(t=>t.trim()).filter(Boolean),collections:new FormData(form).getAll('collection_ids'),
  complements:[...form.elements.complement_ids.selectedOptions].map(o=>o.value),alternatives:[...form.elements.alternative_ids.selectedOptions].map(o=>o.value),archived:form.elements.archived.checked}:null;
 if(product){
   data.published=form.elements.published.checked;
   data.fx=form.elements.fx?.checked??false;
   // The server keeps no published product whose sale is stopped: said beside the two switches, not after a refusal.
   data.active=!(editor.id&&state.catalogue.data?.products.find(x=>x.id===editor.id)?.active===false);
   if(data.published&&!data.active){
     const text='البيع موقوف، ولا يُحفظ منتج موقوف وهو منشور. يلزم استئناف البيع أو إلغاء النشر، ثم الحفظ.';
     if(!showFieldErrors(form,[[form.elements.published,text]]))tellForm($('form-error'),text);
     return;
   }
 }
 if(editor.kind==='captain-areas'){
  const selected=new Set(new FormData(form).getAll('area_ids'));
  const previous=new Set(editor.originalAreas);
  data.add=[...selected].filter(id=>!previous.has(id));
  data.remove=[...previous].filter(id=>!selected.has(id));
 }
 for(const name of ['media_file','category_file','media_kind','media_source','media_alt','media_role','cover_file','collection_ids','complement_ids','alternative_ids','plink_mode','plink_pick'])delete data[name];
 // Options or a box link typed in the studio and not saved yet: saving the product would drop them.
 if(form.classList.contains('product-studio')&&studioSide.dirty()){const tab=studioSide.blocking(true);if(tab){studioTab('options');studioSide.blocking();}return;}
 // Investment terms edited in this sitting are checked before anything is sent, then saved right after the product.
 if(form.classList.contains('product-studio')){const wrong=investWork.terms.problem();if(wrong){studioTab('invest');investWork.terms.fail(wrong);return;}}
 const snapshot=generation,activeEditor={...editor},controls=[...form.querySelectorAll('input,textarea,select,button')],submit=submitter||form.querySelector('[type=submit]'),original=submit.innerHTML;
 busy=true;$('form-error').textContent='';form.setAttribute('aria-busy','true');const enabled=controls.filter(c=>!c.disabled);enabled.forEach(c=>c.disabled=true);submit.innerHTML=icon('arrows-clockwise')+'<span>جارٍ الحفظ…</span>';
 let saved=false,investNote='',redraw=null;
 try{
   if(!await verifyAccess()||snapshot!==generation)return;
   if(activeEditor.moved){redraw=await activeEditor.moved();if(redraw||snapshot!==generation)return;}
   const categoryFile=form.elements.category_file;
   if(categoryFile?.files.length){
     const file=categoryFile.files[0];
     if(!file.type.startsWith('image/'))throw Error('يلزم اختيار صورة للصنف.');
     data.image_url=await backend.uploadMedia(file);
     form.elements.image_url.value=data.image_url;
     categoryFile.value='';
   }
   if(product){
     data.media=[];
     if(studioExtra){
       await batchInspections.get(form);
       await Promise.all([...form.querySelectorAll('.studio-media')].map(row=>mediaInspections.get(row)));
       if(snapshot!==generation||!form.isConnected)return;
     }
     const rows=[...form.querySelectorAll('.media-editor-row')],uploads=rows.filter(r=>studioFiles.get(r)||r.querySelector('[name=media_file]').files.length).length,progress=$('media-progress');let done=0;
     if(rows.some(row=>row.querySelector('[name=media_file]')?.files?.length&&!studioFiles.has(row))&&studioExtra)throw Error('يلزم انتظار اكتمال قراءة الصور وإعادة الحفظ.');
     const prepared=studioExtra?await prepareGallery(form,pendingUrl,studioRefresh):null;
     if(snapshot!==generation||!form.isConnected)return;
     for(const row of rows){
       const kind=row.querySelector('[name=media_kind]').value;
       const source=row.querySelector('[name=media_source]');
       const alt=row.querySelector('[name=media_alt]').value.trim();
       const role=row.querySelector('[name=media_role]')?.value||'';
       const picker=row.querySelector('[name=media_file]'),pending=studioFiles.get(row),file=pending?.file||picker.files[0];
       let meta={thumb_url:row.dataset.thumb||'',width:row.dataset.width||'',height:row.dataset.height||'',bytes:row.dataset.bytes||'',mime:row.dataset.mime||''};
       if(file){
         if(kind==='spin360')throw Error('يلزم إدخال روابط إطارات 360° بالترتيب.');
         const info=pending?.info||await inspectMedia(file);
         if((kind==='video')!==(info.kind==='video'))throw Error('نوع الملف لا يطابق نوع الوسيط.');
         if(progress)progress.textContent='جارٍ رفع '+(++done)+' من '+uploads+'…';
         if(info.kind==='image'&&!info.thumb?.size)throw Error('تعذّر تجهيز الصورة المصغّرة. يمكن إعادة اختيار الصورة أو استخدام متصفح يدعم WebP.');
         const stored=await backend.uploadPicture(file);source.value=stored.url;
         meta={thumb_url:info.thumb?await backend.uploadMedia(info.thumb):'',width:stored.width||info.width||'',height:stored.height||info.height||'',bytes:stored.bytes,mime:stored.mime||info.mime};
         Object.assign(row.dataset,{savedSource:source.value,thumb:meta.thumb_url,width:meta.width,height:meta.height,bytes:meta.bytes,mime:meta.mime});
         picker.value='';if(pending?.url)URL.revokeObjectURL(pending.url);studioFiles.delete(row);delete row.dataset.pending;
       }
       const url=source.value.trim();
       if(!file&&url!==(row.dataset.savedSource??source.defaultValue).trim())meta={};
       data.media.push(kind==='spin360'?{kind,frames:url.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),alt,role}:{kind,url,alt,role,...meta});
     }
     if(snapshot!==generation||!form.isConnected)return;
     if(prepared?.value.blob&&progress)progress.textContent='جارٍ رفع غلاف المعرض…';
     await appendGallery(prepared,form,data,file=>backend.uploadMedia(file));
     if(snapshot!==generation||!form.isConnected)return;
     if(progress)progress.textContent='';
     if(studioExtra){Object.assign(data,studioExtra);if(data.archived&&data.published)throw Error('المنتج المؤرشف لا يُنشر؛ يلزم إلغاء النشر أو الأرشفة.');}
     await backend.saveProduct(activeEditor.id||activeEditor.createId,activeEditor.kind==='new-product',data);
     if(studioExtra)investNote=await investWork.terms.afterProductSaved(activeEditor.id||activeEditor.createId);
   }else if(trainingTeam)await practiceAdmin({action:'create',role:data.role,team_id:data.team_id.slice(9),name:data.name,phone:data.phone,password:data.password,
     province_name:form.elements.province_id.selectedOptions[0].textContent,margin:data.margin,previous_supervisor:data.previous_supervisor,request_id:activeEditor.createId});
   else if(activeEditor.kind==='staff'){
    if(data.role==='manager'&&state.isOwner){
     if(!data.sales_title)throw Error('يلزم تحديد المسمّى والمديرة العامة إن لزم.');
     await backend.rpc('sales_prepare_title',{p_request:activeEditor.createId,p_phone:data.phone,p_general:data.sales_title==='general'?null:data.sales_title});
    }
    await backend.createStaff(activeEditor.createId,data);
   }
   else if(activeEditor.kind==='staff-team')await backend.rpc('staff_assign_marketer',{p_user:activeEditor.id,p_team:data.team_id});
   else if(activeEditor.kind==='warehouse'){
    const captain=state.data.captains.find(c=>c.id===data.captain_id);
    if(!captain)throw Error('يلزم اختيار كابتن من القائمة.');
    if(captain.warehouse_id&&!await confirmAction('نقل الكابتن إلى المستودع الجديد؟',captain.name+' سيستلم طلباته الجديدة من '+data.name+'.','تأكيد النقل'))return;
    if(snapshot!==generation)return;
    await backend.rpc('create_console_warehouse',{p_id:activeEditor.createId,p_name:data.name,p_province:data.province_id,p_captain:captain.id,p_previous:captain.warehouse_id||null});
    state.stock.warehouse=activeEditor.createId;state.stock.tab='inventory';state.stock.offset=0;state.stock.page=null;
   }
   else if(activeEditor.kind==='team'){
    const [source,supervisor]=data.supervisor_id.split(':');
    const team={...data,supervisor_id:supervisor,manager_id:data.manager_id?.split(':')[1]||null,deputy_id:data.deputy_id?.split(':')[1]||null};
    const id=activeEditor.id||activeEditor.createId;
    if(source==='practice')await practiceAdmin({action:'save-team',id,...team});
    else await backend.rpc('save_sales_team',{p_id:id,p_data:team});
   }
   else if(activeEditor.kind==='checkout-settings')await backend.rpc('admin_save_checkout_settings',{p_door_enabled:form.elements.door_delivery_enabled.checked,p_door_fee:Number(data.door_delivery_fee||0),p_shamcash_enabled:null});
   else if(activeEditor.kind==='payment-settings'){
    const picked=(prefix,list)=>list.filter(m=>form.elements[prefix+m]?.checked);
    await backend.rpc('admin_save_payment_settings',{p_delivery:picked('delivery_',['cash','shamcash_cod','shamcash_prepaid']),p_shipping:picked('shipping_',['cash','shamcash_prepaid']),
     p_shipping_code:data.shipping_code.trim()||null,p_shipping_name:data.shipping_name.trim()||null});
   }
   else if(activeEditor.kind==='captain-shamcash')await backend.rpc('admin_save_captain_payment_account',{p_captain:activeEditor.id,p_code:data.code.trim(),p_name:data.account_name.trim()||null});
   else if(activeEditor.kind==='captain-areas')await backend.rpc('save_captain_areas',{p_captain:activeEditor.id,p_add:data.add,p_remove:data.remove});
   else if(activeEditor.coverage)await backend.rpc('admin_save_area_coverage',{p_areas:coverageRows});
   else if(activeEditor.kind==='collection'){
    const cover=form.elements.cover_file?.files[0];let coverUrl=data.cover_url||'';
    if(cover){const info=await inspectMedia(cover);if(info.kind!=='image')throw Error('يلزم اختيار صورة للغلاف.');coverUrl=await backend.uploadMedia(cover);}
    const iso=v=>v?new Date(v).toISOString():null;
    await backend.rpc('admin_save_collection',{p_id:activeEditor.id||activeEditor.createId,p_data:{name:data.name,kind:data.kind,description:data.description||'',position:Number(data.position||0),
     active:form.elements.active.checked,starts_at:iso(data.starts_at),ends_at:iso(data.ends_at),cover_url:coverUrl||null,product_ids:[...form.querySelectorAll('#col-items .col-item')].map(li=>li.dataset.product)}});
   }
   else if(activeEditor.kind==='order-edit'){
    // A free piece's row goes back with its line id (it stays, and follows its paid pieces); a removed one leaves alone.
    const lines=[...form.querySelectorAll('.oe-line:not([data-removed="1"])')].map(r=>({...(r.dataset.free==='1'?{item_id:r.dataset.item}:{}),product_id:r.querySelector('[name=oe_product]').value,qty:Number(r.querySelector('[name=oe_qty]').value),unit_price:r.querySelector('[name=oe_price]')?.value?Number(r.querySelector('[name=oe_price]').value):null}));
    const sold=lines.filter(l=>!l.item_id);
    if(!sold.length)throw Error('يلزم إبقاء منتج واحد على الأقل.');
    if(lines.some(l=>!l.product_id))throw Error('يلزم اختيار المنتج في كل بند.');
    if(new Set(sold.map(l=>l.product_id)).size!==sold.length)throw Error('المنتج مكرر؛ يلزم جمع كمياته في بند واحد.');
    if(lines.some(l=>!Number.isInteger(l.qty)||l.qty<1||l.qty>1000))throw Error('الكمية عدد صحيح بين 1 و1000.');
    const before=state.data.orderEdit||{};
    const items=lines.map(l=>l.unit_price==null?{product_id:l.product_id,qty:l.qty}:l);
    await backend.rpc('edit_order',{p_order:activeEditor.id,p_info:{name:data.customer_name.trim(),phone:data.customer_phone.trim(),address:data.customer_address.trim(),map_url:data.map_url.trim()},p_items:items});
    if((data.note||'').trim()!==(before.note||'').trim())await backend.orderAction(activeEditor.id,'note','',data.note);
   }
   else if(['order-captain','order-restore-captain'].includes(activeEditor.kind)){orderWork.give(activeEditor.id);await backend.rpc(
    activeEditor.kind==='order-restore-captain'?'admin_restore_reassign_order':'admin_order_reassign',{p_order:activeEditor.id,p_captain:data.captain_id,p_reason:data.reason.trim()});}
   else if(activeEditor.kind==='order-marketer'){if(!data.member_id)throw Error('يلزم اختيار المسوّقة الجديدة من نتائج البحث.');await backend.rpc('admin_order_change_marketer',{p_order:activeEditor.id,p_member:data.member_id,p_reason:data.reason.trim()});}
   else if(activeEditor.kind==='sales-code')await backend.rpc('sales_fix_referral',{p_user:activeEditor.id,p_code:data.code});
   else if(activeEditor.kind==='staff-phone')await backend.changeStaffPhone(activeEditor.id,activeEditor.account.phone,data.phone);
   else if(activeEditor.kind==='referral')await backend.rpc('admin_rotate_referral',{p_id:activeEditor.id,p_user:activeEditor.account.user_id,p_revision:activeEditor.referral.revision,p_code:data.code});
   else if(activeEditor.kind==='user-edit'){const [role,uid]=activeEditor.id.split('~');await backend.userUpdate(role,uid,{name:data.name.trim(),province_id:data.province_id||null});}
   else if(activeEditor.kind==='captain-password'){if(data.password!==data.confirm)throw Error('كلمتا المرور غير متطابقتين.');await backend.captainPassword(activeEditor.id,data.password);}
   else if(activeEditor.kind==='earn-adjust')await backend.earningsAdjust(activeEditor.createId,activeEditor.id,data.kind,Number(data.amount),data.reason);
   else if(activeEditor.kind==='earn-settings')await backend.earningsSettings({personal_orders_enabled:form.elements.personal_orders_enabled.checked,enabled:form.elements.enabled.checked,min:Number(data.min),note:data.note,manager_rate:Number(data.manager_rate),deputy_rate:Number(data.deputy_rate),fee:Number(data.fee)});
   else if(activeEditor.kind==='stock-hold-settings')await backend.stockHoldSettings(Number(data.lead_days),Number(data.transit_hours));
   else if(activeEditor.kind==='supply-cancel'){if(!(data.reason||'').trim())throw Error('يلزم كتابة سبب الإلغاء ليصل للكابتن.');await backend.supplyAction(activeEditor.id,'cancel',data.reason.trim());}
   else if(activeEditor.kind==='earn-assign')await backend.earningsAssign(activeEditor.id,data.captain_id||null);
   else if(activeEditor.kind==='payment'){
    // The balance goes only when the form offered the choice: a server before 20261205150000 has the four-argument function.
    const receipt={p_id:activeEditor.createId,p_captain:activeEditor.id,p_amount:data.amount,p_note:data.note.trim()};
    if(data.scope)receipt.p_scope=data.scope;
    await backend.rpc('receive_captain_payment',receipt);
   }
   else if(activeEditor.kind==='limits'){
    if(!canRead('settings')||!canEdit('settings'))return;
    await backend.save('limits',null,limits);
   }
   else await backend.save(activeEditor.kind,activeEditor.id,data);
   if(snapshot!==generation)return;
   if(activeEditor.account){
    saved=true;dirty=false;editor=null;
    const notice=activeEditor.kind==='staff-phone'?'تغيّر رقم الدخول بنجاح.':'حُفظ رمز الإحالة.';
    if(['referral','sales-code'].includes(activeEditor.kind)){leadership?.destroy();leadership=null;}
    if(state.route==='staff'&&form.isConnected)await Promise.all([showUser(activeEditor.account.id,notice),loadUsers()]);
    else notify(notice);
    return;
   }
   // A marketer created without a team is placed first; her invitation is then offered from her account sheet.
   const welcome=activeEditor.kind==='staff'&&!trainingTeam&&SALES_ROLES.includes(data.role)&&(data.role!=='marketer'||data.team_id)?{kind:'account',name:data.name,phone:data.phone}:null;
   if(welcome){saved=true;dirty=false;editor=null;notify('أُنشئ الحساب. يلزم إرسال طريقة الدخول إليه.');showInvite(welcome);if(state.route==='staff')await loadUsers();return;}
   if(thenProduct){
    // The file stays, still, until the list is read again; then the next one takes its place.
    saved=true;dirty=false;const c=state.catalogue;
    notify(investNote||`حُفظ «${(data.name||'').trim()||c.data?.products.find(p=>p.id===activeEditor.id)?.name||'المنتج'}».`,{key:'product-saved'});
    if(!state.loading)await refreshAfterWrite('catalogue');
    if(snapshot!==generation||!form.isConnected||!sheet.open)return;
    busy=false;
    if(c.error||!c.data?.products.some(p=>p.id===thenProduct)){editor=null;sheet.close();}
    else await stepProduct(thenProduct,savesOf);
    return;
   }
   const inside=activeEditor.kind==='payment'&&payingFor(activeEditor.id);
   if(inside){
    saved=true;dirty=false;editor=null;paying=null;bootStale=true;
    while(sheet.open&&sheetStack.length>inside.depth)await stepBack();
    if(snapshot===generation){busy=false;await captainWork.roundAgain(inside.round,data.amount);}
    return;
   }
   saved=true;dirty=false;editor=null;sheet.close();notify(investNote?investNote:activeEditor.said?activeEditor.said(data.captain_id):activeEditor.kind==='payment'?'سُجّل استلام الدفعة من الكابتن.':activeEditor.coverage?(activeEditor.coverage.bulk?'حُفظ إعداد المناطق المحددة.':'حُفظت المنطقة.'):
     activeEditor.kind==='staff'?'حُفظ حساب المستخدم.':activeEditor.kind==='captain-password'?'حُفظت كلمة المرور الجديدة. يلزم تسليمها للكابتن مباشرة.':'حُفظت التغييرات على الخادم.');
   if(activeEditor.kind==='captain-password'){}else if(state.loading){if(state.route==='staff')await loadUsers();}else await refreshAfterWrite(WRITE_SCOPE[activeEditor.kind]);
   if(nextTeam&&snapshot===generation&&state.route==='teams'&&!sheet.open&&!state.teams.loading&&!state.teams.error&&
    canRead('teams')&&state.teams.result?.rows.some(row=>row.id===nextTeam)){
    findByKey({action:'team-details',value:nextTeam})?.focus({preventScroll:true});
    await showTeam(nextTeam);
   }
   if(['order-edit','order-captain','order-restore-captain','order-marketer'].includes(activeEditor.kind)&&snapshot===generation&&findOrder(activeEditor.id))await showOrder(activeEditor.id);
 }catch(e){
  if(snapshot===generation&&activeEditor.said&&/تمت معالجة/.test(e.message)){saved=true;return void pickupGone('تمت معالجة طلب القبض');}
  if(snapshot===generation&&form.isConnected){const error=$('form-error');tellForm(error,arabicError(e,'تعذّر الحفظ. احتفظنا بتعديلاتك ويمكن إعادة المحاولة.'));if(activeEditor.coverage)error.focus({preventScroll:true});}}
 finally{if(snapshot===generation){busy=false;if(!saved&&form.isConnected){form.setAttribute('aria-busy','false');enabled.forEach(c=>c.disabled=false);submit.innerHTML=original;}redraw?.();}}
}
wireSearchKeys(command);
let searchServer=null,searchTimer,searchRead=0,searchWaits=false;
const searchDrawn={q:null,ids:[],due:new Set()}; // the orders that stood before the answer (heldOrders)
const ROLE_LABEL={captain:'كابتن',marketer:'مسوّقة',supervisor:'مشرفة',manager:'مديرة مبيعات',deputy:'نائبة'};
const ROLE_CALLED={captain:'الكابتن',marketer:'المسوّقة',supervisor:'المشرفة',manager:'مديرة المبيعات',deputy:'النائبة'};
const SEARCH_ORDERS=6; // the most that admin_search answers with
function serverResults(known){
 const r=searchServer;if(!r||r.query!==searchQuery)return [];
 return [...orderResults((r.orders||[]).map(o=>orderResult(o,known.find(k=>k.id===o.id)?.order)),r.ordersLeft??r.orders?.length>=SEARCH_ORDERS),
  ...(r.products||[]).map(p=>({type:'product',id:p.id,title:p.name,subtitle:'منتج',icon:'leaf'})),
  ...[...(r.people||[]),...(r.marketers||[])].map(p=>({type:'person',id:p.role+'~'+p.id,title:p.name,subtitle:(ROLE_LABEL[p.role]||p.role)+' · '+(p.phone||''),icon:'users-three',phone:p.phone,who:[ROLE_CALLED[p.role],p.name].filter(Boolean).join(' ')})),
  ...(r.statements||[]).map(p=>({type:'statement',id:p.person_type+'~'+p.id,title:p.name,subtitle:['كشف الحركات',ROLE_LABEL[p.role],p.team].filter(Boolean).join(' · '),icon:'wallet'})),
  ...[...(r.teams||[]),...(r.linkedTeams||[])].map(t=>({type:'team-row',id:t.code,teamId:t.id,title:(t.team_no?'#'+t.team_no+' · ':'')+t.name,subtitle:'فريق · '+t.code,icon:'users-three'}))];
}
function invalidateSearch(){
 clearTimeout(searchTimer);
 ++searchRead;
 searchServer=null;searchWaits=false;
}
command.addEventListener('close',()=>{if(!command.open)invalidateSearch();});
function queueSearch(){
 // Even an empty or too-short input supersedes a request that has already left the browser.
 invalidateSearch();
 const read=searchRead, raw=searchQuery, q=raw.trim(), session=generation;
 if(state.adsOnly||!state.user||(q.length<2&&searchNumber(q)===null))return;
 searchWaits=true;
 const current=()=>read===searchRead&&raw===searchQuery&&session===generation&&command.open&&
   state.user&&!state.adsOnly;
 searchTimer=setTimeout(async()=>{
  if(!current())return;
  try{
   const update=part=>{
    if(!current())return;
    searchServer={...searchServer,...part,query:raw};
    renderSearch();
   };
   // «طلب 5» asks for the order 5; everything else goes as it was typed. A number that finds no order is worth a second question.
   const asked=askedNumber(q),term=asked?'#'+asked:q,plain=asked??plainTyped(q);
   const found=r=>(searchNumber(term)===null?[r?.orders,r?.products,r?.people,r?.teams]:[r?.orders]).some(rows=>rows?.length);
   await Promise.all([
    (state.scoped?Promise.resolve(null):askAsTyped(term,text=>backend.search(text),found)).then(r=>{if(r&&!Array.isArray(r))update(r);}).catch(()=>update({incomplete:true})),
    relatedSearch(backend,plain,canRead,state.scoped?blankOrderFilters():null).then(update)
   ]);
   if(current()){searchWaits=false;renderSearch();}
  }catch{if(current()){searchWaits=false;renderSearch();$('search-results').insertAdjacentHTML('beforeend','<p role="status">تعذّر تحميل بعض النتائج.</p>');}}
 },250);
}
function orderIntent(){
 return state.user&&!state.scoped&&!state.adsOnly&&!state.partnerOnly&&canRead('orders')
  ? orderShortcut(searchQuery,state.data.areas||[]) : null;
}
// A command belongs to a section the account may write in, or to none.
const mayStart=(route,action)=>route===null?!(action==='notifications'&&state.scoped&&!notices.served()||action==='keys-help'&&phone()):canRead(route)&&canEdit(route);
/** The way to a result or a command, over whatever is open: unsaved work is asked about, and a window over the page closes.
    The record beside its list stays: its section decides what becomes of it. */
async function clearWay(){
 if(busy)return false;
 if(sheet.open&&!sheet.classList.contains('docked')){await closeSheet();if(!sheet.open)orderFrom=null;return !sheet.open;}
 return leaveGuard.ask('sheet');
}
/** Goes to the command's section and presses what its own button does there. */
async function startCommand(id){
 const c=commandResults('',mayStart).find(c=>c.id===id)||filterResults('',canRead).find(c=>c.id===id),session=generation;if(!c)return;
 // The two lists whose filters are kept start from this one alone.
 if(c.action==='order-view')return openOrders(QUICK_VIEWS.find(x=>x[0]===c.value)[2]);
 if(c.action==='cat-status')return openCatalogue({status:c.value});
 if(c.action==='stock-view')return openTarget({route:'stock',filter:{page:c.value,state:'short'}});
 if(c.route&&state.route!==c.route&&!await navigate(c.route))return;
 // The section says itself when its files do not come.
 if(c.route&&!have(partOf(c.route))){try{await bring(partOf(c.route));}catch{return;}if(session!==generation||state.route!==c.route||sheet.open)return;}
 // An account with some sections reads each one as it enters it: its form is drawn from what was read.
 if(c.route&&state.scoped&&!state.loaded){await entering;if(session!==generation||state.route!==c.route||!state.loaded||sheet.open)return;}
 const b=document.createElement('button');b.type='button';b.hidden=true;b.dataset.action=c.action;b.dataset.value=c.value;
 $('page').append(b);b.click();b.remove();
}
// What can be done with the ticked orders or the open record, by the names of its own buttons.
let searchSteps=new Map();
function stepsNow(){
 searchSteps=new Map(work.offers().map(r=>['list~'+r.id,{...r,run:()=>work.run(r.id)}]));
 if(sheet.open&&currentRecord&&!busy&&!dirty&&editor===null){
  const on=sheet.querySelector('#sheet-title')?.textContent.trim()||'السجل المفتوح',names=new Set([...searchSteps.values()].map(r=>r.title));
  for(const b of sheet.querySelectorAll(':is(.order-actions,.order-manage,.sheet-footer) .button[data-action]:not(:disabled,.console-permission-hidden)')){
   const title=b.textContent.trim(),key=focusKey(b);
   if(!title||names.has(title)||/^(close|order-more)$|-cancel$/.test(b.dataset.action))continue;
   names.add(title);
   searchSteps.set('open~'+searchSteps.size,{title,on,icon:b.querySelector('use')?.getAttribute('href').split('#')[1],
    run(){const now=b.isConnected?b:[...sheet.querySelectorAll('[data-action]')].find(x=>x.dataset.action===key.action&&(x.dataset.value||'')===key.value);clickInSheet=true;now?.click();}});
  }
 }
 return [...searchSteps].map(([id,r])=>({...r,id}));
}
function renderSearch(){
 const asked=askedNumber(searchQuery),sections=sectionResults(searchQuery,state.routes||ROUTES),asks=orderIntent(),
  // What the words themselves already ask for (console-presentation.js) is not offered a second time.
  commands=[...commandResults(searchQuery,mayStart),...filterResults(searchQuery,canRead).filter(f=>f.title!==asks?.title&&(f.action!=='stock-view'||hasRunout(state)))],steps=stepResults(searchQuery,stepsNow()),bare=!searchQuery.trim();
 const known=searchResults(state.data,asked??searchQuery),found=serverResults(known),answered=found.some(r=>r.type==='order');
 // Only the server knows whether an order is postponed: its orders take the place of what this page knew, once they are here,
 // and until then each line says that its appointment is not known yet.
 // Until then no more of them are shown than it can bring, so that no line goes away under the finger. «#15» is one order: here
 // it lists the numbers that begin so, all of them, because the orders themselves would open on the 15 alone.
 const near=rankNumber(known.map(r=>r.order?orderResult(r.order):r),searchQuery),held=answered?[]:near.filter(r=>r.type==='order'),shown=answered?[]:heldOrders(asked?held:held.slice(0,SEARCH_ORDERS),searchQuery,searchDrawn,searchWaits,searchServer?.incomplete);
 // Before a word is typed the first steps of what is open or ticked stand on top. Then a section comes before them, so that
 // Enter after «طلب» goes to the orders and changes none.
 const local=[...(bare?steps.slice(0,4):[]),...sections,...(bare?[]:steps),...commands,...near.filter(r=>r.type!=='order'),...orderResults(shown,held.length>shown.length)];
 const groups=groupSearch(local,rankNumber(settled(found,searchQuery,searchDrawn),searchQuery),canRead,asks,bare?'step':'');
 const box=$('search-results'),at=box.contains(document.activeElement)?document.activeElement:null,active=at&&(at.dataset.value||at.closest('.search-row')?.querySelector('button').dataset.value),call=at?.matches('a');
 // Nothing is «not found» before the server has answered, nor when it could not.
 box.innerHTML=searchMarkup(groups,icon,searchQuery)||(searchWaits?'':searchServer?.incomplete?readError('تعذّر إكمال البحث. يمكن إعادة المحاولة.','search-retry'):empty('لا نتائج مطابقة','يمكن البحث برقم الطلب أو الموبايل أو اسم الفريق أو القسم.'));
 box.dataset.result=bare||!groups.length?'':counted(box.querySelectorAll('.search-result').length,'نتيجة');
 if(searchWaits)box.insertAdjacentHTML('beforeend','<p class="search-wait" role="status">جارٍ البحث…</p>');
 else if(searchServer?.incomplete&&groups.length)box.insertAdjacentHTML('beforeend','<p class="padded" role="status">بعض مصادر البحث غير متاحة حاليًا.</p>');
 if(active){
  const row=[...box.querySelectorAll('button')].find(b=>b.dataset.value===active);
  (call&&row?.parentElement.querySelector('a')||row||$('global-search')).focus({preventScroll:true});
 }
}
async function openDirectoryProfile(role,id,query=''){
 if(!canRead('staff')||!USER_KINDS.some(([key])=>key===role&&key!=='training')||!id||busy||dirty)return;
 clearTimeout(usersTimer);
 if(sheet.open)sheet.close();
 if(await navigate('staff',{},{ready(){Object.assign(state.users,{role,query,offset:0,withoutTeam:false,details:null,result:null});}}))await showUser(id,'',role);
}
function openSearch(){if(!state.user||state.adsOnly||state.partnerOnly)return;invalidateSearch();searchQuery='';command.innerHTML=`<header class="command-header"><h2 id="command-title">بحث سريع</h2>${button('إغلاق البحث','search-close','','icon-button','x')}</header><label class="command-input">${icon('magnifying-glass')}<input id="global-search" type="search" autocomplete="off" placeholder="رقم طلب أو موبايل، اسم، قسم، إجراء…" aria-label="البحث في اللوحة"></label><div id="search-results"></div><footer>Enter لفتح النتيجة المحددة · ← للاتصال بصاحبها · Esc للإغلاق</footer>`;renderSearch();command.showModal();$('global-search').focus();}
function appearance(){
 if(sheet.open&&dirty)return;
 editor=null;dirty=false;
 openSheet(sheetHead('تخصيص اللوحة','تفضيلات شخصية لهذا الحساب على هذا المتصفح.')+
  `<form id="appearance-form">${presentationForm(displayPrefs,icon)}<footer class="sheet-footer">${button('رجوع','close','','secondary')}<button type="submit" class="button primary">تطبيق المظهر</button></footer></form>`);
 const form=$('appearance-form');
 form.addEventListener('change',()=>applyStyle(Object.fromEntries(new FormData(form))));
 // Preview affects presentation only. Cancel and Escape restore the last saved choice.
 sheet.addEventListener('close',()=>{if(!sheet.open||!form.isConnected)applyStyle(displayPrefs);},{once:true});
}
// The button that was pressed, or the one it stands behind on a phone («إجراءات أخرى»): it says that the work goes on.
const shownButton=(action,value)=>[...sheet.querySelectorAll(`[data-action="${action}"][data-value="${CSS.escape(value)}"],.order-manage>[data-action="order-more"]`)].find(b=>b.getClientRects().length)||null;
async function assign(id){const o=findOrder(id),a=state.data.areas.find(a=>a.id===o?.area_id);if(!o||!a||!areaReady(a,state.data)||busy||state.error)return;
 // It can be taken back, so it is done at once; a server without «تراجع» asks first. Either way the order stays open.
 if(orderSteps)return orderWork.assign(id,shownButton('assign',id));
 const snapshot=generation,asked=modalGeneration,seen={},captain=state.data.captains.find(c=>c.id===a.captain_id)?.name;
 const said=await ask({title:'إسناد الطلب #'+o.order_no+(captain?' إلى '+captain:'')+'؟',description:'يرتبط الطلب بكابتن المنطقة ومستودعه، مع حفظ الأسعار والأجرة. الإسناد لا يحجز مخزونًا.',label:'تأكيد الإسناد',busy:'جارٍ الإسناد…',
  failure:'تعذّر إسناد الطلب. يلزم تحديث الطلب والتحقق منه.',run:holding(doubted(async()=>{if(!await verifyAccess()||snapshot!==generation)return false;await backend.assign(id,a.captain_id);return true;},seen))});
 if(snapshot!==generation)return;
 if(!said?.result)return seen.lost?checkOrder(id,snapshot,asked):undefined;
 orderWork.give(id);notify('أُسند الطلب إلى كابتن المنطقة.');await refreshAfterWrite('orders');
 if(snapshot===generation&&sheet.open&&asked===modalGeneration)await showOrder(id,{again:true});
}
let stockRevision=0, stockTimer, productMovements=null, shownInvoice=null, packOpen=null;
const inventoryRoute=()=>['stock','invoices','transfers'].includes(state.route);
const transferRoute=()=>state.route==='transfers'||(state.route==='stock'&&state.stock.tab==='transfers');
const invoiceRoute=()=>state.route==='invoices'||(state.route==='stock'&&state.stock.tab==='invoices');
// «ينفد قريبًا» stands beside the directory of the warehouses (console-runout.js).
const runoutRoute=()=>state.route==='stock'&&!state.stock.warehouse&&state.stock.view==='runout';
const inWarehouse=id=>state.user&&state.route==='stock'&&state.stock.warehouse===id;

const listWarehouse=model=>(state.route==='stock'?state.stock.warehouse:model.warehouse)||null;
const invoiceQuery=()=>{const m=state.invoices;return {p_warehouse:listWarehouse(m),p_search:m.search,p_status:m.status,p_offset:m.offset,...sortQuery('invoices')};};
const transferQuery=()=>{const m=state.transfers;return {p_warehouse:listWarehouse(m),p_status:m.status,p_offset:m.offset,...sortQuery('transfers')};};
const sortQuery=list=>{const sort=sorts.param(list);return sort?{p_sort:sort}:{};};
// The question a page answers, whichever page and order of it: its lines never stand under another one (loadInventory).
const askedOf=(rpc,{p_offset,p_sort,...question})=>JSON.stringify([rpc,question]);
// A stock row is its product's.
const inventoryRows=page=>({...page,rows:page.rows.map(row=>row.id==null&&row.product_id?{id:row.product_id,...row}:row)});

function paintInventory({top:resetTop=false}={}) {
 const active=document.activeElement,spots=pagerSpots(),pressed=pagerFocus(active);
 const attr=['data-stock-search','data-invoice-search','data-runout-search','data-stock-field','data-invoice-field','data-transfer-field','data-runout-field'].find(a=>active?.hasAttribute(a));
 const previous=attr&&active.getAttribute(attr);
 const from=active?.selectionStart,to=active?.selectionEnd;
 // The view and the state that were pressed keep the keyboard, and the row of states its place on a phone.
 const tab=active?.closest?.('#page [data-action=runout-state],#page [data-action=stock-view]'),slid=$('page')?.querySelector('.ro-states')?.scrollLeft;
 const position=$('page')?.querySelector('.stock-data');
 const top=position?.scrollTop, left=position?.scrollLeft;
 render();
 settlePagers(spots);
 if(slid)$('page')?.querySelector('.ro-states')?.scrollTo({left:slid,behavior:'instant'});
 if(tab)$('page')?.querySelector(`[data-action="${tab.dataset.action}"][data-value="${tab.dataset.value}"]`)?.focus({preventScroll:true});
 const table=$('page')?.querySelector('.stock-data');
 // A new page starts at its first row; any other repaint keeps the table where she scrolled it.
 if(table&&top!=null){table.scrollTop=resetTop?0:top;table.scrollLeft=left;}
 if(resetTop)revealPaged($('page')?.querySelector('.paged'));
 restorePagerFocus(pressed);
 if(attr){
  const next=[...document.querySelectorAll('['+attr+']')].find(el=>el.getAttribute(attr)===previous);
  next?.focus({preventScroll:true});
  if(from!=null&&to!=null)next?.setSelectionRange?.(from,to);
 }
}

// paging: the page number a pager press asked for. The table on screen stays (dimmed) until that page arrives; a failed
// page keeps it and offers a retry of that page (pageError, failed), as the orders do. Lines that answer another question
// (a tab, a filter, a search) leave when the new one fails: the error stands in their place.
// «مسح البحث والفلاتر» of a list whose search and filters hide every row (noRows, console-views.js): the section's own fields go
// back to their first values and the list is read again.
function clearList(which){
 const models={stock:[state.stock,{search:'',category:'',availability:'all'}],runout:[state.runout,{search:'',category:'',warehouse:'',state:'short'}],invoices:[state.invoices,{search:'',warehouse:'',status:'all'}],transfers:[state.transfers,{warehouse:'',status:'all'}]};
 if(models[which]){const [model,blank]=models[which];clearTimeout(stockTimer);Object.assign(model,blank,{offset:0});void loadInventory();}
 else if(which==='products'){state.catalogue.filters={...state.catalogue.filters,search:'',status:'',category:'',collection:'',issue:'',tag:'',rank:'',availability:''};paintCatalogue();}
 else if(which==='teams'){const page=state.teams[state.teams.tab];if(page){page.query='';page.offset=0;paintTeams();}}
 else if(which==='users'){const u=state.users;clearTimeout(usersTimer);u.query=u.adminQuery='';u.withoutTeam=false;u.offset=0;if(u.role==='training'||u.role==='admin')paintUsers();else void loadUsers();}
 else if(which==='audit'){clearTimeout(auditTimer);state.audit.filters=blankAudit().filters;state.audit.offset=0;void loadAudit();}
 else if(which==='page'){clearTimeout(pageSearchTimer);state.query='';state.filters={};render();}
}
async function loadInventory({overview=false,quiet=false,paging=null}={}) {
 if(!state.user||!inventoryRoute())return;
 const revision=++stockRevision,session=generation,route=state.route;
 const stock=state.stock,inv=state.invoices,transfers=state.transfers;
 const invoices=invoiceRoute(),transferList=transferRoute(),runout=runoutRoute()?state.runout:null;
 const target=runout||(transferList?transfers:invoices?inv:stock);
 const warehouse=route==='stock'?stock.warehouse:target.warehouse;
 const current=()=>revision===stockRevision&&session===generation&&state.route===route;
 const field=target===stock&&stock.tab==='movements'?'movements':'page';
 let [rpc,params,offsetKey='offset']=runout?['admin_stock_runout',runoutQuery(runout)]:transferList?['stock_transfer_page',transferQuery()]:invoices?['inventory_invoice_page',invoiceQuery()]
  :!warehouse?[]:field==='movements'?['admin_inventory_movements',{p_warehouse:warehouse,p_offset:stock.movementOffset},'movementOffset']:stockRead(state);
 target.loading=true;if(invoices||transferList)void sorts.learn();
 if(!quiet){target.error='';target.paging=paging;target.pageError='';target.failed=null;}
 // The days of the warehouse on screen, read beside its list: the two are drawn together, so that nothing moves afterwards.
 let days=readDays({again:overview});
 if(!quiet)paintInventory();
 try{
  if(runout){
   // The warehouses say who stands in each, and whether this server has the rule.
   const [page,list]=await Promise.all([inventoryPage(rpc,params,runout,offsetKey,current),overview||!stock.warehouses?backend.directoryRead('warehouses'):null]);
   if(!current())return;
   if(list)stock.warehouses=list;
   // Its warehouse was not known before.
   await (days||readDays());if(!current())return;
   runout.page=page;
  }else if(route==='stock'&&(overview||!stock.warehouses)){
   const [list,attention]=await Promise.all([
    backend.directoryRead('warehouses'),
    state.scoped&&!warehouse?backend.stockAttention().catch(()=>null):null
   ]);
   if(!current())return;
   if(attention)state.data.stockAttention=attention;
   stock.warehouses=list;days??=readDays();
   if(target===stock&&field==='page'&&warehouse)[rpc,params]=stockRead(state);
  }
  if(!runout&&rpc){
   // Another list does not wait for them.
   const waits=rpc==='admin_stock_runout';if(days&&!waits)void days.then(()=>{if(current())paintInventory();});
   let [page]=await Promise.all([inventoryPage(rpc,params,target,offsetKey,current),waits?days:null]);
   if(!current())return;
   // A server without the days: this warehouse as it always was.
   if(waits&&stock.plain){[rpc,params]=stockRead(state);page=await inventoryPage(rpc,params,target,offsetKey,current);}
   if(current())target[field]=page;
  }
  if(current()){target.error='';target.pageError='';target.failed=null;}
 }catch(e){
  if(current()){
   // An older server: the warehouses as they always were, without a word.
   if(runout&&missingFunction(e)){Object.assign(runout,{missing:true,loading:false});stock.view='';return loadInventory({overview:true});}
   if((invoices||transferList)&&sorts.refused(e,transferList?'transfers':'invoices'))return loadInventory({overview,quiet,paging});
   const message=arabicError(e,'تعذّر تحميل البيانات.');
   if(target[field]&&(!rpc||target[field].asked===askedOf(rpc,params))){target.pageError=message;target.failed=paging;}
   else{target.error=message;target[field]=null;}
  }
 }
 finally{if(current()){const moved=paging&&!target.failed;target.loading=false;target.paging=null;paintInventory({top:!!moved});}}
}

// What the proposed transfer of a captain's warehouse is counted from, with the file that counts it (console-stock-days.js): read
// once when the warehouse is opened and `again` after what changes it. Without it the list stands as it is, and the button is the
// one of the low products. → a promise that never fails, or null when there is nothing to read.
function readDays({again=false}={}){
 const stock=state.stock,warehouse=fillTarget(state),held=stock.days?.warehouse===warehouse?stock.days:null;
 if(!warehouse||held&&!held.failed&&!again)return held?.reading||null;
 const days=stock.days={warehouse,draft:held?.draft||null,entry:held?.entry,loading:true,failed:false};
 return days.reading=Promise.all([bring('stock-days'),backend.lowStockDraft(warehouse)]).then(([,draft])=>{
  Object.assign(days,{entry:daysEntry,draft:draft?.max_cover==null?null:draft});
  if(draft&&draft.max_cover==null)stock.plain=true;
 }).catch(()=>{days.failed=true;days.draft=null;}).finally(()=>{days.loading=false;days.reading=null;});
}

// One page, stamped with the offset the server answered for (the pager reads it). A page past the end (the results
// shrank) lands on the last page that has rows.
async function inventoryPage(rpc,params,model,offsetKey,current) {
 const size=params.p_limit||STOCK_PAGE_SIZE,asked=askedOf(rpc,params),own=model===state.stock&&offsetKey==='offset'?stockPage:x=>x;
 const page=own(await backend.rpc(rpc,params));
 if(!Array.isArray(page?.rows))throw Error('تعذّر قراءة الصفحة من الخادم.');
 if(current()&&!page.rows.length&&params.p_offset&&page.total>0){
  const offset=lastOffset(page.total,size);
  model[offsetKey]=offset;
  const last=own(await backend.rpc(rpc,{...params,p_offset:offset}));
  if(!Array.isArray(last?.rows))throw Error('تعذّر قراءة الصفحة من الخادم.');
  return {...inventoryRows(last),offset,asked};
 }
 if(current()&&page.total===0)model[offsetKey]=0;
 return {...inventoryRows(page),offset:page.total===0?0:params.p_offset||0,asked};
}
// A pager press on an inventory table: the offset it asks for (from the page still loading when she presses again), or
// null when it would leave the results.
function pageMove(value,model,key,shown,size){
 if(!shown)return null;
 const from=model.loading&&model.paging?(model.paging-1)*size:(shown.offset??model[key]);
 const target=pageTarget(value,from,size,shown.total);
 if(target==null)return null;
 model[key]=target;
 return target/size+1;
}

async function exportInventoryRows(stock) {
 const rows=[];
 for(let offset=0;;offset+=200){
  const page=await backend.rpc('admin_inventory_page',stockQuery(stock,offset,200));
  if(!Array.isArray(page?.rows))throw Error('تعذّر تجهيز ملف الجرد.');
  rows.push(...page.rows);
  if(offset+page.rows.length>=page.total||!page.rows.length)return rows;
 }
}

function selectInventoryWarehouse(id) {
 state.transfers.offset=0;state.transfers.page=null;
 Object.assign(state.stock,{warehouse:id,tab:'inventory',offset:0,
  movementOffset:0,page:null,movements:null,error:'',packed:null});
 void loadInventory();
}

// «ينفد قريبًا»: a warehouse of a line opens at that product, and Back in its header returns to the list.
function runoutWarehouse(value){
 const [warehouse,id]=value.split(':'),row=runoutRow(state,id);if(!row)return;
 Object.assign(state.stock,{search:row.name.slice(0,120),category:'',availability:'all'});selectInventoryWarehouse(warehouse);
}
// The warehouses of a line unfold where they stand: nothing else is drawn again, and nothing is read.
function unfoldRunout(id,control){
 const {open}=state.runout,line=control.closest('tr'),on=!open.has(id);
 if(on){open.add(id);line.insertAdjacentHTML('afterend',underOf(state,id));}else{open.delete(id);if(line.nextElementSibling?.matches('[data-runout-under]'))line.nextElementSibling.remove();}
 line.classList.toggle('open',on);control.setAttribute('aria-expanded',String(on));
}
// A transfer of one product, to the warehouse that is short of it or to the one she chooses among them.
async function runoutTransfer(value){
 if(busy||state.error||!canEdit('transfers'))return;
 const [warehouse,id]=value.includes(':')?value.split(':'):['',value],session=generation,limit=state.runout.page?.threshold;let page=state.runout.page,row=runoutRow(state,id);if(!row)return;
 const title='مناقلة '+row.name;let modal=0;const current=()=>session===generation&&modal===modalGeneration&&sheet.open,say=(head,text)=>{sheet.innerHTML=sheetHead(title)+`<div class="sheet-body">${empty(head,text,'','','warehouse')}</div>`;sheet.querySelector('button')?.focus({preventScroll:true});};
 // The list of one warehouse does not say what the main one has.
 if(!page.warehouses.some(w=>w.main)){
  editor=null;dirty=false;openSheet(sheetHead(title)+'<p class="padded" role="status">جارٍ تجهيز البيانات…</p>');modal=modalGeneration;
  try{page=await backend.rpc('admin_stock_runout',{...runoutQuery({...blankRunout(),search:id,state:'all'})});}
  catch(e){if(current())sheet.innerHTML=sheetHead(title)+`<div class="sheet-body">${readError(arabicError(e),'runout-transfer:'+value)}</div>`;return;}
  if(!current())return;
  row=page.rows.find(r=>r.product_id===id)||{...row,warehouses:[]};
 }
 const only=warehouse||(state.runout.page.warehouses.length===1?state.runout.warehouse:''),to=fillable(row,page).filter(w=>!only||w.id===only),main=page.warehouses.find(w=>w.main),source=row.warehouses.find(w=>w.id===main?.id),name=w=>page.warehouses.find(x=>x.id===w.id)?.name||'';
 const captains=w=>state.data.captains.filter(c=>c.active&&c.warehouse_id===w.id).map(c=>c.name).join('، ');
 if(!to.length){if(!modal){openSheet(sheetHead(title));modal=modalGeneration;}say('لا كمية متاحة في المستودع الرئيسي','تخرج المناقلات منه وحده. يلزم إدخال الكمية بفاتورة شراء أولًا.');return;}
 if(to.length>1){
  editor=null;dirty=false;
  openSheet(sheetHead(title,`في المستودع الرئيسي ${counted(source.available,'قطعة','متاح')}. يلزم اختيار المستودع المطلوب تعبئته.`)+`<div class="sheet-body"><div class="low-stock-choices">${to.map(w=>`<button type="button" class="low-stock-choice" data-action="runout-transfer" data-value="${E(w.id+':'+id)}"><span class="round-icon ${w.available<1?'red':'amber'}">${icon('warehouse')}</span><span><b>${E(name(w))}</b><small>${E([captains(w),w.incoming?'في الطريق إليه '+N(w.incoming):''].filter(Boolean).join(' · '))}</small></span><span class="low-count">${w.available<1?'نافد':'المتاح '+N(w.available)}</span>${icon('caret-left')}</button>`).join('')}</div></div>`);
  sheet.querySelector('.low-stock-choice')?.focus({preventScroll:true});return;
 }
 const [at]=to;
 if(!captains(at)){openSheet(sheetHead(title));say('لا كابتن مرتبط بـ'+name(at),'المناقلة تُسند إلى كابتن مستودع الوجهة. يلزم ربط كابتن فعّال بالمستودع ثم إعادة المحاولة.');return;}
 editor=null;dirty=false;
 transferModal(null,at.id,{source_id:main.id,threshold:limit??page.threshold,total:1,note:'تعبئة المخزون المنخفض في '+name(at),
  items:[{product_id:id,name:row.name,qty:fillTo(at,limit??page.threshold),available:at.available,source_available:source.available}]});
}
function runoutInvoice(id){
 const row=runoutRow(state,id),page=state.runout.page;if(!row||!canEdit('invoices'))return;
 createInvoice(state.runout.warehouse||page.warehouses.find(w=>w.main)?.id||'',null,{id:row.product_id,name:row.name,code:row.code});
}

async function showProductMovements(id,offset=0) {
 const stock=state.stock,product=stock.page?.rows.find(row=>row.product_id===id);
 if(!product||!inWarehouse(stock.warehouse))return;
 editor=null;dirty=false;
 productMovements={id,offset};
 openSheet(sheetHead('حركات '+product.name)+'<p class="padded" role="status">جارٍ تحميل الحركات…</p>');
 const modal=modalGeneration;
 try{
  const page=await backend.rpc('admin_inventory_movements',{p_warehouse:stock.warehouse,p_product:id,p_offset:offset});
  if(modal!==modalGeneration||!sheet.open)return;
  productMovements.total=page?.total;
  sheet.innerHTML=sheetHead('حركات '+product.name)+`<div class="sheet-body">${movementTable(page,offset,'inventory-product-page')}</div>`;
  sheet.querySelector('button')?.focus({preventScroll:true});
 }catch(e){if(modal===modalGeneration&&sheet.open)sheet.innerHTML=sheetHead('تعذّر تحميل الحركات')+`<p class="padded" role="alert">${E(arabicError(e))}</p>`;}
}

// Opening boxes and assembling sachets by hand (admin_pack_action, stock write): a short sheet over the inventory.
// The list that says how long a product lasts does not carry the pair of a sachet and its box: it is read when it is asked for.
async function packPair(row,warehouse){
 if(row&&!row.pack&&row.openable!=null)row.pack=(await backend.rpc('admin_inventory_page',{p_warehouse:warehouse,p_search:row.product_id,p_category:null,p_state:'all',p_sort:'name',p_offset:0,p_limit:1}))?.rows?.[0]?.pack;
 return row;
}
async function openPack(value) {
 const [mode,id]=String(value).split(':'),stock=state.stock,row=stock.page?.rows.find(r=>r.product_id===id);
 if(!row||busy)return;
 if(!row.pack){
  const session=generation,opens=modalGeneration;
  try{await packPair(row,stock.warehouse);}catch(e){if(session===generation)notify(arabicError(e),{kind:'error'});return;}
  if(session!==generation||opens!==modalGeneration)return;
 }
 if(!row?.pack?.box||busy||!canEdit()||!inWarehouse(stock.warehouse))return;
 const w=stock.warehouses?.find(x=>x.id===stock.warehouse)||state.data.warehouses.find(x=>x.id===stock.warehouse);
 editor=null;dirty=false;
 openSheet(packSheet(row.pack,{mode:mode==='assemble'?'assemble':'open',warehouse:w?.name||'',product:id}));
 packOpen={product:id,pair:row.pack,warehouse:stock.warehouse,name:w?.name||'',modal:modalGeneration};
 const form=$('pack-form');if(!form)return;
 packSync(form,row.pack);
 const input=form.elements.boxes;
 if(!input.disabled&&!phone()){input.focus({preventScroll:true});input.select();}
}
// Up and down arrows step the count, as on a native number field.
document.addEventListener('keydown',e=>{
 if(!e.target.matches?.('#pack-boxes')||!['ArrowUp','ArrowDown'].includes(e.key))return;
 e.preventDefault();packStep(e.key==='ArrowUp'?1:-1);
});
function packStep(value) {
 const form=$('pack-form');if(!form||!packOpen||packOpen.modal!==modalGeneration)return;
 const mode=form.querySelector('[name=mode]:checked')?.value||'open',max=packMax(packOpen.pair,mode),input=form.elements.boxes,k=Number(input.value)||0;
 input.value=String(value==='max'?max:Math.min(max,Math.max(1,k+Number(value))));
 packSync(form,packOpen.pair);
 if(document.activeElement?.disabled||!document.activeElement?.closest('#pack-form'))input.focus({preventScroll:true});
}
// The pair's rows follow the answer at once; the list is read again quietly for the rest (its states and order).
function applyPackState(p) {
 for(const row of state.stock.page?.rows||[]){
  const role=row.product_id===p.box?.id?'box':row.product_id===p.sachet?.id?'sachet':'';
  if(!role)continue;
  const side=p[role];row.qty=Number(side.on_hand);row.available=Number(side.free);row.reserved=Math.max(0,row.qty-row.available);row.pack={...p,role};
 }
}
async function savePack(form) {
 if(busy||!canEdit()||!packOpen||packOpen.modal!==modalGeneration)return;
 const open=packOpen,k=packSync(form,open.pair);
 if(k==null){form.elements.boxes.focus({preventScroll:true});return;}
 const mode=form.dataset.mode,snapshot=generation,submit=form.querySelector('[data-pack-submit]'),original=submit.innerHTML,body=form.querySelector('.pack-body'),error=form.querySelector('[data-pack-error]');
 busy=true;form.setAttribute('aria-busy','true');submit.disabled=true;submit.classList.add('is-busy');submit.innerHTML=icon('arrows-clockwise')+'<span>جارٍ التنفيذ…</span>';error.textContent='';body.inert=true;
 try{
  const result=await backend.packAction(open.warehouse,open.product,mode,k);
  if(snapshot!==generation)return;
  busy=false;
  const p=result?.box&&result?.sachet?result:open.pair;
  applyPackState(p);
  state.stock.packed={id:open.product,pair:open.product===p.box.id?p.sachet.id:p.box.id,at:performance.now()};
  packOpen=null;sheet.close();
  paintInventory();
  notify(packDone(mode,k,p,open.name));
  void loadInventory({quiet:true});
 }catch(e){
  if(snapshot!==generation)return;
  busy=false;
  if(!form.isConnected)return;
  form.setAttribute('aria-busy','false');body.inert=false;submit.classList.remove('is-busy');submit.innerHTML=original;
  error.textContent=arabicError(e,'تعذّر تنفيذ العملية على العلب. يمكن إعادة المحاولة.');
  packSync(form,open.pair);form.elements.boxes.focus({preventScroll:true});
  // The numbers may have moved (another order reserved stock): read the list again and let the sheet follow it.
  await loadInventory({quiet:true});
  const row=await packPair(state.stock.page?.rows.find(r=>r.product_id===open.product),open.warehouse).catch(()=>null);
  if(row?.pack&&packOpen===open&&open.modal===modalGeneration&&form.isConnected){open.pair=row.pack;packPaint(form,row.pack);packSync(form,row.pack);}
 }finally{if(snapshot===generation)busy=false;}
}

function createInvoice(warehouse,corrects=null,product=null) {
 if(!have('stock'))return void need('stock',()=>createInvoice(warehouse,corrects,product));
 if(!state.user||busy||!inventoryRoute())return;
 editor=null;dirty=false;
 const session=generation;
 editStockInvoice({sheet,show:openSheet,client,backend,verify:verifyAccess,warehouse,corrects,product,
  warehouses:state.data.warehouses,captains:state.data.captains,owner:state.user.id,
  dirty:value=>{if(session===generation)dirty=value;},lock:value=>{if(session===generation)busy=value;},
  onSaved:async id=>{
   if(session!==generation)return;
   notify('تم تسجيل الفاتورة للمراجعة.');
   await Promise.all([showStockInvoice(id),loadInventory({overview:true})]);
  }});
}

/** The open invoice and the open transfer for the live sections (console-live-view.js). */
const liveInvoice=(id,data)=>({section:'invoices',html:invoiceDetails(data),data,async read(before){
 const now=await backend.rpc('inventory_invoice_details',{p_id:id});
 if(JSON.stringify(now)===JSON.stringify(before))return null;
 return {data:now,html:invoiceDetails(now),said:before.status!==now.status?'الحالة الآن: '+invoiceStates[now.status][0]:'تغيّر مخزون منتجاتها',painted(){shownInvoice=now;},
  settled:before.status==='pending'&&now.status!=='pending'?{title:'صدر قرار لهذه الفاتورة: '+invoiceStates[now.status][0],why:'لم يعد اعتمادها أو رفضها ممكنًا من هنا.',keep:'متابعة القراءة',closes:'[data-invoice-approve],[data-invoice-refresh],[data-invoice-reject] [type=submit]'}:null};
}});
const liveTransfer=(id,data,follow)=>({section:'transfers',html:transferDetails(data),data,async read(before){
 const now=await backend.rpc('stock_transfer_details',{p_id:id});
 if(JSON.stringify(now)===JSON.stringify(before))return null;
 return {data:now,html:transferDetails(now),said:before.status!==now.status?'الحالة الآن: '+transferStatus(now.status):'',painted(){follow(now);}};
}});
async function showStockInvoice(id) {
 if(!have('stock'))return need('stock',()=>showStockInvoice(id));
 editor=null;dirty=false;shownInvoice=null;live.record('invoice',id,null);
 openSheet(sheetHead('تفاصيل الفاتورة')+'<p class="padded" role="status">جارٍ تحميل الفاتورة…</p>');
 const modal=modalGeneration,session=generation;
 try{
  const invoice=await backend.rpc('inventory_invoice_details',{p_id:id});
  if(modal!==modalGeneration||session!==generation||!sheet.open)return;
  shownInvoice=invoice;
  drawInvoiceDetails({sheet,invoice,client,backend,verify:verifyAccess,onRefresh:showStockInvoice,
   lock:value=>{if(session===generation)busy=value;},
   onDecision:async (invoiceId,approved)=>{
    if(session!==generation)return;
    notify(approved?'اعتمدت الفاتورة وحُدّث المخزون.':'تم رفض الفاتورة.');
    await Promise.all([showStockInvoice(invoiceId),loadInventory({overview:true}),loadPendingCaptainInvoices()]);
   }});
  live.record('invoice',id,liveInvoice(id,invoice));
 }catch(e){
  if(modal===modalGeneration&&sheet.open)sheet.innerHTML=sheetHead('تعذّر تحميل الفاتورة')+`<p class="padded" role="alert">${E(arabicError(e))}</p>`;
 }
}

function transferModal(record=null,warehouse='',prefill=null) {
 if(!have('stock'))return void need('stock',()=>transferModal(record,warehouse,prefill));
 const session=generation;
 let modal;
 const drawn=drawTransfer({sheet,data:state.data,rpc:(name,args)=>backend.rpc(name,args),
  show:html=>{openSheet(html,{at:record?{kind:'transfer',id:record.id}:null});modal=modalGeneration;},verify:verifyAccess,
  dirty:value=>{if(session===generation)dirty=value;},lock:value=>{if(session===generation)busy=value;},
  isCurrent:()=>session===generation&&modal===modalGeneration&&sheet.open,
  openDetails:showStockTransfer,onForm:id=>live.resume('transfer',id),leave:()=>leaveGuard.ask('sheet'),
  onSaved:async id=>{
   notify('حُفظت المناقلة على الخادم.');
   await Promise.all([showStockTransfer(id),loadInventory({overview:true})]);
  }},record,warehouse,prefill);
 if(record)live.record('transfer',record.id,liveTransfer(record.id,record,drawn.follow));
}

// A transfer draft for the low products of a captain warehouse, from the main warehouse. Without a warehouse (the
// home card) the administrator first picks one of the warehouses that have low products.
async function lowStockTransfer(warehouse='') {
 if(!have('stock'))return need('stock',()=>lowStockTransfer(warehouse));
 const session=generation;
 editor=null;dirty=false;
 // The proposal waits in its own size, so that its window does not grow when it comes.
 openSheet(warehouse&&state.stock.days?.draft?sheetHead('مناقلة مقترحة')+`<div class="restock">${daysWait(6)}</div>`
  :sheetHead('مناقلة للمخزون المنخفض',warehouse?'':'يلزم اختيار مستودع الكابتن المطلوب تعبئته من المستودع الرئيسي.')+'<p class="padded" role="status">جارٍ تجهيز البيانات…</p>');
 const modal=modalGeneration,current=()=>session===generation&&modal===modalGeneration&&sheet.open;
 try{
  if(!warehouse){
   const list=(await backend.directoryRead('warehouses')).filter(w=>!w.main&&Number(w.low)>0);
   if(!current())return;
   sheet.innerHTML=sheetHead('مناقلة للمخزون المنخفض','يلزم اختيار مستودع الكابتن المطلوب تعبئته من المستودع الرئيسي.')+`<div class="sheet-body">${list.length?`<div class="low-stock-choices">${list.map(w=>`<button type="button" class="low-stock-choice" data-action="transfer-low" data-value="${E(w.id)}"><span class="round-icon amber">${icon('warehouse')}</span><span><b>${E(w.name)}</b><small>${E([w.captains,w.province].filter(Boolean).join(' · ')||'بلا كابتن مرتبط')}</small></span><span class="low-count"><b>${w.low}</b> منخفض أو نافد</span>${icon('arrow-left')}</button>`).join('')}</div>`:empty('لا مستودعات كباتن فيها نقص','كل منتجات مستودعات الكباتن فوق حد المنخفض الآن.','','','check-circle')}</div>`;
   sheet.querySelector('button.low-stock-choice,button')?.focus({preventScroll:true});
   return;
  }
  const draft=await backend.lowStockDraft(warehouse);
  if(!current())return;
  if(draft.max_cover!=null){
   await bring('stock-days');if(!current())return;
   let shown;
   openProposal(draft,{sheet,show:html=>{openSheet(html);shown=modalGeneration;},rpc:(name,args)=>backend.rpc(name,args),verify:verifyAccess,isCurrent:()=>session===generation&&shown===modalGeneration&&sheet.open,
    lock:on=>{if(session===generation)busy=on;},dirty:on=>{if(session===generation)dirty=on;},
    saved:async id=>{notify('حُفظت المسودة. لا يُحجز شيء قبل التجهيز.');await Promise.all([showStockTransfer(id),loadInventory({overview:true})]);}});
   return;
  }
  const problem=!draft.items?.length?['لا منتجات منخفضة في '+draft.warehouse,'كل منتجات هذا المستودع فوق حد المنخفض الآن.']
   :!draft.captains?.length?['لا كابتن مرتبط بـ'+draft.warehouse,'المناقلة تُسند إلى كابتن مستودع الوجهة. يلزم ربط كابتن فعّال بالمستودع ثم إعادة المحاولة.']
   :!draft.source_id?['لا مستودع رئيسي','يلزم تحديد المستودع الرئيسي قبل إنشاء المناقلات.']:null;
  if(problem){sheet.innerHTML=sheetHead('مناقلة للمخزون المنخفض')+`<div class="sheet-body">${empty(problem[0],problem[1],'','','warehouse')}</div>`;sheet.querySelector('button')?.focus({preventScroll:true});return;}
  transferModal(null,warehouse,{source_id:draft.source_id,threshold:draft.threshold,total:draft.total,
   note:'تعبئة المخزون المنخفض في '+draft.warehouse,
   items:draft.items.map(i=>({product_id:i.product_id,name:i.name,qty:i.suggested,available:i.available,source_available:i.source_available}))});
 }catch(e){
  if(current())sheet.innerHTML=sheetHead('تعذّر تجهيز المناقلة')+`<div class="sheet-body"><p role="alert">${E(arabicError(e))}</p>${button('إعادة المحاولة','transfer-low',warehouse)}</div>`;
 }
}

// The agent hands off to the same records the administrator can open from the console.
async function openAdminAiSource(link,response,view){
 if(busy||!view.current())return;
 const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
 const latest=async()=>{
  if(!await verifyAccess()||!view.current())throw Error('تعذّر التحقق من الحساب');
 };
 const leave=async(closeRecord=false)=>{
  if(sheet.open&&(closeRecord||dirty||investWork.terms.dirty()||studioSide.dirty())){
   await closeSheet();
   if(sheet.open)return false;
  }
  return view.leave();
 };
 switch(link.kind){
  case 'open-report':
   if(!state.isOwner||!ROUTES.some(([route])=>route===link.route))throw Error('مصدر غير متاح');
   await latest();
   if(await leave(true))navigate(link.route);
   return;
  case 'orders-waiting':
  case 'orders-stale':
  case 'orders-pricing': {
   const filters={'orders-waiting':{statuses:['waiting']},'orders-stale':{stale:true},'orders-pricing':{statuses:['pricing']}};
   if(await leave(true))openOrders(filters[link.kind]);
   return;
  }
  case 'stock-holds':
  case 'stock-requests': {
   const stock=await backend.stockAttention();
   if(!stock)throw Error('تعذّر تحديث التوريد');
   if(view.current()&&await leave(true)){
    state.data.stockAttention=stock;
    state.stock.supplyTab=link.kind==='stock-holds'?'holds':'requests';
    Object.assign(state.stock,{view:'',warehouse:''});
    navigate('stock');
    requestAnimationFrame(()=>$('supply-panel')?.scrollIntoView({block:'start'}));
   }
   return;
  }
  case 'open-order':
   if(!uuid(link.id))throw Error('مرجع الطلب غير صالح');
   if(currentRecord?.kind==='order'&&currentRecord.id===link.id&&sheet.open){view.leave();return;}
   await latest();
   if(await leave()&&!await showOrder(link.id))notify('تعذّر فتح الطلب الآن.',{kind:'error'});
   return;
  case 'open-decision':
  case 'review-reply': {
   if(!uuid(link.id))throw Error('مرجع طلب القرار غير صالح');
   const decision=await backend.rpc('admin_decision_detail',{p_id:link.id});
   if(!view.current())return;
   if(link.kind==='review-reply'&&(!decision?.can_draft||decision.order_id!==response.order?.id)){
    const refreshed=await backend.adminAi({action:'reply',reference:response.order.id});
    view.update(refreshed);return;
   }
   if(!decision||decision.id!==link.id)throw Error('طلب القرار غير موجود');
   if(!have('captains')){await bring('captains');if(!view.current())return;}
   if(await leave(true))captainWork.showDecision(decision);
   return;
  }
  case 'transfer-picker':
   if(await leave(true))await lowStockTransfer();
   return;
  case 'review-transfer': {
   if(!uuid(link.order))throw Error('مرجع الطلب غير صالح');
   const fresh=await backend.adminAi({action:'transfer',reference:link.order});
   if(!view.current())return;
   if(JSON.stringify(fresh.draft)!==JSON.stringify(response.draft)){view.update(fresh);return;}
   const d=fresh.draft;
   if(!d||d.kind!=='transfer'||!uuid(d.from)||!uuid(d.to)||!d.items?.length)throw Error('مسودة غير متاحة');
   if(!state.data.warehouses.some(w=>w.id===d.from)||!state.data.warehouses.some(w=>w.id===d.to)){
    const warehouses=await backend.read('warehouses');
    if(!view.current())return;
    state.data.warehouses=warehouses;
   }
   if(await leave(true)){
    editor=null;dirty=false;
    transferModal(null,d.to,{source_id:d.from,orderNumber:fresh.order.number,note:'توريد للنقص المسجّل على الطلب #'+fresh.order.number,
     items:d.items.map(i=>({...i,available:null}))});
   }
   return;
  }
 }
}

async function showStockTransfer(id,{read=null}={}) {
 if(!have('stock'))return need('stock',()=>showStockTransfer(id,{read}));
 const session=generation;
 editor=null;dirty=false;live.record('transfer',id,null);
 openSheet(sheetHead('تفاصيل المناقلة')+'<p class="padded" role="status">جارٍ تحميل المناقلة…</p>',{record:{kind:'transfer',id}});
 const modal=modalGeneration;
 try{
  const record=read||await backend.rpc('stock_transfer_details',{p_id:id});
  if(session===generation&&modal===modalGeneration&&sheet.open)transferModal(record);
 }catch(e){
  if(session===generation&&modal===modalGeneration&&sheet.open){
   sheet.innerHTML=sheetHead('تعذّر تحميل المناقلة')+`<div class="sheet-body"><p role="alert">${E(arabicError(e))}</p>
    ${button('إعادة المحاولة','transfer-view',id)}</div>`;
  }
 }
}

async function quickCountAction(action,value) {
 const stock=state.stock, q=state.data.stockAttention?.quick_count, session=generation;
 if(state.route!=='stock'||stock.warehouse||stock.savingQuick||!canEdit('stock')||!q)return;
 const current=()=>session===generation&&stock===state.stock;
 stock.quickError='';
 // Each press draws other buttons: the keyboard goes on from the one that took its place.
 const next=()=>document.activeElement===document.body&&document.querySelector('#page :is([data-action=inventory-quick-cancel],[data-action=inventory-quick-ask],[data-action=inventory-quick-save])')?.focus({preventScroll:true});
 if(action==='inventory-quick-cancel'){stock.confirmQuick=null;paintInventory();next();return;}
 if(Number(value)!==q.revision){stock.confirmQuick=null;paintInventory();return;}
 if(action==='inventory-quick-ask'){stock.confirmQuick=q.revision;paintInventory();$('page')?.querySelector('[data-action=inventory-quick-cancel]')?.focus({preventScroll:true});return;}
 if(action!=='inventory-quick-save'||(q.enabled&&stock.confirmQuick!==q.revision))return;
 stock.savingQuick=true;stock.confirmQuick=null;paintInventory();
 try{
  const result=await backend.rpc('admin_set_captain_quick_count',{p_enabled:!q.enabled,p_revision:q.revision});
  if(!current())return;
  if(result?.enabled!==!q.enabled||result.revision!==q.revision+1)throw Error('تعذّر تأكيد حالة العدّ السريع.');
  const attention=state.data.stockAttention;
  if(attention&&!(attention.quick_count?.revision>result.revision))attention.quick_count=result;
  notify(result.enabled?'فُعّل العدّ السريع للكباتن.':'أُوقف العدّ السريع وأُخفي عن الكباتن.');
 }catch(e){
  if(!current())return;
  stock.quickError=arabicError(e,'تعذّر حفظ إعداد العدّ السريع. يمكن إعادة المحاولة.',{write:true});
  const fresh=await backend.stockAttention().catch(()=>null);
  if(current()&&fresh)state.data.stockAttention=fresh;
 }finally{
  if(current()){stock.savingQuick=false;if(state.route==='stock'&&!stock.warehouse){paintInventory();next();}}
 }
}

async function inventoryClick(action,value,control=null) {
 if(action.startsWith('inventory-quick-'))return quickCountAction(action,value);
 const stock=state.stock,inv=state.invoices,transfers=state.transfers;
 const delta=value==='next'?STOCK_PAGE_SIZE:-STOCK_PAGE_SIZE;
 let paging=null;
 switch(action){
  case 'inventory-warehouse': selectInventoryWarehouse(value);return;
  case 'stock-view': Object.assign(stock,{view:value==='runout'?'runout':'',warehouse:''});return loadInventory({overview:!value});
  case 'stock-short': Object.assign(stock,{tab:'inventory',search:'',category:'',availability:'short',offset:0});break;
  case 'runout-state': if(!RUNOUT_STATES.includes(value)||value===state.runout.state)return;clearTimeout(stockTimer);Object.assign(state.runout,{state:value,offset:0});break;
  case 'runout-page': if(!(paging=pageMove(value,state.runout,'offset',state.runout.page,RUNOUT_SIZE)))return;break;
  case 'runout-open': return unfoldRunout(value,control);
  case 'runout-warehouse': return runoutWarehouse(value);
  case 'runout-transfer': return runoutTransfer(value);
  case 'runout-invoice': return runoutInvoice(value);
  case 'inventory-tab':
   if(!['inventory','movements','invoices','transfers'].includes(value))return;
   stock.tab=value;stock.error='';inv.page=null;inv.offset=0;transfers.page=null;transfers.offset=0;
   break;
  case 'inventory-page': if(!(paging=pageMove(value,stock,'offset',stock.page,stock.pageSize||STOCK_PAGE_SIZE)))return;break;
  case 'inventory-move-page': if(!(paging=pageMove(value,stock,'movementOffset',stock.movements,STOCK_PAGE_SIZE)))return;break;
  case 'transfer-page': if(!(paging=pageMove(value,transfers,'offset',transfers.page,STOCK_PAGE_SIZE)))return;break;
  case 'transfer-new': if(!busy&&!state.error){editor=null;dirty=false;transferModal(null,value);}return;
  case 'transfer-view': if(!busy)return showStockTransfer(value);return;
  case 'transfer-low': if(!busy&&!state.error)return lowStockTransfer(value);return;
  case 'transfer-retry': return loadInventory({overview:true});
  case 'invoice-page': if(!(paging=pageMove(value,inv,'offset',inv.page,STOCK_PAGE_SIZE)))return;break;
  case 'inventory-product': return showProductMovements(value);
  case 'inventory-pack': return openPack(value);
  case 'inventory-pack-step': return packStep(value);
  case 'inventory-product-page':
   if(productMovements){const target=pageTarget(value,productMovements.offset,STOCK_PAGE_SIZE,productMovements.total??Infinity);if(target!=null)return showProductMovements(productMovements.id,target);}
   return;
  case 'invoice-view': if(!busy)return showStockInvoice(value);return;
  case 'invoice-review-page':
   return loadPendingCaptainInvoices({offset:Math.max(0,(state.pendingInvoices?.offset||0)+(value==='next'?1:-1)*PENDING_INVOICE_PAGE_SIZE)});
  case 'invoice-new': return createInvoice(value);
  case 'invoice-correct':
   if(shownInvoice?.id===value)return createInvoice(shownInvoice.warehouse_id,shownInvoice);
   return;
  case 'inventory-retry': return loadInventory({overview:true});
  default: return;
 }
 await loadInventory({paging});
}

// The page size of a paged table: back to the first page with the new size.
document.addEventListener('change',e=>{
 const choice=e.target.closest?.('[data-page-size]'),n=Number(choice?.value);
 if(!choice||!PAGE_SIZES.includes(n))return;
 if(choice.dataset.pageSize==='orders-page'){state.orders.pageSize=n;rememberOrderPageSize(n);state.orders.offset=0;void loadOrders();}
 else if(choice.dataset.pageSize==='inventory-page'){state.stock.pageSize=n;state.stock.offset=0;void loadInventory();}
});
document.addEventListener('change',e=>{
 const input=e.target,key=input.dataset.stockField||input.dataset.invoiceField||input.dataset.transferField||input.dataset.runoutField;
 if(!key||!inventoryRoute())return;
 const model=input.hasAttribute('data-runout-field')?state.runout:input.hasAttribute('data-transfer-field')?state.transfers:input.hasAttribute('data-invoice-field')?state.invoices:state.stock;
 model[key]=input.value;
 model.offset=0;
 void loadInventory();
});
document.addEventListener('input',e=>{
 const input=e.target;
 if(!input.matches('[data-stock-search],[data-invoice-search],[data-runout-search]')||!inventoryRoute())return;
 const model=input.hasAttribute('data-runout-search')?state.runout:input.hasAttribute('data-invoice-search')?state.invoices:state.stock;
 model.search=input.value;
 model.offset=0;
 stockRevision++;
 clearTimeout(stockTimer);
 const session=generation,route=state.route;
 stockTimer=setTimeout(()=>{if(session===generation&&route===state.route)void loadInventory();},240);
});

async function inventoryFile(id,file){
 if(!inWarehouse(id)||busy||state.error)return;
 const session=generation,valid=()=>session===generation&&inWarehouse(id);
 const warehouse=state.data.warehouses.find(w=>w.id===id);
 busy=true;
 try{
  if(!await verifyAccess()||!valid())return;
  const [rows]=await Promise.all([file?backend.inventory(id):exportInventoryRows({...state.stock}),bring('excel')]);
  if(!valid())return;
  if(!file){
   const bytes=await excelReport('inventory',{id:warehouse.id,name:warehouse.name},rows);
   if(!valid())return;
   const link=document.createElement('a');
   link.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
   link.download='جرد-'+warehouse.name+'.xlsx';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
   return;
  }
  const changes=inventoryChangesFromCells(await excelRead('inventory-import',await file.arrayBuffer()),id,rows);
  if(!valid())return;
  if(!changes.length)return notify('لا توجد فروقات جرد للحفظ.',{kind:'info'});
  editor=null;dirty=false;
  openSheet(sheetHead('مراجعة جرد '+warehouse.name,counted(changes.length,'منتج')+' بتغيّر في الرصيد')+
   '<div class="sheet-body table-scroll"><table><thead><tr><th>المنتج</th><th>الموجود</th><th>بعد الجرد</th></tr></thead><tbody>'+
   changes.map(r=>`<tr><td>${E(r.name)}</td><td>${r.expected}</td><td>${r.qty}</td></tr>`).join('')+
   '</tbody></table><p id="stock-import-error" class="form-error" role="alert"></p></div><footer class="sheet-footer">'+
   button('رجوع','close','','secondary')+'<button type="button" class="button primary" id="apply-stock">اعتماد الجرد</button></footer>');
  $('apply-stock').onclick=async event=>{
   if(busy||!valid())return;
   const free=working(event.currentTarget,'جارٍ الاعتماد…');busy=true;$('stock-import-error').textContent='';
   try{
    if(!await verifyAccess()||!valid())return;
    await backend.rpc('import_warehouse_stock',{p_warehouse:id,p_rows:changes.map(({product_id,qty,expected})=>({product_id,qty,expected}))});
    if(!valid())return;
    sheet.close();notify('تم اعتماد جرد '+warehouse.name);await refresh();
   }catch(e){if($('stock-import-error'))$('stock-import-error').textContent=arabicError(e);}
   finally{busy=false;free();}
  };
 }catch(e){if(valid())failed(e,'تعذّرت قراءة ملف الجرد. يلزم التحقق من الملف ثم إعادة المحاولة.');}
 finally{busy=false;}
}
document.addEventListener('change',e=>{
 if(e.target.matches('[data-audit-filter]')&&e.target.type!=='search'){state.audit.filters[e.target.dataset.auditFilter]=e.target.value;state.audit.offset=0;void loadAudit();return;}
 if(e.target.matches('#page [data-ofr]')){reportControl(e.target);return;}
 if(e.target.matches('[data-cat-filter]')&&(e.target.tagName==='SELECT'||e.target.type==='radio')){settleCatalogueSearch();state.catalogue.filters[e.target.dataset.catFilter]=e.target.value;if(state.catalogue.tab==='products')paintCatalogueResults();else paintCatalogue();return;}
 if(e.target.matches('[data-select-product]')){const c=state.catalogue,id=e.target.dataset.selectProduct,on=e.target.checked;settleCatalogueSearch();c.selected=on?[...new Set([...c.selected,id])]:c.selected.filter(x=>x!==id);paintCatalogueSelection();return;}
 if(e.target.matches('[data-select-family]')){const c=state.catalogue,fam=e.target.dataset.selectFamily,on=e.target.checked,ids=c.data.products.filter(p=>famOf(p)===fam).map(p=>p.id);settleCatalogueSearch();c.selected=on?[...new Set([...c.selected,...ids])]:c.selected.filter(x=>!ids.includes(x));paintCatalogueSelection();return;}
 if(e.target.matches('[data-select-all]')){const c=state.catalogue,on=e.target.checked;settleCatalogueSearch();const ids=filteredProducts(c.data,c.filters,c.availability).map(p=>p.id),drop=new Set(ids);c.selected=on?[...new Set([...c.selected,...ids])]:c.selected.filter(x=>!drop.has(x));paintCatalogueSelection();return;}
 if(e.target.matches('[data-cat-bulk]')&&e.target.value){const v=e.target.value;e.target.value='';void bulkProducts(e.target.dataset.catBulk,v);return;}
 if(e.target.id==='media-multi'&&e.target.files?.length){
  const form=studioForm(),files=[...e.target.files];e.target.value='';
  if(form){
    const task=Promise.resolve(batchInspections.get(form)).then(()=>{if(form===studioForm())return addMediaFiles(files);});
    batchInspections.set(form,task);
    const clear=()=>{if(batchInspections.get(form)===task)batchInspections.delete(form);};
    task.then(clear,clear);
  }
  return;
 }
 if(e.target.matches('.studio-media [name=media_file]')&&e.target.files?.[0]){const row=e.target.closest('.studio-media'),file=e.target.files[0];inspectStudioRow(row,e.target,file);return;}
 if(e.target.closest('form.product-studio')){studioRefresh();}
 if(e.target.id==='col-add'&&e.target.value){const p=state.catalogue.data?.products.find(x=>x.id===e.target.value);if(p&&!$('col-items').querySelector(`[data-product="${p.id}"]`)){$('col-items').insertAdjacentHTML('beforeend',collectionItem(p));dirty=true;}e.target.value='';return;}
 if(e.target.id==='orders-import-file'&&e.target.files?.[0]){void readImportFile(e.target.files[0]);return;}
 if(e.target.matches('[data-order-filter]')&&(e.target.tagName==='SELECT'||e.target.type==='date')){const k=e.target.dataset.orderFilter,v=e.target.value,next={[k]:v};if(k==='from'||k==='to')next.date='custom';if(k==='province')next.area='';if(k==='date'&&v!=='custom'){next.from='';next.to='';}if(k==='date'&&v==='custom')state.orders.popover='filters';setOrderFilters(next);return;}
 if(e.target.matches('[data-teams-filter]')){state.teams.filters[e.target.dataset.teamsFilter]=e.target.value;state.teams.offset=0;void loadTeams();return;}
 if(e.target.id==='inventory-file'&&e.target.files[0]){
  const file=e.target.files[0];e.target.value='';
  void inventoryFile(state.stock.warehouse,file);
 }
});
document.addEventListener('click',async e=>{
 if(e.target.closest('.skip-link')){e.preventDefault();$('main')?.focus();return;}
 // With Ctrl, Cmd or Shift the link is the browser's: a new tab or window.
 const link=e.target.closest('.nav-item,a.brand,a.tab-item,a.section-tab');if(link){if(!link.hash||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();if(link.matches('.section-tab')&&PEER_ROUTES.includes(link.hash.slice(1))){void peerWork.click('peer-route',link.hash.slice(1));return;}press(link.hash.slice(1),{motion:'fade'});return;}
 const toggle=e.target.closest('[data-toggle-practice]');if(toggle){await changePractice({action:'toggle',id:toggle.dataset.togglePractice,active:toggle.dataset.active==='true'},toggle);return;}
 const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action,v=b.dataset.value||'';
 if(!mayWrite(b)&&isSectionWriteControl(b))return;
 if(NEEDS_TURN.has(a)&&held(NEEDS_DATA.has(a)))return;
 if(a==='express-panel'&&!state.scoped)return void withBusy(b,()=>openExpress('',()=>b.isConnected),'جارٍ الفتح…');
 if(a==='directory-profile'&&canRead('staff')){const [role,id,phone]=v.split('~');return openDirectoryProfile(role,id,phone||'');}
 if(a==='manage-referrals'&&canRead(LEADERSHIP_ROUTE)){sheet.close();navigate(LEADERSHIP_ROUTE,{tab:'assignments'});return;}
 if(a==='copy-referral'){
  const status=b.closest('section')?.querySelector('[data-copy-result]');
  if(!status)return;
  try{await navigator.clipboard.writeText(v);status.textContent='نُسخ رمز الإحالة.';}
  catch{status.textContent='تعذّر النسخ. يلزم الضغط المطوّل على الرمز لنسخه.';}
  return;
 }
 if(a==='user-approve-membership')return approveMarketerMembership(v,b);
 if(a==='user-suspend-membership')return setMarketerMembershipActive(v,false,b);
 if(a==='user-reactivate-membership')return setMarketerMembershipActive(v,true,b);
 if(a==='transition')return transition.act(b);
 if(a==='otp-window-refresh')return otpWindow.load();
 if(a==='otp-window-stop')return otpWindow.change(null);
 if(a==='admin-ai-open'){if(!busy&&!command.open)need('assistant',()=>adminAi.open(v||null,b));return;}
 if(a==='fs-open-user'&&canRead(FINANCIAL_STATEMENTS_ROUTE)){
  const d=state.users.details;
  if(!d)return;
  pickStatement(v,d.name);
  navigate(FINANCIAL_STATEMENTS_ROUTE);
  if(sheet.open)sheet.close();
  return;
 }
 if(a==='users-invite-admin'){openAdminInvite();return;}
 if(a==='users-edit-access'){openAdminInvite(v);return;}
 if(a==='users-role'){
  const u=state.users;
  if(v!==u.role&&((v==='admin'&&state.isOwner)||USER_KINDS.some(([id])=>id===v))){
   clearTimeout(usersTimer);u.role=v;u.offset=0;u.details=null;await loadUsers();
   document.querySelector('[data-action="users-role"][aria-selected="true"]')?.focus();
  }
  return;
 }
 if(['inventory-','invoice-','transfer-','runout-'].some(x=>a.startsWith(x))||a==='stock-view'||a==='stock-short')return inventoryClick(a,v,b);
 if(a==='fam-open')return openFamilyProduct(v);
 if(a.startsWith('fam-')||a.startsWith('plink-'))return studioSide.click(a,v);
 if(a==='cat-family'){const c=state.catalogue;c.folded=c.folded.includes(v)?c.folded.filter(x=>x!==v):[...c.folded,v];paintCatalogue();return;}
 if(a.startsWith('ops-'))return need('captains',()=>captainWork.click(a,v,b));
 if(a.startsWith('evening-'))return eveningClick(a,v,b);
 if(a.startsWith('pass-'))return passClick(a,v,b,e.detail===0);
 if(a==='owner-check'){identity={};render();return;}
 if(a==='owner-identity'){void withBusy(b,()=>askIdentity(report=>OwnerMfa.ensure(report)),'جارٍ التحقق…');return;}
 if(a==='creq-home'){const {summary,pendingBy}=state.captainRequests;state.captainRequests={...blankCaptainRequests(),summary,pendingBy};navigate(REQUESTS_ROUTE);return;}
 if(a==='creq-open'&&b.matches('.evening-open'))return onLine(b,()=>requestsWork.click(a,v));
 if(a.startsWith('creq-'))return need('requests',()=>requestsWork.click(a,v));
 if(a.startsWith('queue-'))return queueWork.click(a,v);
 if(a.startsWith('inc-'))return need('incentives',()=>incentivesWork.click(a,v,b));
 if(a.startsWith('incs-'))return need('incentives',()=>incentiveSettingsWork.click(a,v,b));
 if(a.startsWith('avail-')){
  // From the studio (or any other sheet) the manager replaces it: unsaved studio edits are asked about first.
  if(a==='avail-open'&&sheet.open&&!sheet.classList.contains('av-open')){await closeSheet();if(sheet.open)return;}
  return need('catalogue',()=>availabilityWork.click(a,v));
 }
 if(a==='wsup-home'){state.waitSupply.tab=v||'shipping';if(state.route===WAIT_ROUTE)render();else navigate(WAIT_ROUTE);if(v==='settings'&&!state.waitSupply.settings)void waitWork.loadSettings();return;}
 if(a.startsWith('wsup-'))return need('wait-supply',()=>waitWork.click(a,v));
 if(a==='inq-home'){state.inquiries.product='';state.catalogue.tab='inquiries';if(state.route!=='catalogue')navigate('catalogue');else {paintCatalogue();void inquiriesWork.load();}return;}
 if(a==='inq-all'){state.inquiries.product='';paintCatalogue();return;}
 if(a==='inq-refresh')return inquiriesWork.load();
 if(a==='inq-send')return inquiriesWork.send(v);
 if(a.startsWith('peer-'))return need('peers',()=>peerWork.click(a,v));
 if(a.startsWith('ship-'))return need('delivery',()=>shippingWork.click(a,v));
 if(a.startsWith('inv-'))return need('invest',()=>investWork.click(a,v,b));
 if(a==='export-inventory')return inventoryFile(v);
 if(a==='select-inventory')return $('inventory-file')?.click();
 if(a==='new-area'){await edit('area');return;}
 if(a==='coverage-bulk'){await edit('area-bulk');return;}
 if(a==='coverage-company'){navigate('coverage',{company:v,coverageType:'shipping'});return;}
 if(a==='coverage-band-add'||a==='coverage-band-remove'){
  const form=sheet.querySelector('.coverage-editor');if(!editor?.coverage||!form)return;
  const warning=editCoverageBands(form,a==='coverage-band-add',Number(v));
  if(warning){const error=$('form-error');tellForm(error,warning);error.focus({preventScroll:true});return;}
  dirty=true;return;
 }
 if(a==='select-areas'){
  for(const box of b.closest('fieldset').querySelectorAll('input[name="area_ids"]:enabled'))box.checked=true;
  dirty=true;return;
 }
 if(a==='manage-practice'){await managePractice();return;}
 if(['app-logos','ambience','marketer-home-cards'].includes(a)&&state.user&&!busy&&!have(TOOLS[a]))return need(TOOLS[a],()=>pressAgain(b));
 if(a==='app-logos'&&state.user&&!busy){
   editor=null;dirty=false;closePopovers();
   manageAppLogos({sheet,backend,show:openSheet,setDirty:value=>{dirty=value;},setBusy:value=>{busy=value;}});
   return;
 }
 if(a==='ambience'&&state.user&&!busy){
   editor=null;dirty=false;closePopovers();
   manageAmbience({sheet,backend,show:openSheet,...feedback,confirm:confirmAction,level:sheetLevel,setDirty:value=>{dirty=value;},setBusy:value=>{busy=value;}});
   return;
 }
 if((a==='sales-programme'||a==='goal-wizard')&&state.user&&!busy){
   if(!have('plus'))return need('plus',()=>pressAgain(b));
   const snapshot=generation,route=state.route;
   busy=true;
   try{
    backend.clearReferences('programme');
    if(!await checkProgramme()||snapshot!==generation||state.route!==route)return;
   }finally{if(snapshot===generation)busy=false;}
   editor=null;dirty=false;closePopovers();
   // The club is a page now: both entries open its section (the goals section with the wizard for a new goal).
   if(sheet.open)sheet.close();
   clubCentre().show(a==='goal-wizard'?'goal-wizard':'overview');navigate('points');
   return;
 }
 if(a==='marketer-home-cards'&&state.user&&!busy){
   editor=null;dirty=false;closePopovers();
   manageMarketerHomeCards({sheet,backend,data:state.data,show:openSheet,setDirty:value=>{dirty=value;},setBusy:value=>{busy=value;}});
   return;
 }
 if(a==='recover'){
   const email=document.querySelector('#login-form [name=email]');
   if(!email || !email.reportValidity())return;
   b.disabled=true;
   const status=$('account-ready');
   status.textContent='جارٍ طلب رابط الاستعادة…';
   try {
     const result=await client.auth.resetPasswordForEmail(email.value.trim(),{redirectTo:new URL('/account-setup.html',location.origin).href});
     if(result.error)throw result.error;
     status.textContent='إذا كان البريد مرتبطًا بحساب، ستصلك رسالة فيها رابط لتعيين كلمة مرور جديدة.';
   } catch {
     status.textContent='تعذّر إرسال طلب الاستعادة. يمكن إعادة المحاولة.';
   } finally {b.disabled=false;}
   return;
 }
 if(a==='sidebar-toggle'){toggleRail();return;}if(a==='trends-retry'){await loadTrends();return;}if(a==='home-retry'){await refresh();return;}
 // Today's numbers and the period bar open the orders list on the rule they count.
 if(a==='home-today'){if(v==='collected'){navigate('finance');return;}const day=state.trends.result?.to||dayKey();
  openOrders(v==='created'?{date:'today'}:v==='delivered'?{delivered_from:day,delivered_to:day}:{statuses:['moving','postponed']});return;}
 if(a==='home-split'){const t=state.trends.result;if(t)openOrders({statuses:[v],date:'custom',from:t.from,to:t.to});return;}if(a==='route'){if(b.closest('.sidebar'))press(v);else navigate(v);}if(a==='refresh'||a==='part-retry'){if(state.loading||!state.user)return;backend.clearReferences();if(state.partnerOnly&&a==='part-retry')return boot();numberLine.again();if(state.route===EVENING_ROUTE)evening?.clean();bringSection(true);if(state.loading)render();await refresh();}if(a==='part-renew')return renewPage();if(a==='link-copy'){await copyRecordLink();return;}if(a==='way'){if(!busy)await openTarget(JSON.parse(v));return;}if(a==='link-retry'){if(linked)void follow({record:linked},{entry:sheetDepth,section:state.loaded?entering:refresh()});return;}if(a==='record-back'){if(sheetDepth>0)history.back();else await closeSheet();return;}if(a==='popover-close'){const d=b.closest('details.popover');closePopovers();d?.querySelector('summary')?.focus({preventScroll:true});return;}if(a==='menu'){const w=document.querySelector('.workspace');w?.classList.toggle('menu-open');setMenuExpanded(!!w?.classList.contains('menu-open'));if(w?.classList.contains('menu-open'))document.querySelector('.sidebar .nav-item')?.focus();}
 if(a==='search')openSearch();if(a==='search-close')command.close();if(a==='edit')edit(v||({catalogue:'new-product',teams:'team',coverage:'province'}[state.route]||'province'));if(a==='new-product')edit('new-product');if(a==='close')await closeSheet();if(a==='appearance')appearance();if(a==='keys-help')openShortcuts(shortcutRows(shortcutsHere()));
 if(a==='order')await showOrder(v);if(a==='order-reread')await showOrder(v,{again:true});if(a==='finance-captain')await showCaptainAccount(v);if(a==='assign')await assign(v);if(a==='next-waiting')await orderWork.next(v,b);if(a==='order-postpone'&&!held())await orderWork.postpone(v,shownButton('order-postpone',v));if(a==='product-save-next')await saveProductNext(b);if(a==='order-act')await orderAction(v);if(a==='price-decide')await priceDecide(v);if(a==='staff-recover')await recoverAccess(v);if(a==='earn-statement')await earningsStatement(v);if(a==='earn-wd')await earningsWithdrawal(v);if(a==='pickup-details')showPickup(v);if(a==='pickup-status'&&state.route==='pickups'){state.filters={...state.filters,status:v};render();void loadPickups();}if(a==='pickups-clear'&&state.route==='pickups'){state.filters={};state.query='';render();void loadPickups();}if(a==='pickups-refresh')await loadPickups();if(a==='pickup-cash-retry'){const window_=pickupWindow?.form.contains(b)&&pickupWindow;if(window_)void window_.again();else{void withBusy(b,()=>loadPickupCash(),'جارٍ التحميل…').then(()=>{paintPickups();if(state.route==='pickups'&&!state.pickupCash.error&&!sheet.open){const title=document.querySelector('#page h1,#page h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true});}}});}return;}if(a==='pickup-cash-sort'){pickupWindow?.sort(e.detail===0);return;}if(a==='order-edit-decide')await orderEditDecide(v);const again={'search-retry':()=>{queueSearch();renderSearch();$('global-search').focus();},'audit-retry':()=>loadAudit(),'payment-stats-retry':()=>loadPaymentStats(),'coverage-retry':()=>loadCoverageOptions()}[a];if(again){void withBusy(b,again,'جارٍ التحميل…');return;}if(a==='audit-page'){state.audit.offset=Math.max(0,state.audit.offset+(v==='next'?50:-50));await loadAudit();}
 if(a==='payment-all'){payAll(b.form);return;}
 if(a==='decide'){void withBusy(b,()=>decide(b,v),'جارٍ التحميل…');return;}
 if(a==='attention-open'){const x=state.attention?.items?.find(i=>i.id===v),list=()=>{
  if(x.route==='orders'){state.orders.filters={...blankOrderFilters(),sort:state.orders.filters.sort,...(x.filter||{})};state.orders.offset=0;keepOrderFilters();}
  if(x.route==='catalogue')return openCatalogue(x.filter);
  // «ينفد قريبًا» lists what this number counts. A server without it counted by the rule of the products page.
  if(x.filter?.page==='runout'&&canRead('stock')&&!state.runout.missing)return openTarget(x);
  if(x.id==='low_stock'&&canRead('catalogue'))return openCatalogue({status:'low'});
  if(x.id==='memberships')return openTeams({tab:'memberships'});
  navigate(x.id==='withdrawals'?'pickups':x.route,x.id==='withdrawals'?{status:'pending'}:x.id==='captain_due'?{due:true}:{});};
  if(x)return DECIDED[v]?openDecided(b,v,list):list();}
 if(a==='waiting-open'){const x=waitingItems(state).find(i=>waitingKey(i)===v);if(!x||busy)return;
  // Only where it leads: the id of an item is not the id of a record. The two sums of the settlements stand on one page.
  if(await openTarget({route:x.route,filter:x.filter})&&x.filter.tab==='settlements')pointAt(()=>$('page').querySelector(`[data-ship-owed="${x.id}"]`));return;}
 if(a==='attention-more')return unfoldAttention(state);
 if(a==='waiting-retry')return void withBusy(b,()=>waitingWork.load(),'جارٍ التحميل…');
 if(a==='supply-tab'){state.stock.supplyTab=v;render();}
 if(a==='supply-open'){Object.assign(state.stock,{supplyTab:v,view:'',warehouse:''});navigate('stock');requestAnimationFrame(()=>document.getElementById('supply-panel')?.scrollIntoView({block:'start'}));}
 if(a==='supply-action'){const [id,act]=v.split(':');if(!busy){busy=true;try{await withBusy(b,()=>backend.supplyAction(id,act,null),'جارٍ الإرسال…');notify(act==='seen'?'سُجّل اطلاعك على طلب التوريد وأُخطر الكابتن.':'سُجّل تجهيز طلب التوريد وأُخطر الكابتن.');state.data.stockAttention=await backend.stockAttention().catch(()=>state.data.stockAttention);render();}catch(e){failed(e,'تعذّر تحديث طلب التوريد. يمكن إعادة المحاولة.');}finally{busy=false;}}}
 if(a==='studio-tab')studioTab(v);
 if(a==='studio-fix'){const [tab,f]=v.split(':');studioTab(tab,f);}
 if(a==='preview-mode'){studioMode=v;for(const x of sheet.querySelectorAll('[data-action="preview-mode"]'))x.className='button '+(x.dataset.value===v?'selected':'plain');studioRefresh();}
 if(a==='media-remove'||a==='media-up'||a==='media-down')setTimeout(studioRefresh,0);
 // From the balance settings to the offers page, where the balance-purchase offers now live (20261207140000).
 if(a==='open-offers'){const c=state.catalogue;c.tab='offers';c.selected=[];navigate('catalogue');if(!c.offers.list&&!c.offers.loading)void loadOffers();return;}
 if(a==='cat-tab'){const c=state.catalogue;if(v==='inquiries'&&!state.inquiries.loading)void inquiriesWork.load();if(v==='offers'&&c.tab!=='offers'&&c.offers.list)c.offers.enter=true;c.tab=v;c.selected=[];paintCatalogue();if(v==='offers'&&!c.offers.list&&!c.offers.loading)void loadOffers();if(v==='offers'&&c.offerView==='report'&&!c.report.data&&!c.report.loading)void loadOfferReport();}
 if(a==='offer-new'||a==='offer-open'){await openOffer(a==='offer-open'?v:'');return;}
 if(a==='offer-status'){const d=b.closest('details.popover');state.catalogue.filters.offerStatus=v;closePopovers();paintCatalogue();(d&&document.querySelector(`[data-popover="${d.dataset.popover}"] summary`))?.focus({preventScroll:true});return;}
 if(a==='offer-filters-reset'){state.catalogue.filters.offerStatus='';state.catalogue.filters.offerSearch='';paintCatalogue();document.querySelector('#page [data-cat-filter="offerSearch"]')?.focus({preventScroll:true});return;}
 if(a==='offer-reload'){await loadOffers();return;}
 if(a==='cth-new'||a==='cth-open'){openThreshold(a==='cth-open'?v:'');return;}
 if(a==='cth-pause'||a==='cth-resume'||a==='cth-delete'){await thresholdAction(v,a.slice(4),b);return;}
 if(a==='cth-reload'){await loadThresholds();return;}
 if(a==='offer-report-reload'){await loadOfferReport();return;}
 // The empty period's way out: the whole period, then the keyboard on the chosen period (or the phones' period button).
 if(a==='offer-report-period'){state.catalogue.report.period=v||'all';void loadOfferReport({full:true});([...document.querySelectorAll('#page [data-ofr="period"]:checked')].find(el=>el.getClientRects().length)||document.querySelector('#page [data-popover="ofr-period"] summary'))?.focus({preventScroll:true});return;}
 if(a==='offer-toggle'){const [id,act]=v.split(':');await offerAct(act,id,b);return;}
 if(a==='offer-end'||a==='offer-duplicate'||a==='offer-delete'){await offerAct(a.slice(6),v,b);return;}
 if(a==='offer-quick-value'||a==='offer-span'){
  const form=b.closest('#offer-form');if(!form||!canEdit())return;
  const input=a==='offer-span'?form.elements.ends_at:form.elements.discount_value;
  if(a==='offer-span')offerSpan(form,v);else input.value=v;
  input.dispatchEvent(new Event('input',{bubbles:true}));return;
 }
 if(a==='offer-free-quick'){
  const form=b.closest('#offer-form');if(!form||!canEdit())return;
  const [buy,get]=v.split(':');form.elements.buy_qty.value=buy;form.elements.get_qty.value=get;
  form.elements.get_qty.dispatchEvent(new Event('input',{bubbles:true}));return;
 }
 if(a==='offer-mb-quick'){
  const form=b.closest('#offer-form');if(!form||!canEdit())return;
  const [buy,get]=v.split(':');form.elements.mb_buy.value=buy;form.elements.mb_get.value=get;form.elements.mb_value.value='50';
  form.elements.mb_value.dispatchEvent(new Event('input',{bubbles:true}));return;
 }
 if(a==='offer-queue'){const [id,dir]=v.split(':');await offerQueue(id,dir);return;}
 if(a==='offer-pick-remove'){
  const form=b.closest('#offer-form'),box=form?.querySelector(`[name=product_ids][value="${CSS.escape(v)}"]`);if(!box||!canEdit())return;
  const chip=b.closest('.offer-chip'),next=chip?.nextElementSibling||chip?.previousElementSibling,nextId=next?.dataset.chip;
  box.checked=false;box.dispatchEvent(new Event('input',{bubbles:true}));
  (nextId&&form.querySelector(`[data-chip="${CSS.escape(nextId)}"] button`)||form.querySelector('[data-offer-pick-search]'))?.focus({preventScroll:true});return;
 }
 if(a==='order-gift'){
  // The basket gift picked from the summary (or removed): the server prices the order again with it.
  if(busy||!orderDraft||orderDraft.gift===v)return;
  orderDraft={...orderDraft,gift:v};orderChanged({now:true});return;
 }
 if(a==='order-quote'){orderPrice({now:true});return;}
 if(a==='order-known-retry'){orderCaller({again:true});orderForm()?.elements.phone.focus({preventScroll:true});return;}
 if(a==='order-known-open'){await orderKnownOpen(v);return;}
 if(a==='number-orders-toggle'){numberLine.toggle({moves:e.detail>0&&!calm()});return;}
 if(a==='number-orders-retry'){numberLine.again();return;}
 if(a==='number-order'){await openNumberOrder(b,v);return;}
 if(a==='number-orders-all'){await openNumberList(v);return;}
 if(a==='number-orders-coming'){await openNumberList(v,COMING);return;}
 if(a==='number-orders-back'){history.go(-1-sheetDepth);return;}
 if(a==='number-orders-new'){await orderForNumber(v);return;}
 if(a==='order-note-old'){
  // Her old note joins what is written; it is not offered twice.
  const note=orderForm().elements.note,old=String(orderDraft.known?.answer?.note||'').trim();
  if(!note.value.includes(old))note.value=[note.value.trim(),old].filter(Boolean).join('\n').slice(0,500);
  orderChanged();note.focus({preventScroll:true});return;
 }
 if(a==='order-member-change'){orderSync();orderDraft={...orderDraft,member:''};$('order-who').innerHTML=whoView(state.data,orderDraft);orderChanged();$('order-who').querySelector('input[role=combobox]').focus({preventScroll:true});return;}
 if(a==='order-line-step'){
  const [at,by]=v.split(':').map(Number),qty=orderForm().querySelectorAll('.order-line')[at]?.querySelector('[name=qty]');if(!qty)return;
  // The field hears of it as if it were typed: its error leaves, the shelf and the price follow.
  qty.value=String(Math.min(10000,Math.max(1,(Math.trunc(Number(qty.value))||0)+by)));qty.dispatchEvent(new Event('input',{bubbles:true}));return;
 }
 if(a==='order-line-remove'){
  orderSync();const lines=orderDraft.lines.filter((l,i)=>i!==Number(v));orderDraft={...orderDraft,lines:lines.length?lines:[newLine()]};orderLines();
  (orderForm().querySelectorAll('.order-line')[Math.min(Number(v),lines.length-1)]?.querySelector('.order-line-remove')||orderSearch()).focus({preventScroll:true});return;
 }
 if(a==='offer-gift-remove'){
  const form=b.closest('#offer-form'),box=form?.querySelector(`[name=gift_product_id][value="${CSS.escape(v)}"]`);if(!box||!canEdit())return;
  box.checked=false;box.dispatchEvent(new Event('input',{bubbles:true}));
  (form.querySelector('[data-gift-chosen] .offer-chip-x')||form.querySelector('[data-offer-gift-search]'))?.focus({preventScroll:true});return;
 }
 if(a==='cat-status'){state.catalogue.filters.status=v;paintCatalogue();}
 if(a==='cat-view'){if(onPhone()){state.catalogue.phoneView=v;closePopovers();}else state.catalogue.view=v;paintCatalogue();}
 if(a==='list-clear'){clearList(v);return;}
 if(a==='cat-filters-reset'){state.catalogue.filters={...state.catalogue.filters,category:'',collection:'',issue:'',tag:'',rank:'',availability:'',...onPhone()?{status:''}:{}};paintCatalogue();}
 if(a==='cat-launch'&&!busy&&state.route==='catalogue'&&canRead('catalogue')){
  const session=generation;editor=null;dirty=false;
  openSheet(sheetHead('مركز جاهزية الإطلاق')+'<section class="sheet-body launch-centre" data-launch><p role="status">جارٍ التحميل…</p></section>');
  const root=sheet.querySelector('[data-launch]');
  const valid=()=>session===generation&&sheet.open&&root.isConnected&&state.route==='catalogue'&&canRead('catalogue');
  try{
   await bring('launch');
   if(!valid())return;
   await launchCentre({root,valid,write:canEdit('catalogue'),
    read:async()=>{
     const [c,s]=await Promise.all([backend.catalogue(),backend.rpc('admin_catalogue_launch')]);
     if(valid()){if(state.catalogue.availability)c.availability=state.catalogue.availability;state.catalogue.data=c;paintCatalogue();}
     return [c,s];
    },
    save:args=>backend.rpc('admin_catalogue_expiry',args),
    inspect:async id=>(await client.functions.invoke('catalogue-companion',{body:{mode:'inspect',product:id}})).data,
    edit:async(id,tab,url)=>{
     if(!valid()||!canEdit('catalogue'))return;
     await edit('product:'+id);
     const form=studioForm();if(!form||form.dataset.id!==id)return;
     studioTab(tab);
     if(!url)return;
     const i=[...form.querySelectorAll('.studio-media')].findIndex(row=>row.querySelector('[name=media_source]')?.value===url);
     const source=form.querySelector('[data-cover=source]');
     if(source&&i>=0&&[...source.options].some(o=>o.value===String(i))){
      source.value=String(i);source.dispatchEvent(new Event('change',{bubbles:true}));dirty=true;source.focus();
     }
    }});
  }catch(e){if(valid())root.innerHTML=e.part?partFailure(e.part,'cat-launch'):E('تعذّر فتح الجاهزية. يلزم تحديث الصفحة ثم إعادة المحاولة.');}
  return;
 }
 if(a==='cat-gallery-plans'&&!busy){await openGalleryPlans(b);return;}
 if(a==='cat-price-guidance'&&!busy){openPriceGuidance(b);return;}
 if(a==='cat-marketer-tiers'&&!busy){openMarketerTiers(b);return;}
 if(a==='cat-rankings'&&!busy){openRankings(b);return;}
 if(a==='cat-reload')await loadCatalogue();
 if(a==='cat-retry-availability')await loadAvailability();
 if(a==='cat-products-page'){
  settleCatalogueSearch();
  const c=state.catalogue,{query,offset,size,total}=catalogueSlice(c,filteredProducts(c.data,c.filters),sorts.of('products'));
  const target=pageTarget(v,offset,size,total);
  if(target!==null){
   c.page={query,offset:target};paintCatalogueResults();
   const panel=document.querySelector('#page .catalogue-panel');
   panel?.scrollIntoView({block:'start'});
   panel?.querySelector('[data-select-all],.product-image')?.focus({preventScroll:true});
  }
 }
 if(a==='cat-select-none'){state.catalogue.selected=[];paintCatalogueSelection();}
 if(a==='cat-bulk')await bulkProducts(v);
 if(a==='prices-open'){const c=state.catalogue;return priceWork.open(v?(c.data?.products||[]).filter(p=>p.category_id===v).map(p=>p.id):c.selected);}
 if(a.startsWith('prices-'))return priceWork.click(a,v,b);
 if(a==='cat-one'){const [action,pid]=v.split(':');await switchSale(action,pid,b);return;}
 if(a==='collection-delete'){const x=state.catalogue.data?.collections.find(y=>y.id===v);if(x&&!busy&&await confirmAction('حذف المجموعة «'+x.name+'»؟','تختفي من تطبيق المسوّقة. المنتجات نفسها لا تتأثر.','حذف المجموعة','danger',{busy:'جارٍ الحذف…',failure:'تعذّر حذف المجموعة. يمكن إعادة المحاولة.',run:holding(()=>backend.rpc('admin_delete_collection',{p_id:v}))})){notify('حُذفت المجموعة.');await loadCatalogue();}}
 if(a==='col-up'){const li=b.closest('.col-item');if(li?.previousElementSibling){li.parentElement.insertBefore(li,li.previousElementSibling);dirty=true;}}
 if(a==='col-down'){const li=b.closest('.col-item');if(li?.nextElementSibling){li.parentElement.insertBefore(li.nextElementSibling,li);dirty=true;}}
 if(a==='col-remove'){b.closest('.col-item')?.remove();dirty=true;}
 if(a==='order-status'){const cur=new Set(state.orders.filters.statuses);if(v==='all')cur.clear();else cur.has(v)?cur.delete(v):cur.add(v);setOrderFilters({statuses:[...cur]});}
 if(a==='order-sort')setOrderFilters({sort:v});
 if(a==='order-stale')setOrderFilters({stale:!state.orders.filters.stale});
 // A ready view brings no order of its own: each list keeps the one it has.
 if(a==='order-view'||a==='order-view-menu'){state.orders.popover=null;const view=QUICK_VIEWS.find(x=>x[0]===v),{sort:_,...blank}=blankOrderFilters();if(view)setOrderFilters({...blank,...view[2]});}
 if(a==='filter-off'||a==='filters-off'){keptFilters.press(a,v);return;}
 if(a==='order-filter-clear'){const blank=blankOrderFilters();clearChip(b,v==='date'?{date:'',from:'',to:''}:{[v]:blank[v]});}
 if(a==='order-filters-reset')clearChip(b,{...blankOrderFilters(),sort:state.orders.filters.sort});
 // From the toolbar's menu: the menu closes, and the focus returns to it when the desk does.
 if(a==='exchanges-menu'){b.closest('details').querySelector('summary').focus();closePopovers();}
 if((a==='exchanges'||a==='exchanges-menu')&&canRead('orders')&&!busy){await openExchanges(v);return;}
 if(a==='orders-page')pageOrders(v);
 if(a==='orders-reload')await loadOrders();
 if(a==='orders-export'){closePopovers();await exportOrders();}
 if(a==='orders-import'){closePopovers();openImport();}
 if(a==='orders-template'){try{if(!have('excel'))await bring('excel');download(await excelReport('orders-template',importTemplateData(state.data)),'قالب-استيراد-الطلبات.xlsx');}catch(e){failed(e,'تعذّر تجهيز القالب. يمكن إعادة المحاولة.');}}
 if(a==='orders-import-run')await runImport();
 if(a==='orders-import-page')return pageImport(v);
 if(a==='oe-line-add'){dirty=true;$('oe-lines').insertAdjacentHTML('beforeend',orderEditLine(state.data,null));$('oe-lines').lastElementChild.querySelector('select')?.focus();}
 if(a==='oe-line-remove'){dirty=true;b.closest('.oe-line')?.remove();}
 // «إزالة الهدية» marks the free piece to leave, as in the captain app; the same button brings it back before saving.
 if(a==='oe-free-toggle'){dirty=true;const row=b.closest('.oe-free'),off=row.dataset.removed!=='1',note=row.querySelector('[data-free-note]');
  if(off)row.dataset.removed='1';else delete row.dataset.removed;
  // The half-price pieces and a bundle's lines (20261208120000) ride the same row with their own words.
  const tag=row.querySelector('[data-free-tag]'),kind=row.dataset.role||'free';tag.dataset.label??=tag.textContent;
  tag.textContent=off?'تُزال':tag.dataset.label;
  note.textContent=off?(kind==='half'?'تُزال القطع المخفضة عند حفظ التعديل، وتبقى القطع بالسعر الكامل.':kind==='combo'?'يُزال هذا المنتج من الباقة عند الحفظ: يلزم إزالة منتجات الباقة كلها معًا، فالباقة تبقى كاملة أو تُزال كلها.':'تُزال القطعة المجانية عند حفظ التعديل، وتبقى المنتجات المدفوعة بسعرها، ويعود المجاني إلى المخزون.'):note.dataset.keep;
  const words=kind==='half'?['إعادة القطع المخفضة','إزالة القطع المخفضة']:kind==='combo'?['إعادته إلى الباقة','إزالته من الباقة']:['إعادة الهدية','إزالة الهدية'];
  b.innerHTML=icon(off?(kind==='combo'?'package':kind==='half'?'tag':'gift'):'x')+`<span>${off?words[0]:words[1]}</span>`;}
 if(state.route==='teams'&&have(partOf('teams'))&&teamWorkAction(a,v,state.teams,paintTeams,loadTeams))return;
 if(a==='team-details'&&canRead('teams'))await showTeam(v);if(a==='team-invite')inviteToTeam(v);if(a==='mk-copy'||a==='mk-share')await inviteAction(a,e.target.closest('[data-action]'));if(a==='mk-invite-password'&&recovered?.id===v)showInvite({kind:'password',...recovered},{deeper:true});if(a==='mk-invite-user')inviteUser(v);if(a==='teams-reload')await loadTeams();if(a==='teams-page'){state.teams.offset=Math.max(0,state.teams.offset+(v==='next'?TEAM_PAGE:-TEAM_PAGE));await loadTeams();}if(a==='team-members')showMarketers(v);if(a==='users-marketers')showMarketers('');if(a==='user-details'&&canRead('staff'))await showUser(v);if(a==='users-reload')await loadUsers();if(a==='users-page'){state.users.offset=Math.max(0,state.users.offset+(v==='next'?PAGE_SIZE:-PAGE_SIZE));await loadUsers();}if(a==='copy-temp'){try{await navigator.clipboard.writeText(v);notify('نُسخت الكلمة المؤقتة.');}catch{notify('يلزم نسخ الكلمة يدويًا.',{kind:'info'});}}if(a==='order-new')startOrder();if(a==='order-fresh')orderFresh();if(a==='product'){const p=state.data.products.find(p=>p.id===v);if(p){editor=null;dirty=false;openSheet(productSheet(p,state.data));}}
 if(a==='replace-editor'){sheet.close();edit(v);}if(a==='gallery'){const [id,i]=v.split(':');const p=state.data.products.find(p=>p.id===id);if(p)sheet.innerHTML=productSheet(p,state.data,Number(i));}
 if(a==='attention'){const x=attention(state.data).find(x=>x.id===v),list=()=>navigate(x.route,x.route==='pickups'?{status:'pending'}:x.filter==='waiting'?{status:'waiting'}:x.filter==='pricing'?{status:'pricing'}:x.filter==='gaps'?{gaps:true}:x.filter==='pending'?{pending:true}:x.route===LEADERSHIP_ROUTE?{tab:x.filter}:x.id==='team-requests'?{focus:'requests'}:x.id==='full-teams'?{teamStatus:x.filter}:{});if(x)return DECIDED[v]?openDecided(b,v,list):list();}
 if(a==='stage')navigate('orders',{status:v});
 if(a==='home-ready'){if(v==='catalogue')openCatalogue({status:'app'});else if(v==='teams')openTeams({status:'active'});else navigate(v);return;}
 if(['order-filter','category-filter','province-filter'].includes(a)){state.filters[{ 'order-filter':'status','category-filter':'category','province-filter':'province'}[a]]=v;render();}
 if(a==='pending-toggle'){state.filters.pending=!state.filters.pending;render();}if(a==='gaps-toggle'){state.filters.gaps=!state.filters.gaps;render();}
 if(a==='media-add'){dirty=true;$('media-rows').insertAdjacentHTML('beforeend',studioForm()?studioMediaRow():mediaRow());$('media-rows').lastElementChild.querySelector('select').focus();}
 if(a==='media-remove'){dirty=true;const row=b.closest('.media-editor-row');row.remove();sheet.querySelector('[data-action="media-add"]')?.focus();}
 if(a==='media-up'||a==='media-down'){dirty=true;const row=b.closest('.media-editor-row');if(a==='media-up'&&row.previousElementSibling)row.parentElement.insertBefore(row,row.previousElementSibling);if(a==='media-down'&&row.nextElementSibling)row.parentElement.insertBefore(row.nextElementSibling,row);b.focus();}
 if(a==='profile'){editor=null;dirty=false;openSheet(sheetHead('حساب الإدارة')+`<div class="sheet-body"><p dir="ltr">${E(state.user?.email)}</p>${button('تخصيص المظهر','appearance','','secondary','sliders-horizontal')}${button('تسجيل الخروج','logout','','secondary','sign-out')}</div>`);}
 if(a==='logout'){await logout();}
 if(a==='notifications'){notices.show();return;}
 if(/^notices?-/.test(a)){void notices.press(a,v,b);return;}
 if(a.startsWith('push-'))return need('push',()=>push.press(a,v,b));
 if(a==='search-result'&&v==='order-all:all'){
  const search=plainTyped(searchQuery);command.close();if(await clearWay())openOrders({search});
  return;
 }
 if(a==='search-result'&&v==='filtered-orders:quick'){
  const quick=orderIntent();
  if(quick){command.close();if(await clearWay())openOrders(quick.filters);}
  return;
 }
 // On what is open or ticked: it stays open.
 if(a==='search-result'&&v.startsWith('step:')){const step=searchSteps.get(v.slice(5));command.close();step?.run();return;}
 if(a==='search-result'){const hits=searchServer;command.close();if(!await clearWay())return;clickInSheet=false;const [type,id]=v.split(':');if(type==='command'||type==='filter')return startCommand(id);if(type==='route')navigate(id);if(type==='order')await showOrder(id);if(type==='product')await edit('product:'+id);if(type==='team'&&canRead('teams')&&await navigate('teams'))await showTeam(id);if(type==='team-row'&&canRead('teams')){
   const row=[...(hits?.teams||[]),...(hits?.linkedTeams||[])].find(t=>t.code===id);
   if(await navigate('teams',{},{ready(){state.teams.tab='live';state.teams.filters={...blankTeams().filters,search:id};state.teams.offset=0;}})&&row?.id)await showTeam(row.id);
  }
  if(type==='statement'&&canRead(FINANCIAL_STATEMENTS_ROUTE)){
   const person=hits?.statements?.find(p=>p.person_type+'~'+p.id===id);
   if(person)await navigate(FINANCIAL_STATEMENTS_ROUTE,{},{ready:()=>pickStatement(id,person.name)});
  }
  if(type==='person'&&canRead('staff')){
   const [role,pid]=id.split('~');
   const row=[...(hits?.people||[]),...(hits?.marketers||[])].find(p=>p.id===pid&&p.role===role);
   if(row)await openDirectoryProfile(role,pid,row.phone||row.name);
  }}
});
document.addEventListener('change',e=>{
 const invite=e.target.closest('#admin-invite-form');
 if(!invite)return;
 if(e.target.name==='invite_kind'){void chooseInviteKind(invite,e.target.value);return;}
 if(e.target.matches('[data-ap-partner-choice]'))choosePartner(e.target);
 if(e.target.name==='access_set'){
  chooseSet(invite,e.target.value,accessAccount);paintAccess(invite);
  // The list opens under the last choice, below what is on the screen.
  if(e.target.value==='custom')e.target.closest('.access-set').scrollIntoView({block:'start',behavior:calm()?'instant':'smooth'});
 }else if(e.target.matches('[data-section]'))paintAccess(invite);
});
document.addEventListener('click',e=>{
 const copy=e.target.closest('#admin-invite-form [data-ap-copy]');if(copy){void copyLink(copy);return;}
 const bulk=e.target.closest('#admin-invite-form [data-permissions-all]');
 if(bulk&&!busy){
  const form=bulk.form;
  for(const select of form.querySelectorAll('[data-section]'))select.value=bulk.dataset.permissionsAll;
  dirty=true;showInviteError(form,'');paintAccess(form);return;
 }
 const again=e.target.closest('#admin-invite-form [data-permissions-back]');
 if(again&&!busy){
  dirty=true;showInviteError(again.form,'');restoreLevels(again.form,again.dataset.permissionsBack,accessAccount);paintAccess(again.form);
  // The button leaves with what it restored: the focus stays on the choice it belongs to.
  again.form.querySelector('[name="access_set"]:checked').focus({preventScroll:true});return;
 }
 const step=e.target.closest('#admin-invite-form [data-access-step]');
 if(step&&!busy){if(step.dataset.accessStep==='preview')showAccess(step.form,!e.detail);else sheetLevel.pop();return;}
 const now=e.target.closest('#admin-invite-form [data-access-now]');if(now){void readAccessNow(now.form);return;}
 if(e.target.closest('#admin-invite-form [data-ap-close]')&&!busy)void closeSheet();
});
document.addEventListener('input',e=>{
 const invite=e.target.closest('#admin-invite-form');
 if(invite){dirty=true;showInviteError(invite,'');if(e.target.matches('[data-permissions-search]'))paintPermissions(invite,accessAccount);else if(e.target.name==='name')paintAccess(invite);return;}
 if(e.target.matches('[data-admin-users-search]')){state.users.adminQuery=e.target.value;paintUsers();return;}
 const pack=e.target.closest('#pack-form');
 if(pack){
  if(!packOpen)return;
  // Another action starts again from one box (or none when nothing is free for it).
  if(e.target.name==='mode'){pack.elements.boxes.value=packMax(packOpen.pair,e.target.value)?'1':'0';pack.querySelector('[data-pack-error]').textContent='';}
  packSync(pack,packOpen.pair);return;
 }
 // Investment terms inside the product studio are saved on their own call: they never mark the product form as edited.
 if(e.target.matches('[data-inv-terms]')){investWork.terms.input();return;}
 // Options and the box link save on their own calls too (studioSideController), with their own unsaved state.
 if(e.target.closest('#editor [data-family],#editor [data-packlink]')){studioSide.input(e);return;}
 const limitsForm=e.target.closest('#editor[data-kind="limits"]');
 if(limitsForm){
  if(!e.target.matches('[data-sp-base]'))dirty=true;
  syncSupervisorLimits(limitsForm);return;
 }
 if(e.target.closest('#editor:not(.pc-form),#practice-account'))dirty=true;
 const threshold=e.target.closest('#cth-form');
 if(threshold){if(!canEdit())return;dirty=true;if(e.target.name==='discount_type')thresholdSync(threshold);return;}
 const rankings=e.target.closest('#rankings-form');
 if(rankings){if(canEdit())dirty=true;showRankingsProblem(rankings,'','');paintRankingsPreview(rankings,true);return;}
 const offer=e.target.closest('#offer-form');
 if(offer){
  // Searching the picker changes nothing in the offer.
  if(e.target.matches('[data-offer-pick-search],[data-offer-gift-search],[data-offer-combo-search]')){filterOfferPicker(offer,e.target.value,e.target.getAttribute('aria-controls'));return;}
  if(!canEdit())return;
  dirty=true;
  // Latin digits whatever the keyboard typed, keeping the caret where it was.
  if(e.target.matches('[name=discount_value],[name=max_per_order],[name=total_limit],[name=buy_qty],[name=get_qty],[name=min_total],[name=bk_value],[name=min_qty],[name=mb_buy],[name=mb_get],[name=mb_value],[name=clearance_qty],[name=bundle_price],[name^=part_qty_]')){const fixed=latinDigits(e.target.value);if(fixed!==e.target.value){const at=e.target.selectionStart;e.target.value=fixed;try{e.target.setSelectionRange(at,at);}catch{}}}
  showOfferProblem(offer,'','');offerSync(offer,e.target);offerPreview(offer);return;
 }
 if(e.target.matches('[data-audit-filter]')&&e.target.type==='search'){state.audit.filters.search=e.target.value;state.audit.offset=0;clearTimeout(auditTimer);auditTimer=setTimeout(()=>void loadAudit(),300);return;}
 if(e.target.matches('[data-cat-filter]')&&e.target.type==='search'){queueCatalogueSearch(e.target);return;}
 if(e.target.closest('form.product-studio')){clearTimeout(studioTimer);studioTimer=setTimeout(studioRefresh,150);}
 if(e.target.matches('[data-order-filter]')&&['text','search','number'].includes(e.target.type)){setOrderFilters({[e.target.dataset.orderFilter]:e.target.value},{debounce:true});return;}
 if(e.target.matches('[data-member-search]')){clearTimeout(memberTimer);const q=e.target.value.trim(),box=$('member-results');memberTimer=setTimeout(()=>void searchMembers(q,box),300);return;}
 if(state.route==='teams'&&teamWorkInput(e.target,state.teams,paintTeams))return;
 if(e.target.matches('[data-teams-search]')){const t=state.teams;t.filters.search=e.target.value;t.offset=0;clearTimeout(teamsTimer);teamsTimer=setTimeout(()=>void loadTeams(),300);return;}
 if(e.target.matches('[data-users-search]')){const u=state.users;u.query=e.target.value;u.offset=0;clearTimeout(usersTimer);if(u.role==='training')paintUsers();else usersTimer=setTimeout(()=>void loadUsers(),300);return;}
 if(e.target.matches('[data-page-search]')){
  const input=e.target,snapshot=generation,route=state.route;
  state.query=input.value;clearTimeout(pageSearchTimer);
  const apply=()=>{
   if(snapshot!==generation||route!==state.route||!input.isConnected||state.query!==input.value)return;
   const focused=document.activeElement===input,start=input.selectionStart,end=input.selectionEnd;
   render();
   if(focused){const next=document.querySelector('[data-page-search]');next?.focus({preventScroll:true});next?.setSelectionRange(start,end);}
  };
  if(input.value)pageSearchTimer=setTimeout(apply,140);else apply();
 }
 if(e.target.id==='global-search'){searchQuery=e.target.value;queueSearch();renderSearch();}
 if(e.target.matches('[data-spin]')){const m=state.data.media.find(m=>m.id===e.target.dataset.spin);if(m?.frames?.[Number(e.target.value)])$('spin-image').src=m.frames[Number(e.target.value)];}
});
document.addEventListener('change',e=>{
 if(e.target.matches('#editor[data-kind="team"] [name="manager_id"]'))return syncSalesParent(e.target.form,state.data.salesTitles);
 if(!e.target.matches('#editor [name="supervisor_id"]'))return;
 const scope=e.target.value.split(':')[0],form=e.target.form;
 for(const role of ['manager','deputy']){
  const el=form.elements[role+'_id'],selected=el.value.split(':');
  el.innerHTML=leaderOptions(state.data,role,scope,selected[0]===scope?selected[1]:'');
  el.disabled=!scope;
 }
 syncSalesParent(form,state.data.salesTitles);
});
document.addEventListener('input',e=>{
 const form=e.target.closest('.coverage-editor');
 if (!form || !editor?.coverage) return;
 if (['name','delivery_fee','shipping_fee','officer_fee','to'].includes(e.target.name)) {
  updateCoverageEditor(form,editor.coverage,state.data,e.target.name);
 }
});
document.addEventListener('change',e=>{
 // The payment's cap follows the balance it is received against.
 if(e.target.matches('#editor[data-kind="payment"] [name=scope]'))syncPaymentCap(e.target.form);
 const form=e.target.closest('.coverage-editor');
 if (form && editor?.coverage) updateCoverageEditor(form,editor.coverage,state.data,e.target.name);
 const f=e.target.closest('#editor[data-kind="staff"]');
 if(f){
   if(e.target.name==='role'){$('staff-role-fields').innerHTML=staffRoleFields(e.target.value,state.data);syncStaffTeam(f,state.data);}
   if(e.target.name==='province_id'&&$('staff-areas'))$('staff-areas').innerHTML=areaFields(e.target.value,state.data);
   if(e.target.name==='team_id')syncStaffTeam(f,state.data);
   const all=f.querySelector('[data-select-areas]'),areas=[...f.querySelectorAll('[name=areas]:enabled')];
   if(all&&e.target===all)areas.forEach(a=>a.checked=all.checked);
   if(all&&(e.target===all||e.target.name==='areas')){
     const confirm=f.elements.transfer,needsTransfer=areas.some(a=>a.checked&&a.dataset.previous);
     if(confirm){confirm.closest('label').hidden=!needsTransfer;confirm.required=needsTransfer;confirm.checked=false;}
   }
   if(all&&e.target.name==='areas'){all.checked=areas.every(a=>a.checked);all.indeterminate=!all.checked&&areas.some(a=>a.checked);}
 }
 if(e.target.matches('#practice-account [name=role]'))sheet.querySelectorAll('[data-team-field]').forEach(el=>{el.hidden=e.target.value!=='marketer';el.querySelector('select').required=!el.hidden;});if(e.target.closest('#editor:not(.pc-form),#practice-account')&&!e.target.matches('[data-inv-terms]')&&!e.target.closest('[data-family],[data-packlink]'))dirty=true;if(e.target.matches('[data-filter]')){state.filters[e.target.dataset.filter]=e.target.value;render();if(state.route==='pickups'&&['captain','province','status'].includes(e.target.dataset.filter))void loadPickups();if(e.target.dataset.filter==='warehouse')void loadInventory(e.target.value);}});
document.addEventListener('input',e=>{
 if(e.target.matches('#editor[data-kind="payment"] [name=amount]')){syncPaymentCap(e.target.form);return;}
 if(e.target.matches('[data-ship-filter][type=search]')){shippingWork.filter(e.target);return;}
 if(e.target.matches('[data-inv-filter][type=search]')){investWork.filter(e.target);return;}
 if(e.target.matches('[data-inv-setting]')){investWork.setting(e.target);return;}
 if(e.target.closest('form[id^="inv-"]')){dirty=true;investWork.sheetInput(e.target);return;}
 if(e.target.closest('#ship-company-form,#ship-settle-form,#ship-order-form,#ship-fees-form')){dirty=true;shippingWork.sheetInput(e.target);return;}
 if(e.target.matches('[data-peer-policy-search]')){peerWork.policySearch(e.target.value);return;}
 if(e.target.matches('[data-peer-filter][type=search]')){peerWork.filter(e.target);return;}
 if(e.target.closest('#peer-operation-form,#peer-settings-form,#peer-captain-policy-form'))dirty=true;
});
document.addEventListener('change',e=>{
 if(e.target.matches('[data-ship-filter]')&&e.target.type!=='search'){shippingWork.filter(e.target,true);return;}
 if(e.target.matches('[data-inv-filter]')&&e.target.type!=='search'){investWork.filter(e.target,true);return;}
 if(e.target.matches('[data-inv-qr-file]')){void investWork.qrUpload(e.target);return;}
 if(e.target.matches('[data-inv-setting]')){investWork.setting(e.target);return;}
 if(e.target.closest('form[id^="inv-"]')){dirty=true;investWork.sheetInput(e.target);return;}
 if(e.target.closest('#ship-company-form,#ship-settle-form,#ship-order-form,#ship-fees-form')){dirty=true;shippingWork.sheetInput(e.target);return;}
 if(e.target.matches('[data-peer-filter]')&&e.target.type!=='search'){peerWork.filter(e.target,true);return;}
 if(e.target.closest('#peer-operation-form,#peer-settings-form,#peer-captain-policy-form'))dirty=true;
});
// Inquiries (the catalogue's «استعلامات التوفّر») and the wait settings switch: their inputs keep their own drafts.
document.addEventListener('input',e=>{if(e.target.closest?.('#page [data-inq-group]')&&e.target.matches('[data-inq-text],[data-inq-period]'))inquiriesWork.event(e.target);});
document.addEventListener('change',e=>{if(e.target.closest?.('#page [data-inq-group]')&&e.target.matches('[data-inq-kind],[data-inq-pick]'))inquiriesWork.event(e.target);if(e.target.closest?.('#wsup-settings-form'))waitWork.change(e.target);});
document.addEventListener('input',e=>{if(e.target.id==='login-move-search')transition.filter();});
document.addEventListener('submit',async e=>{
 if(!mayWrite(e.target)&&e.target.id!=='appearance-form'&&e.target.closest('#page, #sheet')){
  e.preventDefault();return;
 }
 if(e.target.id==='sales-otp-delivery'){e.preventDefault();await otpWindow.delivery(e.target);return;}
 if(e.target.id==='owner-otp-window'){e.preventDefault();await otpWindow.change(e.target);return;}
 if(e.target.id==='admin-invite-form'){e.preventDefault();await submitAdminInvite(e.target);return;}
 if(e.target.id==='peer-operation-form'||e.target.id==='peer-settings-form'||e.target.id==='peer-captain-policy-form'){e.preventDefault();await peerWork.submit(e.target);return;}
 if(e.target.id==='peer-filters'){e.preventDefault();return;}
 if(['ship-company-form','ship-settle-form','ship-order-form','ship-fees-form'].includes(e.target.id)){e.preventDefault();await shippingWork.submit(e.target);return;}
 if(e.target.id?.startsWith('inv-')){e.preventDefault();await investWork.submit(e.target,e.submitter);return;}
 if(e.target.id==='editor'){e.preventDefault();await saveEditor(e.target,e.submitter);}
 if(e.target.id==='rankings-form'){e.preventDefault();await saveRankings(e.target);return;}
 if(e.target.id==='offer-form'){e.preventDefault();await saveOffer(e.target);return;}
 if(e.target.id==='cth-form'){e.preventDefault();await saveThreshold(e.target);return;}
 if(e.target.id==='pack-form'){e.preventDefault();await savePack(e.target);return;}
 if(['ops-decision-form','decision-reply','decision-again'].includes(e.target.id)){e.preventDefault();await captainWork.submit(e.target,e.submitter);return;}
 if(e.target.id==='creq-reject-form'){e.preventDefault();await requestsWork.submit(e.target);return;}
 if(['inc-pay-form','inc-review-form'].includes(e.target.id)){e.preventDefault();await incentivesWork.submit(e.target);return;}
 if(['incs-plan-form','incs-captain-form','incs-activate-form'].includes(e.target.id)){e.preventDefault();await incentiveSettingsWork.submit(e.target);return;}
 if(e.target.id==='wsup-settings-form'){e.preventDefault();await waitWork.submitSettings(e.target);return;}
 if(e.target.matches?.('[data-av-form]')){e.preventDefault();return;}
 if(e.target.id==='order-create'){e.preventDefault();if(!held())await submitOrder();return;}
 if(e.target.id==='appearance-form'){
  e.preventDefault();
  const p=readStyle(Object.fromEntries(new FormData(e.target)));
  try{localStorage.setItem(preferenceKey,JSON.stringify(p));}
  catch{e.target.querySelector('[data-nc-save-error]').textContent='تعذّر حفظ المظهر في هذا المتصفح. بقيت اختياراتك لإعادة المحاولة.';return;}
  applyPreferences(p);sheet.close();notify('حُفظ مظهر اللوحة.');
 }
 if(e.target.id==='practice-account'){e.preventDefault();await changePractice({action:'create',...Object.fromEntries(new FormData(e.target))},e.submitter);return;}
 if(e.target.id==='login-form'){e.preventDefault();const f=e.target,values=new FormData(f),free=working(f.querySelector('button'),'جارٍ الدخول…');$('login-error').textContent='';try{if(authGate.blocked)authGate.beginLogin();const r=await client.auth.signInWithPassword({email:values.get('email').trim(),password:values.get('password')});if(r.error)throw arabicFailure(r.error,'تعذّر الدخول. يلزم التحقق من البريد وكلمة المرور.');f.elements.password.value='';authGate.completeLogin();await boot();}catch(error){if($('login-error'))$('login-error').textContent=arabicError(error,'تعذّر الدخول. يمكن إعادة المحاولة.');}finally{free();}}
});
leaveGuard.window(sheet,{scope:'sheet',busy:()=>busy,away:closeSheet});
// However the sheet closes (its button, Escape, after saving): drop its history steps, unmark the record, and return
// focus and the list position to where the record was opened from, even if the list redrew meanwhile.
sheet.addEventListener('close',()=>{
 // A close event that arrives after the sheet was opened again belongs to the previous sheet: openSheet settled it.
 if(sheet.open)return;
 // The line of the home page has its «ابدأ» again before the focus looks for it.
 const passed=passWork?.leave();
 const depth=sheetDepth,opener=!passed&&sheet.classList.contains('docked')?openerOf(sheetStack[0]?.record||currentRecord):null;sheetDepth=0;sheetStack=[];sheetInner=null;linked=null;paying=null;stepHash='';
 goneRecord=currentRecord;if(!sheetGoing())sheetGone(goneRecord);
 currentRecord=null;markCurrent(null);live.closed();numberLine.forget();
 if(depth>0)nav.rewind(depth);
 // Where the list stood is for that list alone: another one, or another section, that was entered meanwhile has its own place.
 if(phone()&&scrolledList===listPlace()&&Math.abs(scrollY-listScroll)>2)window.scrollTo({top:listScroll,behavior:'instant'});
 const target=passed?document.querySelector('[data-pass-line] .button')||document.querySelector('[data-pass-line]'):opener||(returnFocus?.isConnected?returnFocus:findByKey(returnKey)),active=document.activeElement;
 // The browser gives the focus back to where it was at the first opening (sheetOrigin): after steps, the open row is another.
 if(target&&(!active||active===document.body||active===sheetOrigin||active===sheet||sheet.contains(active)))target.focus({preventScroll:true});
 const from=orderFrom;orderFrom=null;if(from?.still())void reopenOrder(from);
});
// Back in an order from one of the other orders of its number: the keyboard is on the one she came from.
function returnToLine(left){
 numberLine.sync();
 if(left?.kind==='order'&&(!document.activeElement||document.activeElement===document.body))sheet.querySelector(`.number-order[data-value="${CSS.escape(left.id)}"]`)?.focus({preventScroll:true});
}
// Whatever has an address offers it in its head, before the way out.
new MutationObserver(()=>{
 const head=linked&&sheet.querySelector('.sheet-head');if(!head||head.querySelector('.link-copy'))return;
 const copy=document.createElement('template');copy.innerHTML=button('نسخ الرابط','link-copy','','icon-button link-copy','link-simple');
 head.insertBefore(copy.content.firstElementChild,head.querySelector(':scope>[data-action="close"]'));
}).observe(sheet,{childList:true});
// Every record header gets a back control (the phone's way out, and the way up from a nested record).
new MutationObserver(()=>{if(!sheet.classList.contains('record'))return;const head=sheet.querySelector('.sheet-head');if(head&&!head.querySelector('.record-back'))head.insertAdjacentHTML('afterbegin',`<button type="button" class="record-back icon-button" data-action="record-back" aria-label="رجوع">${icon('arrow-right')}</button>`);sheet.classList.toggle('nested',sheetDepth>1);}).observe(sheet,{childList:true});
for(const type of ['pointerdown','keydown'])document.addEventListener(type,e=>{if(type==='pointerdown'||e.key==='Enter'||e.key===' '){clickInSheet=sheet.contains(e.target);stepped=false;}},true);
// Desktop lists: arrows (and j/k) move between records, and the record beside the list follows; Escape closes it.
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||command.open)return;
 const t=e.target,typing=inField(t);
 if(e.key==='Escape'&&sheet.open&&sheet.classList.contains('docked')&&!document.querySelector('details.popover[open]')&&!$('confirm').open){e.preventDefault();void closeSheet();return;}
 // The keys walk the lists that open beside their record, and those whose records are ticked.
 if(typing||!SPLIT_ROUTES.has(state.route)&&!work.on()||(sheet.open&&!sheet.classList.contains('docked')))return;
 const arrow={ArrowDown:1,ArrowUp:-1}[e.key],delta=arrow||(pressed(e,'j')?1:pressed(e,'k')?-1:0);if(!delta)return;
 // From the record itself too: right after it opened, on its title or its bar. Elsewhere in it the arrows scroll, as ever,
 // and the letters still move on, as they do from anywhere else on the screen. A menu, a tab strip and a form being filled
 // keep their keys. The box of a row stands for the row.
 let from=t.closest?.('#page')&&(t.closest('.nc-tick')&&openerOf(work.current())||t);
 if(!from||!arrow&&!recordOpeners().some(el=>el===from||el.contains(from)||from.contains(el))){
  if(busy||dirty||editor!==null||document.querySelector('details.popover[open]')||t.closest?.('[role=tablist],[role=menu],[role=listbox]'))return;
  if(arrow&&t!==document.body&&(!sheet.contains(t)||(t!==sheet&&!t.closest('#sheet-title,.nc-sequence'))))return;
  // Nothing is open: the letters go on from the row that is marked, or from the first one. The arrows scroll the page.
  if(!sheet.open){if(arrow)return;e.preventDefault();const row=openerOf(work.current());if(row)markWorkRecord(stepRecord(row,delta)||row);else standFirst();return;}
  const bar=sheet.querySelector('.nc-sequence');
  if(bar){e.preventDefault();bar.querySelector(delta>0?'button:last-child':'button:first-child').click();return;}
  from=openerOf(currentRecord);if(!from)return;
 }
 const next=stepRecord(from,delta);if(!next)return;e.preventDefault();markWorkRecord(next);
 if(sheet.open&&sheet.classList.contains('docked')){clickInSheet=false;stepped=true;next.click();setTimeout(()=>next.isConnected&&next.focus({preventScroll:true}),0);}
});
// The other keys, and their list («?»): console-shortcuts.js.
const standFirst=()=>{const first=recordOpeners()[0];if(!first)return;first.focus({preventScroll:true});first.scrollIntoView({block:'nearest'});markWorkRecord(first);};
const STATE_KEY={id:'state',key:'S',label:'تغيير حالة الطلب'};
const shortcutsHere=()=>({list:(SPLIT_ROUTES.has(state.route)||work.on())&&recordOpeners().length?{orders:'طلب',teams:'فريق'}[state.route]||'سجل':'',picks:work.on(),actions:work.on()?[...work.actions(),...state.route==='orders'?[STATE_KEY]:[]]:[],search:!!searchField()});
wireShortcuts({ready:()=>!!state.user&&!state.partnerOnly&&!state.adsOnly&&!command.open,editing:()=>busy||dirty||editor!==null,here:shortcutsHere,
 current:()=>work.current(),toggle:record=>work.toggle(record),run:action=>{if(action!==STATE_KEY)return void work.run(action.id);const now=work.current();now?orderWork.openStatus(now.id,document.querySelector(`#page [data-status-menu="${CSS.escape(now.id)}"]`)||openerOf(now)):standFirst();},first:standFirst,close:()=>work.close(),
 open(record){clickInSheet=false;openerOf(record)?.click();},
 nothing:()=>notify('لا إجراء يمكن التراجع عنه الآن.',{kind:'info',key:'undo'})});

window.visualViewport?.addEventListener('resize',syncInviteViewport);
window.visualViewport?.addEventListener('scroll',syncInviteViewport);
// The searches of the form (data-pick) are not part of the order until something is chosen from them.
sheet.addEventListener('input',e=>{
 if(e.target.form?.id!=='order-create'||e.target.closest('[data-pick]'))return;
 if(e.target.name==='phone'&&!e.isComposing)syncOrderPhone(e.target.form);
 orderChanged();
 if(e.target.name==='phone')orderCaller();else if(e.target.name==='qty')orderShelfPaint();
});
sheet.addEventListener('compositionend',e=>{if(e.target.form?.id!=='order-create'||e.target.name!=='phone')return;syncOrderPhone(e.target.form);orderChanged();orderCaller();});
// Enter in a field would send the form in the middle of the call.
sheet.addEventListener('keydown',e=>{if(e.key!=='Enter'||e.isComposing||e.defaultPrevented||e.target.form?.id!=='order-create'||e.target.closest('[data-pick]')||!e.target.matches('input,select'))return;e.preventDefault();void orderNext(e.target);});
sheet.addEventListener('focusout',e=>{if(e.target.form?.id==='order-create'&&e.target.name==='phone')syncOrderPhone(e.target.form,{force:true});});
sheet.addEventListener('copy',e=>{
 const input=e.target;if(input.form?.id!=='order-create'||input.name!=='phone'||!e.clipboardData)return;
 if(input.selectionStart!==0||input.selectionEnd!==input.value.length)return;
 const number=validateSyrianMobile(input.value);if(!number.valid)return;
 e.preventDefault();e.clipboardData.setData('text/plain',number.canonical);
});
sheet.addEventListener('change',e=>{
  if(e.target.form?.id!=='order-create')return;
  if(!orderDraft||e.target.closest('[data-pick]'))return;
  orderSync();
  // The province changes the areas, the area whose shelf is spoken of, and the kind of the order who it is for.
  if(e.target.name==='province'){orderDraft={...orderDraft,area:''};orderWrite();$('order-area-hint').innerHTML=areaHint(orderDraft,state.data);}
  if(e.target.name==='area'){void orderShelf();$('order-area-hint').innerHTML=areaHint(orderDraft,state.data);}
  if(e.target.name==='mode'){orderMode();return;}
  orderChanged();
});
document.addEventListener('keydown',e=>{if(e.key==='Tab'&&document.querySelector('.workspace.menu-open')&&!sheet.open&&!command.open){const items=[...document.querySelectorAll('.sidebar a[href],.sidebar button')].filter(el=>el.getClientRects().length);if(items.length&&((e.shiftKey&&document.activeElement===items[0])||(!e.shiftKey&&document.activeElement===items.at(-1)))){e.preventDefault();(e.shiftKey?items.at(-1):items[0]).focus();}}if((e.ctrlKey||e.metaKey)&&pressed(e,'k')){e.preventDefault();if(!document.querySelector('dialog:modal:not(#sheet)'))openSearch();}if(e.key==='Escape'&&document.querySelector('.workspace.menu-open')){document.querySelector('.workspace').classList.remove('menu-open');setMenuExpanded(false);[...document.querySelectorAll('[data-action="menu"][aria-controls]')].find(x=>x.getClientRects().length)?.focus();}if(command.open&&e.target.id==='global-search'&&e.key==='ArrowDown'){e.preventDefault();$('search-results').querySelector('button')?.focus();}});
// The event's own address, not the current one: a record's back step can land between the navigation and its event.
window.addEventListener('hashchange',e=>{
 if(state.brokerGrants&&location.hash!=='#telecom')history.replaceState(null,'','#telecom');
 if(!state.user||state.partnerOnly)return;const hash=new URL(e.newURL).hash,route=routeFromHash(hash);
 if(nav.rewinding()){nav.settled(()=>{if(route!==state.route)navigate(route,{},{motion:'fade'});});return;}
 if(state.routes&&!canRead(readAddress(location.hash).route))history.replaceState(null,'','#'+route);
 const now=routeFromHash();if(now!==state.route)navigate(now,{},{fromHistory:true,motion:'fade'});});
// Back and forward. A step out of a record level returns to the previous level or closes the record; a step between
// sections returns to that section at its list position; a fresh hash link (no state) is a new section from the top.
window.addEventListener('popstate',async e=>{
 if(state.partnerOnly)return;
 if(nav.popped(e.state)){
  // A record's address that a rewind carried back: its section comes back with `resume` (createNavigator), and the record after it.
  const held=location.hash,came=readAddress(held);
  if(came.record&&nav.rewinding())nav.settled(()=>setTimeout(async()=>{if(routeFromHash(held)===state.route||await asked)void follow(came);}));
  return;
 }
 if(!state.user)return;
 // A step or a new address is the last word over a section that was pressed and is not here yet.
 if(coming){coming='';lightSection(state.route);}
 // A window that asks for a step stands over what is open: Back closes it (console-step-window.js), and what is under it stays.
 if(stepOpen()){sheet.open&&sheetDepth>0?stepIn(sheetDepth):nav.commit(state.route,{list:onList()});return;}
 if(adminAi.isOpen())adminAi.close(false);
 const st=e.state,target=st&&typeof st.ncSheet==='number'?st.ncSheet:0,came=readAddress(location.hash);
 // Back right after a record was closed, before its close event took the record's own steps out of the history: this step was the first
 // of those, so the rest of them and hers are still to go.
 if(!sheet.open&&sheetDepth>0&&st){const depth=sheetDepth;sheetDepth=0;history.go(-depth);return;}
 if(sheet.open&&sheetDepth>0&&st&&target<sheetDepth){
  // While the inner screen saves, its own way back is locked, and so is this one.
  if(target>0&&(sheetInner||editor?.said)&&busy){stepIn(sheetDepth);return;}
  if(target>0&&sheetInner){const back=sheetInner;sheetInner=null;sheetDepth=target;back();return;}
  if(target>0&&sheetStack.length){
   if(leaveGuard.dirty('sheet')&&!await leaveGuard.ask('sheet')){stepIn(sheetDepth);return;}
   editor=null;dirty=false;++modalGeneration;const prev=sheetStack.pop(),left=currentRecord;sheetDepth=target;currentRecord=prev.record;({linked,stepHash}=prev);if(prev.plain)sheet.classList.remove('record');sheet.innerHTML=prev.html;sheet.scrollTop=prev.top;settle('back');markCurrent(currentRecord);if(currentRecord?.kind==='order'&&state.route==='orders')attachSequence('orders',currentRecord.id);if(currentRecord)live.resume(currentRecord.kind,currentRecord.id);returnToLine(left);
   if(currentRecord?.kind==='pickup'){pickupDrawn='';repaintPickup();}
   // Drawn as it was left before a step to another list (reopenOrder): the server may know better.
   if(currentRecord?.left){currentRecord={...currentRecord,left:false};if(currentRecord.kind==='order')void showOrder(currentRecord.id,{again:true});}
   notices.restored();return;
  }
  // After a reload the level below is known by its address alone. The same record again was under one of its own windows: that is
  // one step for her, not two.
  if(target>0&&came.record&&linked){
   if(leaveGuard.dirty('sheet')&&!await leaveGuard.ask('sheet')){stepIn(sheetDepth);return;}
   sheetDepth=target;if(addressOf(came.record)===stepHash)history.back();else void follow(came,{entry:target});return;
  }
  const depth=sheetDepth;sheetDepth=0;await closeSheet();if(sheet.open){sheetDepth=depth;stay();stepIn(depth);return;}
  if(routeFromHash()===state.route&&numberListOf(state.route,st)===onList())return;
 }
 const route=routeFromHash();
 // The leadership details' own entry on the phone (console-leadership.js): leaving it closes the details only.
 if(leadership?.open&&state.route===LEADERSHIP_ROUTE&&route===LEADERSHIP_ROUTE&&!st?.ncLeadership){leadership.popped();return;}
 if(!st){
  // On a no the record stays: navigate(), which the same step reached through its hash change, puts the address back.
  if(sheet.open&&sheetDepth>0){const depth=sheetDepth;sheetDepth=0;await closeSheet();if(sheet.open){sheetDepth=depth;if(route===state.route&&history.state===null)history.back();return;}}
  const entered=route===state.route||navigate(route,{},{fromHistory:true,motion:'fade'});if(!leaving)nav.stamp(state.route,onList());
  if(await entered)void follow(came);return;}
 // To, from or within the list of a number (openNumberList): a step of its own, which a record over it names too. Back at the step
 // it was opened from, its order opens again.
 const list=numberListOf(route,st),on=onList();
 if(list||on){
  const motion=nav.step(st),{from}=orderLists.get(on)||{},same=route===state.route&&list===on;
  const entered=same||navigate(route,{},{fromHistory:true,restore:true,motion,list});
  if(target>0&&came.record&&!sheet.open){if(await entered)void follow(came,{entry:target});}
  else if(!same&&from&&from.at===st.at&&await entered)void reopenOrder(from);
  return;
 }
 const way=nav.step(st);if(route!==state.route)navigate(route,{},{fromHistory:true,restore:true,motion:way});
 if(target>0&&came.record&&!sheet.open&&(route===state.route||await asked))void follow(came,{entry:target});
});

const unsaved=()=>leaveGuard.dirty()||busy||!!goalsAdmin?.dirty||!!downloadStudio?.dirty||!!club?.draft||!!investWork.draft()||!!introCenter?.draft||!!custodyAudit.draft()||!!inquiriesWork.draft();
window.addEventListener('beforeunload',e=>{if(unsaved()){e.preventDefault();e.returnValue='';}});
// The account asked again: true when it may go on. No answer keeps the console, the open window and what was typed, under the
// strip (verifyAccess told console-access.js); anything else the server says closes the console as it is read.
async function recheckAccess(){
 if(!state.user){
  if(!unopened)return true;
  try{await backend.rpc('my_access');}catch(e){if(noAnswer(e)){access.lost();return false;}}
  access.heard();if(unopened&&![...root.querySelectorAll('#login-form input')].some(x=>x.value))void boot();
  return false;
 }
 try{return await verifyAccess();}
 catch(e){
  if(noAnswer(e)&&!authGate.blocked)return false;
  endSession(arabicError(e,'تعذّر التحقق من الجلسة.'));return false;
 }
}
// The account check always comes first, including on resuming an old tab.
function visibleReferences(allowed,back=false){
 if(!allowed||!state.user||!state.loaded||state.loading||busy||state.partnerOnly||state.adsOnly)return;
 if(back)backend.clearReferences('leaders','live','practice','programme','profitability');
 if(['orders','teams'].includes(state.route))void loadOrderLeaders();
 if(state.route==='teams'&&!state.scoped&&!backend.hasReference('live')){
  const data=state.data;
  void loadTeamDirectories(data).then(()=>{if(state.data===data&&state.route==='teams')paintTeams();});
 }
 if(['goals','catalogue'].includes(state.route))void checkProgramme();
}
window.addEventListener('focus',()=>void access.again().then(ok=>visibleReferences(ok,true)));
// The browser itself says the line is cut: the next request waits for a fresh check, however short the cut was.
window.addEventListener('offline',()=>{if(state.user)access.lost();});
window.addEventListener('online',()=>void access.back());
setInterval(()=>{newOrders.sweep();freshenPostponed();if(!document.hidden&&!busy)void access.again().then(ok=>visibleReferences(ok));},60000);
watchTabs();watchFolds();watchResults();watchRailTips();watchCutText();watchDropZones();watchWaits();watchContacts(notify);watchRecordBar();arrived('orders',()=>watchOrderPage(()=>state.user?.id));watchDigits();watchInvalid();watchProblems();watchViewport();watchPhoneSheets();watchSheets({held:d=>d===sheet?busy||leaveGuard.dirty('sheet'):leaveGuard.dirty(d)});keepFocus(root,()=>state.route);
// Lists draw cards on phones and tables elsewhere, so crossing the breakpoint redraws the section (the list position is kept by the browser).
// The text size of the browser moves the breakpoint too. It is chosen in the browser's own settings, so the console sees it on the way back.
const narrow=matchMedia('(max-width:760px)');let drawnNarrow=narrow.matches;
const redrawWidth=()=>{if(narrow.matches!==drawnNarrow){drawnNarrow=narrow.matches;render();}};
narrow.addEventListener('change',redrawWidth);window.addEventListener('focus',redrawWidth);
watchBars();
client.auth.onAuthStateChange((event,session)=>{
 if(event==='SIGNED_OUT'&&state.user)endSession();
 else if(event==='SIGNED_IN'&&state.user&&session?.user?.id&&session.user.id!==state.user.id){clean();queueMicrotask(()=>void boot());}
});
if(/[?&]open=/.test(location.search)){pressedNotice=location.pathname+location.search;history.replaceState(history.state,'',location.pathname+location.hash);}
navigator.serviceWorker?.addEventListener('message',e=>{if(e.data?.type==='naturecare-console-open'){pressedNotice=String(e.data.url);openPressed();}});
if(sessionStorage.getItem('naturecare-console-account-ready')==='1'){
 sessionStorage.removeItem('naturecare-console-account-ready');loginView('حُفظت كلمة المرور. يلزم تسجيل دخولك بالكلمة الجديدة.');
}else void boot();
