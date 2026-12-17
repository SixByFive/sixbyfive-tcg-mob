// utils/catalogSets.js
// The catalog's English sets, asked for once per app run however many screens want them. A failed load is forgotten so the
// next ask tries again. Kept in step with the web app's useCatalogSets.
import { useCallback, useEffect, useState } from "react";
import { fetchAllSets } from "./catalogApi";

// The catalog gives an abbreviation for nearly every set; these fill the few it does not
const ABBR_FALLBACK = { swshp: "SWSH" };

let allSetsOnce = null;
function loadAllSets() {
  if (!allSetsOnce) {
    allSetsOnce = fetchAllSets().catch((err) => {
      allSetsOnce = null;
      throw err;
    });
  }
  return allSetsOnce;
}

/** Forget the loaded list, so the next ask fetches it again (pull to refresh). */
export function forgetCatalogSets() {
  allSetsOnce = null;
}

/**
 * The sets as the gateway gives them (code, name, abbr, series, seriesId, releaseDate, total, printedTotal...), English
 * ones only, each code once. Rejects when the catalog could not be asked.
 */
export async function loadCatalogSets() {
  const all = await loadAllSets();
  const sets = [];
  const seen = new Set();
  for (const set of all) {
    const code = String(set?.code ?? "").trim();
    if (!code) continue;
    const key = code.toLowerCase();
    const lang = set.lang ? String(set.lang).trim().toLowerCase() : null;
    if ((lang && lang !== "en") || seen.has(key)) continue;
    seen.add(key);
    sets.push({ ...set, code, name: set.name || code.toUpperCase(), abbr: set.abbr ?? ABBR_FALLBACK[key] ?? null });
  }
  return sets;
}

/** The set that a code or an abbreviation stands for, or null. */
export function findCatalogSet(sets, value) {
  const wanted = String(value ?? "").trim().toLowerCase();
  if (!wanted || !Array.isArray(sets)) return null;
  return (
    sets.find((set) => set.code.toLowerCase() === wanted) ??
    sets.find((set) => set.abbr && set.abbr.toLowerCase() === wanted) ??
    null
  );
}

/**
 * The sets once `enabled` is true: `{ sets, loading, error, reload }`. Nothing is asked for while it is false.
 */
export function useCatalogSets(enabled = true) {
  const [state, setState] = useState({ sets: [], loading: enabled, error: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    loadCatalogSets()
      .then((sets) => active && setState({ sets, loading: false, error: null }))
      .catch((error) => active && setState((s) => ({ ...s, loading: false, error })));
    return () => {
      active = false;
    };
  }, [enabled, attempt]);

  const reload = useCallback(() => {
    forgetCatalogSets();
    setAttempt((n) => n + 1);
  }, []);

  return { ...state, reload };
}
