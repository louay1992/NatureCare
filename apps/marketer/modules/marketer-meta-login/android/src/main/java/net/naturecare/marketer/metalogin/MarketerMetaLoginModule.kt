package net.naturecare.marketer.metalogin

import android.content.Intent
import com.facebook.CallbackManager
import com.facebook.FacebookCallback
import com.facebook.FacebookException
import com.facebook.FacebookSdk
import com.facebook.internal.CallbackManagerImpl
import com.facebook.login.LoginBehavior
import com.facebook.login.LoginManager
import com.facebook.login.LoginResult
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Opens Meta's consent screen inside the official Facebook app (Facebook Login through the app switch, KATANA_ONLY):
 * no browser, no WebView and no fallback to either. The marketer sees NatureCare's name and the requested permissions
 * in the Facebook app; if Facebook asks her to sign in first, the app continues the same request after she signs in.
 * The user token comes back to JavaScript once and goes to the NatureCare server, which verifies it with Meta. The SDK's
 * own cache is cleared at once, so nothing stays on the phone. While Facebook is open, the app id and Client Token are
 * kept in private storage so a process Android ends meanwhile can be recreated (MetaLoginRestoreProvider).
 */
class MarketerMetaLoginModule : Module() {
  private val callbackManager: CallbackManager = CallbackManager.Factory.create()
  private var pending: Promise? = null
  private var registered = false
  private val context get() = requireNotNull(appContext.reactContext)

  override fun definition() = ModuleDefinition {
    Name("MarketerMetaLogin")

    Function("facebookAppInstalled") { facebookAppInstalled() }

    AsyncFunction("login") { appId: String, clientToken: String, permissions: List<String>, promise: Promise ->
      val request = try {
        MetaLoginRequest.parse(appId, clientToken, permissions)
      } catch (error: IllegalArgumentException) {
        promise.reject("ERR_META_REQUEST", error.message ?: "Invalid Meta request", null)
        return@AsyncFunction
      }
      if (pending != null) {
        promise.reject("ERR_META_BUSY", "Meta consent is already open", null)
        return@AsyncFunction
      }
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("ERR_META_ACTIVITY", "No visible screen to open Facebook from", null)
        return@AsyncFunction
      }
      if (!facebookAppInstalled()) {
        promise.resolve(MetaLoginOutcome.Unavailable("facebook_app_missing").toMap())
        return@AsyncFunction
      }
      try {
        initialise(request)
        // Meta can turn the app switch off for an app; the login would then have nothing to open. Say so instead.
        if (FacebookSdk.bypassAppSwitch) {
          promise.resolve(MetaLoginOutcome.Unavailable("app_switch_disabled").toMap())
          return@AsyncFunction
        }
        val manager = LoginManager.getInstance()
        if (!registered) {
          manager.registerCallback(callbackManager, callback)
          registered = true
        }
        manager.setLoginBehavior(LoginBehavior.KATANA_ONLY)
        manager.logOut()
        pending = promise
        PendingConsentStore.keep(context, request)
        manager.logIn(activity, request.permissions)
      } catch (error: Exception) {
        pending = null
        runCatching { PendingConsentStore.forget(context) }
        promise.resolve(MetaLoginOutcome.Failed(error.message ?: "Meta login failed").toMap())
      }
    }.runOnQueue(Queues.MAIN)

    OnActivityResult { _, payload ->
      callbackManager.onActivityResult(payload.requestCode, payload.resultCode, payload.data)
      // In a process Android recreated behind the Facebook app, the answer arrives with nothing waiting for it: the
      // consent is over, so the identifiers kept for that recreation go too (the app then asks the server).
      if (pending == null && payload.requestCode == CallbackManagerImpl.RequestCodeOffset.Login.toRequestCode()) {
        runCatching { PendingConsentStore.forget(context) }
      }
    }
  }

  private val callback = object : FacebookCallback<LoginResult> {
    override fun onSuccess(result: LoginResult) {
      val token = result.accessToken
      finish(MetaLoginOutcome.Success(token.token, token.userId, token.permissions.filterNotNull(), token.declinedPermissions.filterNotNull()))
    }

    override fun onCancel() = finish(MetaLoginOutcome.Cancelled)

    override fun onError(error: FacebookException) = finish(
      // Meta's settings can turn the app switch off after the SDK started; the login then had nothing to open.
      if (FacebookSdk.bypassAppSwitch) MetaLoginOutcome.Unavailable("app_switch_disabled")
      else MetaLoginOutcome.Failed(error.message ?: "Meta login failed")
    )
  }

  private fun finish(outcome: MetaLoginOutcome) {
    // The token is handed over once; the SDK's cached copy and profile are cleared now, and so is the open consent.
    runCatching { LoginManager.getInstance().logOut() }
    runCatching { PendingConsentStore.forget(context) }
    val promise = pending ?: return
    pending = null
    promise.resolve(outcome.toMap())
  }

  private fun initialise(request: MetaLoginRequest) {
    FacebookSdk.setApplicationId(request.appId)
    FacebookSdk.setClientToken(request.clientToken)
    if (!FacebookSdk.isInitialized()) {
      @Suppress("DEPRECATION")
      FacebookSdk.sdkInitialize(context.applicationContext)
    }
  }

  /** The Facebook app's consent activity, as the SDK opens it. The SDK checks Facebook's signature before using it. */
  private fun facebookAppInstalled(): Boolean {
    val intent = Intent().setClassName(FACEBOOK_PACKAGE, "com.facebook.katana.ProxyAuth")
    val manager = context.packageManager
    val enabled = runCatching { manager.getApplicationInfo(FACEBOOK_PACKAGE, 0).enabled }.getOrDefault(false)
    return enabled && manager.resolveActivity(intent, 0) != null
  }

  companion object {
    private const val FACEBOOK_PACKAGE = "com.facebook.katana"
  }
}
