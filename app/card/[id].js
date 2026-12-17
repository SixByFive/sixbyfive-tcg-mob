// app/card/[id].js
// One card from the REST catalog: its picture, a picker for its variants, the chosen variant's price (with where it is
// from and how old it is), its price history, and adding that variant to the collection or wishlist.
//
// Route params: id (required); name, number, setName, image as placeholders while the card loads; variation to select
// the variant of a saved entry; hideActions to leave out the add buttons.

import { useMutation } from "@apollo/client";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import CardHeader from "../../components/card/CardHeader";
import CardImageBlock from "../../components/card/CardImageBlock";
import InfoCard from "../../components/card/InfoCard";
import PricingHistory from "../../components/card/PricingHistory";
import usePriceHistory from "../../components/card/usePriceHistory";
import { AddToWishlistDocument } from "../../graphql/documents";
import { useCollectionWishlistActions } from "../../hooks/useCollectionWishlistActions";
import useToast from "../../hooks/useToast";
import { COLORS } from "../../theme/colors";
import { fetchCard } from "../../utils/catalogApi";
import {
  canonicalVariantForBackend,
  initialVariationFor,
  priceCaptionFor,
  priceRowFor,
  savedVariantKey,
  variantImageFor,
  variationKeysFor,
} from "../../utils/cardVariations";
import { formatVariationFor } from "../../utils/formatVariation";
import { pickDisplayPrice, priceRowsOf, relativeAge } from "../../utils/variantPrices";

const param = (value) => (value ? String(value) : "");

export default function CardDetailsScreen() {
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams();
  const cardId = param(params.id) || param(params.cardId);
  const savedVariation = param(params.variation);
  const hideActions = param(params.hideActions) === "1" || param(params.hideActions) === "true";

  const [load, setLoad] = useState({ card: null, loading: true, error: null });
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState(null); // the variant chosen on this screen

  useEffect(() => {
    setPicked(null);
    if (!cardId) {
      setLoad({ card: null, loading: false, error: null });
      return undefined;
    }
    const controller = new AbortController();
    setLoad({ card: null, loading: true, error: null });
    fetchCard(cardId, { signal: controller.signal })
      .then((card) => !controller.signal.aborted && setLoad({ card, loading: false, error: null }))
      .catch((error) => !controller.signal.aborted && setLoad({ card: null, loading: false, error }));
    return () => controller.abort();
  }, [cardId, attempt]);

  const card = load.card;
  const rows = useMemo(() => priceRowsOf(card), [card]);

  const { keys, initial } = useMemo(() => {
    if (!card) return { keys: [], initial: null };
    const viewed = savedVariation
      ? { ...card, variation: savedVariantKey({ ...card, variation: savedVariation }) ?? savedVariation }
      : card;
    const list = variationKeysFor(viewed, rows);
    return { keys: list, initial: initialVariationFor(viewed, list, rows) };
  }, [card, rows, savedVariation]);

  const selected = picked && keys.includes(picked) ? picked : initial;

  const row = card ? priceRowFor(rows, selected, card) : null;
  const price = pickDisplayPrice(row);
  const caption = card
    ? priceCaptionFor({ price, provider: row?.provider, updatedRelative: relativeAge(row?.updatedAt) })
    : null;

  const plainImage = card?.images?.large || card?.images?.small || param(params.image) || null;
  const image = (card && variantImageFor(card, selected)) || plainImage;

  const name = card?.name || param(params.name) || "Card Details";
  const label = card ? formatVariationFor(card, selected) : "";

  const { history, rollups, range, setRange, loading: historyLoading, error: historyError } = usePriceHistory(
    card?.id ?? null,
    selected,
  );

  const { addToCollection } = useCollectionWishlistActions();
  const [addToWishlist] = useMutation(AddToWishlistDocument);

  const save = async (where, run) => {
    try {
      const res = await run({ cardId: String(card.id), variation: canonicalVariantForBackend(selected) });
      if (res?.errors?.length) throw new Error(res.errors[0].message);
      toast.show(label === "Standard" ? `Added to ${where}` : `Added ${label} to ${where}`, { type: "success" });
    } catch (e) {
      toast.show(e?.graphQLErrors?.[0]?.message || e?.message || `Failed to add to ${where}`, { type: "error" });
    }
  };

  const actionProps = hideActions
    ? {}
    : {
        onAddToCollection: () => save("collection", (variables) => addToCollection({ ...variables, quantity: 1 })),
        onToggleWishlist: () => save("wishlist", (variables) => addToWishlist({ variables })),
      };

  return (
    <View style={styles.container}>
      <CardHeader title={name} onBack={() => router.back()} />

      {load.loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={COLORS.accent} />
        </View>
      ) : !card ? (
        <View style={styles.center}>
          <Text style={{ color: load.error ? COLORS.error : COLORS.textMuted, textAlign: "center" }}>
            {load.error ? load.error.message : "Card not found"}
          </Text>
          {load.error ? (
            <Pressable onPress={() => setAttempt((n) => n + 1)} style={styles.retry}>
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <CardImageBlock imageUri={image} fallbackUri={plainImage} name={card.name} cardId={card.id} />

          <InfoCard
            name={card.name}
            number={card.number}
            setName={card.set?.name || param(params.setName) || String(card.setCode || "").toUpperCase()}
            price={price}
            caption={caption}
            variants={keys.map((key) => ({ key, label: formatVariationFor(card, key) }))}
            selected={selected}
            onSelectVariant={setPicked}
            hideActions={hideActions}
            {...actionProps}
          />

          <PricingHistory
            history={history}
            rollups={rollups}
            range={range}
            onChangeRange={setRange}
            loading={historyLoading}
            error={historyError}
          />

          <View style={{ height: 28 }} />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: 12, paddingBottom: 24 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 16 },
  retry: { marginTop: 12, backgroundColor: COLORS.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  retryText: { color: "#fff", fontWeight: "800" },
});
