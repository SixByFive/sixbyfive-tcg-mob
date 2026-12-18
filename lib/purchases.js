// lib/purchases.js
// In-app purchases through RevenueCat (Google Play now, the App Store later). The person's SixByFive user id is RevenueCat's
// user id, which is how the server knows whose subscription a purchase is (payments-service's webhook).
// Without a key for the platform, purchasing is simply unavailable. The SDK is loaded only when used.
import Constants from "expo-constants";
import { Platform } from "react-native";

const extra = Constants.expoConfig?.extra || {};
// RevenueCat's Test Store key (fake store, no real money) is used only in development (__DEV__), never in a release build.
const STORE_KEY =
  Platform.OS === "android"
    ? extra.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY
    : Platform.OS === "ios"
      ? extra.EXPO_PUBLIC_REVENUECAT_IOS_KEY
      : null;
const KEY = (__DEV__ && extra.EXPO_PUBLIC_REVENUECAT_TEST_KEY) || STORE_KEY;

export const purchasesEnabled = Boolean(KEY);

const sdk = () => require("react-native-purchases").default;

let configured = false;
let current = null;

/** Starts RevenueCat for this user (or switches to them). False when purchasing is not set up. */
export async function startPurchases(userId) {
  if (!KEY || !userId) return false;
  const id = String(userId);
  if (!configured) {
    sdk().configure({ apiKey: KEY, appUserID: id });
    configured = true;
  } else if (current !== id) {
    await sdk().logIn(id);
  }
  current = id;
  return true;
}

/** Signing out: the next person must not buy as this one. */
export async function endPurchases() {
  if (!configured || !current) return;
  current = null;
  try {
    await sdk().logOut();
  } catch {
    // already anonymous
  }
}

export const getOfferings = () => sdk().getOfferings();
export const purchasePackage = (pkg) => sdk().purchasePackage(pkg);
