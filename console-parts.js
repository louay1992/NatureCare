// What the first visit does not need comes when it is opened: the scripts and styles of a section, or of a tool a button
// opens. The shell, the home page and what they stand on are the only files console.html loads by itself.
//  · PARTS names each part, its files and its styles, and SECTIONS the part behind each section. A part names every file it
//    loads, also those another of its files imports, so they are asked for together and not one after the other.
//  · What a file gives is one of the `let` names below. They are empty until its part is here, and whoever imports one from
//    here sees it filled: nothing of a section runs before bring() of its part has answered.
//  · A section that is opened waits in renderPage() (console-views.js); a window opened from another section waits in need()
//    (console-app.js); a controller made for a part is a later().
// A file that did not come may be asked for again. This page never loads itself again: a form may be open.
// tests/console-parts.test.cjs holds the first visit to its size and each part to its files.

// ---- The files, and what is taken from them ----
export let cursor,showSequence;
const sequence=()=>import('./console-daily-sequence.js').then(m=>{({cursor,showSequence}=m);});
export let watchOrderPage,revisionsBlock;
const orderPage=()=>import('./console-order-page.js').then(m=>{({watchOrderPage,revisionsBlock}=m);});
export let COMING,numberOrders;
const orderNumbers=()=>import('./console-number-orders.js').then(m=>{({COMING,numberOrders}=m);});
export let ordersPage,importTemplateData,parseImportCells,importSignature,importRequestId,importSheet,importList,importProgress,importActions,importStatusCell,IMPORT_PAGE;
const orders=()=>import('./console-orders.js').then(m=>{({ordersPage,importTemplateData,parseImportCells,importSignature,importRequestId,importSheet,importList,importProgress,importActions,importStatusCell,IMPORT_PAGE}=m);});
export let editForm,leaderOptions,syncSalesParent,mediaRow,orderSheet,productSheet,orderEditLine,syncPaymentCap,payAll;
export let pickupChoice,assignedWords;
const pickupChoiceFile=()=>import('./console-pickup-choice.js').then(m=>{({pickupChoice,assignedWords}=m);});
const forms=()=>import('./console-forms.js').then(m=>{({editForm,leaderOptions,syncSalesParent,mediaRow,orderSheet,productSheet,orderEditLine,syncPaymentCap,payAll}=m);});
export let localPhone,staffRoleFields,areaFields,syncStaffTeam;
const staffFields=()=>import('./staff-fields.js').then(m=>{({localPhone,staffRoleFields,areaFields,syncStaffTeam}=m);});
export let personalReturnDialog;
const personalReturns=()=>import('./console-personal-returns.js').then(m=>{({personalReturnDialog}=m);});
export let orderReturnDialog;
const orderReturns=()=>import('./console-order-returns.js').then(m=>{({orderReturnDialog}=m);});
export let syncSupervisorLimits,tiersSheet,bindTiers,guidanceSheet,bindGuidance,supervisorPresetsSummary;
const supervisorPricing=()=>import('./console-supervisor-pricing.js').then(m=>{({syncSupervisorLimits,tiersSheet,bindTiers,guidanceSheet,bindGuidance,supervisorPresetsSummary}=m);});
export let createOrderSteps;
const orderSteps=()=>import('./console-order-steps.js').then(m=>{({createOrderSteps}=m);});
export let createListSteps;
const listSteps=()=>import('./console-list-steps.js').then(m=>{({createListSteps}=m);});
export let phoneProblem,readOrderDraft,draftPayload,orderCreateSheet,syncOrderPhone,priceRequest,summaryState,summaryView,totalView,createLabel,CALL,callerPhone,mayBePostponed,fillFromCustomer,withdrawFilled,knownView,oldNoteView,areaHint,areaOptions,whoView,linesView,lineStock,pickSource;
const orderCreate=()=>import('./console-order-create.js').then(m=>{({phoneProblem,readOrderDraft,draftPayload,orderCreateSheet,syncOrderPhone,priceRequest,summaryState,summaryView,totalView,createLabel,CALL,callerPhone,mayBePostponed,fillFromCustomer,withdrawFilled,knownView,oldNoteView,areaHint,areaOptions,whoView,linesView,lineStock,pickSource}=m);});
export let watchPickers;
const picker=()=>import('./console-picker.js').then(m=>{({watchPickers}=m);});
export let exchangeDesk;
const exchanges=()=>import('./console-exchanges.js').then(m=>{({exchangeDesk}=m);});
export let captainOps,followupsPage,decisionsPage,roundsPage,versionsPage;
const captainOpsFile=()=>import('./console-captain-ops.js').then(m=>{({captainOps,followupsPage,decisionsPage,roundsPage,versionsPage}=m);});
export let captainRequestsController,captainRequestsPage;
const captainRequests=()=>import('./console-captain-requests.js').then(m=>{({captainRequestsController,captainRequestsPage}=m);});
export let studioMediaRow,studioIssues,readinessView,phonePreview,productStudio,cataloguePage,collectionForm,collectionItem,inspectMedia,filteredProducts,catalogueSlice,showResults,catalogueResults,catalogueBulk,catalogueRows,catalogueLines,allSelected,familyMarks,filterCounts,ISSUES,rankingsSheet,rankingsPreview,rankingsProblem,rankingsField,
 offerForm,offerQueueOf,offerValues,offerPending,offerProblem,offerField,showOfferProblem,offerSync,filterOfferPicker,offerSpan,offerPreviewView,offerMatches,sortOffers,offerWhere,offerEffect,offerGiven,studioSideController,famOf,reportBody,reportRange,reportMessage,damascusToday,dateKey,saleState;
const catalogue=()=>import('./console-catalogue.js').then(m=>{({studioMediaRow,studioIssues,readinessView,phonePreview,productStudio,cataloguePage,collectionForm,collectionItem,inspectMedia,filteredProducts,catalogueSlice,showResults,catalogueResults,catalogueBulk,catalogueRows,catalogueLines,allSelected,familyMarks,filterCounts,ISSUES,rankingsSheet,rankingsPreview,rankingsProblem,rankingsField,
 offerForm,offerQueueOf,offerValues,offerPending,offerProblem,offerField,showOfferProblem,offerSync,filterOfferPicker,offerSpan,offerPreviewView,offerMatches,sortOffers,offerWhere,offerEffect,offerGiven,studioSideController,famOf,reportBody,reportRange,reportMessage,damascusToday,dateKey,saleState}=m);});
export let refreshGallery,prepareGallery,appendGallery;
const gallery=()=>import('./console-gallery.js').then(m=>{({refreshGallery,prepareGallery,appendGallery}=m);});
export let thresholdForm,thresholdValues,thresholdProblem,showThresholdProblem,thresholdSync;
const thresholds=()=>import('./console-customer-thresholds.js').then(m=>{({thresholdForm,thresholdValues,thresholdProblem,showThresholdProblem,thresholdSync}=m);});
export let availabilityController,inquiriesController;
const availability=()=>import('./console-availability.js').then(m=>{({availabilityController,inquiriesController}=m);});
export let createPriceTable;
const productPrices=()=>import('./console-product-prices.js').then(m=>{({createPriceTable}=m);});
export let investController;
const invest=()=>import('./console-invest.js').then(m=>{({investController}=m);});
export let investPage;
const investViews=()=>import('./console-invest-views.js').then(m=>{({investPage}=m);});
export let movementTable,daysWait,invoiceStates,packSheet,packSync,packMax,packPaint,packDone,warehouseWorkspace,invoiceWorkspace;
const stock=()=>import('./console-stock.js').then(m=>{({movementTable,daysWait,invoiceStates,packSheet,packSync,packMax,packPaint,packDone,warehouseWorkspace,invoiceWorkspace}=m);});
export let daysEntry,openProposal;
const stockDays=()=>import('./console-stock-days.js').then(m=>{({entry:daysEntry,openProposal}=m);});
export let runoutRow,underOf,fillable,fillTo;
const runout=()=>import('./console-runout.js').then(m=>{({runoutRow,underOf,fillable,fillTo}=m);});
export let editStockInvoice,drawInvoiceDetails,invoiceDetails;
const invoiceEditor=()=>import('./console-invoice-editor.js').then(m=>{({editStockInvoice,drawInvoiceDetails,invoiceDetails}=m);});
export let drawTransfer,transferDetails,transferStatus,transferWorkspace;
const transfers=()=>import('./console-transfers.js').then(m=>{({drawTransfer,transferDetails,transferStatus,transferWorkspace}=m);});
export let excelReport,excelRead,cancelExcelJobs;
const excel=()=>import('./console-excel.js').then(m=>{({excelReport,excelRead,cancelExcelJobs}=m);});
export let inventoryChangesFromCells;
const inventory=()=>import('./console-inventory.js').then(m=>{({inventoryChangesFromCells}=m);});
export let shippingController,shippingPage;
const shipping=()=>import('./console-shipping.js').then(m=>{({shippingController,shippingPage}=m);});
export let coverageEditor,coverageMode,coverageWeek,coverageIssue,editCoverageBands,readCoverageEditor,updateCoverageEditor;
const coverage=()=>import('./console-coverage.js').then(m=>{({coverageEditor,coverageMode,coverageWeek,coverageIssue,editCoverageBands,readCoverageEditor,updateCoverageEditor}=m);});
export let waitSupplyController,waitSupplyPage;
const waitSupply=()=>import('./console-wait-supply.js').then(m=>{({waitSupplyController,waitSupplyPage}=m);});
export let peerTransfersController,peerTransferPage;
const peerTransfers=()=>import('./console-peer-transfers.js').then(m=>{({peerTransfersController,peerTransferPage}=m);});
export let userSheet,adminInviteForm,ADMIN_SCOPES,usersPage;
const users=()=>import('./console-users.js').then(m=>{({userSheet,adminInviteForm,ADMIN_SCOPES,usersPage}=m);});
export let readPermissions,paintPermissions,chooseSet,restoreLevels,chosenLevels,accountLevels;
const permissions=()=>import('./console-permissions.js').then(m=>{({readPermissions,paintPermissions,chooseSet,restoreLevels,chosenLevels,accountLevels}=m);});
export let accessPreview,accessSaid;
const accessSets=()=>import('./console-access-sets.js').then(m=>{({accessPreview,accessSaid}=m);});
export let bindUserProfile;
const profile=()=>import('./console-daily-profile.js').then(m=>{({bindUserProfile}=m);});
export let inviteSheet,SALES_ROLES;
const appLinks=()=>import('./marketer-app-links.js').then(m=>{({inviteSheet,SALES_ROLES}=m);});
export let inviteFields,invitePayload,inviteResult,copyLink,choosePartner,partnerRequest;
const partnerKit=()=>import('./console-ad-partner-kit.js').then(m=>{({inviteFields,invitePayload,inviteResult,copyLink,choosePartner,request:partnerRequest}=m);});
export let teamSheet,readTeamDirectory,teamWorkAction,teamWorkInput,teamsPage,teamsLine;
const teams=()=>import('./console-teams.js').then(m=>{({teamSheet,readTeamDirectory,teamWorkAction,teamWorkInput,teamsPage,teamsLine}=m);});
export let leadershipController,teamRequestsController;
const leadership=()=>import('./console-leadership.js').then(m=>{({leadershipController,teamRequestsController}=m);});
export let financialStatementsController;
const statements=()=>import('./console-financial-statements.js').then(m=>{({financialStatementsController}=m);});
export let custodyReconciliationController;
const custody=()=>import('./console-custody-reconciliation.js').then(m=>{({custodyReconciliationController}=m);});
export let profitabilityController;
const profitability=()=>import('./console-profitability.js').then(m=>{({profitabilityController}=m);});
export let incentivesController,incentivesPage;
const incentives=()=>import('./console-incentives.js').then(m=>{({incentivesController,incentivesPage}=m);});
export let incentiveSettingsController,incentiveSettingsPage;
const incentiveSettings=()=>import('./console-incentive-settings.js').then(m=>{({incentiveSettingsController,incentiveSettingsPage}=m);});
export let createClubCentre;
const clubCentre=()=>import('./console-club-centre.js').then(m=>{({createClubCentre}=m);});
export let createGoalsAdmin;
const goalsAdmin=()=>import('./console-goals-admin.js').then(m=>{({createGoalsAdmin}=m);});
export let createAdFunding;
const adFunding=()=>import('./console-ad-funding.js').then(m=>{({createAdFunding}=m);});
export let createPartnerSpace;
const partnerSpace=()=>import('./console-ad-partner-space.js').then(m=>{({createPartnerSpace}=m);});
export let createTsa;
const tsa=()=>import('./console-tsa.js').then(m=>{({createTsa}=m);});
export let createTelecom;
const telecom=()=>import('./console-telecom.js').then(m=>{({createTelecom}=m);});
export let transitionController,transitionLink,transitionPage;
const transition=()=>import('./console-transition.js').then(m=>{({transitionController,transitionLink,transitionPage}=m);});
export let otpWindowController,otpWindowCard;
const otpWindow=()=>import('./console-otp-window.js').then(m=>{({otpWindowController,otpWindowCard}=m);});
export let diagnosticsController,diagnosticsPanel;
const diagnostics=()=>import('./console-diagnostics.js').then(m=>{({diagnosticsController,diagnosticsPanel}=m);});
export let auditPage,readAudit,productHistory,historyView;
const audit=()=>import('./console-audit.js').then(m=>{({auditPage,readAudit,productHistory,historyView}=m);});
export let createEvening;
const evening=()=>import('./console-evening-page.js').then(m=>{({createEvening}=m);});
export let createPass;
const pass=()=>import('./console-pass-page.js').then(m=>{({createPass}=m);});
export let createPush;
const push=()=>import('./console-push.js').then(m=>{({createPush}=m);});
export let createQueue;
const queue=()=>import('./console-queue.js').then(m=>{({createQueue}=m);});
export let createDecisions;
const decisions=()=>import('./console-decisions.js').then(m=>{({createDecisions}=m);});
export let watchSpeed;
const speed=()=>import('./console-speed.js').then(m=>{({watchSpeed}=m);});
export let createAdminAi;
const adminAi=()=>import('./console-admin-ai.js').then(m=>{({createAdminAi}=m);});
export let manageMarketerHomeCards;
const homeCards=()=>import('./console-home-cards.js').then(m=>{({manageMarketerHomeCards}=m);});
export let manageAppLogos;
const branding=()=>import('./console-branding.js').then(m=>{({manageAppLogos}=m);});
export let manageAmbience;
const ambience=()=>import('./console-ambience.js').then(m=>{({manageAmbience}=m);});
export let createDownloadStudio;
const downloads=()=>import('./console-downloads.js').then(m=>{({createDownloadStudio}=m);});
export let createNatureLab;
const natureAi=()=>import('./console-nature-ai.js').then(m=>{({createNatureLab}=m);});
export let createIntroCenter;
const intros=()=>import('./console-intros.js').then(m=>{({createIntroCenter}=m);});
export let createBackupCenter;
const backups=()=>import('./console-backups.js').then(m=>{({createBackupCenter}=m);});
export let expressPanel;
const express=()=>import('./console-express.js').then(m=>{({expressPanel}=m);});
export let launchCentre;
const launch=()=>import('./console-launch.js').then(m=>{({launchCentre}=m);});
export let pricingSheet,bindPlans;
const galleryPlans=()=>import('./console-gallery-plans.js').then(m=>{({pricingSheet,bindPlans}=m);});

// ---- The parts ----
// name:{files, styles, needs: the parts it stands on}
const PARTS={
 // An order, a product, a team or a setting under edit, and the list of orders.
 forms:{files:[forms,pickupChoiceFile,orders,orderPage,orderNumbers,orderReturns,personalReturns,supervisorPricing,staffFields,appLinks,()=>import('./mobile-number.js')],styles:['console-number-orders.css']},
 // A receipt asks first about what the captain declared, and the areas of a captain are chosen by how they are served.
 receipt:{needs:['forms','requests'],files:[]},
 areas:{needs:['forms','delivery'],files:[]},
 // What is done to several records of a list, or to one from its row.
 steps:{files:[orderSteps,listSteps,()=>import('./console-followup-result.js'),()=>import('./console-captain-choice.js')],styles:['console-order-steps.css']},
 orders:{needs:['forms','steps'],files:[sequence],styles:['console-exchanges.css']},
 'new-order':{needs:['forms'],files:[orderCreate,picker]},
 exchanges:{files:[exchanges,()=>import('./console-exchange-views.js')],styles:['console-exchanges.css']},
 captains:{needs:['steps'],files:[captainOpsFile,()=>import('./console-decision-reply.js'),orderPage],styles:['console-decision-reply.css']},
 requests:{files:[captainRequests]},
 catalogue:{files:[catalogue,gallery,thresholds,availability,productPrices,supervisorPricing,investViews,sequence,()=>import('./catalogue-cover.js'),()=>import('./console-invest-product.js'),()=>import('./console-sales-programme.js')],styles:['console-product-prices.css']},
 // The file of one product: its investment terms are a tab of it.
 studio:{needs:['catalogue','forms','invest'],files:[]},
 stock:{files:[stock,runout,transfers,invoiceEditor],styles:['console-stock-days.css']},
 // How long a captain's stock lasts, and the transfer proposed from it: when such a warehouse is opened.
 'stock-days':{needs:['stock'],files:[stockDays]},
 excel:{files:[excel,inventory]},
 delivery:{files:[coverage,shipping]},
 'wait-supply':{files:[waitSupply,()=>import('./mobile-number.js')]},
 peers:{needs:['excel'],files:[peerTransfers,()=>import('./console-peer-reports.js')]},
 people:{files:[users,permissions,accessSets,profile,appLinks,partnerKit,sequence],styles:['console-access-sets.css','console-daily-profile.css','console-leadership.css']},
 teams:{needs:['steps'],files:[teams,appLinks,leadership,()=>import('./console-leadership-api.js'),sequence,()=>import('./console-team-work.js')],styles:['console-team-work.css','console-leadership.css']},
 leadership:{files:[leadership,()=>import('./console-leadership-api.js')],styles:['console-leadership.css']},
 statements:{files:[statements]},
 custody:{needs:['excel'],files:[custody,()=>import('./console-custody-export.js'),()=>import('./console-custody-followups.js')],styles:['console-custody-reconciliation.css']},
 profitability:{needs:['excel'],files:[profitability],styles:['console-profitability.css']},
 incentives:{files:[incentives,incentiveSettings]},
 invest:{files:[invest,investViews,()=>import('./console-invest-product.js'),()=>import('./console-invest-sheets.js'),()=>import('./console-sales-programme.js')]},
 plus:{files:[clubCentre,()=>import('./console-club-views.js'),()=>import('./console-club-api.js'),()=>import('./console-goal-wizard.js'),()=>import('./console-sales-programme.js'),()=>import('./console-prize-config.js'),
  ()=>import('./console-monthly-activity.js'),()=>import('./console-monthly-activity-views.js'),()=>import('./console-design-studio.js'),()=>import('./packages/naturecare-ui/src/studio/design-art.js')],styles:['console-design-studio.css']},
 goals:{files:[goalsAdmin,()=>import('./console-goals-admin-views.js'),()=>import('./console-club-views.js'),()=>import('./console-goal-wizard.js'),()=>import('./console-sales-programme.js'),()=>import('./console-prize-config.js')]},
 ads:{files:[adFunding,partnerKit,()=>import('./console-ad-partner-calculator.js'),()=>import('./console-ad-partner-accounts.js'),()=>import('./console-ad-creative.js')]},
 'ad-partner':{files:[partnerSpace]},
 tsa:{files:[tsa],styles:['console-tsa.css']},
 telecom:{files:[telecom,()=>import('./console-telecom-views.js'),()=>import('./console-telecom-pricing.js')],styles:['console-telecom.css']},
 settings:{files:[transition,otpWindow,supervisorPricing]},
 // What is logged is named in the words of the forms it came from.
 audit:{files:[audit,availability,branding,()=>import('./console-goal-wizard.js'),()=>import('./console-sales-programme.js')]},
 // «ما بقي قبل نهاية اليوم»: its lines open the records of the captains and of their requests.
 evening:{needs:['captains','requests'],files:[evening],styles:['console-evening.css']},
 // One decision after another, from the home page, a notice or a section.
 decisions:{files:[queue,decisions,()=>import('./console-leadership-api.js')]},
 // «مرور سريع على ما ينتظر»: every decision in it is the one of its own section.
 pass:{needs:['decisions','captains','requests'],files:[pass],styles:['console-pass.css']},
 // «إشعارات على هذا الهاتف»: with the notification centre, or when a notice of the phone was pressed.
 push:{files:[push],styles:['console-push.css']},
 diagnostics:{files:[diagnostics,speed]},
 speed:{files:[speed]},
 assistant:{files:[adminAi,()=>import('./console-admin-ai-settings.js')]},
 'home-cards':{files:[homeCards,()=>import('./console-sales-programme.js')]},
 branding:{files:[branding]},
 ambience:{files:[ambience,()=>import('./console-ambience-art.js'),()=>import('./console-ambience-core.js'),()=>import('./packages/naturecare-ui/src/ambience/core.js')]},
 downloads:{files:[downloads,()=>import('./console-downloads-media.js'),()=>import('./console-downloads-feed.js')],styles:['console-downloads.css','console-downloads-media.css']},
 'nature-ai':{files:[natureAi,orderPage],styles:['console-nature-ai.css']},
 intros:{files:[intros],styles:['console-intros.css']},
 backups:{files:[backups],styles:['console-backups.css']},
 express:{files:[express,()=>import('./console-express-settings.js')],styles:['console-express.css']},
 launch:{files:[launch,supervisorPricing,()=>import('./catalogue-planning.js'),()=>import('./catalogue-cover.js')],styles:['console-launch.css']},
 'gallery-plans':{files:[galleryPlans,supervisorPricing],styles:['console-gallery-plans.css']}
};
// The part behind each section. A section that is not here is drawn by what the first visit brought.
const SECTIONS={orders:'orders',catalogue:'catalogue',teams:'teams',leadership:'leadership',coverage:'delivery',shipping:'delivery',stock:'stock',invoices:'stock',transfers:'stock','wait-supply':'wait-supply',
 'financial-statements':'statements','custody-reconciliation':'custody','captain-requests':'requests',incentives:'incentives','incentive-settings':'incentives','peer-stock':'peers','peer-cash':'peers',
 followups:'captains',decisions:'captains',rounds:'captains',versions:'captains',profitability:'profitability','my-goals':'goals',points:'plus',investments:'invest','ad-funding':'ads',
 diagnostics:'diagnostics',activity:'audit',settings:'settings',staff:'people',downloads:'downloads','nature-ai':'nature-ai',intros:'intros',backups:'backups',tsa:'tsa',telecom:'telecom'};
export const partOf=route=>SECTIONS[route]||'';

// ---- Asking for them ----
const here=new Set(),coming=new Map(),uses=new Map(),faults=new Map(),failures=new Map();
/** Whether the part is here. '' is no part: what the first visit brought. */
export const have=part=>!part||here.has(part);
/**
 * What stopped the part, once it did and until it is asked for again: '' or 'failed' (the connection), 'renewed' (the site has
 * changed since this page was loaded) or 'stuck' (the site answers, and still they do not come: a browser may keep a failure).
 */
export const faultOf=part=>faults.get(part)||'';
/** Runs `use` when the part arrives, before anyone who waits for it goes on; at once when it is here. */
export function arrived(part,use){if(have(part))return void use();uses.set(part,[...uses.get(part)||[],use]);}

// The page keeps the <link> of each part in its place among the others, so which rule wins never depends on what was opened
// first. Until its part is asked for it is no stylesheet, and the browser leaves it alone.
const LATE='part-styles';
const linkOf=name=>[...document.querySelectorAll('link[href]')].find(link=>link.getAttribute('href').split('/').pop()===name);
const styled=new WeakSet();
function heard(name,link){
 return new Promise((done,refused)=>{
  link.addEventListener('load',()=>{styled.add(link);done();},{once:true});
  // While the page itself is loading console-start.js asks for a stylesheet again, by a new link in the place of this one.
  link.addEventListener('error',()=>setTimeout(()=>{
   const now=linkOf(name);
   if(now&&now!==link&&now.rel==='stylesheet')return heard(name,now).then(done,refused);
   if(now){const rest=now.cloneNode();rest.rel=LATE;now.replaceWith(rest);}
   refused(Error('styles: '+name));
  }),{once:true});
 });
}
function style(name){
 // A page that is not the console (a test, the training page) has its own styles.
 const link=typeof document==='object'?linkOf(name):null;
 if(!link||styled.has(link)||link.sheet)return null;
 const loading=heard(name,link);
 if(link.rel!=='stylesheet')link.rel='stylesheet';
 return loading;
}
// A release has its own address (scripts/console-release.cjs). When the console's page names another by now, the files of
// this one may be gone, and only a new load of the page helps. No answer at all is the connection's fault.
const RELEASE=/\/console-release\/([0-9a-f]{16})\//;
async function faultNow(again){
 try{
  const page=await fetch('/console.html',{cache:'no-store'});if(!page.ok)return 'failed';
  const mine=RELEASE.exec(import.meta.url)?.[1],now=RELEASE.exec(await page.text())?.[1];
  return mine&&now&&mine!==now?'renewed':again?'stuck':'failed';
 }catch{return 'failed';}
}
/** The part with all it stands on. It fails as one, and may be asked for again: what did arrive is not fetched twice. */
export function bring(part){
 if(have(part))return Promise.resolve();
 if(coming.has(part))return coming.get(part);
 faults.delete(part);
 const {needs=[],files,styles=[]}=PARTS[part];
 const all=Promise.all([...needs.map(bring),...files.map(file=>file()),...styles.map(style)]).then(()=>{
  here.add(part);coming.delete(part);failures.delete(part);
  for(const use of uses.get(part)||[])use();
  uses.delete(part);
 },async error=>{
  const times=(failures.get(part)||0)+1,fault=await faultNow(times>1);
  coming.delete(part);failures.set(part,times);faults.set(part,fault);
  throw Object.assign(Error('part: '+part,{cause:error}),{part,fault});
 });
 coming.set(part,all);all.catch(()=>{});
 return all;
}
/** Every part, for a test that draws every section. */
export const bringAll=()=>Promise.all(Object.keys(PARTS).map(bring));

// A controller of a part, made when the part arrives. Before that nothing of it is open, so there is nothing to put away and
// nothing unsaved (`still` holds what else it answers, and what the page reads without the section). Anything else asked of it
// waits for the files, and is dropped when they do not come: the section or the window that asked says so itself.
const STILL={reset(){},leave(){},close(){},dismiss(){},draft:()=>false,dirty:()=>false,uploading:()=>false,held:false,spot:null,blocking:()=>false,listFilters:null,actions:[]};
export function later(part,make,still={}){
 let real=null;arrived(part,()=>{real=make();});
 return new Proxy({},{get(_,key){
  if(real&&key in real)return real[key];
  if(key in still)return still[key];if(key in STILL)return STILL[key];
  if(real)return undefined;
  return (...args)=>bring(part).then(()=>real[key](...args),()=>undefined);
 }});
}

// The parts that are likely next, one after another while the browser has nothing else to do. Never when data is being saved,
// and a file that does not come now is asked for when it is needed.
const idle=run=>globalThis.requestIdleCallback?requestIdleCallback(run,{timeout:10000}):setTimeout(run,1500);
export const saving=()=>{const line=globalThis.navigator?.connection;return !!line&&(line.saveData===true||/(^|-)2g$/.test(line.effectiveType||''));};
export function bringQuietly(parts,going=()=>true){
 const [part,...rest]=[...new Set(parts)].filter(part=>part&&!have(part)&&!coming.has(part));
 if(!part||saving())return;
 idle(()=>{if(!going())return;bring(part).then(()=>bringQuietly(rest,going),()=>{faults.delete(part);});});
}
