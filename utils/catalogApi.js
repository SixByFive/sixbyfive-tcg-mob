// utils/catalogApi.js
// The app's reads of the card catalog (sets, cards, prices): REST routes on the gateway, GET /catalog/...
// The gateway sits in front of cards-service, which keeps the API key and the saved copy; the app never sees either.
// These replace the old `cardsearch*` / `searchCards` GraphQL queries. Kept in step with the web app's catalogApi.
//
// Every function resolves with the gateway's JSON:
//   fetchSets(...)        { sets, total, limit, offset }          fetchAllSets(...)   [set, ...]
//   fetchSet(code)        a set, or null when there is none
//   searchCards(...)      { total, limit, offset, items }
//   fetchCard(id)         a card, or null when there is none      fetchCardsBatch(ids) [card, ...] in the order asked for
//   fetchCardPrices(id)   { cardId, latest, history, rollups }, or null when there is no such card
// and rejects with a CatalogError (message fit to show; `status` is the HTTP status, null when nothing answered) when the
// gateway cannot answer, so a caller can tell "no such card" from "could not ask". A caller that cancels (`signal`) gets the
// AbortError.
import { getApiBase } from "./getApiBase";

const REQUEST_TIMEOUT_MS = 20000;
const BATCH_MAX = 500; // the gateway's limit on one batch

export class CatalogError extends Error {
  constructor(message, { status = null, cause } = {}) {
    super(message);
    this.name = "CatalogError";
    this.status = status;
    if (cause) this.cause = cause;
  }
}

// Built by hand: React Native's URL is not complete on every version
function catalogUrl(path, params) {
  const query = Object.entries(params || {})
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join("&");
  const base = String(getApiBase()).replace(/\/+$/, "");
  return `${base}/catalog${path}${query ? `?${query}` : ""}`;
}

async function request(path, { params, body, signal, orNull = false } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const cancel = () => controller.abort();
  if (signal?.aborted) cancel();
  else signal?.addEventListener?.("abort", cancel);

  try {
    let res;
    let payload = null;
    try {
      res = await fetch(catalogUrl(path, params), {
        method: body === undefined ? "GET" : "POST",
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      payload = await res.json().catch(() => null);
      // "No such card/set" is the gateway's own 404 ({ error: "Card not found" }). Any other 404 (a gateway that does not
      // have these routes answers with a page, not JSON) is a failure, not an absent card.
      if (res.status === 404 && orNull && typeof payload?.error === "string") return null;
    } catch (err) {
      if (signal?.aborted) throw err;
      throw new CatalogError(
        timedOut ? "The catalog took too long to answer" : "The catalog could not be reached",
        { cause: err },
      );
    }
    if (!res.ok) {
      throw new CatalogError(
        typeof payload?.error === "string" ? payload.error : `The catalog answered ${res.status}`,
        { status: res.status },
      );
    }
    if (payload === null || typeof payload !== "object") {
      throw new CatalogError("The catalog sent an answer that could not be read", { status: res.status });
    }
    return payload;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", cancel);
  }
}

/** One page of sets, newest first. The gateway allows a `limit` of up to 500. */
export function fetchSets({ limit = 100, offset = 0, signal } = {}) {
  return request("/sets", { params: { limit, offset }, signal });
}

/** Every set, page by page: stops at the reported total, at a short or empty page, or after `maxPages`. */
export async function fetchAllSets({ pageSize = 500, maxPages = 5, signal } = {}) {
  const collected = [];
  for (let page = 0; page < maxPages; page += 1) {
    const result = await fetchSets({ limit: pageSize, offset: collected.length, signal });
    const chunk = Array.isArray(result.sets) ? result.sets : [];
    collected.push(...chunk);
    if (chunk.length < pageSize) break; // a short page, or an empty one, is the last
    if (typeof result.total === "number" && collected.length >= result.total) break;
  }
  return collected;
}

// An id for a path, or null when it is blank (an empty id would turn /cards/:id into the search, /sets/:code into the list).
const pathId = (value) => {
  const id = String(value ?? "").trim();
  return id === "" ? null : encodeURIComponent(id);
};

/** The set with this code (its id or its abbreviation), or null. */
export async function fetchSet(code, { signal } = {}) {
  const id = pathId(code);
  return id === null ? null : request(`/sets/${id}`, { signal, orNull: true });
}

/**
 * Cards by name, set, number and rarity. `set` is the set's code or abbreviation (`setCode` means the same). An empty or
 * undefined field is not sent. Paging is by `limit` (up to 1500) and `offset`; `total` is the whole match.
 */
export async function searchCards({ name, set, setCode, number, rarity, limit, offset, signal } = {}) {
  const result = await request("/cards", {
    params: { q: name, setCode: set ?? setCode, number, rarity, limit, offset },
    signal,
  });
  return { ...result, items: Array.isArray(result.items) ? result.items : [] };
}

/** One card, with its variants and latest prices; `variant` limits the prices to that variant. Null when there is none. */
export async function fetchCard(id, { variant, signal } = {}) {
  const path = pathId(id);
  return path === null ? null : request(`/cards/${path}`, { params: { variant }, signal, orNull: true });
}

/** The cards for these ids, in the order asked for; ids nobody has are left out. Asked for 500 at a time. */
export async function fetchCardsBatch(ids, { signal } = {}) {
  const wanted = Array.isArray(ids) ? ids.filter((id) => typeof id === "string" && id.trim() !== "") : [];
  const cards = [];
  for (let at = 0; at < wanted.length; at += BATCH_MAX) {
    const result = await request("/cards/batch", { body: { ids: wanted.slice(at, at + BATCH_MAX) }, signal });
    if (Array.isArray(result.cards)) cards.push(...result.cards);
  }
  return cards;
}

/** A card's latest prices with its price history and roll-ups; `limit` is the number of daily points (up to 1000). */
export async function fetchCardPrices(id, { variant, limit, signal } = {}) {
  const path = pathId(id);
  return path === null ? null : request(`/cards/${path}/prices`, { params: { variant, limit }, signal, orNull: true });
}
