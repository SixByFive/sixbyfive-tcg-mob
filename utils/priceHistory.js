// utils/priceHistory.js
// The card page's price history, from what /catalog/cards/:id/prices gives: `history` is [{ date, market, mid, low, high }],
// a point a day in pounds, and `rollups` the changes over 7, 30 and 90 days. Kept in step with the web app.

const toNumber = (value) => {
  if (value === null || value === undefined) return null;
  const n = typeof value === "string" ? parseFloat(value) : value;
  return Number.isFinite(n) ? n : null;
};

/** The one price a history point stands for: its market price, else the first of mid, high and low it has. */
export const pickPointValue = (row) => {
  if (!row) return null;
  return toNumber(row.market) ?? toNumber(row.mid) ?? toNumber(row.high) ?? toNumber(row.low);
};

/** The rows of `history` that have a price, as numbers. */
export function historyPointsOf(history) {
  const rows = Array.isArray(history) ? history : [];
  return rows
    .map((row) => ({
      date: row?.date,
      market: toNumber(row?.market),
      mid: toNumber(row?.mid),
      low: toNumber(row?.low),
      high: toNumber(row?.high),
    }))
    .filter((point) => pickPointValue(point) != null);
}

/** The roll-up of the variant on show: the first entry of the list the gateway answers, or a lone object as it is. */
export function rollupOf(rollups) {
  if (Array.isArray(rollups)) return rollups.find((entry) => entry && typeof entry === "object" && !Array.isArray(entry)) ?? null;
  return rollups && typeof rollups === "object" ? rollups : null;
}

/** `[{ label, change, changePct }]` for each of 7d, 30d and 90d the history reaches back to. */
export function rollupBadgesFor(rollups) {
  const rollup = rollupOf(rollups);
  if (!rollup) return [];
  return [
    { label: "7d", data: rollup.d7 },
    { label: "30d", data: rollup.d30 },
    { label: "90d", data: rollup.d90 },
  ]
    .map(({ label, data }) => {
      if (!data) return null;
      const change = toNumber(data.change);
      const changePct = toNumber(data.changePct);
      if (change == null && changePct == null) return null;
      return { label, change, changePct };
    })
    .filter(Boolean);
}

/** "+£1.00" for a rise, "-£0.25" for a fall; a change too small to show is "£0.00" with no sign. */
export function signedGbp(change) {
  const amount = Math.abs(change).toFixed(2);
  const sign = amount === "0.00" ? "" : change > 0 ? "+" : "-";
  return `${sign}£${amount}`;
}

/** How many daily points to ask for to draw `days` days: both ends are drawn, and the catalog gives at most 1000. */
export const pointsForRange = (days) => Math.min(1000, Math.max(1, Math.floor(Number(days) || 0) + 1));
