const { withMainActivity } = require("expo/config-plugins");

// Keep intentional foreground screenshots available. An older host may already hold
// FLAG_SECURE. Only remove the flag we installed ourselves on that pause.
function instrument(source) {
  const marker = "class MainActivity : ReactActivity() {";
  if (source.includes("private var captainRecentsShield")) return source;
  if (!source.includes(marker) || !source.includes("super.onCreate(null)") ||
      /override fun (onPause|onResume)\(/.test(source)) {
    throw Error("Review Captain MainActivity lifecycle before applying recent-app privacy");
  }
  return source.replace("super.onCreate(null)", `super.onCreate(null)
    if (android.os.Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)`)
    .replace(marker, marker + `
  private var captainRecentsShield = false

  override fun onPause() {
    val secure = android.view.WindowManager.LayoutParams.FLAG_SECURE
    if (android.os.Build.VERSION.SDK_INT < 33 && (window.attributes.flags and secure) == 0) {
      window.addFlags(secure)
      captainRecentsShield = true
    }
    super.onPause()
  }

  override fun onResume() {
    super.onResume()
    if (captainRecentsShield) {
      captainRecentsShield = false
      window.clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }
  }
`);
}
module.exports = config => withMainActivity(config, mod => {
  mod.modResults.contents = instrument(mod.modResults.contents);
  return mod;
});
module.exports.instrument = instrument;
