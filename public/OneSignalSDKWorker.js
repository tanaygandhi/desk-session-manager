// OneSignal's push worker. v16's file on the CDN is OneSignalSDK.sw.js; this
// used to import .../v16/OneSignalSDKWorker.js, which is a 404, so the worker
// never installed and no device ever got a push token (2026-10-03).
importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
