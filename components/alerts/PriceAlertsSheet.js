// components/alerts/PriceAlertsSheet.js
// Manage price alerts — list, create, edit, toggle, delete.

import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useMutation } from "@apollo/client";
import { COLORS } from "../../theme/colors";
import {
  MyPriceAlertsDocument,
  UpsertPriceAlertDocument,
  DeletePriceAlertDocument,
  TogglePriceAlertDocument,
} from "../../graphql/documents";
import useMissingCards from "../../hooks/useMissingCards";
import { searchCards } from "../../utils/catalogApi";
import {
  canonicalVariantForBackend,
  initialVariationFor,
  savedVariantKey,
  variationKeysFor,
} from "../../utils/cardVariations";
import { formatVariationFor } from "../../utils/formatVariation";
import { formatGBP, priceRowsOf, variantPrice } from "../../utils/variantPrices";

// What the price alert job checks. (It also stores percentage alerts, but does not check them yet, so none are offered.)
const DIRECTIONS = [
  { value: "below", label: "At or below" },
  { value: "above", label: "At or above" },
];

const isChecked = (condition) => DIRECTIONS.some((d) => d.value === (condition ?? "below"));
const isPercent = (condition) => String(condition ?? "").startsWith("pct_");

function thresholdText(alert) {
  if (isPercent(alert.condition)) {
    return `${alert.condition === "pct_up" ? "Up" : "Down"} ${Number(alert.value)}% in ${alert.windowHours}h`;
  }
  const label = DIRECTIONS.find((d) => d.value === alert.condition)?.label ?? "At or below";
  return `${label} ${formatGBP(Number(alert.value))}`;
}

/** The variant an alert names, as the card calls it. */
function variantText(card, variation) {
  if (!variation) return "";
  return formatVariationFor(card, savedVariantKey({ ...card, variation }) ?? variation);
}

function timeAgo(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// ── Form defaults ─────────────────────────────────────────────────────────────

const EMPTY_FORM = {
  value: "",
  condition: "below",
  variation: "",
  cooldownHours: "12",
  isActive: true,
};

// ── Main sheet ────────────────────────────────────────────────────────────────

export default function PriceAlertsSheet({ visible, onClose }) {
  const insets = useSafeAreaInsets();

  // Navigation: "list" | "create" | "edit"
  const [phase, setPhase] = useState("list");
  const [editingId, setEditingId] = useState(null);

  // Card picker (create phase)
  const [cardSearch, setCardSearch] = useState("");
  const [selectedCard, setSelectedCard] = useState(null); // { id, name, card }

  // Form values (shared create/edit)
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saveLoading, setSaveLoading] = useState(false);

  // ── Data ──────────────────────────────────────────────────────────────────
  const { data, loading, refetch } = useQuery(MyPriceAlertsDocument, {
    fetchPolicy: "cache-and-network",
    skip: !visible,
  });

  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const [upsertAlert] = useMutation(UpsertPriceAlertDocument);
  const [deleteAlert] = useMutation(DeletePriceAlertDocument);
  const [toggleAlert] = useMutation(TogglePriceAlertDocument);

  const alerts = data?.myPriceAlerts ?? [];
  const alertCards = useMissingCards(alerts); // alerts name cards by id only

  useEffect(() => {
    const query = cardSearch.trim();
    if (phase !== "create" || selectedCard || query.length < 2) {
      setSearchResults([]);
      setSearchLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const page = await searchCards({ name: query, limit: 8, signal: controller.signal });
        setSearchResults(page.items);
      } catch {
        if (!controller.signal.aborted) setSearchResults([]);
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [cardSearch, selectedCard, phase]);

  const pickedCard = selectedCard?.card ?? alertCards.get(String(selectedCard?.id)) ?? null;
  const variantKeys = pickedCard ? variationKeysFor(pickedCard, priceRowsOf(pickedCard)) : [];
  const currentPrice = pickedCard ? variantPrice(pickedCard, form.variation || "normal").price : null;

  function pickCard(card) {
    const rows = priceRowsOf(card);
    const keys = variationKeysFor(card, rows);
    setSelectedCard({ id: card.id, name: card.name, card });
    setCardSearch(card.name);
    setForm((f) => ({ ...f, variation: initialVariationFor(null, keys, rows) ?? "normal" }));
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  function resetForm() {
    setCardSearch("");
    setSelectedCard(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setSaveLoading(false);
    setEditingId(null);
  }

  function openCreate() {
    resetForm();
    setPhase("create");
  }

  function openEdit(alert) {
    resetForm();
    setEditingId(alert.id);
    setSelectedCard({ id: alert.cardId, name: alertCards.get(String(alert.cardId))?.name ?? alert.cardId });
    setForm({
      // a percentage is not a price, and the form only makes price alerts: ask for the figure again
      value: isPercent(alert.condition) ? "" : String(alert.value ?? ""),
      condition: isChecked(alert.condition) ? alert.condition ?? "below" : "below",
      variation: alert.variation ?? "normal",
      cooldownHours: String(alert.cooldownHours ?? "12"),
      isActive: alert.isActive,
    });
    setPhase("edit");
  }

  function goBack() {
    resetForm();
    setPhase("list");
  }

  function handleClose() {
    resetForm();
    setPhase("list");
    onClose();
  }

  // ── Mutations ─────────────────────────────────────────────────────────────

  async function handleSave() {
    setFormError("");
    const value = parseFloat(form.value);
    if (!selectedCard?.id) {
      setFormError("Select a card first.");
      return;
    }
    if (!form.value || isNaN(value) || value <= 0) {
      setFormError("Enter a valid price threshold (e.g. 2.50).");
      return;
    }

    setSaveLoading(true);
    try {
      await upsertAlert({
        variables: {
          input: {
            // an alert keeps its card and variant; saving a new one for the same pair replaces it
            ...(editingId
              ? { id: editingId }
              : { cardId: selectedCard.id, variation: canonicalVariantForBackend(form.variation) || "normal" }),
            condition: form.condition,
            currency: "GBP",
            value,
            cooldownHours: parseInt(form.cooldownHours, 10) || 12,
            isActive: form.isActive,
          },
        },
      });
      await refetch();
      resetForm();
      setPhase("list");
    } catch (e) {
      setFormError(e.message || "Failed to save alert.");
    } finally {
      setSaveLoading(false);
    }
  }

  async function handleDelete(id) {
    Alert.alert("Delete alert?", "This price alert will be removed permanently.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteAlert({ variables: { id } });
            refetch();
          } catch (e) {
            Alert.alert("Error", e.message || "Failed to delete alert.");
          }
        },
      },
    ]);
  }

  async function handleToggle(id, currentActive) {
    try {
      await toggleAlert({ variables: { id, active: !currentActive } });
      refetch();
    } catch (_) {}
  }

  // ── Render ────────────────────────────────────────────────────────────────

  const isFormPhase = phase === "create" || phase === "edit";

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <View style={[styles.container, { paddingBottom: insets.bottom + 16 }]}>
        {/* Header */}
        <View style={styles.header}>
          {isFormPhase ? (
            <Pressable onPress={goBack} hitSlop={8}>
              <Text style={styles.navText}>← Back</Text>
            </Pressable>
          ) : (
            <View style={{ width: 60 }} />
          )}

          <Text style={styles.headerTitle}>
            {phase === "create"
              ? "New Alert"
              : phase === "edit"
              ? "Edit Alert"
              : "Price Alerts"}
          </Text>

          {isFormPhase ? (
            <View style={{ width: 60 }} />
          ) : (
            <Pressable onPress={handleClose} hitSlop={8}>
              <Text style={[styles.navText, { textAlign: "right" }]}>Done</Text>
            </Pressable>
          )}
        </View>

        {/* ── LIST ──────────────────────────────────────────────────────── */}
        {phase === "list" && (
          <>
            <Pressable onPress={openCreate} style={styles.newBtn}>
              <Text style={styles.newBtnText}>+ New Price Alert</Text>
            </Pressable>

            {loading && alerts.length === 0 ? (
              <View style={styles.center}>
                <ActivityIndicator color={COLORS.accent} />
              </View>
            ) : alerts.length === 0 ? (
              <View style={styles.center}>
                <Text style={styles.emptyIcon}>🔔</Text>
                <Text style={styles.emptyTitle}>No price alerts</Text>
                <Text style={styles.emptyBody}>
                  Get notified when a card reaches your target price.
                </Text>
              </View>
            ) : (
              <FlatList
                data={alerts}
                keyExtractor={(a) => a.id}
                contentContainerStyle={{ padding: 12, gap: 8 }}
                refreshControl={
                  <RefreshControl
                    refreshing={loading}
                    onRefresh={refetch}
                    tintColor={COLORS.accent}
                  />
                }
                renderItem={({ item: a }) => (
                  <View
                    style={[
                      styles.alertCard,
                      !a.isActive && styles.alertCardOff,
                    ]}
                  >
                    {/* Info */}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.alertCardId} numberOfLines={2}>
                        {alertCards.get(String(a.cardId))?.name ?? a.cardId}
                      </Text>
                      <Text style={styles.alertPrice}>{thresholdText(a)}</Text>
                      <Text style={styles.alertMeta}>
                        {[variantText(alertCards.get(String(a.cardId)), a.variation), a.cardId].filter(Boolean).join(" · ")}
                      </Text>
                      {!isChecked(a.condition) ? (
                        <Text style={styles.alertFired}>Not being checked. Edit and save it to fix.</Text>
                      ) : null}
                      {a.lastFiredAt ? (
                        <Text style={styles.alertFired}>
                          Last fired: {timeAgo(a.lastFiredAt)}
                        </Text>
                      ) : null}
                    </View>

                    {/* Actions */}
                    <View style={styles.alertActions}>
                      <Switch
                        value={a.isActive}
                        onValueChange={() => handleToggle(a.id, a.isActive)}
                        trackColor={{ true: COLORS.accent }}
                        thumbColor="#fff"
                      />
                      <Pressable
                        onPress={() => openEdit(a)}
                        hitSlop={8}
                        style={styles.editBtn}
                      >
                        <Text style={styles.editBtnText}>Edit</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => handleDelete(a.id)}
                        hitSlop={10}
                        style={styles.deleteBtn}
                      >
                        <Text style={styles.deleteBtnText}>✕</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              />
            )}
          </>
        )}

        {/* ── CREATE / EDIT ─────────────────────────────────────────────── */}
        {isFormPhase && (
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
          >
            <ScrollView
              contentContainerStyle={styles.formBody}
              keyboardShouldPersistTaps="handled"
            >
              {formError ? (
                <View style={styles.errorBanner}>
                  <Text style={styles.errorText}>{formError}</Text>
                </View>
              ) : null}

              {/* ── Card selection (create only) ──────────────────────── */}
              {phase === "create" && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Card</Text>
                  <TextInput
                    style={styles.input}
                    value={cardSearch}
                    onChangeText={(v) => {
                      setCardSearch(v);
                      setSelectedCard(null);
                    }}
                    placeholder="Search card name…"
                    placeholderTextColor={COLORS.textMuted}
                    autoCorrect={false}
                  />

                  {searchLoading && (
                    <ActivityIndicator
                      size="small"
                      color={COLORS.accent}
                      style={{ alignSelf: "flex-start" }}
                    />
                  )}

                  {/* Search results */}
                  {!selectedCard && searchResults.length > 0 && (
                    <View style={styles.searchResults}>
                      {searchResults.map((c) => (
                        <Pressable
                          key={c.id}
                          onPress={() => pickCard(c)}
                          style={styles.searchRow}
                        >
                          <Text style={styles.searchRowName}>{c.name}</Text>
                          <Text style={styles.searchRowSet}>
                            {[c.set?.name ?? c.setCode, c.number ? `#${c.number}` : ""].filter(Boolean).join(" ")}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {selectedCard && (
                    <View style={styles.selectedCard}>
                      <Text style={styles.selectedCardText}>
                        ✓ {selectedCard.name}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {/* ── Edit: show locked card ────────────────────────────── */}
              {phase === "edit" && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Card</Text>
                  <View style={styles.lockedRow}>
                    <Text style={styles.lockedText} numberOfLines={2}>
                      {[selectedCard?.name ?? editingId, variantText(pickedCard, form.variation)].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                </View>
              )}

              {/* ── Variant (create only: an alert keeps its own) ─────── */}
              {phase === "create" && variantKeys.length > 1 && (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle}>Variant</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {variantKeys.map((key) => (
                      <Pressable
                        key={key}
                        onPress={() => setForm((f) => ({ ...f, variation: key }))}
                        style={[styles.chip, form.variation === key && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, form.variation === key && styles.chipTextActive]}>
                          {formatVariationFor(pickedCard, key)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}

              {/* ── Price threshold ───────────────────────────────────── */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Price threshold</Text>
                <Text style={styles.sectionHint}>
                  {currentPrice != null
                    ? `Checked against the market price, now ${formatGBP(currentPrice)}`
                    : "Checked against the card's market price"}
                </Text>
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
                  {DIRECTIONS.map((d) => (
                    <Pressable
                      key={d.value}
                      onPress={() => setForm((f) => ({ ...f, condition: d.value }))}
                      style={[styles.chip, form.condition === d.value && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, form.condition === d.value && styles.chipTextActive]}>
                        {d.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.currencySymbol}>£</Text>
                  <TextInput
                    style={[styles.input, { flex: 1 }]}
                    value={form.value}
                    onChangeText={(v) =>
                      setForm((f) => ({ ...f, value: v }))
                    }
                    placeholder="0.00"
                    placeholderTextColor={COLORS.textMuted}
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>

              {/* ── Settings ──────────────────────────────────────────── */}
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Settings</Text>

                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.fieldLabel}>Hours before it can fire again</Text>
                    <TextInput
                      style={styles.input}
                      value={form.cooldownHours}
                      onChangeText={(v) =>
                        setForm((f) => ({
                          ...f,
                          cooldownHours: v.replace(/\D/g, ""),
                        }))
                      }
                      placeholder="12"
                      placeholderTextColor={COLORS.textMuted}
                      keyboardType="number-pad"
                    />
                  </View>
                </View>

                <View style={styles.toggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.toggleLabel}>Active</Text>
                    <Text style={styles.toggleSub}>
                      Receive alerts when this triggers
                    </Text>
                  </View>
                  <Switch
                    value={form.isActive}
                    onValueChange={(v) =>
                      setForm((f) => ({ ...f, isActive: v }))
                    }
                    trackColor={{ true: COLORS.accent }}
                    thumbColor="#fff"
                  />
                </View>
              </View>

              <Pressable
                onPress={handleSave}
                disabled={saveLoading}
                style={[styles.primaryBtn, saveLoading && { opacity: 0.5 }]}
              >
                {saveLoading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    {editingId ? "Save Changes" : "Create Alert"}
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </KeyboardAvoidingView>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },

  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { color: COLORS.text, fontWeight: "800", fontSize: 16 },
  navText: {
    color: COLORS.accent,
    fontWeight: "700",
    fontSize: 15,
    minWidth: 60,
  },

  newBtn: {
    marginHorizontal: 14,
    marginTop: 12,
    marginBottom: 4,
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  newBtnText: { color: "#fff", fontWeight: "800", fontSize: 14 },

  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 32,
  },
  emptyIcon: { fontSize: 40 },
  emptyTitle: { color: COLORS.text, fontWeight: "800", fontSize: 18 },
  emptyBody: {
    color: COLORS.textMuted,
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },

  alertCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 14,
  },
  alertCardOff: { opacity: 0.55 },
  alertCardId: { color: COLORS.text, fontWeight: "800", fontSize: 14, marginBottom: 2 },
  alertPrice: { color: COLORS.accent, fontWeight: "900", fontSize: 16 },
  alertMeta: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  alertFired: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
  alertActions: { alignItems: "center", gap: 8 },
  editBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.alt,
  },
  editBtnText: { color: COLORS.text, fontWeight: "700", fontSize: 12 },
  deleteBtn: { padding: 4 },
  deleteBtnText: { color: COLORS.textMuted, fontSize: 14 },

  formBody: { padding: 16, gap: 14 },

  errorBanner: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    borderColor: "#ef444455",
    backgroundColor: "#ef444411",
  },
  errorText: { color: "#ef4444", fontWeight: "700", fontSize: 13 },

  section: {
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    color: COLORS.textMuted,
    fontWeight: "800",
    fontSize: 10,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },
  sectionHint: { color: COLORS.textMuted, fontSize: 12 },

  input: {
    backgroundColor: COLORS.alt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: COLORS.text,
    fontSize: 15,
  },

  searchResults: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
    overflow: "hidden",
  },
  searchRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.alt,
  },
  searchRowName: { color: COLORS.text, fontWeight: "700", fontSize: 14 },
  searchRowSet: { color: COLORS.textMuted, fontSize: 12, marginTop: 1 },

  selectedCard: {
    backgroundColor: COLORS.accent + "15",
    borderWidth: 1,
    borderColor: COLORS.accent + "44",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  selectedCardText: { color: COLORS.accent, fontWeight: "700", fontSize: 14 },

  lockedRow: {
    backgroundColor: COLORS.alt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  lockedText: { color: COLORS.textMuted, fontSize: 14 },

  priceRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  currencySymbol: {
    color: COLORS.text,
    fontSize: 20,
    fontWeight: "800",
    paddingBottom: 2,
  },

  chip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: COLORS.alt,
  },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { color: COLORS.textMuted, fontWeight: "600", fontSize: 13 },
  chipTextActive: { color: "#fff" },

  fieldLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: "600" },

  toggleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  toggleLabel: { color: COLORS.text, fontWeight: "800", fontSize: 14 },
  toggleSub: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },

  primaryBtn: {
    backgroundColor: COLORS.accent,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "800", fontSize: 15 },
});
