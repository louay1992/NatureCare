const playwright=require('playwright');

// Chromium on Linux decodes a download's suggested file name through the process locale. Under the C/POSIX locale
// (a bare container with LANG unset) it cannot hold Arabic and names the file «download», so a browser test asserting
// an Arabic download name failed locally while CI stayed green (GitHub runners export a UTF-8 LANG). Every browser test
// that checks a download name launches through here so the browser always runs under a UTF-8 locale.
const UTF8_LOCALE='C.UTF-8';

async function launchChromium(opts={}){
 const {env,...rest}=opts;
 return playwright.chromium.launch({
  executablePath:process.env.BROWSER_BINARY||undefined,
  headless:true,
  ...rest,
  env:{...process.env,...env,LC_ALL:UTF8_LOCALE,LANG:UTF8_LOCALE},
 });
}

module.exports={launchChromium,UTF8_LOCALE};
