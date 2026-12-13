const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");
const config = getDefaultConfig(__dirname);
config.watchFolders=[...(config.watchFolders||[]),path.resolve(__dirname,"../..")];
// The shared NatureCare design kit (packages/naturecare-ui) is imported as "@naturecare/ui". Its own imports
// (react, react-native, react-native-svg, expo-linear-gradient, react-native-reanimated) resolve from this app, so there
// is one React and one Reanimated.
config.resolver.extraNodeModules={...(config.resolver.extraNodeModules||{}),"@naturecare/ui":path.resolve(__dirname,"../../packages/naturecare-ui")};
config.resolver.nodeModulesPaths=[...(config.resolver.nodeModulesPaths||[]),path.resolve(__dirname,"node_modules")];

// The isolated Android journey exercises the real permission UI, device handler,
// authentication and SQL binding without authenticating an emulator with Google.
// This transport fixture is unreachable in production or another Supabase project.
if (process.env.EXPO_PUBLIC_ACCEPTANCE_LOCAL === "1") {
  if (!/^http:\/\/(10\.0\.2\.2|127\.0\.0\.1|localhost):54321$/.test(process.env.EXPO_PUBLIC_SUPABASE_URL || ""))
    throw Error("Notification fixture requires the isolated local acceptance server");
  config.resolver.resolveRequest = (context, name, platform) => {
    if (name === "expo-notifications" && context.originModulePath === path.join(__dirname,"src/live/push.ts"))
      return { type:"sourceFile", filePath:path.join(__dirname,"tests/fixtures/notifications.acceptance.ts") };
    return context.resolveRequest(context,name,platform);
  };
}
// The web export ships only the icons the app imports (build/lucide-web-subset.cjs): Metro does not tree-shake, and the
// whole of lucide was a third of the browser bundle. Written once per export; the phones and the dev server keep the
// package as it is (a dev server would not see an icon added after it started).
const argv = process.argv || [];
if ((argv.includes("export") && argv.includes("web")) || process.env.NATURECARE_LUCIDE_SUBSET === "1") {
  const { writeSubset, PACKAGE } = require("./build/lucide-web-subset.cjs");
  const subset = writeSubset({
    dirs: [path.join(__dirname, "src"), path.join(__dirname, "index.ts"), path.resolve(__dirname, "../../packages/naturecare-ui/src")],
    packageDir: path.join(__dirname, "node_modules", PACKAGE),
    outFile: path.join(__dirname, "node_modules/.naturecare/lucide-web.mjs"),
  });
  const previous = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {
    if (platform === "web" && name === PACKAGE) return { type: "sourceFile", filePath: subset.file };
    return previous ? previous(context, name, platform) : context.resolveRequest(context, name, platform);
  };
}
// The supervisor app is built for Android only (build/supervisor-config.cjs): the marketer web export takes a stub for
// App.tsx's import of it, so the supervisor screens stay out of the browser bundle (Metro does not tree-shake; the whole
// supervisor tree had pushed the bundle past its budget). Phones and the supervisor build keep the real module, and
// only a web export installs this (a phone build has no resolver of its own, tests/acceptance-notifications.test.ts).
if (argv.includes("export") && argv.includes("web") && process.env.EXPO_PUBLIC_APP_VARIANT !== "supervisor") {
  const app = path.join(__dirname, "src/live/App.tsx");
  const stub = path.join(__dirname, "src/live/supervisor/SupervisorApp.stub.tsx");
  const previous = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {
    if (platform === "web" && name === "./supervisor/SupervisorApp" && context.originModulePath === app)
      return { type: "sourceFile", filePath: stub };
    return previous ? previous(context, name, platform) : context.resolveRequest(context, name, platform);
  };
}
module.exports = config;
