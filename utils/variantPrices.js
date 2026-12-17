// utils/variantPrices.js
// The catalog's latest prices (`latestPrices`: one row per variant, in pounds) as the screens read them, and what a card
// tile says about them: "Normal: £0.03 | Rev Holo: £0.12 (2 more variants)". Kept in step with the web app.
import { priceRowFor, savedVariantKey, variationKeysFor } from "./cardVariations";
import { formatVariationFor } from "./formatVariation";

const keyOf = (value) => String(value ?? "").trim().toLowerCase();

const positive = (value) => (typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null);

/** The one price a row stands for: its pound price, else the first of market, mid, low and high it has. */
export function pickDisplayPrice(row) {
  if (!row) return null;
  return positive(row.gbp) ?? positive(row.market) ?? positive(row.mid) ?? positive(row.low) ?? positive(row.high);
}

export function formatGBP(value) {
  return typeof value === "number" && Number.isFinite(value) ? `£${value.toFixed(2)}` : "—";
}

/** `latestPrices` as rows keeping the variation, the price fields, where they came from and when; [] when there are none. */
export function priceRowsOf(card) {
  const list = Array.isArray(card?.latestPrices) ? card.latestPrices : Array.isArray(card?.prices) ? card.prices : [];
  return list
    .filter((price) => price && typeof price === "object")
    .map((price) => ({
      variation: price.variation ?? null,
      currency: price.currency ?? null,
      gbp: typeof price.gbp === "number" ? price.gbp : null,
      market: typeof price.market === "number" ? price.market : null,
      mid: typeof price.mid === "number" ? price.mid : null,
      low: typeof price.low === "number" ? price.low : null,
      high: typeof price.high === "number" ? price.high : null,
      updatedAt: price.updatedAt ?? null,
      provider: price.provider ?? null,
    }));
}

/**
 * The price of the card as variant `key`: `{ price, row }`. A variant the catalog lists has its own price or none. With no
 * `key`, the variant the app would select first: "normal", else the first priced one.
 */
export function variantPrice(card, key) {
  const rows = priceRowsOf(card);
  if (!rows.length) return { price: null, row: null };
  let wanted = key ? (savedVariantKey({ ...card, variation: key }) ?? key) : null;
  if (!wanted) {
    const keys = variationKeysFor(card, rows);
    wanted =
      keys.find((k) => keyOf(k) === "normal" && priceRowFor(rows, k, card)) ??
      keys.find((k) => priceRowFor(rows, k, card)) ??
      keys[0];
  }
  const row = priceRowFor(rows, wanted, card);
  return { price: pickDisplayPrice(row), row };
}

// The keys of the plain variants, in any of the spellings met (the catalog's, and older saved ones)
const PLAIN_NORMAL_OR_HOLO = { normal: "Normal", holo: "Holo", holofoil: "Holo" };
const PLAIN_REVERSE = new Set(["reverse", "reverseholo", "reverse_holo", "reverseholofoil"]);
const isPlain = (key) => Object.prototype.hasOwnProperty.call(PLAIN_NORMAL_OR_HOLO, keyOf(key));

/** The card's variant keys in the catalog's order, then any key that has a price and is not listed. */
function variantKeysOf(card, rows) {
  const listed = Array.isArray(card?.variants) && card.variants.length
    ? card.variants.map((v) => (typeof v === "string" ? v : v?.key))
    : Array.isArray(card?.variations)
      ? card.variations
      : [];
  const keys = [];
  const seen = new Set();
  for (const key of [...listed, ...rows.map((row) => row.variation)]) {
    if (typeof key !== "string" || key.trim() === "" || key.startsWith("__")) continue;
    const id = keyOf(key);
    if (seen.has(id)) continue;
    seen.add(id);
    keys.push(key);
  }
  return keys;
}

/**
 * `{ shown: [{ key, label, price }], more }` for a card, or null when it has no price rows at all.
 *   shown  the first plain Normal-or-Holo variant, then the plain Reverse Holo variant, when the card has them. A card that
 *          has neither, or no price for either, shows its first two variants that have a price. `price` is null for a shown
 *          variant with no price.
 *   more   how many of the card's other variants are not shown.
 */
export function variantPriceSummary(card) {
  const rows = priceRowsOf(card).filter((row) => typeof row.variation === "string" && row.variation.trim() !== "");
  if (!rows.length) return null;

  const keys = variantKeysOf(card, rows);
  const priceOf = (key) => pickDisplayPrice(rows.find((row) => keyOf(row.variation) === keyOf(key)));
  const labelOf = (key) => {
    if (isPlain(key)) return PLAIN_NORMAL_OR_HOLO[keyOf(key)];
    if (PLAIN_REVERSE.has(keyOf(key))) return "Rev Holo";
    return formatVariationFor(card, key);
  };
  const entry = (key) => ({ key, label: labelOf(key), price: priceOf(key) });

  const base = keys.find(isPlain);
  const reverse = keys.find((key) => PLAIN_REVERSE.has(keyOf(key)));
  let shown = [base, reverse].filter((key) => key !== undefined).map(entry);
  if (shown.every((variant) => variant.price == null)) {
    const priced = keys.filter((key) => priceOf(key) != null).slice(0, 2).map(entry);
    if (priced.length) shown = priced;
  }
  if (!shown.length) shown = keys.slice(0, 2).map(entry);
  return shown.length ? { shown, more: keys.length - shown.length } : null;
}

/** "Normal: £0.03 | Rev Holo: £0.12 (2 more variants)", or null when the card has no price rows at all. */
export function tilePriceLine(card) {
  const summary = variantPriceSummary(card);
  if (!summary) return null;
  const shown = summary.shown.map((v) => `${v.label}: ${formatGBP(v.price)}`).join(" | ");
  if (summary.more <= 0) return shown;
  return `${shown} (${summary.more} more variant${summary.more === 1 ? "" : "s"})`;
}

/** "20 hours ago" for a date, or null when there is none or it cannot be read. */
export function relativeAge(value, now = Date.now()) {
  const at = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(at)) return null;
  const minutes = Math.max(0, Math.floor((now - at) / 60000));
  const plural = (count, unit) => `${count} ${unit}${count === 1 ? "" : "s"} ago`;
  if (minutes < 1) return "just now";
  if (minutes < 60) return plural(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, "hour");
  return plural(Math.floor(hours / 24), "day");
}
