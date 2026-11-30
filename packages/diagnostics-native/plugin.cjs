const path=require('node:path');
const {createRequire}=require('node:module');
module.exports=(config,settings={})=>{
 const {withAndroidManifest}=createRequire(path.join(config._internal.projectRoot,'package.json'))('expo/config-plugins');
 return withAndroidManifest(config,c=>{
 const app=c.modResults.manifest.application[0];
 const values={url:settings.url||'https://kppfaheorfkpifihjcpw.supabase.co',key:settings.key||'sb_publishable_BbaCFpoD3OVVLAdjRlJiNQ_PW23Pr8_',environment:settings.environment||'production',commit:process.env.EXPO_PUBLIC_SOURCE_COMMIT||'unknown'};
 app['meta-data']=(app['meta-data']||[]).filter(m=>!m.$['android:name'].startsWith('naturecare.diagnostics.'));
 for(const [key,value] of Object.entries(values))app['meta-data'].push({$:{'android:name':'naturecare.diagnostics.'+key,'android:value':value}});
 return c;
});};
