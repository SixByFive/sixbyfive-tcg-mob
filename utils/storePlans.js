// utils/storePlans.js
// Matching our plans to the store products (RevenueCat), and waiting for the server to hear about a purchase.
//
// RevenueCat convention: one offering per plan, its id the plan name in lower case ("collector", "trader", "vendor"),
// each with a monthly and an annual package. The server maps the store's product ids to plans (REVENUECAT_PRODUCTS).

/** The package for a plan ("Collector") and interval ("month" or "year"), or null. */
export function packageFor(offerings, planName, interval) {
  const offering = offerings?.all?.[String(planName ?? "").toLowerCase()];
  return (interval === "year" ? offering?.annual : offering?.monthly) ?? null;
}

/** The store's own price text for a package, as the stores require ("£4.99"), with the period. */
export function storePriceLabel(pkg, interval) {
  const price = pkg?.product?.priceString;
  return price ? `${price}/${interval === "year" ? "yr" : "mo"}` : null;
}

/** The person backed out of the store's purchase sheet: not an error to show. */
export const wasCancelled = (error) => error?.userCancelled === true;

/** What to tell the person when a purchase fails. */
export function purchaseErrorMessage(error) {
  return error?.message ? `The purchase could not be completed: ${error.message}` : "The purchase could not be completed.";
}

/**
 * Asks `check()` until it says yes or the tries run out: the store confirms a purchase to the app at once, but the server
 * learns of it a moment later through RevenueCat's webhook.
 */
export async function waitFor(check, { tries = 10, delayMs = 2000 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    if (await check()) return true;
    if (i < tries - 1) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  return false;
}

// Anything that is not Stripe or an admin grant was bought through a store (including RevenueCat's Test Store).
export const isStoreSource = (source) => Boolean(source) && source !== "stripe" && source !== "manual";

/** Where a subscription is managed, in words. */
export const storeName = (source) => (source === "apple" ? "the App Store" : source === "google" ? "Google Play" : "the store");
