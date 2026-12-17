// components/profile/tabs/WishlistTab.js
// The wishlist grid on a profile. Entries are listed, so a card wanted as two variants shows twice, each with that
// variant's picture and name, and its status.

import { gql, useQuery } from "@apollo/client";
import { Ionicons } from "@expo/vector-icons";
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import useMissingCards from "../../../hooks/useMissingCards";
import { COLORS } from "../../../theme/colors";
import { finishBucket } from "../../../utils/cardVariations";
import { bySetNumberFinish } from "../../../utils/collectionOrder";
import { ENTRY_CARD_FIELDS, entryItem } from "../../../utils/entryItem";
import { wishlistPageUrl, wishlistShareImageUrl } from "../../../utils/shareImages";
import CompactSearchFiltersBar from "../../collection/CompactSearchFiltersBar";
import CardImage from "../../common/CardImage";
import ShareImageButton from "../../common/ShareImageButton";

const ENTRY_FIELDS = `
  id
  cardId
  variation
  status
  quantity
  updatedAt
  card {
    ${ENTRY_CARD_FIELDS}
  }
`;

const MY_WISHLIST_MIN = gql`
  query MyWishlist_Min($page: Int, $pageSize: Int) {
    myWishlist(page: $page, pageSize: $pageSize) {
      total
      entries {
        ${ENTRY_FIELDS}
      }
    }
  }
`;

const WISHLIST_MIN = gql`
  query Wishlist_Min($userId: ID!, $page: Int, $pageSize: Int) {
    wishlist(userId: $userId, page: $page, pageSize: $pageSize) {
      total
      entries {
        ${ENTRY_FIELDS}
      }
    }
  }
`;

const GRID = 2;
const GAP = 10;

const STATUS_LABELS = { ACTIVE: "Hunting", GRAIL: "Dream", EVENTUAL: "Someday", UPGRADE: "Upgrade" };

// The same tones as the collection tab's wishlist tiles
function statusTone(status) {
  if (status === "GRAIL") return { bg: COLORS.alt, border: COLORS.accent, text: COLORS.text };
  if (status === "EVENTUAL") return { bg: COLORS.background, border: COLORS.border, text: COLORS.textMuted };
  return { bg: COLORS.background, border: COLORS.border, text: COLORS.text };
}

const text = (value) => String(value ?? "").toLowerCase();

function matches(item, query) {
  const wanted = text(query).trim();
  if (!wanted) return true;
  return [item.name, item.setName, item.number, item.id, item.variantLabel, STATUS_LABELS[item.status]].some((v) =>
    text(v).includes(wanted),
  );
}

const COMPARE = {
  recent: (a, b) => (Date.parse(b.updatedAt || "") || 0) - (Date.parse(a.updatedAt || "") || 0),
  name: (a, b) => String(a.name).localeCompare(String(b.name)),
  set: (a, b) => String(a.setName).localeCompare(String(b.setName)),
  price: (a, b) => (b.price ?? 0) - (a.price ?? 0),
};

export default function WishlistTab({
  title = "Wishlist",
  items = [],
  userId,
  username,
  onOpenCard,
  onViewAll,
  pageSize = 24,
  loading = false,
  defaultSort = "recent",
}) {
  const [query, setQuery] = useState("");
  const [variationArr, setVariationArr] = useState([]); // empty => All
  const [sortKey, setSortKey] = useState(defaultSort);

  const given = Array.isArray(items) && items.length ? items : null;
  const userWishlist = useQuery(WISHLIST_MIN, {
    variables: { userId, page: 1, pageSize },
    skip: !!given || !userId,
    fetchPolicy: "cache-and-network",
  });
  const myWishlist = useQuery(MY_WISHLIST_MIN, {
    variables: { page: 1, pageSize },
    skip: !!given || !!userId,
    fetchPolicy: "cache-and-network",
  });
  const fetched = userWishlist.data?.wishlist?.entries ?? myWishlist.data?.myWishlist?.entries;
  const entries = useMemo(() => given ?? fetched ?? [], [given, fetched]);

  const missing = useMissingCards(entries);
  const all = useMemo(
    () =>
      entries
        .map((entry) => {
          const item = entryItem(entry, entry?.card ?? missing.get(String(entry?.cardId)) ?? null);
          return item && { ...item, status: String(entry.status ?? "").toUpperCase(), updatedAt: entry.updatedAt };
        })
        .filter(Boolean),
    [entries, missing],
  );

  const shown = useMemo(() => {
    const compare = COMPARE[sortKey] ?? COMPARE.recent;
    return all
      .filter((item) => matches(item, query) && (!variationArr.length || variationArr.includes(finishBucket(item.variantKey))))
      .sort((a, b) => compare(a, b) || bySetNumberFinish(a, b))
      .slice(0, pageSize);
  }, [all, query, variationArr, sortKey, pageSize]);

  const error = userWishlist.error || myWishlist.error;
  const showSkeleton = (loading || userWishlist.loading || myWishlist.loading) && !all.length;

  if (showSkeleton) {
    return (
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.cardTitle}>{title}</Text>
        </View>
        <View style={{ height: 120, borderRadius: 10, backgroundColor: COLORS.alt, opacity: 0.5 }} />
      </View>
    );
  }

  if (error && !all.length) {
    return (
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.cardTitle}>{title}</Text>
        </View>
        <Text style={styles.bodyText}>Failed to load wishlist.</Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.cardTitle}>{title}</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          {username ? (
            <ShareImageButton
              url={wishlistShareImageUrl(username)}
              fileName={`${username}-wishlist.png`}
              title={`${username}'s wishlist · SixByFive TCG`}
              message={`Check out what ${username} is hunting for!`}
              link={wishlistPageUrl(username)}
              label="Share ↗"
              style={{ minWidth: 0 }}
            />
          ) : null}
          {typeof onViewAll === "function" ? (
            <Pressable onPress={onViewAll} hitSlop={8}>
              <Text style={styles.viewAll}>View all →</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={{ marginHorizontal: -12, marginTop: 6 }}>
        <CompactSearchFiltersBar
          query={query}
          onChangeQuery={setQuery}
          activeFilterCount={variationArr.length}
          sortKey={sortKey}
          sortOptions={[
            { key: "recent", label: "Recent" },
            { key: "name", label: "Name" },
            { key: "set", label: "Set" },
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
              value: variationArr,
              onChange: setVariationArr,
            },
          ]}
          onClearAll={() => {
            setQuery("");
            setVariationArr([]);
            setSortKey(defaultSort);
          }}
        />
      </View>

      {shown.length ? (
        <FlatList
          data={shown}
          keyExtractor={(item) => item.key}
          numColumns={GRID}
          contentContainerStyle={styles.gridList}
          columnWrapperStyle={styles.gridRow}
          renderItem={({ item }) => {
            const label = STATUS_LABELS[item.status];
            const tone = statusTone(item.status);
            return (
              <Pressable onPress={() => onOpenCard?.(item)} style={styles.gridItem} android_ripple={{ color: "#00000022" }}>
                <View style={styles.thumbWrap}>
                  <CardImage
                    uri={item.image}
                    fallbackUri={item.fallbackImage}
                    name={item.name}
                    cardId={item.id}
                    style={styles.gridThumb}
                    resizeMode="cover"
                  />
                  {label ? (
                    <View pointerEvents="none" style={[styles.statusPill, { backgroundColor: tone.bg, borderColor: tone.border }]}>
                      <Ionicons name="bookmark" size={12} color={tone.text} style={{ marginRight: 4 }} />
                      <Text style={[styles.statusText, { color: tone.text }]}>{label}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={styles.gridCaption} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.gridSubCaption} numberOfLines={1}>
                  {[item.variantLabel, item.setName].filter(Boolean).join(" · ")}
                </Text>
              </Pressable>
            );
          }}
          ListFooterComponent={<View style={{ height: 8 }} />}
          scrollEnabled={false}
          initialNumToRender={8}
        />
      ) : (
        <Text style={[styles.bodyText, { marginTop: 10 }]}>
          {query || variationArr.length ? "No matches for your filters." : "No wishlist items yet."}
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
    padding: 12,
    marginTop: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardTitle: { color: COLORS.text, fontWeight: "900" },
  viewAll: { color: COLORS.accent, fontWeight: "800" },
  shareBtn: { color: COLORS.textMuted, fontWeight: "700", fontSize: 13 },
  bodyText: { color: COLORS.text },

  // 2-column grid (matches CardsTab proportions)
  gridList: {
    paddingTop: 10,
    paddingBottom: 8,
  },
  gridRow: {
    justifyContent: "space-between",
    marginBottom: GAP,
  },
  gridItem: {
    width: "48%",
  },

  // wrapper for overlay positioning
  thumbWrap: {
    position: "relative",
  },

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

  // ADDED: Status pill styles copied from WishlistCardTile.js
  statusPill: {
    position: "absolute",
    left: 8,
    top: 8,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 2,
  },
  statusText: { fontWeight: "900", fontSize: 11 },
});
