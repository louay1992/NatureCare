// Where the store reads from. Set at build time (EXPO_PUBLIC_*), so each environment's build names its own server and
// a preview build can never read production by accident: there is no default server.
//
//   EXPO_PUBLIC_SUPABASE_URL       the server (preview, a test branch, or a local one)
//   EXPO_PUBLIC_SUPABASE_ANON_KEY  its public (anon) key: the guest read is all it opens
//   EXPO_PUBLIC_STORE_ENV          what the build is for: "local", "preview" or "production"
//   EXPO_PUBLIC_ORDERS_OPEN        "1" only once the owner opens the store to real orders (launch). Anything else: closed.
export type StoreEnv = "local" | "preview" | "production";

// Each name is written out in full: the bundler inlines `process.env.EXPO_PUBLIC_…` only as a literal.
const clean = (value: string | undefined) => value?.trim() || "";
const storeEnv = clean(process.env.EXPO_PUBLIC_STORE_ENV);

export const config = {
  url: clean(process.env.EXPO_PUBLIC_SUPABASE_URL).replace(/\/+$/, ""),
  anonKey: clean(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY),
  env: (["local", "preview", "production"].includes(storeEnv) ? storeEnv : "local") as StoreEnv,
  ordersOpen: clean(process.env.EXPO_PUBLIC_ORDERS_OPEN) === "1",
};

export const configured = () => !!config.url && !!config.anonKey;
