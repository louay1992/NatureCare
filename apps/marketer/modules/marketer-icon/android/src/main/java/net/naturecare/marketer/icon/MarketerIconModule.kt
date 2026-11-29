package net.naturecare.marketer.icon

import android.content.ComponentName
import android.content.pm.PackageManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Switches the launcher icon between the activity-aliases written by plugins/occasion-icons.js.
// "default" is MainActivityDefault (enabled in the manifest); an occasion "eid" is MainActivityEid, and so on.
class MarketerIconModule : Module() {
  private val context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("MarketerIcon")
    Function("current") { names: List<String> -> current(names) }
    Function("apply") { name: String, names: List<String> -> apply(name, names) }
  }

  private fun suffix(name: String) = if (name == DEFAULT) "Default" else name.replaceFirstChar { it.uppercase() }

  private fun component(name: String) = ComponentName(context.packageName, "${context.packageName}.MainActivity${suffix(name)}")

  private fun enabled(name: String) = when (context.packageManager.getComponentEnabledSetting(component(name))) {
    PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
    PackageManager.COMPONENT_ENABLED_STATE_DEFAULT -> name == DEFAULT
    else -> false
  }

  private fun current(names: List<String>): String = (listOf(DEFAULT) + names).firstOrNull { enabled(it) } ?: DEFAULT

  // Enable the wanted alias first so the app never has no launcher entry, then disable the others.
  private fun apply(name: String, names: List<String>): Boolean {
    val all = listOf(DEFAULT) + names
    require(name in all) { "Unknown launcher icon" }
    if (all.count { enabled(it) } == 1 && enabled(name)) return false
    val packages = context.packageManager
    packages.setComponentEnabledSetting(component(name), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
    for (other in all) {
      if (other != name) {
        packages.setComponentEnabledSetting(component(other), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
      }
    }
    return true
  }

  companion object {
    private const val DEFAULT = "default"
  }
}
