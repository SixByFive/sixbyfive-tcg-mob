// app/marketplace/index.js
// https://tcg.sixbyfive.com/marketplace → the Market tab.

import { Redirect } from "expo-router";
import React from "react";

export default function MarketplaceLink() {
  return <Redirect href="/market" />;
}
