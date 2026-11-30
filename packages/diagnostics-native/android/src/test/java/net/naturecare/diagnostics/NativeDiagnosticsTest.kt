package net.naturecare.diagnostics

import android.content.pm.PackageManager
import android.os.Bundle
import io.sentry.Sentry
import org.junit.Test
import org.junit.Assert.*
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.MockResponse
import java.net.InetAddress
import java.util.concurrent.TimeUnit
import org.robolectric.Shadows.shadowOf
import java.util.concurrent.atomic.AtomicInteger

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[30],manifest=Config.NONE)
class NativeDiagnosticsTest {
 @Test fun sdkAutomaticallyCapturesAndDeliversSanitizedNativeFailureWithoutUserAction(){
  val previous=Thread.getDefaultUncaughtExceptionHandler()
  val delegated=AtomicInteger()
  Thread.setDefaultUncaughtExceptionHandler { _, _ -> delegated.incrementAndGet() }
  val app=RuntimeEnvironment.getApplication()
  val info=app.packageManager.getApplicationInfo(app.packageName,PackageManager.GET_META_DATA)
  info.metaData=Bundle().apply{putString("naturecare.diagnostics.url","http://127.0.0.1:54321");putString("naturecare.diagnostics.key","public-test");putString("naturecare.diagnostics.environment","acceptance")}
  val packageInfo=app.packageManager.getPackageInfo(app.packageName,PackageManager.GET_META_DATA)
  packageInfo.applicationInfo=info
  shadowOf(app.packageManager).installPackage(packageInfo)
  val server=MockWebServer()
  repeat(2){server.enqueue(MockResponse().setResponseCode(202).setBody("{}"))}
  try {
   val dir=File(app.filesDir,"nc-diagnostics-v1");dir.deleteRecursively()
   NativeDiagnostics.initialize(app)
   NativeDiagnostics.context("settings","widget.render")
   // This is a handled native failure, not a call to a user-facing Send Report action.
   NativeDiagnostics.capture(IllegalStateException("Customer Alice password SECRET 0999123456"),"widget.render")
   val crashing=Thread { throw IllegalArgumentException("Customer Alice password SECRET 0999123456") }
   crashing.start();crashing.join(5000)
   assertEquals("The previous crash handler is preserved",1,delegated.get())
   Sentry.flush(3000)
   val deadline=System.currentTimeMillis()+5000
   while(dir.listFiles()?.any{it.extension=="json"}!=true&&System.currentTimeMillis()<deadline)Thread.sleep(25)
   assertTrue("SDK callback persisted a native report",dir.listFiles()?.any{it.extension=="json"}==true)
   val saved=dir.listFiles()!!.filter{it.extension=="json"}.joinToString{it.readText()}
   val handled=dir.listFiles()!!.filter{it.extension=="json"}.map{org.json.JSONObject(it.readText())}.first{it.getString("category")=="native_handled"}
   assertTrue("Issue grouping starts at the actual fault site",handled.getString("stack").lineSequence().first().contains("(NativeDiagnosticsTest.kt:"))
   assertTrue(saved.contains("native_crash"));assertTrue(saved.contains("native_handled"))
   assertFalse(saved.contains("Alice"));assertFalse(saved.contains("SECRET"));assertFalse(saved.contains("0999123456"))
   server.start(InetAddress.getByName("127.0.0.1"),54321)
   NativeDiagnostics.flush()
   val request=server.takeRequest(5,TimeUnit.SECONDS)
   assertNotNull("No user action: queue automatically posts to NatureCare",request)
   val second=server.takeRequest(5,TimeUnit.SECONDS)
   assertNotNull("Both handled and fatal reports are delivered",second)
   val received=request!!.body.readUtf8()+second!!.body.readUtf8()
   assertTrue(received.contains("IllegalStateException")&&received.contains("widget.render"))
   assertTrue(dir.listFiles()?.none{it.extension=="json"}==true)
  }finally{Sentry.close();Thread.setDefaultUncaughtExceptionHandler(previous);server.shutdown()}
 }
}
