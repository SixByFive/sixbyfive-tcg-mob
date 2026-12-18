import {
  isStoreSource,
  packageFor,
  purchaseErrorMessage,
  storeName,
  storePriceLabel,
  waitFor,
  wasCancelled,
} from "../utils/storePlans";

const offerings = {
  all: {
    collector: { monthly: { product: { priceString: "£4.99" } }, annual: { product: { priceString: "£49.99" } } },
    vendor: { monthly: { product: { priceString: "£19.99" } } },
  },
};

describe("store plans", () => {
  it("finds the package for a plan and interval, by the plan's name", () => {
    expect(packageFor(offerings, "Collector", "month")).toBe(offerings.all.collector.monthly);
    expect(packageFor(offerings, "Collector", "year")).toBe(offerings.all.collector.annual);
    expect(packageFor(offerings, "Vendor", "year")).toBeNull();
    expect(packageFor(offerings, "Trader", "month")).toBeNull();
    expect(packageFor(null, "Collector", "month")).toBeNull();
  });

  it("shows the store's own price", () => {
    expect(storePriceLabel(offerings.all.collector.monthly, "month")).toBe("£4.99/mo");
    expect(storePriceLabel(offerings.all.collector.annual, "year")).toBe("£49.99/yr");
    expect(storePriceLabel(null, "month")).toBeNull();
  });

  it("treats backing out of the store sheet as no error", () => {
    expect(wasCancelled({ userCancelled: true })).toBe(true);
    expect(wasCancelled(new Error("x"))).toBe(false);
    expect(purchaseErrorMessage(new Error("Billing unavailable"))).toMatch(/Billing unavailable/);
    expect(purchaseErrorMessage(undefined)).toBe("The purchase could not be completed.");
  });

  it("knows store subscriptions", () => {
    expect([isStoreSource("google"), isStoreSource("apple"), isStoreSource("test_store"), isStoreSource("stripe"), isStoreSource("manual"), isStoreSource(undefined)]).toEqual([true, true, true, false, false, false]);
    expect([storeName("google"), storeName("apple"), storeName("test_store")]).toEqual(["Google Play", "the App Store", "the store"]);
  });
});

describe("waitFor", () => {
  it("stops as soon as the check says yes, and gives up after the tries", async () => {
    let calls = 0;
    expect(await waitFor(async () => ++calls === 3, { tries: 5, delayMs: 0 })).toBe(true);
    expect(calls).toBe(3);
    calls = 0;
    expect(await waitFor(async () => { calls += 1; return false; }, { tries: 4, delayMs: 0 })).toBe(false);
    expect(calls).toBe(4);
  });
});
