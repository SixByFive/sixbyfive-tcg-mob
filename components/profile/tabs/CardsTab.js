// components/profile/CardsTab.js
// The compact "Cards" grid on a profile. Entries are listed, so a card owned as two variants shows twice, each with that
// variant's picture and name. Default order: newest set, card number, then finish.

import { gql, useQuery } from "@apollo/client";
import React, { useCallback, useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import useMissingCards from "../../../hooks/useMissingCards";
import { COLORS } from "../../../theme/colors";
import { finishBucket } from "../../../utils/cardVariations";
import { bySetNumberFinish } from "../../../utils/collectionOrder";
import { ENTRY_CARD_FIELDS, entryItem } from "../../../utils/entryItem";
import CompactSearchFiltersBar from "../../collection/CompactSearchFiltersBar";
import CardImage from "../../common/CardImage";

const USER_COLLECTION_MIN = gql`
  query UserCollectionMin($userId: ID!) {
    collection(userId: $userId) {
      id
      cardId
      quantity
      variation
      card {
        ${ENTRY_CARD_FIELDS}
      }
    }
  }
`;

const MY_COLLECTION_MIN = gql`
  query MyProfileCollection {
    myCollection {
      id
      cardId
      quantity
      variation
      card {
        ${ENTRY_CARD_FIELDS}
      }
    }
  }
`;

// ALWAYS 2 COLUMNS
const GRID = 2;
const GAP = 10;

const text = (value) => String(value ?? "").toLowerCase();

function matches(item, query) {
  const wanted = text(query).trim();
  if (!wanted) return true;
  return [item.name, item.setName, item.number, item.id, item.variantLabel].some((v) => text(v).includes(wanted));
}

const COMPARE = {
  name: (a, b) => String(a.name).localeCompare(String(b.name)),
  set: (a, b) => String(a.setName).localeCompare(String(b.setName)),
  qty: (a, b) => b.quantity - a.quantity,
  price: (a, b) => (b.price ?? 0) - (a.price ?? 0),
};

// Entries a sort cannot tell apart keep the default order among themselves
function sortItems(items, key) {
  const compare = COMPARE[key];
  return [...items].sort(compare ? (a, b) => compare(a, b) || bySetNumberFinish(a, b) : bySetNumberFinish);
}

export default function CardsTab({
  title = "Cards",
  cards = [],
  userId,
  onOpenCard,
  onViewAll,
  pageSize = 24,
  loading = false,
  defaultSort = "newest",
}) {
  const [query, setQuery] = useState("");
  const [variationFilters, setVariationFilters] = useState([]);
  const [sortKey, setSortKey] = useState(defaultSort);

  const given = Array.isArray(cards) && cards.length ? cards : null;
  const userCollection = useQuery(USER_COLLECTION_MIN, {
    variables: { userId },
    skip: !!given || !userId,
    fetchPolicy: "cache-and-network",
  });
  const myCollection = useQuery(MY_COLLECTION_MIN, {
    skip: !!given || !!userId,
    fetchPolicy: "cache-and-network",
  });
  const fetched = userCollection.data?.collection ?? myCollection.data?.myCollection;
  const entries = useMemo(() => given ?? fetched ?? [], [given, fetched]);

  const missing = useMissingCards(entries);
  const items = useMemo(
    () =>
      entries
        .map((entry) => {
          const item = entryItem(entry, entry?.card ?? missing.get(String(entry?.cardId)) ?? null);
          return item && { ...item, quantity: Math.max(1, Number(entry.quantity) || 1) };
        })
        .filter(Boolean),
    [entries, missing],
  );

  const shown = useMemo(() => {
    const filtered = items.filter(
      (item) =>
        matches(item, query) && (!variationFilters.length || variationFilters.includes(finishBucket(item.variantKey))),
    );
    return sortItems(filtered, sortKey).slice(0, pageSize);
  }, [items, query, variationFilters, sortKey, pageSize]);

  const clearAll = useCallback(() => {
    setQuery("");
    setVariationFilters([]);
    setSortKey(defaultSort);
  }, [defaultSort]);

  const error = userCollection.error || myCollection.error;
  const showSkeleton = (loading || userCollection.loading || myCollection.loading) && !items.length;

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.cardTitle}>{title}</Text>
        {typeof onViewAll === "function" && (
          <Pressable onPress={onViewAll} hitSlop={6}>
            <Text style={styles.viewAll}>View all →</Text>
          </Pressable>
        )}
      </View>

      <CompactSearchFiltersBar
        query={query}
        onChangeQuery={setQuery}
        activeFilterCount={variationFilters.length}
        sortKey={sortKey}
        sortOptions={[
          { key: "newest", label: "Newest set" },
          { key: "name", label: "Name" },
          { key: "set", label: "Set" },
          { key: "qty", label: "Qty" },
          { key: "price", label: "Price" },
        ]}
        onChangeSort={setSortKey}
        filterGroups={[
          {
            key: "variation",
            title: "Variation",
            options: [
              { key: "normal", label: "Normal" },
              { key: "holo", label: "Holo" },
              { key: "reverse", label: "Reverse" },
            ],
            value: variationFilters,
            onChange: (next) => setVariationFilters(Array.isArray(next) ? next : []),
          },
        ]}
        onClearAll={clearAll}
      />

      {error && !items.length ? (
        <Text style={[styles.bodyText, { marginTop: 10 }]}>Failed to load cards.</Text>
      ) : showSkeleton ? (
        <View style={[styles.gridList, { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" }]}>
          {Array.from({ length: GRID * 2 }, (_, i) => (
            <View key={i} style={[styles.gridItem, { marginTop: GAP }]}>
              <View style={[styles.gridThumb, { opacity: 0.5 }]} />
            </View>
          ))}
        </View>
      ) : shown.length ? (
        <FlatList
          data={shown}
          keyExtractor={(item) => item.key}
          numColumns={GRID}
          contentContainerStyle={styles.gridList}
          columnWrapperStyle={styles.gridRow}
          renderItem={({ item }) => (
            <Pressable onPress={() => onOpenCard?.(item)} style={styles.gridItem} android_ripple={{ color: "#00000022" }}>
              <CardImage
                uri={item.image}
                fallbackUri={item.fallbackImage}
                name={item.name}
                cardId={item.id}
                style={styles.gridThumb}
                resizeMode="cover"
              />
              <Text style={styles.gridCaption} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.gridSubCaption} numberOfLines={1}>
                {[item.variantLabel, item.setName].filter(Boolean).join(" · ")}
              </Text>
            </Pressable>
          )}
          ListFooterComponent={<View style={{ height: 8 }} />}
          scrollEnabled={false}
          initialNumToRender={8}
        />
      ) : (
        <Text style={[styles.bodyText, { marginTop: 10 }]}>
          {query || variationFilters.length ? "No matches for your filters." : "No cards to show."}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: COLORS.surface,
    borderColor: COLORS.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 0,
    marginTop: 12,
  },
  headerRow: {
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  cardTitle: { color: COLORS.text, fontWeight: "900" },
  viewAll: { color: COLORS.accent, fontWeight: "800" },
  bodyText: {
    color: COLORS.text,
    paddingHorizontal: 12,
  },

  gridList: { paddingBottom: 8, paddingHorizontal: 12 },
  gridRow: { justifyContent: "space-between", marginBottom: GAP },
  gridItem: { width: "48%" },
  gridThumb: {
    width: "100%",
    aspectRatio: 63 / 88,
    backgroundColor: COLORS.alt,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  gridCaption: {
    color: COLORS.text,
    fontSize: 12,
    marginTop: 6,
    fontWeight: "800",
  },
  gridSubCaption: { color: COLORS.textMuted, fontSize: 11, marginTop: 2 },
});
