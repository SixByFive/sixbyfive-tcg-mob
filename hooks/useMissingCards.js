// hooks/useMissingCards.js
// The cards of entries the server sent without one (it could not look them up just then), asked for in one batch.
import { useEffect, useMemo, useRef, useState } from "react";
import { fetchCardsBatch } from "../utils/catalogApi";

/** `entries` are rows with `cardId` and maybe `card`. Returns a Map of cardId to card for the rows that had none. */
export default function useMissingCards(entries) {
  const [cards, setCards] = useState(() => new Map());
  const asked = useRef(new Set());

  const wanted = useMemo(() => {
    const ids = new Set();
    for (const entry of entries ?? []) {
      if (!entry?.card && entry?.cardId) ids.add(String(entry.cardId));
    }
    return Array.from(ids).sort().join("\n");
  }, [entries]);

  useEffect(() => {
    const ids = wanted.split("\n").filter((id) => id && !asked.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => asked.current.add(id));
    fetchCardsBatch(ids)
      .then((found) =>
        setCards((previous) => {
          const next = new Map(previous);
          for (const card of found) next.set(String(card.id), card);
          return next;
        }),
      )
      // ask again the next time the list changes
      .catch(() => ids.forEach((id) => asked.current.delete(id)));
  }, [wanted]);

  return cards;
}
