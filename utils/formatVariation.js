// utils/formatVariation.js
// What a variant is called on screen. Kept in step with the web app's formatVariation.

const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

// Foil, stamp and subtype slugs as the catalog produces them
const MODIFIER_LABELS = {
  // Foils
  pokeball: "Poké Ball",
  greatball: "Great Ball",
  ultraball: "Ultra Ball",
  masterball: "Master Ball",
  gold: "Gold",
  cosmos: "Cosmos",
  galaxy: "Galaxy",
  starlight: "Starlight",
  energy: "Energy",
  crackedice: "Cracked Ice",
  mirror: "Mirror",
  league: "League",
  playerreward: "Player Reward",
  professorprogram: "Professor Program",
  tinsel: "Tinsel",
  loveball: "Love Ball",
  friendball: "Friend Ball",
  quickball: "Quick Ball",
  teamrocket: "Team Rocket",
  duskball: "Dusk Ball",

  // Stamps
  first_edition: "1st Edition",
  "1st_edition": "1st Edition",
  "1st_place": "1st Place",
  "30th_anniversary": "30th Anniversary",
  first_edition_error: "1st Edition Error",
  first_edition_scratch_error: "1st Edition Scratch Error",
  w_promo: "W Promo",
  pre_release: "Pre-Release",
  staff: "Staff",
  pokemon_center: "Pokémon Center",
  set_logo: "Set Logo Stamp", // said to be a stamp: "Holo (Set Logo)" could be read as a logo on the card's art
  pikachu_tail: "Pikachu Tail",
  wotc: "WotC",
  winner: "Winner",
  snowflake: "Snowflake",
  trick_or_trade: "Trick or Trade",
  gamestop: "GameStop",
  eb_games: "EB Games",
  ace_trainer: "Ace Trainer",
  pokemon_day: "Pokémon Day",
  judge: "Judge",
  asia_promo: "Asia Promo",
  horizons: "Horizons",
  mcdonalds: "McDonald's",
  champion: "Champion",
  finalist: "Finalist",
  quarter_finalist: "Quarter-Finalist",
  semi_finalist: "Semi-Finalist",
  top_eight: "Top 8",
  top_sixteen: "Top 16",
  top_thirty_two: "Top 32",
  master_ball_league: "Master Ball League",
  ultra_ball_league: "Ultra Ball League",
  player_rewards_program: "Player Rewards Program",
  state_championships: "State Championships",
  national_championships: "National Championships",
  city_championships: "City Championships",
  gym_challenge: "Gym Challenge",
  regional_championships: "Regional Championships",
  international_championships: "International Championships",
  stadium_challenge: "Stadium Challenge",
  "25th_celebration": "25th Celebration",
  "10th_anniversary": "10th Anniversary",
  first_movie: "1st Movie",
  first_movie_inverted: "1st Movie (Inverted)",

  // Subtypes
  shadowless: "Shadowless",
  "1999_2000_copyright": "1999-2000 Copyright",
  missing_expansion_symbol: "Missing Expansion Symbol",
  gold_border: "Gold Border",
  missing_hp: "Missing HP",
  blue_border: "Blue Border",
  no_e_reader: "No E-Reader",
  rarity_error: "Rarity Error",
  text_error: "Text Error",
};

const BASE_TYPE_LABELS = {
  normal: "Standard",
  holo: "Holo",
  reverse: "Reverse Holo",
  metal: "Metal",
  lenticular: "Lenticular",
};

// Old simple keys (price-derived strings and old saved rows)
const LEGACY_ALIASES = {
  reverseholo: "reverse",
  reverseholofoil: "reverse",
  reverse_holo: "reverse",
  "reverse holo": "reverse",
  holofoil: "holo",
  holo_foil: "holo",
  firstedition: "first_edition",
  firstEdition: "first_edition",
  wpromo: "w_promo",
  wPromo: "w_promo",
  standard: "normal",
};

function modifierLabel(slug) {
  if (has(MODIFIER_LABELS, slug)) return MODIFIER_LABELS[slug];
  return slug
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// The hyphens of a key separate the finish from its stamps, and also the words of one stamp ("holo-set-logo",
// "holo-cosmos-player-rewards-program"). So the parts are joined back into the longest names the table knows; a part that is
// in no such name is a word of its own.
const MAX_MODIFIER_WORDS = 5;
function modifierLabels(parts) {
  const labels = [];
  for (let at = 0; at < parts.length; ) {
    let used = 1;
    let label = null;
    for (let take = Math.min(MAX_MODIFIER_WORDS, parts.length - at); take >= 1; take -= 1) {
      const name = parts.slice(at, at + take).join("_").toLowerCase();
      if (has(MODIFIER_LABELS, name)) {
        used = take;
        label = MODIFIER_LABELS[name];
        break;
      }
    }
    labels.push(label ?? modifierLabel(parts[at]));
    at += used;
  }
  return labels;
}

/** Readable label for a single variation key */
export function formatVariation(variation) {
  if (!variation) return "Standard";
  const raw = String(variation).trim();
  if (!raw || raw.startsWith("__")) return "Standard";

  const alias = (key) => (has(LEGACY_ALIASES, key) ? LEGACY_ALIASES[key] : undefined);
  const normalized = alias(raw) ?? alias(raw.toLowerCase()) ?? raw;

  // "{base}-{mod1}-{mod2}…"; "+" joins the stamps of a variant ("holo-1st-place+player-rewards-program")
  const parts = normalized.split(/[-+]/);
  const base = parts[0].toLowerCase();

  if (has(BASE_TYPE_LABELS, base)) {
    const baseLabel = BASE_TYPE_LABELS[base];
    const mods = modifierLabels(parts.slice(1));
    return mods.length ? `${baseLabel} (${mods.join(", ")})` : baseLabel;
  }

  // Underscore-separated keys from older data
  for (const [typeKey, typeLabel] of Object.entries(BASE_TYPE_LABELS)) {
    if (normalized === typeKey) return typeLabel;
    if (normalized.startsWith(typeKey + "_")) {
      const rest = normalized.slice(typeKey.length + 1);
      return `${typeLabel} (${modifierLabel(rest)})`;
    }
  }

  if (has(MODIFIER_LABELS, normalized)) return MODIFIER_LABELS[normalized];

  return normalized
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

// A key like "holo-cosmos-player-rewards-program" cannot always be split back into words, so the catalog's own label for
// the card's variant (`variants: [{ key, label }]`) is used when there is one.
const keyOf = (value) => String(value ?? "").trim().replace(/\s+/g, "_").toLowerCase();

/** The catalog's label for variant `key` of `card`, with its plain "Normal" read as "Standard"; null when it gives none. */
export function catalogVariantLabel(card, key) {
  const list = card?.variants;
  const wanted = keyOf(key);
  if (!Array.isArray(list) || !wanted) return null;
  const hit = list.find((v) => v && typeof v === "object" && keyOf(v.key) === wanted);
  const label = typeof hit?.label === "string" ? hit.label.trim() : "";
  return label ? label.replace(/^Normal(?=$| \()/, "Standard") : null;
}

/** The label of variant `key` on `card`: the catalog's own when it has one, else the one built from the key. */
export function formatVariationFor(card, key) {
  return catalogVariantLabel(card, key) ?? formatVariation(key);
}

/** `{ key: label }` for every variation key on these cards (`card.variations`), for a filter over many cards. */
export function variationLabelsOf(cards) {
  const labels = Object.create(null);
  const fromCatalog = new Set();
  for (const card of Array.isArray(cards) ? cards : []) {
    for (const key of Array.isArray(card?.variations) ? card.variations : []) {
      if (typeof key !== "string" || key === "") continue;
      const own = catalogVariantLabel(card, key);
      if (own) {
        if (!fromCatalog.has(key)) {
          labels[key] = own;
          fromCatalog.add(key);
        }
      } else if (!(key in labels)) {
        labels[key] = formatVariation(key);
      }
    }
  }
  return labels;
}
