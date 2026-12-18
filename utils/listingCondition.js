// The conditions a marketplace listing can have (the server accepts no others), with their names and badge colours.

export const LISTING_CONDITIONS = ["M", "NM", "LP", "MP", "HP", "DMG"];

export const CONDITION_INFO = {
  M: { label: "Mint", color: "#14b8a6" },
  NM: { label: "Near Mint", color: "#10b981" },
  LP: { label: "Lightly Played", color: "#eab308" },
  MP: { label: "Moderately Played", color: "#f97316" },
  HP: { label: "Heavily Played", color: "#f87171" },
  DMG: { label: "Damaged", color: "#ef4444" },
};

// A collection entry saves its condition in words, and the app and the website offer different ones.
const CODE_FOR = {
  mint: "M",
  near_mint: "NM",
  excellent: "LP",
  lightly_played: "LP",
  light_played: "LP",
  good: "MP",
  moderately_played: "MP",
  played: "MP",
  heavily_played: "HP",
  poor: "DMG",
  damaged: "DMG",
};

/** The listing code for a saved condition (a word, or already a code), or null when it says none. */
export function listingConditionFor(condition) {
  const value = String(condition ?? "").trim();
  if (LISTING_CONDITIONS.includes(value.toUpperCase())) return value.toUpperCase();
  const word = value.toLowerCase();
  return Object.prototype.hasOwnProperty.call(CODE_FOR, word) ? CODE_FOR[word] : null;
}
