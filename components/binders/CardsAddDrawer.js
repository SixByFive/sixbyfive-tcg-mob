// components/binders/CardsAddDrawer.js

import { gql, useQuery } from "@apollo/client";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COLORS } from "../../theme/colors";
import { searchCards } from "../../utils/catalogApi";

import CardSelectableTile from "../card/CardSelectableTile";
import SelectBar from "../common/SelectBar";

const SEARCH_MIN_CHARS = 2;
const SEARCH_DEBOUNCE_MS = 250;
const SEARCH_LIMIT = 50;

// Adaptive sizing
const SHEET_MAX_HEIGHT_RATIO = 0.78; // was fixed 78%, now max 78%
const SHEET_MIN_HEIGHT = 320; // keeps it usable even when tiny content
const GRABBER_AREA_ESTIMATE = 24; // fallback if not measured precisely

/* ----------------------- helpers ----------------------- */

/** A catalog card (or a collection entry's) as the picker shows it. Null when there is no id. */
function tileOf(card, cardId) {
  const id = String(card?.id ?? cardId ?? "").trim();
  if (!id) return null;
  return { id, name: card?.name ?? "", image: card?.images?.small ?? card?.images?.large ?? "" };
}

/* ----------------------- GraphQL: COLLECTION ----------------------- */

const MY_COLLECTION_APP = gql`
  query MyCollectionApp {
    myCollection {
      id
      cardId
      quantity
      variation
      condition
      wishlist
      card {
        id
        name
        number
        setCode
        rarity
        images { small large }
        set { code name }
        __typename
      }
    }
  }
`;

/* ------------------------------ component ------------------------------ */

export default function AddCardsDrawer({
  visible,
  onClose,
  destination,
  onChangeDestination,
  onConfirmAdd,

  collection = undefined,
  search = undefined,
  ownedSet = undefined,
}) {
  const [tab, setTab] = useState("collection");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(new Set());

  const insets = useSafeAreaInsets();

  // ---- Adaptive sizing measurements ----
  const [headerH, setHeaderH] = useState(0);
  const [bodyH, setBodyH] = useState(0);
  const screenH = Dimensions.get("window").height;
  const maxSheetH = Math.floor(screenH * SHEET_MAX_HEIGHT_RATIO);

  // ---- Anim + Gesture ----
  const translateY = useRef(new Animated.Value(0)).current;
  const THRESHOLD = 120;
  const SHEET_CLOSE_OFFSET = 800;
  const SELECTION_BAR_HEIGHT = 64;

  useEffect(() => {
    if (visible) {
      translateY.setValue(40);
      Animated.spring(translateY, {
        toValue: 0,
        useNativeDriver: false,
        bounciness: 6,
      }).start();
    } else {
      translateY.setValue(0);
    }
  }, [visible, translateY]);

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => g.dy > 5 && Math.abs(g.dx) < 20,
      onPanResponderMove: (_e, g) => translateY.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_e, g) => {
        const dy = Math.max(0, g.dy);
        if (dy > THRESHOLD) {
          Animated.timing(translateY, {
            toValue: SHEET_CLOSE_OFFSET,
            duration: 180,
            useNativeDriver: false,
          }).start(() => {
            translateY.setValue(0);
            handleCancel();
          });
        } else {
          Animated.spring(translateY, {
            toValue: 0,
            useNativeDriver: false,
            bounciness: 6,
          }).start();
        }
      },
      onPanResponderTerminate: () =>
        Animated.spring(translateY, {
          toValue: 0,
          useNativeDriver: false,
          bounciness: 6,
        }).start(),
    }),
  ).current;

  /* ------------------------------ data: collection ------------------------------ */

  const shouldFetchCollection = typeof collection === "undefined";
  const {
    data: collData,
    loading: collLoading,
    error: collError,
  } = useQuery(MY_COLLECTION_APP, {
    skip: !visible || !shouldFetchCollection,
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
  });

  const myCollection = useMemo(() => {
    if (!shouldFetchCollection)
      return Array.isArray(collection) ? collection : [];
    // one tile a card, however many variants of it are owned
    const tiles = new Map();
    for (const entry of collData?.myCollection ?? []) {
      const tile = tileOf(entry?.card, entry?.cardId);
      if (tile && !tiles.has(tile.id)) tiles.set(tile.id, { ...tile, _collection: entry });
    }
    return Array.from(tiles.values());
  }, [shouldFetchCollection, collection, collData]);

  const derivedOwnedSet = useMemo(() => {
    if (ownedSet instanceof Set) return ownedSet;
    return new Set(myCollection.map((c) => String(c.id)));
  }, [ownedSet, myCollection]);

  /* ------------------------------ data: search ------------------------------ */

  const [found, setFound] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  useEffect(() => {
    const q = query.trim();
    if (!visible || tab !== "search" || typeof search !== "undefined" || q.length < SEARCH_MIN_CHARS) {
      setFound([]);
      setSearching(false);
      setSearchError("");
      return undefined;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const page = await searchCards({ name: q, limit: SEARCH_LIMIT, signal: controller.signal });
        setFound(page.items.map((card) => tileOf(card)).filter(Boolean));
        setSearchError("");
      } catch (e) {
        if (controller.signal.aborted) return;
        setFound([]);
        setSearchError(e?.message || "Unknown error");
      }
      setSearching(false);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, tab, query, search]);

  /* ------------------------------ selection & list ------------------------------ */

  const searchResults = typeof search === "undefined" ? found : Array.isArray(search) ? search : [];
  const list = tab === "collection" ? myCollection : searchResults;

  const toggle = (id) => {
    const key = String(id);
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelected(next);
  };

  const clear = () => setSelected(new Set());
  const handleCancel = () => {
    clear();
    if (onClose) onClose();
  };

  const confirm = () => {
    if (selected.size && onConfirmAdd) {
      onConfirmAdd(Array.from(selected), { source: tab });
    }
    clear();
    if (onClose) onClose();
  };

  const isLoading = tab === "collection" ? collLoading : searching;
  const showEmpty = !isLoading && list.length === 0;

  // ---------------- Adaptive height calculation ----------------
  // When we have a list (results), keep it tall (maxSheetH) so scrolling feels good.
  // When empty/loading/min-chars, shrink to fit header + body + select bar.
  const wantsCompactHeight = useMemo(() => {
    // Compact when:
    // - loading (spinner) OR
    // - empty state (min chars / no results / error / etc)
    // Only expand when we actually have items to show.
    return isLoading || showEmpty;
  }, [isLoading, showEmpty]);

  const computedCompactHeight = useMemo(() => {
    // Header is measured; body is measured (empty/loading view); select bar + bottom inset included.
    const base =
      GRABBER_AREA_ESTIMATE +
      headerH +
      bodyH +
      SELECTION_BAR_HEIGHT +
      Math.max(insets.bottom, 0) +
      12;

    // Clamp so it never becomes microscopic or exceed max.
    const clamped = Math.max(
      SHEET_MIN_HEIGHT,
      Math.min(maxSheetH, Math.ceil(base)),
    );
    return clamped;
  }, [headerH, bodyH, SELECTION_BAR_HEIGHT, insets.bottom, maxSheetH]);

  const sheetHeight = wantsCompactHeight ? computedCompactHeight : maxSheetH;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={handleCancel} />

        <Animated.View
          style={[
            styles.sheet,
            {
              // NEW: adaptive height
              height: sheetHeight,
              maxHeight: maxSheetH,
              paddingBottom: Math.max(insets.bottom, 0),
              transform: [{ translateY }],
            },
          ]}
        >
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            {/* Grabber with gesture only here (avoids FlatList conflicts) */}
            <View style={styles.grabberHit} {...panResponder.panHandlers}>
              <View style={styles.grabber} />
            </View>

            {/* Header (measured for adaptive height) */}
            <View
              style={styles.header}
              onLayout={(e) => {
                const h = e?.nativeEvent?.layout?.height ?? 0;
                if (h && h !== headerH) setHeaderH(h);
              }}
            >
              <Pressable
                onPress={onChangeDestination}
                hitSlop={8}
                style={styles.destBtn}
              >
                <Text style={styles.destText} numberOfLines={1}>
                  Add to{" "}
                  {destination && destination.pageLabel
                    ? destination.pageLabel
                    : "Page " +
                      (((destination && destination.pageIndex) || 0) + 1)}
                  {typeof (destination && destination.slotsLeft) === "number"
                    ? " • " + destination.slotsLeft + " slots left"
                    : ""}
                </Text>
              </Pressable>

              <View style={styles.tabs}>
                <TabBtn
                  label="Collection"
                  active={tab === "collection"}
                  onPress={() => setTab("collection")}
                />
                <TabBtn
                  label="Search"
                  active={tab === "search"}
                  onPress={() => setTab("search")}
                />
              </View>

              {tab === "search" ? (
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={"Search cards… (min " + SEARCH_MIN_CHARS + ")"}
                  placeholderTextColor={COLORS.textMuted}
                  style={styles.searchInput}
                  autoCorrect={false}
                  autoCapitalize="none"
                />
              ) : null}
            </View>

            {/* Content */}
            {isLoading ? (
              <View
                style={styles.empty}
                onLayout={(e) => {
                  const h = e?.nativeEvent?.layout?.height ?? 0;
                  if (h && h !== bodyH) setBodyH(h);
                }}
              >
                <ActivityIndicator color={COLORS.accent} />
                <Text style={[styles.emptyText, { marginTop: 8 }]}>
                  Loading…
                </Text>
              </View>
            ) : showEmpty ? (
              <View
                style={styles.empty}
                onLayout={(e) => {
                  const h = e?.nativeEvent?.layout?.height ?? 0;
                  if (h && h !== bodyH) setBodyH(h);
                }}
              >
                {tab === "search" ? (
                  searchError ? (
                    <>
                      <Text style={styles.emptyText}>Search failed.</Text>
                      <Text style={[styles.emptyText, { marginTop: 6 }]}>{searchError}</Text>
                    </>
                  ) : query.trim().length < SEARCH_MIN_CHARS ? (
                    <Text style={styles.emptyText}>
                      {"Type at least " + SEARCH_MIN_CHARS + " characters to search."}
                    </Text>
                  ) : (
                    <Text style={styles.emptyText}>No results.</Text>
                  )
                ) : collError ? (
                  <Text style={styles.emptyText}>
                    Failed to load your collection.
                  </Text>
                ) : (
                  <Text style={styles.emptyText}>
                    No cards in your collection.
                  </Text>
                )}
              </View>
            ) : (
              <FlatList
                data={list}
                keyExtractor={(c) => String(c.id)}
                numColumns={2}
                contentContainerStyle={{
                  paddingHorizontal: 6,
                  paddingBottom: SELECTION_BAR_HEIGHT + insets.bottom + 12,
                }}
                columnWrapperStyle={styles.column}
                renderItem={({ item }) => {
                  const id = String(item.id);
                  const isSelected = selected.has(id);
                  const notOwned =
                    tab === "search" ? !derivedOwnedSet.has(id) : false;
                  return (
                    <CardSelectableTile
                      card={item}
                      selected={isSelected}
                      notOwned={notOwned}
                      onPress={() => toggle(id)}
                      onLongPress={() => toggle(id)}
                    />
                  );
                }}
                keyboardShouldPersistTaps="handled"
                ListFooterComponent={<View style={{ height: 8 }} />}
              />
            )}

            {/* Selection bar */}
            <SelectBar
              count={selected.size}
              onAdd={confirm}
              onClear={clear}
              onCancel={handleCancel}
              bottomInset={insets.bottom}
              styleOverride={styles.selectBarOverride}
              fullBleed
            />
          </KeyboardAvoidingView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function TabBtn({ label, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tab, active && styles.tabActive]}
    >
      <Text style={[styles.tabText, active && styles.tabTextActive]}>
        {label}
      </Text>
    </Pressable>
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
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
    borderColor: COLORS.border,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderBottomWidth: 0,
    overflow: "hidden",
  },

  grabberHit: { paddingTop: 8, paddingBottom: 8, alignItems: "center" },
  grabber: {
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: COLORS.border,
  },

  header: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 10 },
  destBtn: {
    backgroundColor: COLORS.alt,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  destText: { color: COLORS.text, fontWeight: "800" },

  tabs: {
    flexDirection: "row",
    backgroundColor: COLORS.background,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    overflow: "hidden",
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: COLORS.accent },
  tabText: { color: COLORS.text, fontWeight: "800" },
  tabTextActive: { color: "#fff" },

  searchInput: {
    marginTop: 8,
    backgroundColor: COLORS.alt,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: COLORS.text,
  },

  column: { gap: 4 },

  empty: { alignItems: "center", paddingVertical: 16, paddingHorizontal: 12 },
  emptyText: { color: COLORS.textMuted, textAlign: "center" },

  selectBarOverride: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.border,
  },
});
