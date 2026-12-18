// utils/scanQueue.js
// The bulk scan's list: each photo is one item, matched in the background and checked by the person before it is added.
import {
  canonicalVariantForBackend,
  initialVariationFor,
  variationKeysFor,
} from "./cardVariations";
import { priceRowsOf } from "./variantPrices";

/** Runs at most `max` of the given async jobs at once; the rest wait their turn. */
export function createLimiter(max) {
  let running = 0;
  const waiting = [];
  const next = () => {
    if (running >= max || !waiting.length) return;
    running += 1;
    const { job, resolve, reject } = waiting.shift();
    Promise.resolve()
      .then(job)
      .then(resolve, reject)
      .finally(() => {
        running -= 1;
        next();
      });
  };
  return (job) =>
    new Promise((resolve, reject) => {
      waiting.push({ job, resolve, reject });
      next();
    });
}

/** The card an item will be added as: `{ card, score, variants, variant }`, or null while it has no match. */
export function selectionOf(item) {
  const option = item?.options?.[item.chosen];
  if (!option) return null;
  const rows = priceRowsOf(option.card);
  const variants = variationKeysFor(option.card, rows);
  const variant =
    item.variant && variants.includes(item.variant) ? item.variant : initialVariationFor(option.card, variants, rows);
  return { card: option.card, score: option.score, variants, variant };
}

/** One add per card and variant, with the number of photos of it as the quantity. */
export function groupForAdd(items) {
  const groups = new Map();
  for (const item of items) {
    const selection = selectionOf(item);
    if (!selection) continue;
    const cardId = String(selection.card.id);
    const variation = canonicalVariantForBackend(selection.variant);
    const key = `${cardId}|${variation}`;
    const group = groups.get(key) ?? { cardId, variation, name: selection.card.name, quantity: 0, items: [] };
    group.quantity += 1;
    group.items.push(item);
    groups.set(key, group);
  }
  return [...groups.values()];
}
