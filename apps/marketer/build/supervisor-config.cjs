// «مشرفة NatureCare»: the team supervisor's app, built from the marketer's source with this explicit configuration
// (owner's brief, section 6). Its own package, name, version, icon, scheme and session. OTA requires explicit supervisor-ota.cjs configuration,
// and push only once a Firebase Android client for its package is registered (firebase-supervisor.public.json).
const IDENTITY = Object.freeze({
  name: "مشرفة NatureCare",
  slug: "naturecare-supervisor",
  scheme: "naturecare-supervisor",
  package: "net.naturecare.supervisor",
  version: "1.1.3",
  versionCode: 10103,
});

module.exports = function supervisorConfig(config, env) {
  if (env.EXPO_PUBLIC_MARKETER_PREVIEW === "1" || env.NATURECARE_SHARED_PREVIEW === "1")
    throw Error("The supervisor app has no marketer preview channel; build it as its own variant.");
  if (env.NATURECARE_MARKETER_WEB === "1") throw Error("The supervisor app is not the marketer web.");
  const plugins = (config.plugins || []).map((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    if (name === "expo-splash-screen")
      return [name, { ...plugin[1], backgroundColor: "#063B1D", image: "./assets/supervisor/supervisor-splash.png" }];
    if (name === "expo-notifications")
      return [name, { ...plugin[1], icon: "./assets/supervisor/supervisor-notification.png", defaultChannel: "supervisor_updates" }];
    return plugin;
  });
  return {
    ...config,
    name: IDENTITY.name,
    slug: IDENTITY.slug,
    scheme: IDENTITY.scheme,
    version: IDENTITY.version,
    icon: "./assets/supervisor/supervisor-icon.png",
    plugins,
    android: {
      ...config.android,
      package: IDENTITY.package,
      versionCode: IDENTITY.versionCode,
      adaptiveIcon: {
        foregroundImage: "./assets/supervisor/supervisor-adaptive-foreground.png",
        backgroundImage: "./assets/supervisor/supervisor-adaptive-background.png",
      },
    },
    ios: { ...config.ios, bundleIdentifier: IDENTITY.package },
    extra: { ...config.extra, appVariant: "supervisor" },
  };
};
module.exports.IDENTITY = IDENTITY;
