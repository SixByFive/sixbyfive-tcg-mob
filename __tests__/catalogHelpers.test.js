import { CatalogError, fetchCard, fetchCardsBatch, searchCards } from "../utils/catalogApi";
import {
  canonicalVariantForBackend,
  entryPictureFor,
  initialVariationFor,
  priceRowFor,
  sameVariant,
  savedVariantKey,
  tileVariantFor,
  variationKeysFor,
} from "../utils/cardVariations";
import { findCatalogSet } from "../utils/catalogSets";
import { entryItem } from "../utils/entryItem";
import { bySetNumberFinish, naturalCompare } from "../utils/collectionOrder";
import { formatVariation, formatVariationFor } from "../utils/formatVariation";
import { pointsForRange, rollupBadgesFor, signedGbp } from "../utils/priceHistory";
import { relativeAge, variantPrice, variantPriceSummary } from "../utils/variantPrices";

const card = {
  id: "me01-001",
  images: { small: "https://img/base.webp", large: "https://img/base.webp" },
  variants: [
    { key: "normal", label: "Normal", image: "https://img/normal.webp" },
    { key: "reverse", label: "Reverse Holo", image: "https://img/reverse.webp" },
    { key: "holo-cosmos-player-rewards-program", label: "Holo (Cosmos, Player Rewards Program)", image: null },
  ],
  latestPrices: [{ variation: "normal", gbp: 0.03, market: 0.03, provider: "cardmarket", updatedAt: "2026-12-01T00:00:00Z" }],
};

describe("variants", () => {
  it("offers every listed variant, priced or not", () => {
    expect(variationKeysFor(card, card.latestPrices)).toEqual(["normal", "reverse", "holo-cosmos-player-rewards-program"]);
  });

  it("never lends a listed variant another variant's price", () => {
    expect(priceRowFor(card.latestPrices, "reverse", card)).toBeNull();
    expect(variantPrice(card, "reverse").price).toBeNull();
    expect(variantPrice(card, "normal").price).toBe(0.03);
    expect(variantPrice(card).price).toBe(0.03);
  });

  it("matches old saved names to the catalog's keys", () => {
    expect(savedVariantKey({ ...card, variation: "Reverse Holo" })).toBe("reverse");
    expect(savedVariantKey({ ...card, variation: "reverseHolofoil" })).toBe("reverse");
    expect(savedVariantKey({ ...card, variation: "firstEdition" })).toBeNull();
    expect(variantPrice(card, "reverseHolofoil").price).toBeNull();
  });

  it("saves plain finishes as the catalog's keys and keeps stamped ones", () => {
    expect(canonicalVariantForBackend("reverseHolofoil")).toBe("reverse");
    expect(canonicalVariantForBackend("Reverse Holo")).toBe("reverse");
    expect(canonicalVariantForBackend("Standard")).toBe("normal");
    expect(canonicalVariantForBackend("holo-cosmos-player-rewards-program")).toBe("holo-cosmos-player-rewards-program");
    expect(sameVariant(null, "normal")).toBe(true);
    expect(sameVariant("holofoil", "holo")).toBe(true);
    expect(sameVariant("reverse", "normal")).toBe(false);
  });

  it("shows a saved variant's own picture, with the plain one to fall back on", () => {
    expect(entryPictureFor({ ...card, variation: "reverse" })).toEqual({
      src: "https://img/reverse.webp",
      fallback: "https://img/base.webp",
    });
    expect(entryPictureFor({ ...card, variation: "holo-cosmos-player-rewards-program" })).toEqual({
      src: "https://img/base.webp",
      fallback: null,
    });
    expect(tileVariantFor({ ...card, variation: "normal" })).toBeNull();
    expect(tileVariantFor({ ...card, variation: "reverse" })).toBe("reverse");
  });

  it("selects the entry's variant, then normal, then a priced one", () => {
    const keys = variationKeysFor(card, card.latestPrices);
    expect(initialVariationFor({ ...card, variation: "reverse" }, keys, card.latestPrices)).toBe("reverse");
    expect(initialVariationFor(card, keys, card.latestPrices)).toBe("normal");
    expect(initialVariationFor({}, ["holo", "reverse"], [{ variation: "reverse", gbp: 1 }])).toBe("reverse");
  });

  it("names variants as the catalog does, with Normal read as Standard", () => {
    expect(formatVariationFor(card, "normal")).toBe("Standard");
    expect(formatVariationFor(card, "holo-cosmos-player-rewards-program")).toBe("Holo (Cosmos, Player Rewards Program)");
    expect(formatVariation("reverse-set-logo")).toBe("Reverse Holo (Set Logo Stamp)");
    expect(formatVariation("normal-1st-edition")).toBe("Standard (1st, Edition)".replace("1st, Edition", "1st Edition"));
  });

  it("sums a card's prices up for a tile", () => {
    expect(variantPriceSummary(card)).toEqual({
      shown: [
        { key: "normal", label: "Normal", price: 0.03 },
        { key: "reverse", label: "Rev Holo", price: null },
      ],
      more: 1,
    });
    expect(variantPriceSummary({ ...card, latestPrices: null })).toBeNull();
  });
});

describe("collection order", () => {
  it("reads numbers as numbers", () => {
    expect(["10", "2", "TG01", "1"].sort(naturalCompare)).toEqual(["1", "2", "10", "TG01"]);
  });

  it("puts the newest set first, then number, then finish", () => {
    const rows = [
      { set: { releaseDate: "2024-01-01" }, setCode: "sv05", number: "2", variation: "normal" },
      { set: { releaseDate: "2025-01-01" }, setCode: "me01", number: "10", variation: "reverse" },
      { set: { releaseDate: "2025-01-01" }, setCode: "me01", number: "10", variation: "normal" },
      { set: { releaseDate: "2025-01-01" }, setCode: "me01", number: "2", variation: "normal" },
    ].sort(bySetNumberFinish);
    expect(rows.map((r) => `${r.setCode}/${r.number}/${r.variation}`)).toEqual([
      "me01/2/normal",
      "me01/10/normal",
      "me01/10/reverse",
      "sv05/2/normal",
    ]);
  });
});

describe("price history and sets", () => {
  it("asks for one more point than the days", () => {
    expect(pointsForRange(7)).toBe(8);
    expect(pointsForRange(5000)).toBe(1000);
  });

  it("words changes and ages", () => {
    expect(signedGbp(1)).toBe("+£1.00");
    expect(signedGbp(-0.25)).toBe("-£0.25");
    expect(signedGbp(0.001)).toBe("£0.00");
    expect(rollupBadgesFor([{ d7: { change: 1, changePct: 2 }, d30: null }])).toEqual([{ label: "7d", change: 1, changePct: 2 }]);
    expect(relativeAge("2026-12-01T00:00:00Z", Date.parse("2026-12-01T20:00:00Z"))).toBe("20 hours ago");
    expect(relativeAge(null)).toBeNull();
  });

  it("finds a set by code or abbreviation", () => {
    const sets = [{ code: "me01", abbr: "MEG" }];
    expect(findCatalogSet(sets, "meg")).toBe(sets[0]);
    expect(findCatalogSet(sets, "ME01")).toBe(sets[0]);
    expect(findCatalogSet(sets, "nope")).toBeNull();
  });
});

describe("catalog client", () => {
  const answer = (status, payload) => ({ ok: status >= 200 && status < 300, status, json: async () => payload });
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it("sends only the filled search fields, encoded", async () => {
    global.fetch = jest.fn(async () => answer(200, { total: 0, items: [] }));
    await searchCards({ name: "Mr. Mime & co", set: "me01", number: "", limit: 50, offset: 0 });
    const url = global.fetch.mock.calls[0][0];
    expect(url).toMatch(/\/catalog\/cards\?q=Mr\.%20Mime%20%26%20co&setCode=me01&limit=50&offset=0$/);
  });

  it("reads the gateway's 404 as no such card, and any other as a failure", async () => {
    global.fetch = jest.fn(async () => answer(404, { error: "Card not found" }));
    await expect(fetchCard("me01-999")).resolves.toBeNull();
    global.fetch = jest.fn(async () => answer(404, null));
    await expect(fetchCard("me01-999")).rejects.toBeInstanceOf(CatalogError);
    global.fetch = jest.fn(async () => answer(502, { error: "The catalog is unavailable" }));
    await expect(fetchCard("me01-999")).rejects.toMatchObject({ message: "The catalog is unavailable", status: 502 });
    global.fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
    await expect(fetchCard("me01-999")).rejects.toMatchObject({ message: "The catalog could not be reached", status: null });
  });

  it("asks for a long list of cards 500 at a time", async () => {
    global.fetch = jest.fn(async (url, options) => answer(200, { cards: JSON.parse(options.body).ids.map((id) => ({ id })) }));
    const ids = Array.from({ length: 1200 }, (_, i) => `me01-${i}`);
    const cards = await fetchCardsBatch(ids);
    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(cards).toHaveLength(1200);
  });
});

describe("collection and wishlist entries", () => {
  const full = { ...card, name: "Bulbasaur", number: "1", setCode: "me01", set: { code: "me01", name: "Mega Evolution" } };

  it("shows the saved variant with its own picture, name and price", () => {
    const item = entryItem({ id: "e1", cardId: "me01-001", variation: "reverse", card: full });
    expect(item.id).toBe("me01-001");
    expect(item.key).toBe("e1");
    expect(item.image).toBe("https://img/reverse.webp");
    expect(item.fallbackImage).toBe("https://img/base.webp");
    expect(item.variantLabel).toBe("Reverse Holo");
    expect(item.price).toBeNull(); // only the normal variant has a price
  });

  it("keys two variants of one card apart", () => {
    const normal = entryItem({ id: "e1", cardId: "me01-001", variation: "normal", card: full });
    const reverse = entryItem({ id: "e2", cardId: "me01-001", variation: "reverse", card: full });
    expect(normal.key).not.toBe(reverse.key);
    expect(normal.variantLabel).toBe("Standard");
    expect(normal.price).toBe(0.03);
  });

  it("still lists an entry whose card could not be looked up", () => {
    const item = entryItem({ id: "e3", cardId: "me01-002", variation: null, card: null });
    expect(item).toMatchObject({ id: "me01-002", name: "Card", image: "", price: null });
    expect(entryItem({ id: "e4" })).toBeNull();
  });
});
