// utils/devHost.js
// The dev addresses in app.json use 10.0.2.2, which is how an Android emulator reaches the computer it runs on. A real
// phone on USB reaches it as localhost instead, once the ports are forwarded (adb reverse tcp:4010 tcp:4010, and 4018).
import * as Device from "expo-device";

export function devUrl(url) {
  return Device.isDevice && url ? url.replace("//10.0.2.2", "//localhost") : url;
}
