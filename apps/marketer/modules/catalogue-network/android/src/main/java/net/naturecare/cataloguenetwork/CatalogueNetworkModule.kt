package net.naturecare.cataloguenetwork

import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// No identifiers or location. Only ask about the current default route.
class CatalogueNetworkModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CatalogueNetwork")
    Function("wifi") {
      val service = appContext.reactContext?.getSystemService(ConnectivityManager::class.java)
      val caps = service?.getNetworkCapabilities(service.activeNetwork)
      caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true &&
        !caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
    }
  }
}
