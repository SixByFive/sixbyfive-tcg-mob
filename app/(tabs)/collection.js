// app/(tabs)/collection.js
//
// Binders, collection and wishlist. A card can be saved once per variant, so entries (not cards) are listed, each with
// that variant's own picture, name and price. Collection order by default: newest set, card number, then finish.

import { Ionicons } from "@expo/vector-icons";
import { gql, useApolloClient, useMutation, useQuery } from "@apollo/client";
import { useRouter } from "expo-router";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import BinderGrid from "../../components/collection/BinderGrid";
import CollectionCardTile from "../../components/collection/CollectionCardTile";
import EditCollectionModal from "../../components/collection/EditCollectionModal";
import RemoveQuantityModal from "../../components/collection/RemoveQuantityModal";
import TopControls from "../../components/collection/TopControls";
import WishlistCardTile from "../../components/collection/WishlistCardTile";
import ShareImageButton from "../../components/common/ShareImageButton";
import { wishlistShareImageUrl, wishlistPageUrl } from "../../utils/shareImages";
import WishlistPlaceholder from "../../components/collection/WishlistPlaceholder";
import PageHeader from "../../components/common/PageHeader";
import useToast from "../../hooks/useToast";
import { COLORS } from "../../theme/colors";
import { filterBinders } from "../../utils/collectionFilters";

// NEW: ultra-compact bar for search + filters
import CompactSearchFiltersBar from "../../components/collection/CompactSearchFiltersBar";

import { MyBindersDocument } from "../../graphql/documents";
import { useMeQuery } from "../../hooks/useMeQuery";

import { useCollectionWishlistActions } from "../../hooks/useCollectionWishlistActions";
import useMissingCards from "../../hooks/useMissingCards";
import { sameVariant } from "../../utils/cardVariations";
import { bySetNumberFinish } from "../../utils/collectionOrder";
import { ENTRY_CARD_FIELDS, entryItem } from "../../utils/entryItem";

let MY_BINDERS_QUERY = MyBindersDocument;
try {
  const maybeSafe = require("../../graphql/binders");
  if (maybeSafe?.MY_BINDERS_SAFE) MY_BINDERS_QUERY = maybeSafe.MY_BINDERS_SAFE;
} catch (err) {
  if (__DEV__)
    console.warn(
      "[CollectionTab] Safe myBinders query unavailable",
      err?.message ?? err,
    );
}

/* ---------------- GraphQL (schema-safe core) ---------------- */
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
        ${ENTRY_CARD_FIELDS}
        __typename
      }
      __typename
    }
  }
`;

const MY_WISHLIST = gql`
  query MyWishlist {
    myWishlist {
      total
      entries {
        id
        cardId
        variation
        quantity
        notes
        status
        updatedAt
        card {
          ${ENTRY_CARD_FIELDS}
          __typename
        }
        __typename
      }
    }
  }
`;

/* ------------------------------------------------------------------ */
/*  UPDATE_COLLECTION_ENTRY (inline — replaces stale tcg-binder version) */
/* ------------------------------------------------------------------ */
const UPDATE_COLLECTION_ENTRY = gql`
  mutation UpdateCollectionEntry($cardId: String!, $quantity: Int, $condition: String, $variation: String, $newVariation: String) {
    updateCollectionEntry(cardId: $cardId, quantity: $quantity, condition: $condition, variation: $variation, newVariation: $newVariation) {
      id
      cardId
      variation
      quantity
      condition
      wishlist
      createdAt
      updatedAt
      card { id name number setCode rarity images { small large } set { code name } __typename }
      __typename
    }
  }
`;

/* ------------------------------------------------------------------ */
/*  FIXED: UPDATE_WISHLIST_ENTRY                                       */
/* ------------------------------------------------------------------ */
const UPDATE_WISHLIST_ENTRY = gql`
  mutation UpdateWishlistEntry(
    $cardId: String!
    $variation: String
    $quantity: Int
    $notes: String
    $status: WishlistStatus
  ) {
    updateWishlistEntry(
      cardId: $cardId
      variation: $variation
      quantity: $quantity
      notes: $notes
      status: $status
    ) {
      id
      cardId
      variation
      quantity
      notes
      status
      updatedAt
    }
  }
`;

/* ---------------- utils ---------------- */
const debugLog = (...args) => {
  if (__DEV__) console.log("[CollectionTab]", ...args);
};

function extractGraphQLError(err) {
  const net = err?.networkError;
  const gerrs = err?.graphQLErrors?.length
    ? err.graphQLErrors
    : net?.result?.errors?.length
      ? net.result.errors
      : [];
  const msg = [err?.message, ...gerrs.map((e) => e?.message).filter(Boolean)]
    .filter(Boolean)
    .join(" | ");
  return msg || err?.toString?.() || "Unknown GraphQL error";
}

function toArray(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input;
  if (Array.isArray(input.edges))
    return input.edges.map((e) => e?.node ?? e).filter(Boolean);
  if (Array.isArray(input.nodes)) return input.nodes.filter(Boolean);
  if (Array.isArray(input.items)) return input.items.filter(Boolean);
  if (Array.isArray(input.results)) return input.results.filter(Boolean);
  if (Array.isArray(input.entries)) return input.entries.filter(Boolean);
  for (const k of Object.keys(input || {})) {
    const v = input[k];
    if (Array.isArray(v)) return v;
    if (v && typeof v === "object") {
      if (Array.isArray(v.edges))
        return v.edges.map((e) => e?.node ?? e).filter(Boolean);
      if (Array.isArray(v.nodes)) return v.nodes.filter(Boolean);
    }
  }
  return [];
}

/* ---------------- wishlist helpers ---------------- */
function readWishlistRoot(data) {
  return data?.myWishlist ?? data?.wishlist ?? {};
}
function readWishlistList(root) {
  return Array.isArray(root?.entries) ? root.entries : [];
}
function readWishlistServerTotal(root) {
  const n = root.total ?? root.totalCount ?? root.count ?? 0;
  return Number(n) || 0;
}

/* ---------------- NEW: filtering helpers (collection + wishlist) ---------------- */

// CHANGED/NEW: normalize a variation into one of: "normal" | "holo" | "reverse"
function bucketVariation(v) {
  const s = String(v || "").toLowerCase();
  if (!s) return "normal";
  if (s.includes("reverse")) return "reverse";
  if (s.includes("holo") || s.includes("foil")) return "holo";
  return "normal";
}

function safeLower(s) {
  return String(s || "").toLowerCase();
}

/* ---------------- UI ---------------- */
function CreateBinderBanner({ onPress }) {
  return (
    <Pressable
      onPress={onPress}
      android_ripple={{ color: "#00000018" }}
      style={({ pressed }) => [
        styles.createBanner,
        pressed && { transform: [{ scale: 0.99 }], opacity: 0.96 },
      ]}
      accessibilityRole="button"
    >
      <View style={styles.createBannerIcon}>
        <Text style={{ color: COLORS.text, fontWeight: "900" }}>＋</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.createBannerTitle}>Create a new binder</Text>
        <Text style={styles.createBannerSub}>Start organising your cards</Text>
      </View>
      <Text style={styles.createBannerChev}>{">"}</Text>
    </Pressable>
  );
}

export default function CollectionTab() {
  const router = useRouter();
  const toast = useToast();
  const apollo = useApolloClient();

  // CHANGED: default tab is now "all"
  const [segment, setSegment] = useState("all");

  // CHANGED: binder query is now isolated (TopControls should primarily affect binders)
  const [binderQuery, setBinderQuery] = useState("");

  // NEW: collection search/filters (compact bar)
  const [collectionQuery, setCollectionQuery] = useState("");
  const [collectionSort, setCollectionSort] = useState("newest"); // newest|recent|name|set
  const [collectionVariations, setCollectionVariations] = useState([]); // ["normal","holo","reverse"]
  const [collectionRarities, setCollectionRarities] = useState([]); // dynamic rarities

  // NEW: wishlist search/filters (compact bar)
  const [wishlistQuery, setWishlistQuery] = useState("");
  const [wishlistSort, setWishlistSort] = useState("recent"); // recent|name|set|price
  const [wishlistStatuses, setWishlistStatuses] = useState([]); // ["ACTIVE","GRAIL","EVENTUAL","UPGRADE"]
  const [wishlistVariations, setWishlistVariations] = useState([]); // ["normal","holo","reverse"]

  const [refreshing, setRefreshing] = useState(false);

  const [editing, setEditing] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [savingRemoval, setSavingRemoval] = useState(false);

  const [updateCollectionEntry] = useMutation(UPDATE_COLLECTION_ENTRY);
  const [updateWishlistEntryMutation] = useMutation(UPDATE_WISHLIST_ENTRY);

  const {
    moveWishlistToCollection,
    removeFromWishlist,
    removeFromCollection,
    addToCollection,
  } = useCollectionWishlistActions();

  // Wishlist edits shown before the server has answered, by entry id
  const [wishlistEdits, setWishlistEdits] = useState({});

  const { data: meData } = useMeQuery({ fetchPolicy: "cache-first" });
  const userId = meData?.me?.id ?? null;
  const meUsername = meData?.me?.username ?? null;

  /* -------- queries -------- */
  const {
    data: collData,
    loading: collLoading,
    error: collError,
    refetch: refetchCollection,
    networkStatus: collNS,
  } = useQuery(MY_COLLECTION_APP, {
    skip: !userId,
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
  });
  useEffect(() => {
    if (collError && __DEV__) {
      console.warn("[CollectionTab] myCollection GraphQL error", {
        message: extractGraphQLError(collError),
        statusCode: collError?.networkError?.statusCode,
      });
    }
  }, [collError]);

  const {
    data: bindersData,
    loading: bindersLoading,
    error: bindersError,
    refetch: refetchBinders,
    networkStatus: bindersNS,
  } = useQuery(MY_BINDERS_QUERY, {
    skip: !userId,
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
  });
  useEffect(() => {
    if (bindersError && __DEV__) {
      console.warn("[CollectionTab] myBinders GraphQL error", {
        message: extractGraphQLError(bindersError),
        statusCode: bindersError?.networkError?.statusCode,
      });
    }
  }, [bindersError]);

  const {
    data: wishlistData,
    loading: wishlistLoading,
    error: wishlistError,
    refetch: refetchWishlist,
    networkStatus: wishlistNS,
  } = useQuery(MY_WISHLIST, {
    skip: !userId,
    fetchPolicy: "cache-and-network",
    notifyOnNetworkStatusChange: true,
  });
  useEffect(() => {
    if (wishlistError && __DEV__) {
      console.warn("[CollectionTab] myWishlist GraphQL error", {
        message: extractGraphQLError(wishlistError),
        statusCode: wishlistError?.networkError?.statusCode,
      });
    }
  }, [wishlistError]);

  /* -------- derived: wishlist (MOVED UP so price hydrate effect can use wishlistRawList) -------- */
  const wishlistRoot = useMemo(
    () => readWishlistRoot(wishlistData),
    [wishlistData],
  );
  const wishlistRawList = useMemo(
    () => readWishlistList(wishlistRoot),
    [wishlistRoot],
  );
  const wishlistServerTotal = useMemo(
    () => readWishlistServerTotal(wishlistRoot),
    [wishlistRoot],
  );
  const wishlistRawCount = Array.isArray(wishlistRawList)
    ? wishlistRawList.length
    : 0;

  useEffect(() => {
    if (!wishlistData) return;
    const preview =
      Array.isArray(wishlistRawList) && wishlistRawList.length
        ? wishlistRawList.slice(0, 1)
        : wishlistData?.myWishlist || wishlistData?.wishlist;
    debugLog("wishlist raw payload", {
      keys: Object.keys(wishlistData || {}),
      hasMyWishlist: !!wishlistData?.myWishlist,
      preview,
    });
  }, [wishlistData, wishlistRawList]);

  /* -------- derived: collection cards -------- */
  const myCollection = useMemo(() => {
    if (!collData) return [];
    if (Array.isArray(collData.myCollection)) return collData.myCollection;
    if (collData.myCollection) return toArray(collData.myCollection);
    return toArray(collData);
  }, [collData]);

  useEffect(() => {
    if (!collData) return;
    const preview =
      Array.isArray(collData?.myCollection) && collData.myCollection.length
        ? collData.myCollection.slice(0, 1)
        : collData?.myCollection;
    debugLog("collection raw payload", {
      keys: Object.keys(collData || {}),
      hasMyCollection: !!collData?.myCollection,
      preview,
    });
  }, [collData]);

  const missingCollectionCards = useMissingCards(myCollection);
  const collectionCards = useMemo(
    () =>
      myCollection
        .map((entry) => {
          const item = entryItem(entry, entry?.card ?? missingCollectionCards.get(String(entry?.cardId)) ?? null);
          if (!item) return null;
          return {
            ...item,
            _collection: {
              entryId: entry.id,
              quantity: entry.quantity,
              variation: entry.variation ?? "normal",
              condition: entry.condition ?? "near_mint",
              wishlist: !!entry.wishlist,
              cardId: item.id,
            },
          };
        })
        .filter(Boolean),
    [myCollection, missingCollectionCards],
  );

  const collectionCardsCount = Array.isArray(collectionCards)
    ? collectionCards.length
    : 0;

  useEffect(() => {
    debugLog("collection query state", {
      loading: collLoading,
      networkStatus: collNS,
      entries: collectionCardsCount,
    });
  }, [collLoading, collNS, collectionCardsCount]);

  /* -------- derived: binders -------- */
  const rawBindersList = useMemo(() => {
    const root =
      !bindersData || Array.isArray(bindersData)
        ? bindersData
        : (bindersData.myBinders ??
          bindersData.binders ??
          bindersData.items ??
          bindersData.results ??
          bindersData.edges ??
          bindersData.nodes ??
          bindersData.data ??
          bindersData.list ??
          bindersData);
    return toArray(root);
  }, [bindersData]);

  const DEFAULT_BINDER_COVER = COLORS.alt;
  const DEFAULT_BINDER_ACCENT = "#424a80";

  const asNumber = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };

  function coerceColor(value, fallback = COLORS.alt) {
    if (!value && value !== 0) return fallback;
    const s = String(value).trim();
    if (!s) return fallback;
    if (/^[0-9a-f]{6}$/i.test(s)) return `#${s}`;
    if (/^#[0-9a-f]{3,8}$/i.test(s)) return s;
    return s;
  }

  function countCardsFromPages(pages) {
    if (!Array.isArray(pages)) return 0;
    let total = 0;
    for (const page of pages) {
      const slots = Array.isArray(page?.slots) ? page.slots : [];
      for (const slot of slots) {
        if (!slot) continue;
        const hasCard =
          (typeof slot.cardId === "string" && slot.cardId.trim()) ||
          slot?.card?.id ||
          slot?.card?.cardId;
        if (!hasCard) continue;
        const qty = Number(slot?.quantity);
        total += Number.isFinite(qty) && qty > 0 ? qty : 1;
      }
    }
    return total;
  }

  function normalizeBinder(b) {
    if (!b) return null;
    const id = b.id ?? b._id ?? b.uuid ?? b.key;
    const name = b.name ?? b.title ?? b.label ?? "Binder";

    const pagesArray = Array.isArray(b.pages)
      ? b.pages
      : Array.isArray(b.sheets)
        ? b.sheets
        : Array.isArray(b.children)
          ? b.children
          : null;
    const pagesCount =
      asNumber(b?.pagesCount) ??
      asNumber(b?.pageCount) ??
      asNumber(b?.numPages) ??
      (pagesArray ? pagesArray.length : 0);

    const cardsCount =
      asNumber(b?.cardsCount) ??
      asNumber(b?.cardCount) ??
      asNumber(b?.totalCards) ??
      asNumber(b?.count) ??
      countCardsFromPages(pagesArray);

    const coverColor = coerceColor(
      b?.coverColor ??
        b?.cover?.coverColor ??
        b?.color ??
        b?.colour ??
        b?.colorHex ??
        b?.colourHex ??
        b?.themeColor ??
        b?.theme,
      DEFAULT_BINDER_COVER,
    );

    const accentColor = coerceColor(
      b?.accentColor ??
        b?.cover?.accentColor ??
        b?.spineColor ??
        b?.highlightColor ??
        b?.secondaryColor,
      DEFAULT_BINDER_ACCENT,
    );

    return {
      ...b,
      id: id != null ? String(id) : undefined,
      name,
      title: name,
      color: coverColor,
      colour: coverColor,
      colorHex: coverColor,
      coverColor,
      themeColor: coverColor,
      accentColor,
      cardsCount,
      cardCount: cardsCount,
      totalCards: cardsCount,
      pagesCount,
      pageCount: pagesCount,
      numPages: pagesCount,
      _stats: { cards: cardsCount, pages: pagesCount },
    };
  }

  const normalizedBinders = useMemo(
    () => rawBindersList.map(normalizeBinder).filter(Boolean),
    [rawBindersList],
  );

  // CHANGED: binder filtering now uses binderQuery (not shared query)
  const filteredBinders = useMemo(
    () => filterBinders(normalizedBinders, binderQuery),
    [normalizedBinders, binderQuery],
  );
  const filteredBindersCount = Array.isArray(filteredBinders)
    ? filteredBinders.length
    : 0;

  useEffect(() => {
    debugLog("binders query state", {
      loading: bindersLoading,
      networkStatus: bindersNS,
      received: Array.isArray(rawBindersList) ? rawBindersList.length : 0,
      filtered: filteredBindersCount,
      query: binderQuery,
    });
  }, [
    bindersLoading,
    bindersNS,
    rawBindersList,
    filteredBindersCount,
    binderQuery,
  ]);

  /* -------- derived: wishlist -------- */
  const wishlistEntries = useMemo(
    () => wishlistRawList.map((it) => it?.node ?? it).filter(Boolean),
    [wishlistRawList],
  );
  const missingWishlistCards = useMissingCards(wishlistEntries);

  const wishlistDisplayItems = useMemo(
    () =>
      wishlistEntries
        .map((node) => {
          const item = entryItem(node, node.card ?? missingWishlistCards.get(String(node.cardId)) ?? null);
          if (!item) return null;
          const edit = wishlistEdits[node.id] ?? {};
          return {
            ...item,
            _wishlist: {
              entryId: node.id ? String(node.id) : null,
              cardId: item.id,
              variation: node.variation ?? "normal",
              status: node.status ?? null,
              quantity: node.quantity > 0 ? Math.round(node.quantity) : 1,
              notes: typeof node.notes === "string" ? node.notes : "",
              updatedAt: node.updatedAt ?? null,
              ...edit,
            },
          };
        })
        .filter(Boolean),
    [wishlistEntries, missingWishlistCards, wishlistEdits],
  );

  const handleUpdateWishlistEntry = useCallback(
    async ({ entryId, cardId, variation, status, quantity, notes }) => {
      const cid = String(cardId || "").trim();
      if (!cid) return { ok: false, error: "Missing cardId" };
      const changes = {
        status: status || null,
        quantity: quantity > 0 ? Math.round(quantity) : 1,
        notes: typeof notes === "string" ? notes : "",
      };
      setWishlistEdits((edits) => ({ ...edits, [entryId]: changes }));
      try {
        const { data } = await updateWishlistEntryMutation({
          variables: { cardId: cid, variation: variation || "normal", ...changes },
        });
        await refetchWishlist?.();
        return { ok: true, updated: data?.updateWishlistEntry ?? null };
      } catch (err) {
        if (__DEV__) console.warn("[CollectionTab] updateWishlistEntry failed", extractGraphQLError(err));
        toast.show(extractGraphQLError(err) || "Couldn't update your wishlist", { type: "error" });
        return { ok: false, error: err };
      } finally {
        setWishlistEdits((edits) => {
          const next = { ...edits };
          delete next[entryId];
          return next;
        });
      }
    },
    [updateWishlistEntryMutation, refetchWishlist, toast],
  );

  /* -------- stats -------- */
  const stats = {
    cards: Array.isArray(collectionCards) ? collectionCards.length : 0,
    binders: filteredBindersCount,
    wishlist: wishlistServerTotal || wishlistRawCount,
  };

  useEffect(() => {
    debugLog("stats updated", stats);
  }, [stats.cards, stats.binders, stats.wishlist]);

  const refetchCollectionSafe = useCallback(async () => {
    try {
      await refetchCollection();
    } catch (err) {
      console.warn("Failed to refetch collection after mutation", err);
    }
  }, [refetchCollection]);

  const mutateCollectionEntry = useCallback(
    async (card, { quantity, condition, newVariation }) => {
      if (!card) throw new Error("Missing card");
      const cardId = card?.id ?? card?._collection?.cardId;
      if (!cardId) throw new Error("Missing card id");
      const variation = String(card?._collection?.variation ?? "normal");

      const normalizedQty =
        typeof quantity === "number" && Number.isFinite(quantity)
          ? Math.max(0, Math.round(quantity))
          : undefined;
      const normalizedCondition = condition ? String(condition) : undefined;

      if (normalizedQty != null && normalizedQty <= 0) {
        await removeFromCollection({ cardId: String(cardId), variation });
        return { removed: true };
      }

      const variables = { cardId: String(cardId), variation };
      if (normalizedQty != null) variables.quantity = normalizedQty;
      if (normalizedCondition) variables.condition = normalizedCondition;
      if (newVariation && !sameVariant(newVariation, variation)) variables.newVariation = newVariation;

      await updateCollectionEntry({ variables });
      return { removed: false };
    },
    [removeFromCollection, updateCollectionEntry],
  );

  const handleEditSubmit = useCallback(
    async (card, values = {}) => {
      if (!card) return;
      const nextQuantity = Number(
        values.quantity ?? card?._collection?.quantity ?? 0,
      );
      const nextCondition =
        values.condition ?? card?._collection?.condition ?? "near_mint";

      setSavingEdit(true);
      try {
        const result = await mutateCollectionEntry(card, {
          quantity: nextQuantity,
          condition: nextCondition,
          newVariation: values.variation,
        });
        await refetchCollectionSafe();
        toast.show(
          result.removed
            ? "Removed from your collection."
            : "Updated your collection.",
          { type: "success" },
        );
        setEditing(null);
      } catch (err) {
        console.error("Failed to save collection entry", err);
        toast.show("Couldn't update your collection. Please try again.", {
          type: "error",
        });
      } finally {
        setSavingEdit(false);
      }
    },
    [mutateCollectionEntry, refetchCollectionSafe, toast],
  );

  const handleRemoveQuantity = useCallback(
    async (card, count, { closeModal = false } = {}) => {
      if (!card) return;
      const removeCount = Math.max(0, Number(count) || 0);
      if (removeCount <= 0) return;
      const currentQty = Number(card?._collection?.quantity ?? 0) || 0;
      const nextQty = Math.max(0, currentQty - removeCount);

      if (closeModal) setSavingRemoval(true);
      try {
        const result = await mutateCollectionEntry(card, {
          quantity: nextQty,
          condition: card?._collection?.condition,
        });
        await refetchCollectionSafe();
        toast.show(
          result.removed
            ? "Removed from your collection."
            : "Updated your collection.",
          { type: "success" },
        );
        setRemoving(null);
      } catch (err) {
        console.error("Failed to remove from collection", err);
        toast.show("Couldn't update your collection. Please try again.", {
          type: "error",
        });
      } finally {
        if (closeModal) setSavingRemoval(false);
      }
    },
    [mutateCollectionEntry, refetchCollectionSafe, toast],
  );

  /* -------- NEW: dynamic rarity options (collection) -------- */
  const collectionRarityOptions = useMemo(() => {
    const uniq = new Map();
    for (const c of collectionCards) {
      const raw = String(c?.rarity ?? "").trim();
      if (!raw) continue;
      const key = raw.toLowerCase();
      if (!uniq.has(key)) uniq.set(key, raw);
    }
    const list = Array.from(uniq.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return list;
  }, [collectionCards]);

  /* -------- NEW: filtered/sorted collection list -------- */
  const filteredCollectionCards = useMemo(() => {
    let list = Array.isArray(collectionCards) ? collectionCards : [];

    const q = collectionQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((c) => {
        const name = safeLower(c?.name);
        const setName = safeLower(c?.setName);
        const num = safeLower(c?.number);
        return name.includes(q) || setName.includes(q) || num.includes(q);
      });
    }

    if (collectionVariations.length) {
      const wanted = new Set(
        collectionVariations.map((x) => String(x).toLowerCase()),
      );
      list = list.filter((c) =>
        wanted.has(bucketVariation(c?._collection?.variation)),
      );
    }

    if (collectionRarities.length) {
      const wanted = new Set(
        collectionRarities.map((x) => String(x).toLowerCase()),
      );
      list = list.filter((c) =>
        wanted.has(String(c?.rarity ?? "").toLowerCase()),
      );
    }

    if (collectionSort === "newest") {
      list = [...list].sort(bySetNumberFinish);
    } else if (collectionSort === "name") {
      list = [...list].sort(
        (a, b) => String(a?.name || "").localeCompare(String(b?.name || "")) || bySetNumberFinish(a, b),
      );
    } else if (collectionSort === "set") {
      list = [...list].sort(
        (a, b) => String(a?.setName || "").localeCompare(String(b?.setName || "")) || bySetNumberFinish(a, b),
      );
    }
    // "recent" = keep server order

    return list;
  }, [
    collectionCards,
    collectionQuery,
    collectionVariations,
    collectionRarities,
    collectionSort,
  ]);

  /* -------- NEW: filtered/sorted wishlist list -------- */
  const filteredWishlistItems = useMemo(() => {
    let list = Array.isArray(wishlistDisplayItems) ? wishlistDisplayItems : [];

    const q = wishlistQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((c) => {
        const name = safeLower(c?.name);
        const setName = safeLower(c?.setName);
        const num = safeLower(c?.number);
        return name.includes(q) || setName.includes(q) || num.includes(q);
      });
    }

    if (wishlistStatuses.length) {
      const wanted = new Set(
        wishlistStatuses.map((x) => String(x).toUpperCase()),
      );
      list = list.filter((c) =>
        wanted.has(String(c?._wishlist?.status ?? "").toUpperCase()),
      );
    }

    if (wishlistVariations.length) {
      const wanted = new Set(
        wishlistVariations.map((x) => String(x).toLowerCase()),
      );
      list = list.filter((c) =>
        wanted.has(bucketVariation(c?._wishlist?.variation)),
      );
    }

    if (wishlistSort === "name") {
      list = [...list].sort((a, b) =>
        String(a?.name || "").localeCompare(String(b?.name || "")),
      );
    } else if (wishlistSort === "set") {
      list = [...list].sort((a, b) =>
        String(a?.setName || "").localeCompare(String(b?.setName || "")),
      );
    } else if (wishlistSort === "price") {
      list = [...list].sort((a, b) => {
        const pa = a.price;
        const pb = b.price;
        if (pa == null && pb == null) return 0;
        if (pa == null) return 1;
        if (pb == null) return -1;
        return pb - pa; // high -> low
      });
    } else if (wishlistSort === "recent") {
      // prefer _wishlist.updatedAt desc (most recent first)
      list = [...list].sort((a, b) => {
        const ta = +new Date(a?._wishlist?.updatedAt || 0);
        const tb = +new Date(b?._wishlist?.updatedAt || 0);
        return (tb || 0) - (ta || 0);
      });
    }

    return list;
  }, [
    wishlistDisplayItems,
    wishlistQuery,
    wishlistStatuses,
    wishlistVariations,
    wishlistSort,
  ]);

  /* -------- render helpers -------- */
  const loadingBySegment =
    segment === "binders"
      ? bindersLoading && !bindersData
      : segment === "all"
        ? collLoading && !collData
        : wishlistLoading && !wishlistData;

  const errorBySegment =
    segment === "binders"
      ? bindersError
      : segment === "all"
        ? collError
        : wishlistError;

  const isRefetching = collNS === 4 || bindersNS === 4 || wishlistNS === 4;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    debugLog("pull-to-refresh start");
    try {
      await Promise.allSettled([
        refetchCollection?.(),
        refetchBinders?.(),
        refetchWishlist?.(),
      ]);

    } finally {
      setRefreshing(false);
      debugLog("pull-to-refresh complete");
    }
  }, [refetchCollection, refetchBinders, refetchWishlist]);

  const evictWishlistEntryFromCache = useCallback(
    (entryOrId) => {
      try {
        const id = typeof entryOrId === "object" ? entryOrId?.id : entryOrId;
        if (!id) return;
        const cacheId = apollo.cache.identify({
          __typename: "WishlistEntry",
          id: String(id),
        });
        if (cacheId) {
          apollo.cache.evict({ id: cacheId });
          apollo.cache.gc();
        }
      } catch {}
    },
    [apollo.cache],
  );

  const handleMoveWishlistItemToCollection = useCallback(
    async (item) => {
      const cardId = item?.id ? String(item.id) : null;
      const variation = item?._wishlist?.variation ?? "normal";
      if (!cardId) {
        toast.show("Missing card id", { type: "error" });
        return;
      }
      try {
        await moveWishlistToCollection({ cardId, variation, quantity: 1 });
        evictWishlistEntryFromCache(item?._wishlist?.entryId);
        toast.show("Moved to collection", { type: "success" });
      } catch (err) {
        const msg = extractGraphQLError(err);
        toast.show(msg || "Couldn't move to collection", { type: "error" });
      }
    },
    [moveWishlistToCollection, evictWishlistEntryFromCache, toast],
  );

  const handleRemoveFromWishlistLocal = useCallback(
    async (item) => {
      const cardId = item?.id ? String(item.id) : null;

      try {
        await removeFromWishlist({
          cardId,
          variation: item?._wishlist?.variation ?? "normal",
        });
        evictWishlistEntryFromCache(item?._wishlist?.entryId);
        toast.show("Removed from wishlist", { type: "success" });
      } catch (err) {
        const msg = extractGraphQLError(err);
        toast.show(msg || "Couldn't remove from wishlist", { type: "error" });
      }
    },
    [removeFromWishlist, evictWishlistEntryFromCache, toast],
  );

  const wishlistHasData = wishlistServerTotal > 0 || wishlistRawCount > 0;

  // NEW: count active filters for compact badges
  const collectionActiveFilterCount =
    (collectionVariations?.length || 0) + (collectionRarities?.length || 0);
  const wishlistActiveFilterCount =
    (wishlistStatuses?.length || 0) + (wishlistVariations?.length || 0);

  return (
    <View style={styles.container}>
      <PageHeader
        title="Collection"
        subtitle="Browse binders and cards"
        right={
          <Pressable
            onPress={() => router.push("/scan")}
            style={styles.scanButton}
            accessibilityRole="button"
            accessibilityLabel="Scan a card with the camera"
          >
            <Ionicons name="camera" size={16} color="#fff" />
            <Text style={styles.scanButtonText}>Scan card</Text>
          </Pressable>
        }
      />

      <TopControls
        stats={stats}
        segment={segment}
        onChangeSegment={setSegment}
        // CHANGED: TopControls query now only drives binder filtering
        query={segment === "binders" ? binderQuery : ""}
        onChangeQuery={segment === "binders" ? setBinderQuery : () => {}}
      />

      {segment === "wishlist" && meUsername ? (
        <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 16, paddingBottom: 8 }}>
          <ShareImageButton
            url={wishlistShareImageUrl(meUsername)}
            fileName={`${meUsername}-wishlist.png`}
            title="My wishlist · SixByFive TCG"
            message={`Check out what ${meUsername} is hunting for!`}
            link={wishlistPageUrl(meUsername)}
            label="Share wishlist"
            variant="pill"
          />
        </View>
      ) : null}

      {loadingBySegment ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} />
        </View>
      ) : errorBySegment ? (
        <View style={styles.center}>
          <Text
            style={{
              color: COLORS.error,
              textAlign: "center",
              paddingHorizontal: 24,
            }}
          >
            {errorBySegment?.message || "Something went wrong"}
          </Text>
        </View>
      ) : segment === "binders" ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              tintColor={COLORS.accent}
              refreshing={refreshing || isRefetching}
              onRefresh={onRefresh}
            />
          }
        >
          <CreateBinderBanner onPress={() => router.push("/binder/new")} />
          <BinderGrid
            binders={filteredBinders}
            onCreate={() => router.push("/binder/new")}
            onOpen={(id) => router.push(`/binder/${id}/edit`)}
          />
          <View style={{ height: 28 }} />
        </ScrollView>
      ) : segment === "all" ? (
        <FlatList
          contentContainerStyle={styles.gridContent}
          data={filteredCollectionCards} // CHANGED: filtered/sorted list
          keyExtractor={(item) => item.key}
          numColumns={2}
          columnWrapperStyle={styles.column}
          refreshControl={
            <RefreshControl
              tintColor={COLORS.accent}
              refreshing={refreshing || isRefetching}
              onRefresh={onRefresh}
            />
          }
          // NEW: compact search + filters header (minimal when closed)
          ListHeaderComponent={
            <View style={{ paddingTop: 2, paddingBottom: 6 }}>
              <CompactSearchFiltersBar
                query={collectionQuery}
                onChangeQuery={setCollectionQuery}
                sortKey={collectionSort}
                sortOptions={[
                  { key: "newest", label: "Newest set" },
                  { key: "recent", label: "Recent" },
                  { key: "name", label: "Name" },
                  { key: "set", label: "Set" },
                ]}
                onChangeSort={setCollectionSort}
                activeFilterCount={collectionActiveFilterCount}
                filterGroups={[
                  {
                    key: "variation",
                    title: "Variation",
                    value: collectionVariations,
                    onChange: setCollectionVariations,
                    options: [
                      { key: "normal", label: "Normal" },
                      { key: "holo", label: "Holo" },
                      { key: "reverse", label: "Reverse" },
                    ],
                  },
                  {
                    key: "rarity",
                    title: "Rarity",
                    value: collectionRarities,
                    onChange: setCollectionRarities,
                    // dynamic options from your actual collection data
                    options: collectionRarityOptions.length
                      ? collectionRarityOptions
                      : [{ key: "unknown", label: "No rarity data" }],
                  },
                ]}
                onClearAll={() => {
                  setCollectionQuery("");
                  setCollectionSort("newest");
                  setCollectionVariations([]);
                  setCollectionRarities([]);
                }}
              />
            </View>
          }
          renderItem={({ item }) => (
            <CollectionCardTile
              item={item}
              isInCollection={true}
              onView={() =>
                router.push({
                  pathname: "/card/[id]",
                  params: {
                    id: item.id,
                    name: item.name ?? "",
                    setName: item.setName ?? "",
                    number: String(item.number ?? ""),
                    image: item.image ?? "",
                    variation: item.variation,
                    hideActions: "1",
                  },
                })
              }
              onEdit={() => setEditing(item)}
              onRemove={() => {
                const qty = Number(item?._collection?.quantity ?? 1) || 1;
                if (qty > 1) setRemoving(item);
                else handleRemoveQuantity(item, 1);
              }}
            />
          )}
          ListFooterComponent={<View style={{ height: 12 }} />}
        />
      ) : /* wishlist */ wishlistHasData ? (
        <>
          <FlatList
            contentContainerStyle={styles.gridContent}
            data={filteredWishlistItems} // CHANGED: filtered/sorted list
            keyExtractor={(item) => item.key}
            numColumns={2}
            columnWrapperStyle={styles.column}
            refreshControl={
              <RefreshControl
                tintColor={COLORS.accent}
                refreshing={refreshing || isRefetching}
                onRefresh={onRefresh}
              />
            }
            // NEW: compact search + filters header (minimal when closed)
            ListHeaderComponent={
              <View style={{ paddingTop: 2, paddingBottom: 6 }}>
                <CompactSearchFiltersBar
                  query={wishlistQuery}
                  onChangeQuery={setWishlistQuery}
                  sortKey={wishlistSort}
                  sortOptions={[
                    { key: "recent", label: "Recent" }, // (recently updated)
                    { key: "name", label: "Name" },
                    { key: "set", label: "Set" },
                    { key: "price", label: "Price" },
                  ]}
                  onChangeSort={setWishlistSort}
                  activeFilterCount={wishlistActiveFilterCount}
                  filterGroups={[
                    {
                      key: "status",
                      title: "Status",
                      value: wishlistStatuses,
                      onChange: setWishlistStatuses,
                      options: [
                        { key: "ACTIVE", label: "Hunting" },
                        { key: "GRAIL", label: "Dream" },
                        { key: "EVENTUAL", label: "Someday" },
                        { key: "UPGRADE", label: "Upgrade" },
                      ],
                    },
                    {
                      key: "variation",
                      title: "Variation",
                      value: wishlistVariations,
                      onChange: setWishlistVariations,
                      options: [
                        { key: "normal", label: "Normal" },
                        { key: "holo", label: "Holo" },
                        { key: "reverse", label: "Reverse" },
                      ],
                    },
                  ]}
                  onClearAll={() => {
                    setWishlistQuery("");
                    setWishlistSort("recent");
                    setWishlistStatuses([]);
                    setWishlistVariations([]);
                  }}
                />
              </View>
            }
            renderItem={({ item }) => (
              <WishlistCardTile
                item={item}
                onView={() =>
                  router.push({
                    pathname: "/card/[id]",
                    params: {
                      id: item.id,
                      name: item.name ?? "",
                      setName: item.setName ?? "",
                      number: String(item.number ?? ""),
                      image: item.image ?? "",
                      variation: item.variation,
                    },
                  })
                }
                onMoveToCollection={() => handleMoveWishlistItemToCollection(item)}
                onRemoveFromWishlist={() => handleRemoveFromWishlistLocal(item)}
                onUpdateWishlistEntry={handleUpdateWishlistEntry}
              />
            )}
            ListFooterComponent={<View style={{ height: 12 }} />}
          />
        </>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={
            <RefreshControl
              tintColor={COLORS.accent}
              refreshing={refreshing || isRefetching}
              onRefresh={onRefresh}
            />
          }
        >
          <WishlistPlaceholder
            count={stats.wishlist}
            onOpen={() => router.push("/wishlist")}
            onBrowse={() => router.push("/(tabs)/search")}
          />
          <View style={{ height: 28 }} />
        </ScrollView>
      )}

      {/* Modals */}
      <EditCollectionModal
        visible={!!editing}
        onClose={() => setEditing(null)}
        card={editing}
        siblings={editing ? collectionCards.filter((c) => c.id === editing.id && c.key !== editing.key) : []}
        saving={savingEdit}
        onSubmit={(vals) => handleEditSubmit(editing, vals)}
      />
      <RemoveQuantityModal
        visible={!!removing}
        onClose={() => setRemoving(null)}
        card={removing}
        removing={savingRemoval}
        onConfirm={(qty) =>
          handleRemoveQuantity(removing, qty, { closeModal: true })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  scanButton: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: COLORS.accent },
  scanButtonText: { color: "#fff", fontWeight: "800" },
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { paddingHorizontal: 12, paddingBottom: 24 },
  gridContent: { paddingHorizontal: 6, paddingBottom: 20 },
  column: { gap: 4 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },

  /* Create binder banner */
  createBanner: {
    marginTop: 10,
    marginHorizontal: 12,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    gap: 10,
  },
  createBannerIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: COLORS.alt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.border,
    alignItems: "center",
    justifyContent: "center",
  },
  createBannerTitle: { color: COLORS.text, fontWeight: "800" },
  createBannerSub: { color: COLORS.textMuted, fontSize: 12 },
  createBannerChev: { color: COLORS.textMuted, fontWeight: "900" },
});
