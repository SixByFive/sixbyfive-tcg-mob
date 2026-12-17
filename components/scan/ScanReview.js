// components/scan/ScanReview.js
// The list of scanned cards to check before adding them: fix a wrong match or variant, remove one, then add the rest.
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { COLORS } from "../../theme/colors";
import { variantImageFor } from "../../utils/cardVariations";
import { formatVariationFor } from "../../utils/formatVariation";
import { UNSURE_BELOW } from "../../utils/scanApi";
import { selectionOf } from "../../utils/scanQueue";
import CardImage from "../common/CardImage";

function Row({ item, open, onToggle, onChange, onRemove, onRetry }) {
  const selection = selectionOf(item);
  const card = selection?.card;

  return (
    <View style={styles.item}>
      <View style={styles.line}>
        <Image source={{ uri: item.uri }} style={styles.photo} accessibilityLabel="Your photo" />
        {card ? (
          <CardImage
            uri={variantImageFor(card, selection.variant) || card.images?.small}
            fallbackUri={card.images?.small}
            name={card.name}
            cardId={card.id}
            style={styles.match}
          />
        ) : (
          <View style={[styles.match, styles.blank]}>
            {item.status === "matching" ? <ActivityIndicator color={COLORS.accent} /> : null}
          </View>
        )}

        <Pressable style={styles.info} onPress={card ? onToggle : undefined} accessibilityRole="button">
          {card ? (
            <>
              <Text style={styles.name} numberOfLines={2}>{card.name}</Text>
              <Text style={styles.detail} numberOfLines={2}>
                {[card.set?.name, card.number ? `#${card.number}` : null].filter(Boolean).join(" · ")}
              </Text>
              <Text style={styles.detail}>{formatVariationFor(card, selection.variant)}</Text>
              {selection.score < UNSURE_BELOW ? <Text style={styles.unsure}>Check this one</Text> : null}
              <Text style={styles.link}>{open ? "Done" : "Change"}</Text>
            </>
          ) : item.status === "matching" ? (
            <Text style={styles.detail}>Identifying…</Text>
          ) : (
            <>
              <Text style={styles.failed}>{item.error}</Text>
              <Text style={styles.link} onPress={onRetry}>Try again</Text>
            </>
          )}
        </Pressable>

        <Pressable onPress={onRemove} hitSlop={10} accessibilityRole="button" accessibilityLabel="Remove">
          <Ionicons name="close" size={22} color={COLORS.textMuted} />
        </Pressable>
      </View>

      {open && card ? (
        <View style={styles.editor}>
          {item.options.length > 1 ? (
            <View style={styles.wrapRow}>
              {item.options.map((option, index) => (
                <Pressable
                  key={option.card.id}
                  onPress={() => onChange({ chosen: index, variant: null })}
                  style={[styles.thumb, index === item.chosen && styles.thumbActive]}
                  accessibilityRole="button"
                  accessibilityLabel={`${option.card.name}, ${option.card.set?.name ?? ""} number ${option.card.number ?? ""}`}
                  accessibilityState={{ selected: index === item.chosen }}
                >
                  <CardImage uri={option.card.images?.small} name={option.card.name} cardId={option.card.id} style={styles.thumbImage} />
                </Pressable>
              ))}
            </View>
          ) : null}
          {selection.variants.length > 1 ? (
            <View style={styles.wrapRow}>
              {selection.variants.map((key) => (
                <Pressable
                  key={key}
                  onPress={() => onChange({ variant: key })}
                  style={[styles.chip, key === selection.variant && styles.chipActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: key === selection.variant }}
                >
                  <Text style={[styles.chipText, key === selection.variant && styles.chipTextActive]}>
                    {formatVariationFor(card, key)}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Text
            style={styles.link}
            onPress={() => router.push({ pathname: "/card/[id]", params: { id: card.id, variation: selection.variant } })}
          >
            View card details
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export default function ScanReview({ items, saving, onChange, onRemove, onRetry, onMore, onAdd }) {
  const insets = useSafeAreaInsets();
  const [openKey, setOpenKey] = useState(null);
  const ready = items.filter((item) => item.status === "done").length;
  const matching = items.some((item) => item.status === "matching");
  const blocked = saving || matching || !ready;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.list}>
        {items.map((item) => (
          <Row
            key={item.key}
            item={item}
            open={openKey === item.key}
            onToggle={() => setOpenKey((key) => (key === item.key ? null : item.key))}
            onChange={(patch) => onChange(item.key, patch)}
            onRemove={() => onRemove(item)}
            onRetry={() => onRetry(item)}
          />
        ))}
      </ScrollView>
      <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable style={styles.secondary} onPress={onMore} disabled={saving} accessibilityRole="button">
          <Text style={styles.secondaryText}>Scan more</Text>
        </Pressable>
        <Pressable
          style={[styles.primary, blocked && styles.disabled]}
          onPress={onAdd}
          disabled={blocked}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>
            {saving ? "Adding…" : matching ? "Identifying…" : `Add ${ready} to collection`}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: 12, gap: 10 },
  item: { backgroundColor: COLORS.alt, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, padding: 10 },
  line: { flexDirection: "row", alignItems: "center", gap: 10 },
  photo: { width: 48, aspectRatio: 3 / 4, borderRadius: 6 },
  match: { width: 64, aspectRatio: 63 / 88 },
  blank: { alignItems: "center", justifyContent: "center", backgroundColor: COLORS.background, borderRadius: 6 },
  info: { flex: 1, gap: 2 },
  name: { color: COLORS.text, fontWeight: "800" },
  detail: { color: COLORS.textSecondary, fontSize: 12.5 },
  unsure: { color: COLORS.warn, fontSize: 12.5, fontWeight: "700" },
  failed: { color: COLORS.error, fontSize: 12.5 },
  link: { color: COLORS.accentLight, fontWeight: "700", paddingVertical: 4 },
  editor: { gap: 8, marginTop: 10, alignItems: "center" },
  wrapRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  thumb: { borderWidth: 2, borderColor: "transparent", borderRadius: 8, padding: 2 },
  thumbActive: { borderColor: COLORS.accent },
  thumbImage: { width: 72, aspectRatio: 63 / 88 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border },
  chipActive: { backgroundColor: COLORS.accentDim, borderColor: COLORS.accent },
  chipText: { color: COLORS.textSecondary, fontWeight: "700" },
  chipTextActive: { color: COLORS.text },
  footer: { flexDirection: "row", gap: 10, justifyContent: "center", paddingTop: 10, paddingHorizontal: 12 },
  primary: { flex: 1, alignItems: "center", backgroundColor: COLORS.accent, borderRadius: 10, paddingVertical: 12 },
  primaryText: { color: "#fff", fontWeight: "800" },
  secondary: { borderRadius: 10, paddingHorizontal: 20, paddingVertical: 12, borderWidth: 1, borderColor: COLORS.borderMid },
  secondaryText: { color: COLORS.text, fontWeight: "700" },
  disabled: { opacity: 0.5 },
});
