/* Production's real migration order (acceptance, 21 December 2026), shared by tests/catalogue-production-order.test.cjs
   (the schema, the checker, the grants and the old catalogue answers on it) and tests/catalogue-app-rpc-compat.test.cjs
   (the installed apps' RPCs on it). Production's journal ended at LATEST (nature_ai_order_review, #521) without the six
   Realtime files; it then received the six, the catalogue eight and what follows them in number order, up to
   20261222121000 as read on 22 December 2026 at 19:41 UTC. The files after that one are still to come. Production also recorded 20261202020000_captain_delivery_plan.sql after the shipping
   settlements (20261202060000): its orders.captain_eta is column 56 there and 44 in filename order. */
const {sourceMigrationFiles}=require('../../scripts/production-ads-plan.cjs');

const LATEST='20261221234500';   // production's last applied migration (nature_ai_order_review)
const realtime=sourceMigrationFiles.filter(f=>f.slice(0,14)>='20261220090000'&&f.slice(0,14)<='20261220100300');
const catalogue=sourceMigrationFiles.filter(f=>/^2026122210\d{4}_catalogue_/.test(f));
const [firstCatalogue,lastCatalogue]=[catalogue[0],catalogue.at(-1)];
const between=sourceMigrationFiles.filter(f=>f.slice(0,14)>LATEST&&f<firstCatalogue);
const later=sourceMigrationFiles.filter(f=>f>lastCatalogue);
const PLAN_FILE='20261202020000_captain_delivery_plan.sql',SETTLEMENTS='20261202060000_shipping_settlements.sql';
// Production's journal of today, in the order production applied it.
const productionBase=sourceMigrationFiles.filter(f=>f.slice(0,14)<=LATEST&&!realtime.includes(f)&&f!==PLAN_FILE)
 .flatMap(f=>f===SETTLEMENTS?[f,PLAN_FILE]:[f]);
const productionOrder=[...productionBase,...realtime,...between,...catalogue,...later];
// The last three rows of production's journal as read on 22 December 2026 (read-only): nature_ai_initiative and
// nature_ai_initiative_web (#512), then nature_ai_order_review (#521), without the Realtime six.
const JOURNAL_TAIL=['20261221135500_nature_ai_initiative.sql','20261221135600_nature_ai_initiative_web.sql','20261221234500_nature_ai_order_review.sql'];
// Production's journal as read on 22 December 2026, 19:41 UTC, after the rollout of the Realtime six, the catalogue eight,
// nature_ai_team_comparison and the customer's orders: its latest version, the files it has recorded in the order it ran them, its last rows,
// and the files merged since, which it receives next.
const NOW='20261222121000';
const applied=productionOrder.filter(f=>f.slice(0,14)<=NOW);
const pending=productionOrder.filter(f=>f.slice(0,14)>NOW);
const TAIL_NOW=['20261222110000_nature_ai_team_comparison.sql','20261222120000_customer_orders.sql','20261222121000_order_reconciliation.sql'];
// Supabase grants every new table, function and sequence of the public schema to the API roles (default privileges).
const SUPABASE_DEFAULTS=`alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
 alter default privileges in schema public grant all on functions to anon,authenticated,service_role;
 alter default privileges in schema public grant all on sequences to anon,authenticated,service_role;`;

module.exports={LATEST,realtime,catalogue,firstCatalogue,lastCatalogue,between,later,PLAN_FILE,SETTLEMENTS,productionBase,
 productionOrder,JOURNAL_TAIL,NOW,applied,pending,TAIL_NOW,SUPABASE_DEFAULTS};
