import test from "node:test";
import assert from "node:assert/strict";
import { INVITE_GAP, MAX_INVITES, installPlatform, inviteDue, invited, offeredAgain, readInvite } from "../src/live/web/install.ts";

const UA = {
  iphoneSafari: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1",
  iphone26: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
  iphoneChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1",
  iphoneOldChrome: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/110.0 Mobile/15E148 Safari/604.1",
  ipadDesktop: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  androidChrome: "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0 Mobile Safari/537.36",
  samsung: "Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36",
  androidFirefox: "Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0",
  desktopChrome: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  desktopEdge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0",
  desktopFirefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
  instagramIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0.0.28.85 (iPhone15,3; iOS 18_5; ar_SY; ar)",
  facebookAndroid: "Mozilla/5.0 (Linux; Android 14; SM-A546B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/520.0.0.47.70;]",
  messengerIos: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/MessengerForiOS;FBAV/520.0.0.30.100;FBBV/1;FBDV/iPhone15,3;FBMD/iPhone;FBSN/iOS;FBSV/18.5;FBSS/3;FBCR/;FBID/phone;FBLC/ar_AR;FBOP/5]",
  tiktok: "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36 trill_390004 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/musical_ly app_version/39.0.4 ByteLocale/ar BytedanceWebview/d8a21c6",
  snapchat: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Snapchat/13.50.0.43 (like Safari/8617.1.17.10.9, panda)",
  telegramAndroid: "Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36 Telegram-Android/11.9.0 (Google Pixel 7; Android 14; SDK 34; HIGH)",
  whatsapp: "Mozilla/5.0 (Linux; Android 14; SM-A146B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36 WhatsApp/2.25.12.73",
  androidWebView: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0 Mobile Safari/537.36",
};

test("iPhone and iPad browsers get the Share › Add to Home Screen guide, with the Share button where that browser puts it", () => {
  assert.deepEqual(installPlatform(UA.iphoneSafari), { kind: "ios", device: "iphone", browser: "safari", shareAt: "bottom", moreFirst: false });
  // iOS 26 Safari's compact bar hides Share behind •••.
  assert.deepEqual(installPlatform(UA.iphone26), { kind: "ios", device: "iphone", browser: "safari", shareAt: "bottom", moreFirst: true });
  // iOS Chrome puts Share in its address bar, at the top.
  assert.deepEqual(installPlatform(UA.iphoneChrome), { kind: "ios", device: "iphone", browser: "chrome", shareAt: "top", moreFirst: false });
  // Before iOS 16.4 only Safari could add to the home screen: another browser is told to open Safari.
  assert.deepEqual(installPlatform(UA.iphoneOldChrome), { kind: "open-safari", device: "iphone" });
  // iPadOS asks for the desktop site but has touch: Share sits in the top toolbar.
  assert.deepEqual(installPlatform(UA.ipadDesktop, 5), { kind: "ios", device: "ipad", browser: "safari", shareAt: "top", moreFirst: false });
});

test("Chromium browsers install from the app's own button; Android Firefox from its menu; a Mac from Safari's File menu", () => {
  for (const ua of [UA.androidChrome, UA.samsung]) assert.deepEqual(installPlatform(ua), { kind: "prompt", os: "android" });
  for (const ua of [UA.desktopChrome, UA.desktopEdge]) assert.deepEqual(installPlatform(ua), { kind: "prompt", os: "desktop" });
  assert.deepEqual(installPlatform(UA.androidFirefox), { kind: "menu", browser: "firefox" });
  assert.deepEqual(installPlatform(UA.macSafari, 0), { kind: "mac-safari" });
  // Desktop Firefox cannot install a web app: no invitation at all.
  assert.deepEqual(installPlatform(UA.desktopFirefox), { kind: "none" });
});

test("in-app browsers cannot install: she is sent to Safari or Chrome, with the app named when it is known", () => {
  assert.deepEqual(installPlatform(UA.instagramIos), { kind: "inapp", app: "Instagram", os: "ios" });
  assert.deepEqual(installPlatform(UA.facebookAndroid), { kind: "inapp", app: "Facebook", os: "android" });
  assert.deepEqual(installPlatform(UA.messengerIos), { kind: "inapp", app: "Messenger", os: "ios" });
  assert.deepEqual(installPlatform(UA.tiktok), { kind: "inapp", app: "TikTok", os: "android" });
  assert.deepEqual(installPlatform(UA.snapchat), { kind: "inapp", app: "Snapchat", os: "ios" });
  assert.deepEqual(installPlatform(UA.telegramAndroid), { kind: "inapp", app: "Telegram", os: "android" });
  assert.deepEqual(installPlatform(UA.whatsapp), { kind: "inapp", app: "WhatsApp", os: "android" });
  assert.deepEqual(installPlatform(UA.androidWebView), { kind: "inapp", app: null, os: "android" });
});

test("the invitation comes on the first visit, then again after three days, at most three times, never after an install", () => {
  const day = 24 * 60 * 60 * 1000;
  assert.equal(INVITE_GAP, 3 * day);
  assert.equal(MAX_INVITES, 3);
  const fresh = readInvite(null);
  assert.deepEqual(fresh, { shown: 0, at: 0, installed: false });
  assert.equal(inviteDue(fresh, 1000), true);
  const once = invited(fresh, 1000);
  assert.deepEqual(once, { shown: 1, at: 1000, installed: false });
  assert.equal(inviteDue(once, 1000 + 2 * day), false, "not again within three days");
  const twice = invited(once, 1000 + 3 * day);
  assert.equal(inviteDue(once, 1000 + 3 * day), true);
  const thrice = invited(twice, 1000 + 7 * day);
  assert.equal(inviteDue(thrice, 1000 + 30 * day), false, "three invitations at most");
  assert.equal(inviteDue({ ...fresh, installed: true }, 1000), false);
  // A damaged record starts again rather than breaking the page.
  assert.deepEqual(readInvite("{not json"), fresh);
  assert.deepEqual(readInvite(JSON.stringify({ installed: true })), { shown: 0, at: 0, installed: true });
  assert.deepEqual(readInvite(JSON.stringify({ shown: "x", at: -5 })), fresh);
});

test("a new install offer from Chromium clears an old install note: the app was removed, or was only a shortcut", () => {
  // Chromium makes the offer only while this web app is not installed.
  const noted = { shown: 2, at: 1000, installed: true };
  assert.deepEqual(offeredAgain(noted), { shown: 2, at: 1000, installed: false });
  // The invitation is due again on its own rhythm (three days after the last one, three at most).
  assert.equal(inviteDue(offeredAgain(noted), 1000 + INVITE_GAP), true);
  assert.equal(inviteDue(offeredAgain({ shown: MAX_INVITES, at: 1000, installed: true }), 1000 + INVITE_GAP), false);
  // Nothing changes for a browser that never noted an install.
  const fresh = readInvite(null);
  assert.equal(offeredAgain(fresh), fresh);
});
