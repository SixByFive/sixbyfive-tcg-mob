// components/collection/EditCollectionModal.js
import React, { useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../theme/colors";
import { listedVariantKeys, sameVariant, savedVariantKey } from "../../utils/cardVariations";
import { formatVariationFor } from "../../utils/formatVariation";
import NumberStepper from "../common/NumberStepper";

const CONDITION_OPTIONS = [
  { key: "near_mint", label: "Near Mint" },
  { key: "lightly_played", label: "Lightly Played" },
  { key: "moderately_played", label: "Moderately Played" },
  { key: "heavily_played", label: "Heavily Played" },
  { key: "damaged", label: "Damaged" },
];

export default function EditCollectionModal({
  visible = false,
  onClose,
  card, // { id, name, variants, _collection: { quantity, condition, variation } }
  siblings = [], // the other entries of the same card
  onSubmit, // ({ quantity, condition, variation }) => void; `variation` only when it was changed
  saving = false,
}) {
  // The variant as the card's own key where it lists one, else as saved
  const saved = card?._collection?.variation ?? "normal";
  const current = savedVariantKey({ variants: card?.variants, variation: saved }) ?? saved;
  const variantKeys = useMemo(() => {
    const listed = listedVariantKeys(card);
    const keys = listed.length ? [...listed] : ["normal"]; // no list when the card could not be looked up
    if (!keys.includes(current)) keys.push(current);
    return keys;
  }, [card, current]);
  const [variant, setVariant] = useState(current);
  React.useEffect(() => setVariant(current), [current, card?.key]);

  const seed = useMemo(() => {
    const q = Number(card?._collection?.quantity ?? 1) || 1;
    const c = String(card?._collection?.condition ?? "near_mint");
    return { quantity: q, condition: c };
  }, [card]);

  const [quantity, setQuantity] = useState(seed.quantity);
  const [condition, setCondition] = useState(seed.condition);

  // Refresh state if card changes (new selection)
  React.useEffect(() => {
    setQuantity(seed.quantity);
    setCondition(seed.condition);
  }, [seed.quantity, seed.condition]);

  const submit = () => {
    const changed = variant !== current;
    const values = { quantity, condition, ...(changed ? { variation: variant } : {}) };
    // There is one entry per variant, so the server moves these copies into an entry that already is the chosen one
    const other = changed && siblings.find((s) => sameVariant(s?._collection?.variation, variant));
    if (!other) {
      onSubmit?.(values);
      return;
    }
    const owned = Number(other._collection?.quantity ?? 0) || 0;
    Alert.alert(
      "Combine entries?",
      `You already have ${owned} × ${formatVariationFor(card, variant)}. Combine them into one entry of ${owned + quantity}?`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Combine", onPress: () => onSubmit?.(values) },
      ],
    );
  };

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Edit card</Text>
          <Text style={styles.subtitle} numberOfLines={2}>
            {card?.name ?? "Card"}
          </Text>

          <View style={{ height: 12 }} />

          {variantKeys.length > 1 && (
            <>
              <Text style={styles.label}>Variant</Text>
              <ScrollView style={{ maxHeight: 120 }}>
                <View style={styles.condRow}>
                  {variantKeys.map((key) => {
                    const selected = key === variant;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => setVariant(key)}
                        style={[
                          styles.pill,
                          selected && { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
                        ]}
                      >
                        <Text style={[styles.pillText, selected && { color: "#fff", fontWeight: "900" }]}>
                          {formatVariationFor(card, key)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </ScrollView>
              <View style={{ height: 16 }} />
            </>
          )}

          <Text style={styles.label}>Quantity</Text>
          <NumberStepper value={quantity} min={0} max={999} onChange={setQuantity} />

          <View style={{ height: 16 }} />

          <Text style={styles.label}>Condition</Text>
          <View style={styles.condRow}>
            {CONDITION_OPTIONS.map((opt) => {
              const selected = condition === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setCondition(opt.key)}
                  style={[
                    styles.pill,
                    selected && { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
                  ]}
                >
                  <Text style={[styles.pillText, selected && { color: "#fff", fontWeight: "900" }]}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={{ height: 20 }} />

          <View style={styles.actions}>
            <Pressable onPress={onClose} style={[styles.btn, styles.secondary]}>
              <Text style={styles.btnText}>Cancel</Text>
            </Pressable>
            <Pressable
              disabled={saving}
              onPress={submit}
              style={[styles.btn, styles.primary, saving && { opacity: 0.6 }]}
            >
              <Text style={[styles.btnText, { color: "#fff" }]}>
                {saving ? "Saving…" : "Save"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
  },
  title: { color: COLORS.text, fontSize: 18, fontWeight: "800" },
  subtitle: { color: COLORS.textMuted, marginTop: 2 },
  label: { color: COLORS.textMuted, marginBottom: 8, marginTop: 4 },
  condRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.background,
  },
  pillText: { color: COLORS.text, fontWeight: "800", fontSize: 12.5 },
  actions: { flexDirection: "row", gap: 10, marginTop: 8 },
  btn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1,
  },
  primary: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  secondary: { backgroundColor: COLORS.surface, borderColor: COLORS.border },
  btnText: { color: COLORS.text, fontWeight: "800" },
});
