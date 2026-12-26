const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");
const config = getDefaultConfig(__dirname);
// The repository, as in the marketer app: the kit's live core reads live-core.js at its root.
config.watchFolders = [...(config.watchFolders || []), path.resolve(__dirname, "../..")];
// The shared NatureCare design kit (packages/naturecare-ui) is imported as "@naturecare/ui". Its own imports (react,
// react-native, react-native-svg, expo-linear-gradient, react-native-reanimated) resolve from this app, so there is one
// React and one Reanimated.
config.resolver.extraNodeModules = { ...(config.resolver.extraNodeModules || {}), "@naturecare/ui": path.resolve(__dirname, "../../packages/naturecare-ui") };
config.resolver.nodeModulesPaths = [...(config.resolver.nodeModulesPaths || []), path.resolve(__dirname, "node_modules")];

// The web export ships only the lucide icons the app imports: the marketer app's subset builder (Metro does not
// tree-shake, and the whole of lucide is about half of this bundle). Phones keep the package itself.
const argv = process.argv || [];
if (argv.includes("export") && argv.includes("web")) {
  const { writeSubset, PACKAGE } = require("../marketer/build/lucide-web-subset.cjs");
  const subset = writeSubset({
    dirs: [path.join(__dirname, "src"), path.join(__dirname, "App.tsx"), path.resolve(__dirname, "../../packages/naturecare-ui/src")],
    packageDir: path.join(__dirname, "node_modules", PACKAGE),
    outFile: path.join(__dirname, "node_modules/.naturecare/lucide-web.mjs"),
  });
  config.resolver.resolveRequest = (context, name, platform) =>
    platform === "web" && name === PACKAGE ? { type: "sourceFile", filePath: subset.file } : context.resolveRequest(context, name, platform);
}
module.exports = config;
