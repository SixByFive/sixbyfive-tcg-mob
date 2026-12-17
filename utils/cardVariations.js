// utils/cardVariations.js
// The variants a card offers, the price row and picture of each, and the names they are saved under.
// Kept in step with the web app's cardVariations.
//
// The catalog lists every variant a card has (`card.variants`, in its order), but only some have a price. All of them are
// offered: a variant with no price is still a variant (a collector can own it), and it says so instead of borrowing another
// variant's price.

const keyOf = (value) => String(value ?? "").trim().toLowerCase();
const isKey = (value) => typeof value === "string" && value.trim() !== "";

const toNumber = (value) => {
  const n = typeof value === "string" ? parseFloat(value) : value;
  return Number.isFinite(n) ? n : null; // null and undefined are not finite
};

/** True when the price row carries any price. */
export const hasPrice = (row) => {
  if (!row) return false;
  return [row.market, row.tcgplayer, row.cardmarket, row.gbp, row.mid, row.low, row.high].some((value) => toNumber(value) != null);
};

const SOURCE_LABELS = { cardmarket: "Cardmarket", tcgplayer: "TCGplayer" };

/** The name a price's provider is shown by ("Cardmarket", "TCGplayer"), or null when none is given or we have no name for it. */
export function priceSourceLabel(provider) {
  const id = keyOf(provider);
  return Object.prototype.hasOwnProperty.call(SOURCE_LABELS, id) ? SOURCE_LABELS[id] : null;
}

/**
 * The line under a price: where it is from and how old it is ("Cardmarket · Updated 20 hours ago"), "Awaiting latest sale"
 * when it carries no date, and a plain statement when the variant has no price. `updatedRelative` is the age already
 * worded ("20 hours ago"), or null.
 */
export function priceCaptionFor({ price, provider, updatedRelative }) {
  if (price == null) return "No price saved for this variant yet";
  return [priceSourceLabel(provider), updatedRelative ? `Updated ${updatedRelative}` : "Awaiting latest sale"].filter(Boolean).join(" · ");
}

/** The keys the catalog lists for the card, in its order (none when the card carries no `variants`). */
export function listedVariantKeys(card) {
  if (!Array.isArray(card?.variants)) return [];
  return card.variants.map((v) => (typeof v === "string" ? v : v?.key)).filter(isKey);
}

/**
 * The variant keys to offer for a card, without repeats (letter case and spaces around a key do not make another key):
 * the catalog's variants in its order (priced or not), then any other variant that has a price row, then the variant of the
 * entry being viewed. A card with none of those offers its `variations`, and "normal" when it has not even those.
 */
export function variationKeysFor(card, rows) {
  const keys = [];
  const seen = new Set();
  const add = (key) => {
    if (!isKey(key) || seen.has(keyOf(key))) return;
    seen.add(keyOf(key));
    keys.push(key);
  };

  listedVariantKeys(card).forEach(add);
  (Array.isArray(rows) ? rows : []).forEach((row) => add(row?.variation));
  add(card?.variation);
  if (!keys.length) (Array.isArray(card?.variations) ? card.variations : []).forEach(add);
  if (!keys.length) keys.push("normal");
  return keys;
}

/**
 * The price row for variant `key`: its own row when it has a price. A variant the catalog lists has the price it has or none
 * (null): another variant's price is not its price. For any other key (an old entry whose variation the price data names
 * differently) the first row that has a price stands in.
 */
export function priceRowFor(rows, key, card) {
  if (!Array.isArray(rows)) return null;
  const id = keyOf(key);
  const own = rows.find((row) => keyOf(row?.variation) === id && hasPrice(row));
  if (own) return own;
  if (listedVariantKeys(card).some((listed) => keyOf(listed) === id)) return null;
  return rows.find((row) => hasPrice(row)) || null;
}

/** The picture the catalog gives variant `key` (`card.variants[].image`), or null when it gives none. */
export function variantImageFor(card, key) {
  const id = keyOf(key);
  if (!id || !Array.isArray(card?.variants)) return null;
  const hit = card.variants.find((v) => v && typeof v === "object" && keyOf(v.key) === id);
  return isKey(hit?.image) ? hit.image.trim() : null;
}

// Entries saved before the catalog's keys spell some finishes the old way
const OLD_FINISH_NAMES = { standard: "normal", reverseholo: "reverse", reverseholofoil: "reverse", holofoil: "holo" };
const squash = (value) => keyOf(value).replace(/[\s_-]+/g, "");

/** The catalog's key for the variant an entry was saved with (`card.variation`), or null when the card lists none like it. */
export function savedVariantKey(card) {
  const wanted = squash(card?.variation);
  if (!wanted) return null;
  const keys = listedVariantKeys(card);
  return keys.find((key) => squash(key) === wanted) ?? keys.find((key) => squash(key) === OLD_FINISH_NAMES[wanted]) ?? null;
}

/**
 * The picture of a collection or wishlist entry: `src` is that of the variant it was saved as (a reverse holo has its own),
 * else the card's plain picture; `fallback` is the plain one for when the variant's will not load, or null.
 */
export function entryPictureFor(card) {
  const plain = card?.images?.large || card?.images?.small || card?.image || card?.tcgImageUrl || "";
  const key = savedVariantKey(card);
  const own = key ? variantImageFor(card, key) : null;
  return { src: own || plain, fallback: own && own !== plain ? plain || null : null };
}

/** The variant to name on an entry's tile: the one it was saved as, or null for a plain normal and for none saved. */
export function tileVariantFor(card) {
  const key = savedVariantKey(card) ?? card?.variation;
  return isKey(key) && !["normal", "standard"].includes(squash(key)) ? key : null;
}

/**
 * The variant to select first, from the keys `variationKeysFor` gave: the one of the entry being viewed, else "normal",
 * else the first variant that has a price (the card's first variant may have none), else the first.
 */
export function initialVariationFor(card, keys, rows) {
  const own = card?.variation ? keys.find((key) => keyOf(key) === keyOf(card.variation)) : undefined;
  if (own !== undefined) return own;
  const normal = keys.find((key) => keyOf(key) === "normal");
  if (normal !== undefined) return normal;
  const priced = keys.find((key) => (Array.isArray(rows) ? rows : []).some((row) => keyOf(row?.variation) === keyOf(key) && hasPrice(row)));
  return priced ?? keys[0];
}

// The name a variant is saved to a collection under: the old spellings of the plain finishes become the catalog's, any other
// key (a stamped or foil printing) is saved as it is.
const VARIANT_ALIAS = {
  normal: "normal",
  standard: "normal",
  holo: "holo",
  holofoil: "holo",
  holo_foil: "holo",
  reverse: "reverse",
  reverse_holo: "reverse",
  reverseholo: "reverse",
  reverseholofoil: "reverse",
  reverse_holofoil: "reverse",
  reverse_holo_foil: "reverse",
  firstedition: "firstEdition",
  first_edition: "firstEdition",
  foil: "foil",
};

export const canonicalVariantForBackend = (value) => {
  if (value == null) return null;
  const withUnderscore = String(value)
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/[\s-]+/g, "_")
    .toLowerCase();
  return Object.prototype.hasOwnProperty.call(VARIANT_ALIAS, withUnderscore) ? VARIANT_ALIAS[withUnderscore] : value;
};

/** True when two saved variant names mean the same variant of a card (none saved means "normal"). */
export const sameVariant = (a, b) =>
  keyOf(canonicalVariantForBackend(a || "normal")) === keyOf(canonicalVariantForBackend(b || "normal"));

/** "normal", "holo" or "reverse": the finish a variant belongs to, for the variation filter chips. */
export function finishBucket(value) {
  const finish = keyOf(value);
  if (finish.includes("reverse")) return "reverse";
  if (finish.startsWith("holo") || finish === "foil") return "holo";
  return "normal";
}
