// utils/scanApi.js
// Card scanning: the photo goes to the gateway (POST /scan, the file itself as the body), which answers the closest cards
// as { matches: [{ cardId, score }] }, best first. Read the cards with utils/catalogApi's fetchCardsBatch.
import * as FileSystem from "expo-file-system/legacy";
import { getFreshToken } from "../lib/session";
import { getApiBase } from "./getApiBase";

const UPLOAD_TIMEOUT_MS = 25000;

/** Below this score the best match is often wrong, so the screen says to check it. */
export const UNSURE_BELOW = 0.65;

export class ScanError extends Error {
  constructor(message, { status = null, quota = null } = {}) {
    super(message);
    this.name = "ScanError";
    this.status = status;
    this.quota = quota; // set when the daily limit stopped the scan
  }
}

const MESSAGES = {
  401: "Your session has ended. Please sign in again.",
  404: "Card scanning isn't available on this server yet.",
  413: "That photo is too large to scan.",
  429: "Too many scans at once. Wait a moment and try again.",
  503: "Card scanning isn't ready yet. Please try again later.",
};

function withTimeout(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new ScanError("Scanning took too long. Please try again.")), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * `{ matches, scanId, quota }` for the JPEG at `uri`. `quota` is `{ used, limit }` for the day (limit null: none), or null. `share` allows the server to keep the photo (utils/scanShare); `scanId` is
 * null unless it did (see reportScan).
 * Rejects with a ScanError whose message is fit to show.
 */
export async function scanPhoto(uri, { share = false } = {}) {
  const token = await getFreshToken();
  if (!token) throw new ScanError(MESSAGES[401], { status: 401 });

  let res;
  try {
    res = await withTimeout(
      FileSystem.uploadAsync(`${String(getApiBase()).replace(/\/+$/, "")}/scan`, uri, {
        httpMethod: "POST",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: {
          "content-type": "image/jpeg",
          authorization: `Bearer ${token}`,
          ...(share ? { "x-scan-share": "1" } : {}),
        },
      }),
      UPLOAD_TIMEOUT_MS,
    );
  } catch (err) {
    if (err instanceof ScanError) throw err;
    throw new ScanError("Could not reach the server. Please try again.");
  }

  let payload = null;
  try {
    payload = JSON.parse(res.body);
  } catch {
    // a proxy's error page, not the gateway's JSON
  }
  if (res.status !== 200) {
    // a 400 is about this photo ("too dark to read"), so the server's own words are the useful ones
    const dailyLimit = res.status === 429 && payload?.code === "daily_limit";
    const own = (res.status === 400 || dailyLimit) && typeof payload?.error === "string" ? payload.error : null;
    throw new ScanError(own ?? MESSAGES[res.status] ?? "The card could not be scanned. Please try again.", {
      status: res.status,
      quota: dailyLimit ? payload.quota ?? null : null,
    });
  }
  if (!Array.isArray(payload?.matches)) throw new ScanError("The server sent an answer that could not be read.");
  return { matches: payload.matches, scanId: payload.scanId ?? null, quota: payload.quota ?? null };
}

/**
 * Tells a server that keeps scans which card was added (null for none), so matching can be measured. Nothing waits for it
 * and a failure is ignored.
 */
export async function reportScan(scanId, cardId) {
  if (!scanId) return;
  try {
    const token = await getFreshToken();
    if (!token) return;
    await fetch(`${String(getApiBase()).replace(/\/+$/, "")}/scan/${encodeURIComponent(scanId)}/outcome`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ cardId }),
    });
  } catch {
    // measuring only
  }
}

/**
 * The camera picture size to ask for, from the "WIDTHxHEIGHT" strings the camera offers: the smallest 4:3 one whose long
 * side is at least 1280. That is plenty to match on and keeps the upload small. Undefined leaves the camera's default.
 */
export function pickPictureSize(sizes) {
  return (Array.isArray(sizes) ? sizes : [])
    .map((size) => {
      const [a, b] = String(size).split("x").map(Number);
      return { size, long: Math.max(a, b), short: Math.min(a, b) };
    })
    .filter(({ long, short }) => long >= 1280 && Math.abs(long / short - 4 / 3) < 0.02)
    .sort((a, b) => a.long - b.long)[0]?.size;
}
