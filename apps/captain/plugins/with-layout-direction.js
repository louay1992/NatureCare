const { withAndroidManifest } = require("expo/config-plugins");
// The Arabic UI explicitly uses row-reverse/right-aligned text. Native automatic
// RTL mirroring would reverse those rows and absolute navigation animations twice.
module.exports = (config) =>
  withAndroidManifest(config, (c) => {
    const application = c.modResults.manifest.application?.[0];
    if (!application) throw Error("Missing Android application manifest");
    application.$["android:supportsRtl"] = "false";
    return c;
  });
