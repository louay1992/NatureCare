const { withAppBuildGradle } = require("expo/config-plugins");
// A preview may use Expo's development key. The production package must be
// unsigned until it can be signed with the EXISTING captain certificate.
module.exports = (config) =>
  withAppBuildGradle(config, (c) => {
    if (process.env.CAPTAIN_PREVIEW !== "1" && process.env.CAPTAIN_QUICK_PREVIEW !== "1") {
      const text = c.modResults.contents;
      c.modResults.contents = text.replace(
        /(release\s*\{[\s\S]*?)signingConfig signingConfigs.debug/,
        "$1signingConfig null",
      );
      if (c.modResults.contents === text)
        throw Error("Cannot verify unsigned production release configuration");
    }
    return c;
  });
