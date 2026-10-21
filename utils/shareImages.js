// utils/shareImages.js
// Share images are rendered by the gateway (GET /share/...), so web and mobile share the
// exact same PNG. This file builds the URLs and hands the PNG to the OS share sheet.

import { Share } from "react-native";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { getApiBase, getSiteOrigin } from "./getApiBase";

const clean = (v) => (typeof v === "string" ? v.trim() : "");

/** Public PNG of a user's wishlist. status: ACTIVE | GRAIL | EVENTUAL | UPGRADE */
export function wishlistShareImageUrl(username, status) {
  const u = clean(username);
  if (!u) return "";
  const s = clean(status);
  const qs = s ? `?status=${encodeURIComponent(s.toUpperCase())}` : "";
  return `${getApiBase()}/share/wishlist/${encodeURIComponent(u)}.png${qs}`;
}

/** Public PNG of an ACTIVE marketplace listing (single card or bulk lot). */
export function listingShareImageUrl(listingId) {
  const id = clean(String(listingId ?? ""));
  return id ? `${getApiBase()}/share/listing/${encodeURIComponent(id)}.png` : "";
}

/** Public PNG of an open (INITIATED) trade. */
export function tradeShareImageUrl(tradeId) {
  const id = clean(String(tradeId ?? ""));
  return id ? `${getApiBase()}/share/trade/${encodeURIComponent(id)}.png` : "";
}

/** Web pages the shared image points people to. */
export function wishlistPageUrl(username) {
  return `${getSiteOrigin()}/profile/${encodeURIComponent(clean(username))}?tab=wishlist`;
}

export function listingPageUrl(listingId) {
  return `${getSiteOrigin()}/marketplace/${encodeURIComponent(String(listingId))}`;
}

/**
 * Download a share image and open the native share sheet with the PNG attached.
 * Falls back to sharing text + link when file sharing isn't available.
 * Resolves true if the sheet was shown; throws if the image couldn't be fetched.
 */
export async function shareImage({ url, fileName, title, message, link }) {
  if (!url) throw new Error("Nothing to share");

  const target = new File(Paths.cache, fileName || "share.png");
  try {
    if (target.exists) target.delete();
  } catch {
    // stale cache file — downloadFileAsync below will surface a real failure
  }

  let file;
  try {
    file = await File.downloadFileAsync(url, target);
  } catch {
    throw new Error("Couldn't create the share image. It may have been removed or isn't public.");
  }

  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: "image/png",
      UTI: "public.png",
      dialogTitle: title,
    });
    return true;
  }

  await Share.share({ title, message: [message, link].filter(Boolean).join("\n") });
  return true;
}
