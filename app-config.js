/* Source of truth for deployment endpoints.
   Read by console-app.js, captain-app.js, owner-app.js, apps/captain and scripts/build-web.cjs.
   These are public values (the Supabase anon key is designed to ship in the client); never add
   secrets or service-role keys here. The Edge Functions read their own credentials from Deno env. */
globalThis.DELIVERY_CONFIG = Object.freeze({
  supabaseUrl: "https://kppfaheorfkpifihjcpw.supabase.co",
  supabaseAnonKey: "sb_publishable_BbaCFpoD3OVVLAdjRlJiNQ_PW23Pr8_",
  appOrigin: "https://naturecare-operations.netlify.app",
  functionsPath: "/functions/v1",
});
