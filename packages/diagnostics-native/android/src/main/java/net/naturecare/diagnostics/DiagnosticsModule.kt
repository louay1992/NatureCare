package net.naturecare.diagnostics
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
class DiagnosticsModule:Module(){override fun definition()=ModuleDefinition{
 Name("NatureCareDiagnostics")
 Function("persist"){event:String->NativeDiagnostics.persist(event)}
 Function("context"){route:String,operation:String->NativeDiagnostics.context(route,operation)}
}}
