// Shared sales surfaces. Entry points supply the actor's server-scoped records
// and allowed actions. These components do not decide team or order access.
export { CategoriesScreen } from "../live/screens/Categories";
export { CatalogScreen } from "../live/screens/Catalog";
export { ProductScreen, QuickProduct } from "../live/screens/ProductRoute";
export { CartScreen, CheckoutScreen } from "../live/screens/CartRoute";
export { OrderDetail, OrdersScreen } from "../live/screens/OrdersRoute";
export { AccountScreen } from "../live/screens/Account";
export { ActivityScreen, FollowupCard } from "../live/screens/Activity";
export type { Catalog, Item, Order, Product, Profile } from "../live/model";
export type { Activity, Followup, Notice } from "../live/storefront/activity";
