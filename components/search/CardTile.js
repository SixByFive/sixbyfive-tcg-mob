// components/search/CardTile.js
//
// A search result: picture, name, set, number, what its variants cost, and the two quick-add buttons.
// Wrapped in React.memo with its own comparison so scrolling does not re-render every tile.

import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../theme/colors";
import { normalizeImageUrl } from "../../utils/cards";
import CardImage from "../common/CardImage";

/* -------------------------------------------------------------------------- */
/*  Memoized tile                                                             */
/* -------------------------------------------------------------------------- */

function CardTileInner({
  item = {},
  onPress,
  onAddToCollection,
  onAddToWishlist,
  isInCollection = false,
  isInWishlist = false,
}) {
  const imageUri = normalizeImageUrl(item?.image);

  return (
    <Pressable
      onPress={onPress}
      style={styles.card}
      android_ripple={{ color: "#00000022" }}
    >
      <View style={styles.cardImageWrap}>
        <CardImage
          uri={imageUri}
          name={item?.name}
          cardId={item?.id}
          style={styles.cardImage}
        />
      </View>

      <View style={styles.cardInfo}>
        <Text style={styles.cardName} numberOfLines={1}>
          {item?.name || "—"}
        </Text>

        <View style={styles.rowBetween}>
          <Text style={styles.cardMeta} numberOfLines={1}>
            {item?.setName || "—"}
          </Text>
          <Text style={styles.cardMetaStrong}>#{item?.number ?? "—"}</Text>
        </View>

        <Text style={styles.priceLine} numberOfLines={3}>
          {item?.priceLine ?? "No price yet"}
        </Text>
      </View>

      <View style={styles.actionBar}>
        <ActionButton
          icon={isInCollection ? "checkmark" : "add-circle-outline"}
          label={isInCollection ? "Added" : "Add"}
          filled={!isInCollection}
          disabled={isInCollection}
          onPress={() => onAddToCollection?.(item)}
        />
        <ActionButton
          icon={isInWishlist ? "heart" : "heart-outline"}
          label={isInWishlist ? "Wishlisted" : "Wishlist"}
          filled={false}
          tinted
          disabled={isInWishlist}
          onPress={() => onAddToWishlist?.(item)}
        />
      </View>
    </Pressable>
  );
}

// UPDATED: memo comparator to stop scroll jitter re-renders
function areEqual(prev, next) {
  const a = prev.item || {};
  const b = next.item || {};

  // If identity changes, re-render
  if (String(a.id ?? "") !== String(b.id ?? "")) return false;

  // Re-render if core visible fields changed
  if ((a.name ?? "") !== (b.name ?? "")) return false;
  if ((a.setName ?? "") !== (b.setName ?? "")) return false;
  if (String(a.number ?? "") !== String(b.number ?? "")) return false;
  if ((a.image ?? "") !== (b.image ?? "")) return false;

  // Buttons state changes
  if (!!prev.isInCollection !== !!next.isInCollection) return false;
  if (!!prev.isInWishlist !== !!next.isInWishlist) return false;

  if ((a.priceLine ?? "") !== (b.priceLine ?? "")) return false;

  return true;
}

const CardTile = React.memo(CardTileInner, areEqual);
export default CardTile;

function ActionButton({ icon, label, filled, tinted, disabled, onPress }) {
  const base = [
    styles.actBtn,
    filled && styles.actBtnFilled,
    tinted && styles.actBtnTint,
    disabled && styles.actBtnDisabled,
  ];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      android_ripple={{ color: "#00000022", borderless: false }}
      style={({ pressed }) => [
        base,
        pressed && !disabled && { transform: [{ scale: 0.98 }] },
      ]}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Ionicons
        name={icon}
        size={14}
        color={
          disabled
            ? COLORS.textMuted
            : filled
              ? "#fff"
              : tinted
                ? COLORS.accent
                : COLORS.text
        }
        style={{ marginRight: 6 }}
      />
      <Text
        style={[
          styles.actLabel,
          filled && { color: "#fff" },
          tinted && !filled && { color: COLORS.accent, fontWeight: "900" },
          disabled && { color: COLORS.textMuted },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    margin: 6,
    overflow: "hidden",
  },
  cardImageWrap: {
    backgroundColor: COLORS.alt,
    aspectRatio: 245 / 337,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  cardImage: { ...StyleSheet.absoluteFillObject },
  cardInfo: { padding: 8 },
  cardName: { color: COLORS.text, fontSize: 14.5, fontWeight: "700" },
  rowBetween: {
    marginTop: 4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardMeta: {
    color: COLORS.textMuted,
    fontSize: 12,
    flexShrink: 1,
    marginRight: 8,
  },
  cardMetaStrong: { color: COLORS.text, fontSize: 12, fontWeight: "700" },
  priceLine: { color: COLORS.text, fontSize: 11.5, marginTop: 8, minHeight: 30 },
  actionBar: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 8,
    paddingBottom: 8,
  },
  actBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  actBtnFilled: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  actBtnTint: { backgroundColor: COLORS.alt, borderColor: COLORS.accent },
  actBtnDisabled: { opacity: 0.6 },
  actLabel: {
    color: COLORS.text,
    fontWeight: "800",
    fontSize: 12.5,
    letterSpacing: 0.2,
  },
});
