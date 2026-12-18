// utils/collectionOrder.js
// The order a collection is shown in: newest set first, each set by card number from the start, and a card's copies as
// normal, holo, then reverse holo. Kept in step with the web app.
import { savedVariantKey } from "./cardVariations";

const PLAIN = ["", "normal", "standard", "holo", "holofoil", "reverse", "reverseholo", "reverseholofoil"];

/** Where an entry's finish comes among one card's: normal, holo, any other, then reverse holo; plain before stamped. */
export function finishRank(card) {
  const finish = String(savedVariantKey(card) ?? card?.variation ?? "").toLowerCase().replace(/[\s_+-]+/g, "");
  let rank = 2;
  if (finish.startsWith("reverse")) rank = 3;
  else if (finish.startsWith("holo")) rank = 1;
  else if (finish === "" || finish === "standard" || finish.startsWith("normal")) rank = 0;
  return PLAIN.includes(finish) ? rank : rank + 0.5;
}

// "2" before "10", and the numbered cards before lettered ones ("TG01"). Written out rather than left to the device's
// collator, which does not read numbers on every Android build.
const chunks = (value) => String(value ?? "").toLowerCase().match(/\d+|\D+/g) || [];

export function naturalCompare(a, b) {
  const left = chunks(a);
  const right = chunks(b);
  for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
    const x = left[i];
    const y = right[i];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xNum = /^\d/.test(x);
    const yNum = /^\d/.test(y);
    if (xNum && yNum) {
      const diff = Number(x) - Number(y);
      if (diff) return diff;
    } else if (xNum !== yNum) {
      return xNum ? -1 : 1;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

export function bySetNumberFinish(a, b) {
  return (
    String(b?.set?.releaseDate ?? "").localeCompare(String(a?.set?.releaseDate ?? "")) || // newest first, no date last
    naturalCompare(a?.setCode, b?.setCode) || // two sets of one date are not mixed together
    naturalCompare(a?.number, b?.number) ||
    finishRank(a) - finishRank(b)
  );
}
