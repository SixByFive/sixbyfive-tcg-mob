// components/card/usePriceHistory.js
// A card's price history and roll-ups for one variant, from the REST catalog.

import { useEffect, useState } from "react";
import { fetchCardPrices } from "../../utils/catalogApi";
import { historyPointsOf, pointsForRange, rollupBadgesFor } from "../../utils/priceHistory";

const RANGE_DAYS = { "7D": 7, "30D": 30, "90D": 90, "1Y": 365 };
export const PRICE_RANGES = Object.keys(RANGE_DAYS);

const EMPTY = { history: [], rollups: [], loading: false, error: null };

/** `{ history, rollups, range, setRange, loading, error }`; nothing is asked for until both the card and variant are known. */
export default function usePriceHistory(cardId, variant) {
  const [range, setRange] = useState("30D");
  const [state, setState] = useState(EMPTY);

  useEffect(() => {
    if (!cardId || !variant) {
      setState(EMPTY);
      return undefined;
    }
    const controller = new AbortController();
    setState({ ...EMPTY, loading: true });
    fetchCardPrices(cardId, { variant, limit: pointsForRange(RANGE_DAYS[range]), signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setState({ ...EMPTY, history: historyPointsOf(data?.history), rollups: rollupBadgesFor(data?.rollups) });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setState({ ...EMPTY, error: error.message || "Could not load price history" });
      });
    return () => controller.abort();
  }, [cardId, variant, range]);

  return { ...state, range, setRange };
}
