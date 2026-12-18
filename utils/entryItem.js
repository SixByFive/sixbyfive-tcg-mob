// utils/entryItem.js
// A collection or wishlist entry as the screens show it: the card's details with the picture, name and price of the
// variant that was saved. One place, so the collection, wishlist and profile screens agree.
import { entryPictureFor, savedVariantKey } from "./cardVariations";
import { formatVariationFor } from "./formatVariation";
import { resolveSetNameForCardlike } from "./setNames";
import { priceRowsOf, variantPrice } from "./variantPrices";

/** The card fields a GraphQL query needs for `entryItem` (ask for these on `card { ... }`). */
export const ENTRY_CARD_FIELDS = `
  id
  name
  number
  setCode
  rarity
  images { small large }
  set { code name releaseDate }
  variants { key label default image }
  latestPrices { provider currency gbp low mid high market variation updatedAt }
`;

/**
 * `entry` is a collection or wishlist row; `card` its card (the row's own, unless the caller had to fetch it), or null
 * when the catalog has none. `id` is the card's id, `key` is unique per entry (a card can be saved once per variant).
 */
export function entryItem(entry, card = entry?.card ?? null) {
  const cardId = String(card?.id ?? entry?.cardId ?? "").trim();
  if (!cardId) return null;
  const variation = entry?.variation ?? "normal";
  const viewed = card ? { ...card, variation } : { variation };
  const picture = card ? entryPictureFor(viewed) : { src: "", fallback: null };
  const variantKey = savedVariantKey(viewed) ?? variation;
  const { price, row } = variantPrice(card, variation);

  return {
    id: cardId,
    key: String(entry?.id ?? `${cardId}:${variation}`),
    name: card?.name ?? "Card",
    number: card?.number ?? undefined,
    rarity: card?.rarity ?? null,
    setCode: card?.setCode ?? card?.set?.code ?? undefined,
    set: card?.set ?? null,
    setName: resolveSetNameForCardlike({ id: cardId, setName: card?.setName, set: card?.set }),
    image: picture.src,
    fallbackImage: picture.fallback,
    variants: card?.variants ?? null,
    variation,
    variantKey,
    variantLabel: formatVariationFor(card, variantKey),
    prices: priceRowsOf(card),
    price,
    priceRow: row,
  };
}
