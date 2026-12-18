// The Expo host reconstructs React from the authenticated workspace (super.onCreate(null)).
// Keep this intervention scoped to that host. Never touch login, picker or payment activities.
const { withMainActivity } = require("expo/config-plugins");

function instrument(source) {
  const marker = "class MainActivity : ReactActivity() {";
  if (source.includes("private val salesWindow by lazy")) return source;
  if (!source.includes(marker) || !/super\.onCreate\(null\)/.test(source) ||
      /override fun (onSaveInstanceState|onResume|onPause)\(/.test(source)) {
    throw Error("Review Expo's MainActivity lifecycle before installing SalesWindow");
  }
  return source.replace(marker, marker + `
  private val salesWindow by lazy {
    net.naturecare.diagnostics.SalesWindow(this) {
      val host = (application as? com.facebook.react.ReactApplication)?.reactHost
      if (host != null) host.reload("Sales window recovery") else recreate()
    }
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    salesWindow.limitState(outState)
  }

  override fun onResume() {
    super.onResume()
    salesWindow.resume()
  }

  override fun onPause() {
    salesWindow.pause()
    super.onPause()
  }
`);
}
module.exports = config => withMainActivity(config, mod => {
  mod.modResults.contents = instrument(mod.modResults.contents);
  return mod;
});
module.exports.instrument = instrument;
