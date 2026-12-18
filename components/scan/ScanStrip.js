// components/scan/ScanStrip.js
// The cards scanned so far, on the camera screen: each shows at once whether it is being identified, matched, a match to
// check, or failed. The match's own picture replaces the photo once there is one. Tap any to open the list.
import { Ionicons } from "@expo/vector-icons";
import React, { useRef } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { COLORS } from "../../theme/colors";
import { UNSURE_BELOW } from "../../utils/scanApi";
import { selectionOf } from "../../utils/scanQueue";
import CardImage from "../common/CardImage";

/** How an item is doing: "matching", "matched", "check" (a weak match) or "failed". */
export function stateOf(item) {
  if (item.status === "matching") return "matching";
  if (item.status === "failed") return "failed";
  return (selectionOf(item)?.score ?? 0) < UNSURE_BELOW ? "check" : "matched";
}

const BADGE = {
  matched: { name: "checkmark", color: COLORS.success },
  check: { name: "alert", color: COLORS.warn },
  failed: { name: "close", color: COLORS.error },
};

const SAYS = { matched: "matched", check: "not sure, check it", failed: "not matched", matching: "identifying" };

function Tile({ item, onPress }) {
  const state = stateOf(item);
  const card = selectionOf(item)?.card;
  const badge = BADGE[state];

  return (
    <Pressable
      onPress={onPress}
      style={[styles.tile, { borderColor: badge?.color ?? COLORS.border }]}
      accessibilityRole="button"
      accessibilityLabel={`${card?.name ?? "Card"}, ${SAYS[state]}`}
    >
      {card ? (
        <CardImage uri={card.images?.small} name={card.name} cardId={card.id} style={styles.image} />
      ) : (
        <Image source={{ uri: item.uri }} style={[styles.image, state === "matching" && styles.dim]} />
      )}
      {state === "matching" ? <ActivityIndicator style={StyleSheet.absoluteFill} color="#fff" /> : null}
      {badge ? (
        <View style={[styles.badge, { backgroundColor: badge.color }]}>
          <Ionicons name={badge.name} size={11} color="#000" />
        </View>
      ) : null}
    </Pressable>
  );
}

/** The line under the strip: what the latest card is, or what went wrong with it. */
export function LatestLine({ item }) {
  if (!item) return null;
  const state = stateOf(item);
  const card = selectionOf(item)?.card;
  const text =
    state === "matching"
      ? "Identifying…"
      : state === "failed"
        ? item.error
        : [card.name, card.set?.name, card.number ? `#${card.number}` : null].filter(Boolean).join(" · ");
  return (
    <Text
      style={[styles.latest, state === "failed" && { color: COLORS.error }, state === "check" && { color: COLORS.warn }]}
      numberOfLines={2}
    >
      {state === "check" ? `Not sure: ${text}` : text}
    </Text>
  );
}

export default function ScanStrip({ items, onOpen }) {
  const scroll = useRef(null);
  if (!items.length) return <View style={styles.empty} />;
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.strip}
      onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
    >
      {items.map((item) => (
        <Tile key={item.key} item={item} onPress={onOpen} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  empty: { height: 66 },
  strip: { flexGrow: 0, height: 66 },
  row: { paddingHorizontal: 12, paddingVertical: 5, gap: 8, alignItems: "center" },
  tile: { width: 44, height: 56, borderRadius: 6, borderWidth: 2, overflow: "hidden" },
  image: { width: "100%", height: "100%" },
  dim: { opacity: 0.45 },
  badge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 17,
    height: 17,
    borderTopLeftRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  latest: { color: COLORS.textSecondary, textAlign: "center", fontSize: 13.5, paddingHorizontal: 24, minHeight: 20 },
});
