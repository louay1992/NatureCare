package net.naturecare.diagnostics

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import io.sentry.Sentry
import io.sentry.SentryEvent
import io.sentry.android.core.SentryAndroid
import io.sentry.transport.NoOpTransport
import org.json.JSONObject
import org.json.JSONArray
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** Native SDK observes Java/NDK crashes and ANRs. Its cloud transport is disabled: only our allowlisted event is sent. */
object NativeDiagnostics {
 private var context: Context? = null
 private val executor=Executors.newSingleThreadScheduledExecutor { r -> Thread(r,"nc-diagnostics").apply { isDaemon=true } }
 private var route="startup"
 private var operation="startup"
 private var initialized=false
 private fun token(s:String?)=s?.takeIf { it.matches(Regex("[A-Za-z_$][A-Za-z0-9_.$:/-]{0,119}")) && !it.contains(Regex("\\d{7}|@|bearer|password|token=",RegexOption.IGNORE_CASE)) } ?: "unknown"
 @Synchronized fun initialize(value:Context) {
  if(initialized)return
  initialized=true;context=value.applicationContext
  try {
   SentryAndroid.init(value.applicationContext) { options ->
    // A DSN is required to activate capture. No traffic is ever sent to this address.
    options.dsn="https://public@localhost/1"
    options.setTransportFactory { _, _ -> NoOpTransport.getInstance() }
    options.isSendDefaultPii=false
    options.isEnableAutoSessionTracking=false
    options.isEnableUserInteractionTracing=false
    options.isEnableUserInteractionBreadcrumbs=false
    options.isEnableActivityLifecycleBreadcrumbs=false
    options.isEnableAppLifecycleBreadcrumbs=false
    options.isEnableSystemEventBreadcrumbs=false
    options.isEnableAppComponentBreadcrumbs=false
    options.isEnableNetworkEventBreadcrumbs=false
    options.maxBreadcrumbs=0
    options.tracesSampleRate=0.0
    options.setBeforeBreadcrumb { _, _ -> null }
    options.setBeforeSend { event, _ -> record(event); null }
   }
   executor.scheduleWithFixedDelay({flush()},1,30,TimeUnit.SECONDS)
  }catch (_:Exception) { /* Observability must never prevent startup. */ }
 }
 @Synchronized fun context(routeValue:String,operationValue:String){route=token(routeValue);operation=token(operationValue)}
 fun capture(problem:Throwable,op:String){try{Sentry.withScope { scope -> scope.setTag("nc.operation",token(op)); Sentry.captureException(problem) }}catch (_:Exception){}}
 @Synchronized private fun record(event:SentryEvent) {
  try {
   val ctx=context?:return
   val info=ctx.packageManager.getPackageInfo(ctx.packageName,0)
   val metadata=ctx.packageManager.getApplicationInfo(ctx.packageName,PackageManager.GET_META_DATA).metaData
   val prefs=ctx.getSharedPreferences("nc_diagnostics",Context.MODE_PRIVATE)
   val installation=prefs.getString("installation",null)?:UUID.randomUUID().toString().also{prefs.edit().putString("installation",it).commit()}
   val exceptions=event.exceptions.orEmpty()
   val top=exceptions.lastOrNull()
   // Exception values/messages, breadcrumbs, threads, requests, users, attachments and memory are never copied.
   // Sentry stores oldest frames first. Put the fault site first for readable traces and issue grouping.
   val stack=exceptions.takeLast(3).flatMap { ex -> ex.stacktrace?.frames.orEmpty().takeLast(40).asReversed().map { frame ->
    "${token(frame.module)}.${token(frame.function)} (${token(frame.filename?.substringAfterLast('/'))}:${frame.lineno?:0}:0)"
   }}.joinToString("\n").take(10000)
   val json=JSONObject().put("schema",1).put("event_id",UUID.randomUUID().toString()).put("installation",installation)
    .put("app",if(ctx.packageName.contains("captain"))"captain" else "marketer").put("platform","android")
    .put("environment",metadata?.getString("naturecare.diagnostics.environment")?:"production")
    .put("version",info.versionName?:"0.0.0").put("build",if(Build.VERSION.SDK_INT>=28)info.longVersionCode else info.versionCode.toLong())
    .put("commit",metadata?.getString("naturecare.diagnostics.commit")).put("occurred_at",java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",java.util.Locale.US).apply{timeZone=java.util.TimeZone.getTimeZone("UTC")}.format(event.timestamp))
    .put("category",if(event.isCrashed)"native_crash" else if(top?.type?.contains("ApplicationNotResponding")==true)"hang" else "native_handled")
    .put("severity",if(event.isCrashed)"fatal" else "error").put("error_type",token(top?.type)).put("error_code","NATIVE")
    .put("route",route).put("operation",token(event.getTag("nc.operation")?:operation)).put("stack",stack)
    .put("os","android-${Build.VERSION.SDK_INT}").put("device",token(Build.MODEL.replace(' ','_'))).put("breadcrumbs",JSONArray())
   val dir=File(ctx.filesDir,"nc-diagnostics-v1").apply{mkdirs()}
   val pending=dir.listFiles()?.filter{it.extension=="json"}?.sortedBy{it.lastModified()}.orEmpty()
   pending.filter{System.currentTimeMillis()-it.lastModified()>7*86400000L}.forEach{it.delete()}
   if(pending.size>=40){pending.take(pending.size-39).forEach{it.delete()};prefs.edit().putInt("dropped",prefs.getInt("dropped",0)+1).apply()}
   val file=File(dir,json.getString("event_id")+".json");val temp=File(dir,file.name+".tmp")
   temp.outputStream().use{out->out.write(json.toString().toByteArray());out.flush();out.fd.sync()};temp.renameTo(file)
  }catch (_:Exception){}
 }
 @Synchronized fun persist(value:String){
  try{val ctx=context?:return;if(value.toByteArray().size>20000)return
   val json=JSONObject(value);val id=json.getString("event_id");if(!Regex("[a-fA-F0-9-]{36}").matches(id))return
   val dir=File(ctx.filesDir,"nc-diagnostics-v1").apply{mkdirs()}
   val files=dir.listFiles()?.filter{it.extension=="json"}?.sortedBy{it.lastModified()}.orEmpty()
   if(files.size>=40)files.take(files.size-39).forEach{it.delete()}
   val file=File(dir,"$id.json");val temp=File(dir,"$id.tmp");temp.outputStream().use{it.write(value.toByteArray());it.fd.sync()};temp.renameTo(file)
  }catch (_:Exception){}
 }
 fun flush() {
  val ctx=context?:return
  try {
   val meta=ctx.packageManager.getApplicationInfo(ctx.packageName,PackageManager.GET_META_DATA).metaData
   val base=meta?.getString("naturecare.diagnostics.url")?:return
   // Plain HTTP is permitted exclusively by the app's local acceptance configuration.
   if(!base.startsWith("https://") && !(meta.getString("naturecare.diagnostics.environment")=="acceptance" && Regex("http://(10\\.0\\.2\\.2|127\\.0\\.0\\.1|localhost):54321").matches(base)))return
   val dir=File(ctx.filesDir,"nc-diagnostics-v1")
   for(file in dir.listFiles()?.filter{it.extension=="json"}?.sortedBy{it.lastModified()}.orEmpty()) {
    if(file.length()>20000||System.currentTimeMillis()-file.lastModified()>7*86400000L){file.delete();continue}
    var connection:HttpURLConnection?=null
    try {
     connection=URL(base+"/functions/v1/app-diagnostics").openConnection() as HttpURLConnection
     connection.requestMethod="POST";connection.connectTimeout=4000;connection.readTimeout=4000;connection.doOutput=true
     connection.setRequestProperty("Content-Type","application/json");connection.setRequestProperty("apikey",meta.getString("naturecare.diagnostics.key")?:"")
     connection.outputStream.use{it.write(file.readBytes())}
     val code=connection.responseCode
     if(code in 200..299||code==400||code==413)file.delete() else break
    }catch (_:Exception){break}finally{connection?.disconnect()}
   }
  }catch (_:Exception){}
 }
}
