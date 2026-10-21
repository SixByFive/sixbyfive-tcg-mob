// app/marketplace/[id].js
//
// Deep link target for shared listings:
//   https://tcg.sixbyfive.com/marketplace/<listingId>   (app links / universal links)
//   tcgmobile://marketplace/<listingId>                 (custom scheme)
//
// The marketplace lives in the Market tab, so forward there; market.js loads the
// listing and opens ListingDetailSheet. Mirrors the web page, which redirects the
// same URL to /marketplace?listing=<id>.

import { Redirect, useLocalSearchParams } from "expo-router";
import React from "react";

export default function MarketplaceListingLink() {
  const { id } = useLocalSearchParams();
  const listingId = typeof id === "string" ? id : "";

  if (!listingId) return <Redirect href="/market" />;
  return <Redirect href={{ pathname: "/market", params: { listing: listingId } }} />;
}
