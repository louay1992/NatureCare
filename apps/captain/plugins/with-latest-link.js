const { withMainActivity } = require("expo/config-plugins");

// Android often closes the app behind the captain and keeps its window in the list of recent apps. The next notice he
// touches brings that window back: it starts from its first intent, and the one of the notice comes before React runs.
// Expo and React Native both drop it then, so the order never opened. Kept on the window, it is what
// Linking.getInitialURL() reads when the app starts.
function instrument(source) {
  const marker = "class MainActivity : ReactActivity() {";
  if (source.includes("setIntent(intent)")) return source;
  if (!source.includes(marker) || /override fun onNewIntent\(/.test(source)) {
    throw Error("Review Captain MainActivity's new intents before keeping the latest link");
  }
  return source.replace(marker, marker + `
  override fun onNewIntent(intent: android.content.Intent) {
    setIntent(intent)
    super.onNewIntent(intent)
  }
`);
}
module.exports = config => withMainActivity(config, mod => {
  mod.modResults.contents = instrument(mod.modResults.contents);
  return mod;
});
module.exports.instrument = instrument;
