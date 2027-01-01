require("./build/plus-surface.cjs")(__dirname);
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");
const config = getDefaultConfig(__dirname);
require("./build/studio.cjs")(__dirname);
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
// Split team screens from the initial web bundle. Native builds retain their direct import.
if (argv.includes("export") && argv.includes("web") && process.env.EXPO_PUBLIC_APP_VARIANT !== "supervisor") {
  // The unified web page is UTF-8. Emit Arabic directly instead of six ASCII
  // characters per letter. Keep Metro's other settings and the native output.
  const minifier = config.transformer.minifierConfig;
  config.transformer.minifierConfig = { ...minifier, output: { ...minifier.output, ascii_only: false } };
  const app = path.join(__dirname, "src/live/App.tsx");
  const entry = path.join(__dirname, "src/live/supervisor/SupervisorEntry.web.tsx");
  // Keep the balance card available at boot. Load the investment stack, including its
  // deposit entry, on first use from either host. Native builds retain direct imports.
  const shell = path.join(__dirname, "src/live/Shell.tsx");
  const invest = path.join(__dirname, "src/live/invest/InvestEntry.web.tsx");
  const previous = config.resolver.resolveRequest;
  config.resolver.resolveRequest = (context, name, platform) => {
    if (platform === "web" && name === "./invest/InvestRoot" &&
        (context.originModulePath === app || context.originModulePath === shell))
      return { type: "sourceFile", filePath: invest };
    if (platform === "web" && name === "./supervisor/SupervisorApp" && context.originModulePath === app)
      return { type: "sourceFile", filePath: entry };
    return previous ? previous(context, name, platform) : context.resolveRequest(context, name, platform);
  };
}
module.exports = config;
