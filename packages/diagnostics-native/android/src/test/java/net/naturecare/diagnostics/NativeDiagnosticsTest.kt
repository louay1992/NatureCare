package net.naturecare.diagnostics

import android.app.Application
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
import java.net.InetSocketAddress
import java.util.concurrent.CopyOnWriteArrayList
import com.sun.net.httpserver.HttpServer

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[30],manifest=Config.NONE)
class NativeDiagnosticsTest {
 @Test fun sdkAutomaticallyCapturesAndDeliversSanitizedNativeFailureWithoutUserAction(){
  val app=RuntimeEnvironment.getApplication<Application>()
  val info=app.packageManager.getApplicationInfo(app.packageName,PackageManager.GET_META_DATA)
  info.metaData=Bundle().apply{putString("naturecare.diagnostics.url","http://127.0.0.1:54321");putString("naturecare.diagnostics.key","public-test");putString("naturecare.diagnostics.environment","acceptance")}
  val received=CopyOnWriteArrayList<String>()
  val server=HttpServer.create(InetSocketAddress("127.0.0.1",54321),0)
  server.createContext("/functions/v1/app-diagnostics"){req->received.add(req.requestBody.bufferedReader().readText());req.sendResponseHeaders(202,0);req.responseBody.close()};server.start()
  try {
   val dir=File(app.filesDir,"nc-diagnostics-v1");dir.deleteRecursively()
   NativeDiagnostics.initialize(app)
   NativeDiagnostics.context("settings","widget.render")
   // This is a handled native failure, not a call to a user-facing Send Report action.
   NativeDiagnostics.capture(IllegalStateException("Customer Alice password SECRET 0999123456"),"widget.render")
   Sentry.flush(3000)
   val deadline=System.currentTimeMillis()+5000
   while(dir.listFiles()?.any{it.extension=="json"}!=true&&System.currentTimeMillis()<deadline)Thread.sleep(25)
   assertTrue("SDK callback persisted a native report",dir.listFiles()?.any{it.extension=="json"}==true)
   val saved=dir.listFiles()!!.filter{it.extension=="json"}.joinToString{it.readText()}
   assertFalse(saved.contains("Alice"));assertFalse(saved.contains("SECRET"));assertFalse(saved.contains("0999123456"))
   NativeDiagnostics.flush()
   assertTrue("No user action: queue automatically posts to NatureCare",received.isNotEmpty())
   assertTrue(received.any{it.contains("IllegalStateException")&&it.contains("widget.render")})
   assertTrue(dir.listFiles()?.none{it.extension=="json"}==true)
  }finally{Sentry.close();server.stop(0)}
 }
}
