// app/sets/[code].js

import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import CardImage from "../../components/common/CardImage";
import SetPageHeader from "../../components/sets/SetPageHeader";
import useSetOwned from "../../hooks/useSetOwned";
import { COLORS } from "../../theme/colors";
import { fetchSet, searchCards } from "../../utils/catalogApi";
import { findCatalogSet, useCatalogSets } from "../../utils/catalogSets";
import { naturalCompare } from "../../utils/collectionOrder";
import { tilePriceLine } from "../../utils/variantPrices";

// The gateway gives up to 1500 cards at once, more than any set has, so a set is loaded whole
const CARD_LIMIT = 1500;

function parseIntSafe(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : 0;
}

function toTile(card) {
  return {
    id: String(card.id),
    number: card.number || "",
    name: card.name || "",
    rarity: card.rarity || null,
    imageUrl: card.images?.large || card.images?.small || null,
    priceLine: tilePriceLine(card),
  };
}

/* ---------------- Card Tile ---------------- */

function CardTile({ card, owned }) {
  return (
    <View style={styles.cardTile} accessible>
      <View style={styles.imageWrap}>
        <CardImage uri={card?.imageUrl} name={card?.name} cardId={card?.id} style={styles.cardImage} />
        {owned && (
          <View style={styles.ownedPill}>
            <Text style={styles.ownedPillText}>Owned</Text>
          </View>
        )}
      </View>

      <View style={{ marginTop: 8 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Text style={styles.cardName} numberOfLines={1}>
            {card.name}
          </Text>
          <Text style={styles.cardNum}>#{card.number}</Text>
        </View>
        <Text style={styles.cardRarity} numberOfLines={1}>
          {card.rarity || "—"}
        </Text>
        <Text style={styles.cardPrice} numberOfLines={2}>
          {card.priceLine ?? "No price yet"}
        </Text>
      </View>
    </View>
  );
}

/* ---------------- Screen ---------------- */

export default function SetScreen() {
  const { code } = useLocalSearchParams();
  const setCode = String(code || "").trim();

  const [load, setLoad] = useState({ meta: null, cards: [], total: 0, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);
  // The sets list fills in an abbreviation if the set itself could not be read
  const { sets } = useCatalogSets(!!setCode);

  useEffect(() => {
    if (!setCode) {
      setLoad({ meta: null, cards: [], total: 0, loading: false, error: null });
      return undefined;
    }
    const controller = new AbortController();
    setLoad({ meta: null, cards: [], total: 0, loading: true, error: null });
    Promise.all([
      fetchSet(setCode, { signal: controller.signal }),
      searchCards({ set: setCode, limit: CARD_LIMIT, signal: controller.signal }),
    ])
      .then(([meta, page]) => {
        if (controller.signal.aborted) return;
        setLoad({ meta, cards: page.items.map(toTile), total: page.total ?? page.items.length, loading: false, error: null });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setLoad({ meta: null, cards: [], total: 0, loading: false, error });
      });
    return () => controller.abort();
  }, [setCode, attempt]);

  const set = useMemo(() => {
    const listed = findCatalogSet(sets, setCode);
    const meta = load.meta ?? listed;
    if (!meta) return null;
    const metaTotal = parseIntSafe(meta.total);
    return {
      code: String(meta.code || setCode).toLowerCase(),
      name: meta.name || setCode.toUpperCase(),
      abbr: meta.abbr ?? listed?.abbr ?? null,
      series: meta.series ?? null,
      totalCards: metaTotal > 0 ? metaTotal : load.total || load.cards.length,
      cards: load.cards,
    };
  }, [load, sets, setCode]);

  // Search / sort / rarity filters
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("number-asc");
  const [selectedRarities, setSelectedRarities] = useState(() => new Set());
  const [pickerOpen, setPickerOpen] = useState(false);

  // Hide filters on scroll down; show on scroll up/top — flicker-free via hysteresis + rAF
  const [showFilters, setShowFilters] = useState(true);
  const lastY = useRef(0);
  const lastDecisionY = useRef(0); // where we last toggled state
  const rafRef = useRef(null);
  const HIDE_AFTER = 72;
  const SHOW_DELTA = 24;
  const HIDE_DELTA = 48;

  const handleScroll = useCallback(
    (e) => {
      const yNow = e.nativeEvent.contentOffset?.y ?? 0;
      const yPrev = lastY.current;
      const dy = yNow - yPrev;
      lastY.current = yNow;

      // throttle updates with rAF to avoid rapid toggles on slow/jerky scroll
      if (rafRef.current) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;

        // always show when near the very top
        if (yNow < 24) {
          if (!showFilters) {
            setShowFilters(true);
            lastDecisionY.current = yNow;
          }
          return;
        }

        // if visible → hide only after moving far enough down and past HIDE_AFTER
        if (showFilters && dy > 0 && yNow > HIDE_AFTER && yNow - lastDecisionY.current > HIDE_DELTA) {
          setShowFilters(false);
          lastDecisionY.current = yNow;
          return;
        }

        // if hidden → show only after moving far enough up
        if (!showFilters && dy < 0 && lastDecisionY.current - yNow > SHOW_DELTA) {
          setShowFilters(true);
          lastDecisionY.current = yNow;
        }
      });
    },
    [showFilters]
  );

  useEffect(
    () => () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    },
    []
  );

  // ---------- Completion ----------
  const { ownedSet, completedCount } = useSetOwned(set ?? undefined);

  const rarityOptions = useMemo(() => {
    if (!set?.cards?.length) return [];
    const sorted = [...set.cards].sort((a, b) => naturalCompare(a.number, b.number));
    const seen = new Set();
    const ordered = [];
    for (const c of sorted) {
      const r = (c?.rarity || "").trim();
      if (r && !seen.has(r)) {
        seen.add(r);
        ordered.push(r);
      }
    }
    return ordered;
  }, [set?.cards]);

  const toggleRarity = useCallback((r) => {
    setSelectedRarities((prev) => {
      const next = new Set(prev);
      if (next.has(r)) next.delete(r);
      else next.add(r);
      return next;
    });
  }, []);
  const clearRarities = useCallback(() => setSelectedRarities(new Set()), []);

  const filtered = useMemo(() => {
    if (!set?.cards) return [];
    const q = query.trim().toLowerCase();
    let list = set.cards.slice();

    if (q) {
      list = list.filter((c) => {
        const name = (c.name || "").toLowerCase();
        const num = String(c.number || "").toLowerCase();
        const rarity = (c.rarity || "").toLowerCase();
        return name.includes(q) || num.includes(q) || rarity.includes(q);
      });
    }
    if (selectedRarities.size > 0) {
      list = list.filter((c) => selectedRarities.has(c.rarity || ""));
    }

    list.sort((a, b) => {
      const aOwned = ownedSet.has(a.id.toLowerCase());
      const bOwned = ownedSet.has(b.id.toLowerCase());
      switch (sort) {
        case "owned-first":
          if (aOwned !== bOwned) return aOwned ? -1 : 1;
          return naturalCompare(a.number, b.number);
        case "number-asc":
          return naturalCompare(a.number, b.number);
        case "number-desc":
          return naturalCompare(b.number, a.number);
        case "name-asc":
          return (a.name || "").localeCompare(b.name || "");
        case "name-desc":
          return (b.name || "").localeCompare(a.name || "");
        case "rarity-asc":
          return (a.rarity || "").localeCompare(b.rarity || "");
        case "rarity-desc":
          return (b.rarity || "").localeCompare(a.rarity || "");
        default:
          return 0;
      }
    });

    return list;
  }, [set?.cards, query, selectedRarities, sort, ownedSet]);

  /* ---------- Loading / Error ---------- */
  if (load.loading) {
    return (
      <View style={[styles.screen, { alignItems: "center", justifyContent: "center" }]}>
        <ActivityIndicator />
        <Text style={{ color: COLORS.textMuted, marginTop: 8 }}>Loading set…</Text>
      </View>
    );
  }
  if (load.error) {
    return (
      <View style={[styles.screen, { padding: 12 }]}>
        <View style={[styles.card, { borderColor: "#b24848", backgroundColor: "#2a1d1d" }]}>
          <Text style={[styles.h2, { color: "#ffb0b0" }]}>Unable to load set</Text>
          <Text style={{ color: COLORS.textMuted, marginTop: 6 }}>{String(load.error.message)}</Text>
          <Pressable onPress={() => setAttempt((n) => n + 1)} style={[styles.applyBtn, { marginTop: 10 }]}>
            <Text style={styles.applyText}>Try again</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  if (!set) {
    return (
      <View style={styles.screen}>
        <Text style={{ color: COLORS.text }}>Set not found.</Text>
      </View>
    );
  }

  const headerEl = (
    <SetPageHeader
      name={set.name}
      code={set.code}
      abbr={set.abbr}
      completed={completedCount}
      total={set.totalCards}
    />
  );

  /* ---------- UI ---------- */
  return (
    <View style={styles.screen}>
      {headerEl}

      {/* FILTERS (collapsible) */}
      {showFilters && (
        <View style={styles.card}>
          {/* Search input */}
          <View style={[styles.inputRow, { marginTop: 2 }]}>
            <Ionicons name="search" size={16} color={COLORS.textMuted} />
            <TextInput
              placeholder="Search cards by name, number, or rarity…"
              placeholderTextColor={COLORS.textMuted}
              value={query}
              onChangeText={setQuery}
              style={styles.input}
            />
            {!!query && (
              <Pressable onPress={() => setQuery("")} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={COLORS.textMuted} />
              </Pressable>
            )}
          </View>

          {/* Compact horizontal chip bar + 'More' modal trigger */}
          <View style={styles.compactBar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsBarContent}
            >
              <Chip
                label="All rarities"
                active={selectedRarities.size === 0}
                onPress={clearRarities}
                compact
              />
              {rarityOptions.map((r) => (
                <Chip
                  key={r}
                  label={r}
                  active={selectedRarities.has(r)}
                  onPress={() => toggleRarity(r)}
                  compact
                />
              ))}
            </ScrollView>

            <Pressable
              onPress={() => setPickerOpen(true)}
              style={({ pressed }) => [styles.moreBtn, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
              accessibilityLabel="More filters"
              hitSlop={6}
            >
              <Ionicons name="filter" size={14} color={COLORS.accent} />
              <Text style={styles.moreBtnText}>More</Text>
            </Pressable>
          </View>

          {/* Sort buttons */}
          <View style={[styles.sortRow, { marginTop: 6 }]}>
            <SortButton label="No." active={sort === "number-asc"} onPress={() => setSort("number-asc")} />
            <SortButton label="No.↓" active={sort === "number-desc"} onPress={() => setSort("number-desc")} />
            <SortButton label="Owned" active={sort === "owned-first"} onPress={() => setSort("owned-first")} />
          </View>

          <Text style={styles.count}>
            Showing <Text style={styles.countStrong}>{filtered.length}</Text> of{" "}
            <Text style={styles.countStrong}>{set.totalCards}</Text> cards
          </Text>
        </View>
      )}

      {/* Grid */}
      <FlatList
        data={filtered}
        keyExtractor={(c) => String(c.id).toLowerCase()}
        numColumns={2}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={{ gap: 10, paddingBottom: 28 }}
        renderItem={({ item }) => {
          const owned = ownedSet.has(String(item.id).toLowerCase());
          return <CardTile card={item} owned={owned} />;
        }}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={handleScroll}
      />

      {/* Filters modal (multi-select rarities + sort) */}
      <Modal
        animationType="fade"
        transparent
        visible={pickerOpen}
        onRequestClose={() => setPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Filters</Text>
              <Pressable onPress={() => setPickerOpen(false)} hitSlop={8}>
                <Ionicons name="close" size={18} color={COLORS.textMuted} />
              </Pressable>
            </View>

            {/* Rarity multi-select */}
            <Text style={[styles.modalSub, { marginBottom: 6 }]}>Rarities</Text>
            <Pressable style={styles.checkRow} onPress={clearRarities}>
              <Checkbox checked={selectedRarities.size === 0} />
              <Text style={styles.radioLabel}>All rarities</Text>
            </Pressable>
            {rarityOptions.map((r) => {
              const checked = selectedRarities.has(r);
              return (
                <Pressable key={r} style={styles.checkRow} onPress={() => toggleRarity(r)}>
                  <Checkbox checked={checked} />
                  <Text style={styles.radioLabel}>{r}</Text>
                </Pressable>
              );
            })}

            {/* Sort selection */}
            <Text style={[styles.modalSub, { marginTop: 10 }]}>Sort</Text>
            {[
              ["number-asc", "Card number (asc)"],
              ["number-desc", "Card number (desc)"],
              ["name-asc", "Name (A→Z)"],
              ["name-desc", "Name (Z→A)"],
              ["rarity-asc", "Rarity (A→Z)"],
              ["rarity-desc", "Rarity (Z→A)"],
              ["owned-first", "Owned first"],
            ].map(([key, label]) => (
              <Pressable key={key} style={styles.radioRow} onPress={() => setSort(key)}>
                <Radio checked={sort === key} />
                <Text style={styles.radioLabel}>{label}</Text>
              </Pressable>
            ))}

            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
              <Pressable
                onPress={() => {
                  clearRarities();
                  setSort("number-asc");
                }}
                style={({ pressed }) => [styles.resetBtn, pressed && { opacity: 0.92 }]}
              >
                <Text style={styles.resetText}>Reset</Text>
              </Pressable>
              <Pressable
                onPress={() => setPickerOpen(false)}
                style={({ pressed }) => [styles.applyBtn, pressed && { opacity: 0.92 }]}
              >
                <Text style={styles.applyText}>Apply</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

/* ---------------- UI bits ---------------- */

function Chip({ label, active, onPress, compact = false }) {
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        compact && styles.chipCompact,
        active ? styles.chipActive : styles.chipInactive,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
    >
      <Text
        style={[
          styles.chipText,
          compact && styles.chipTextCompact,
          active && styles.chipTextActive,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Radio({ checked }) {
  return (
    <View style={[styles.radioOuter, checked && styles.radioOuterChecked]}>
      {checked ? <View style={styles.radioInner} /> : null}
    </View>
  );
}

function Checkbox({ checked }) {
  return (
    <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
      {checked ? <Ionicons name="checkmark" size={12} color="#fff" /> : null}
    </View>
  );
}

function SortButton({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={[styles.sortBtn, active && styles.sortBtnActive]}>
      <Text style={[styles.sortBtnText, active && styles.sortBtnTextActive]}>{label}</Text>
    </Pressable>
  );
}

/* ---------------- Styles ---------------- */

const TILE_BG = "#1c1d24";

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingHorizontal: 12,
    paddingTop: 0, // header has its own padding
  },

  // Card (filters container)
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 12,
  },

  // Typography
  h2: { color: COLORS.text, fontWeight: "900", fontSize: 16 },

  // Search input row
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: TILE_BG,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  input: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 0 },

  // Compact chip bar
  compactBar: { marginTop: 8, flexDirection: "row", alignItems: "center", gap: 8 },
  chipsBarContent: { paddingRight: 6, gap: 6 },

  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  chipCompact: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9 },
  chipInactive: { backgroundColor: TILE_BG, borderColor: COLORS.border },
  chipActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  chipText: { color: COLORS.textMuted, fontSize: 12, fontWeight: "800" },
  chipTextCompact: { fontSize: 11.5 },
  chipTextActive: { color: "#fff" },

  // Sort buttons
  sortRow: { flexDirection: "row", gap: 8 },
  sortBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: TILE_BG,
  },
  sortBtnActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  sortBtnText: { color: COLORS.textMuted, fontWeight: "800", fontSize: 12 },
  sortBtnTextActive: { color: "#fff" },

  // Count
  count: { color: COLORS.textMuted, fontSize: 12, marginTop: 8 },
  countStrong: { color: COLORS.text, fontWeight: "900" },

  // Card tile
  cardTile: {
    flex: 1,
    backgroundColor: TILE_BG,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    marginHorizontal: 12,
  },
  imageWrap: {
    width: "100%",
    aspectRatio: 245 / 337,
    backgroundColor: COLORS.alt,
    borderRadius: 10,
    overflow: "hidden",
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  cardImage: { width: "100%", height: "100%" },
  noImg: { alignItems: "center", justifyContent: "center", width: "100%", height: "100%" },
  noImgText: { color: COLORS.textMuted, fontSize: 12 },

  ownedPill: {
    position: "absolute",
    top: 6,
    right: 6,
    backgroundColor: "#059669",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  ownedPillText: { color: "#fff", fontWeight: "800", fontSize: 10 },

  cardName: { color: COLORS.text, fontWeight: "900", flexShrink: 1, marginRight: 8 },
  cardNum: { color: COLORS.textMuted, fontSize: 12 },
  cardRarity: { color: COLORS.textMuted, fontSize: 12, marginTop: 2 },
  cardPrice: { color: COLORS.text, fontSize: 11.5, marginTop: 4 },

  // More button
  moreBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.accent,
    backgroundColor: COLORS.alt,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
  },
  moreBtnText: { color: COLORS.accent, fontWeight: "800", fontSize: 12 },

  /* Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  modalTitle: { color: COLORS.text, fontWeight: "900", fontSize: 16 },
  modalSub: { color: COLORS.textMuted, fontWeight: "900", fontSize: 12, textTransform: "uppercase" },

  radioRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  radioLabel: { color: COLORS.text, fontWeight: "800" },
  radioOuter: {
    width: 16,
    height: 16,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioOuterChecked: { borderColor: COLORS.accent },
  radioInner: { width: 8, height: 8, borderRadius: 999, backgroundColor: COLORS.accent },

  checkRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6 },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  checkboxChecked: { borderColor: COLORS.accent, backgroundColor: COLORS.accent },

  applyBtn: { backgroundColor: COLORS.accent, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  applyText: { color: "#fff", fontWeight: "900" },

  resetBtn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.alt,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  resetText: { color: COLORS.text, fontWeight: "900" },
});
