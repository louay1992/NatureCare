const path=require('node:path');
const {createRequire}=require('node:module');
// Android 14 and later turn GWP-ASan on by itself in a small share of launches: it samples native memory and signals a fault
// where one is read after it was freed. The app should go on from there, but a crash reporter's own signal handler can take
// that signal and end it. The manifest says «never», so no launch is sampled. The reporter's crash reports stay.
module.exports=config=>{
 const {withAndroidManifest}=createRequire(path.join(config._internal.projectRoot,'package.json'))('expo/config-plugins');
 return withAndroidManifest(config,c=>{c.modResults.manifest.application[0].$['android:gwpAsanMode']='never';return c;});
};
