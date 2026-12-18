// app/scan.js
//
// Scan cards in bulk: the camera stays open for one photo after another while each is matched behind it, then the person
// checks the list (components/scan/ScanReview) and adds it in one go. Nothing is saved to the collection before that.

import { useApolloClient } from "@apollo/client";
import { Ionicons } from "@expo/vector-icons";
import { useIsFocused, useNavigation, usePreventRemove } from "@react-navigation/native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as FileSystem from "expo-file-system/legacy";
import React, { useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import PageHeaderBackSimple from "../components/common/PageHeaderBackSimple";
import ScanReview from "../components/scan/ScanReview";
import ScanStrip, { LatestLine } from "../components/scan/ScanStrip";
import ShareConsent from "../components/scan/ShareConsent";
import { useCollectionWishlistActions } from "../hooks/useCollectionWishlistActions";
import { useMeQuery } from "../hooks/useMeQuery";
import useToast from "../hooks/useToast";
import { COLORS } from "../theme/colors";
import { fetchCardsBatch } from "../utils/catalogApi";
import { pickPictureSize, reportScan, scanPhoto } from "../utils/scanApi";
import { createLimiter, groupForAdd, selectionOf } from "../utils/scanQueue";
import { useScanShare } from "../utils/scanShare";

const forget = (uri) => FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const navigation = useNavigation();
  const client = useApolloClient();
  const toast = useToast();
  const { addToCollection } = useCollectionWishlistActions();
  const [permission, requestPermission] = useCameraPermissions();
  const { data: me, loading: meLoading } = useMeQuery();
  const userId = me?.me?.id;
  const [share, chooseShare] = useScanShare(userId);

  const camera = useRef(null);
  const nextKey = useRef(0);
  const limit = useRef(createLimiter(2)).current; // uploads at once: the server matches two at a time
  const [ready, setReady] = useState(false);
  const [pictureSize, setPictureSize] = useState(undefined);
  const [torch, setTorch] = useState(false);
  const [shooting, setShooting] = useState(false);
  const [problem, setProblem] = useState(null);

  const [items, setItems] = useState([]); // { key, uri, status, error, scanId, options, chosen, variant }
  const [reviewing, setReviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [added, setAdded] = useState(0);
  const [quota, setQuota] = useState(null); // { used, limit } for today, from the server
  const left = quota?.limit == null ? null : Math.max(0, quota.limit - quota.used);

  const update = (key, patch) => setItems((list) => list.map((i) => (i.key === key ? { ...i, ...patch } : i)));

  function showCamera() {
    setReady(false); // the camera is mounted again and says when it is ready
    setReviewing(false);
  }

  // leaving with unadded scans would lose them; from the list, "back" returns to the camera instead
  usePreventRemove(items.length > 0, ({ data }) => {
    if (reviewing) {
      showCamera();
      return;
    }
    Alert.alert("Discard scans?", `${items.length} scanned ${items.length === 1 ? "card has" : "cards have"} not been added.`, [
      { text: "Keep", style: "cancel" },
      {
        text: "Discard",
        style: "destructive",
        onPress: () => {
          items.forEach((item) => forget(item.uri));
          navigation.dispatch(data.action);
        },
      },
    ]);
  });

  const onCameraReady = async () => {
    try {
      setPictureSize(pickPictureSize(await camera.current?.getAvailablePictureSizesAsync()));
    } catch {
      // the camera's default size works too
    }
    setReady(true);
  };

  const match = (key, uri) =>
    limit(async () => {
      const { matches, scanId, quota: latest } = await scanPhoto(uri, { share: share === true });
      if (latest) setQuota(latest);
      const cards = await fetchCardsBatch(matches.map((m) => m.cardId));
      const byId = new Map(cards.map((card) => [card.id, card]));
      const options = matches
        .filter((m) => byId.has(m.cardId))
        .map((m) => ({ card: byId.get(m.cardId), score: m.score }));
      if (!options.length) throw new Error("No matching card was found.");
      update(key, { status: "done", error: null, scanId, options, chosen: 0, variant: null });
    }).catch((e) => {
      if (e?.quota) setQuota(e.quota); // the daily limit
      update(key, { status: "failed", error: e?.message || "The card could not be scanned." });
    });

  const takePhoto = async () => {
    if (!camera.current || !ready || shooting) return;
    setShooting(true);
    setProblem(null);
    try {
      const shot = await camera.current.takePictureAsync({ quality: 0.7 });
      nextKey.current += 1;
      const key = nextKey.current;
      setItems((list) => [...list, { key, uri: shot.uri, status: "matching" }]);
      match(key, shot.uri); // not awaited: the next card can be photographed now
    } catch {
      setProblem("The photo could not be taken. Please try again.");
    } finally {
      setShooting(false);
    }
  };

  const retry = (item) => {
    update(item.key, { status: "matching", error: null });
    match(item.key, item.uri);
  };

  const remove = (item) => {
    reportScan(item.scanId, null); // matched, but not added
    forget(item.uri);
    setItems((list) => list.filter((i) => i.key !== item.key));
    if (items.length === 1) showCamera();
  };

  const addAll = async () => {
    if (saving) return;
    setSaving(true);
    const done = new Set();
    let failure = null;
    for (const group of groupForAdd(items)) {
      try {
        const res = await addToCollection({
          cardId: group.cardId,
          variation: group.variation,
          quantity: group.quantity,
          refetch: false, // once at the end, not after every card
        });
        if (res?.errors?.length) throw new Error(res.errors[0].message);
        for (const item of group.items) {
          done.add(item.key);
          reportScan(item.scanId, String(selectionOf(item).card.id));
          forget(item.uri);
        }
      } catch (e) {
        failure = `${group.name}: ${e?.graphQLErrors?.[0]?.message || e?.message || "could not be added"}`;
      }
    }
    await client.refetchQueries({ include: ["MyCollectionApp"] }).catch(() => {});
    setItems((list) => list.filter((i) => !done.has(i.key)));
    setAdded((n) => n + done.size);
    setSaving(false);
    if (failure) toast.show(failure, { type: "error" });
    else toast.show(`Added ${done.size} ${done.size === 1 ? "card" : "cards"} to collection`, { type: "success" });
    if (items.length === done.size) showCamera();
  };

  const header = (
    <PageHeaderBackSimple
      title={reviewing ? "Check your cards" : "Scan cards"}
      subtitle={
        reviewing
          ? `${items.length} scanned`
          : left !== null
            ? `${left} ${left === 1 ? "scan" : "scans"} left today`
            : added
              ? `${added} added this session`
              : "Fit one card in the frame"
      }
      onBack={reviewing ? showCamera : undefined}
    />
  );

  const page = (children) => (
    <View style={styles.container}>
      {header}
      {children}
    </View>
  );

  if (!permission || meLoading || (userId && share === undefined)) {
    return page(<ActivityIndicator style={styles.center} color={COLORS.accent} />);
  }

  // asked before the first scan; without a user there is nothing to store it under, and nothing is shared
  if (userId && share === null) return page(<ShareConsent onChoose={chooseShare} />);

  if (!permission.granted) {
    return page(
      <View style={styles.center}>
        <Text style={styles.message}>The camera is needed to scan your cards.</Text>
        <Pressable
          style={styles.primary}
          onPress={permission.canAskAgain ? requestPermission : () => Linking.openSettings()}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>{permission.canAskAgain ? "Allow camera" : "Open settings"}</Text>
        </Pressable>
      </View>,
    );
  }

  if (reviewing) {
    return page(
      <ScanReview
        items={items}
        saving={saving}
        onChange={update}
        onRemove={remove}
        onRetry={retry}
        onMore={showCamera}
        onAdd={addAll}
      />,
    );
  }

  const last = items[items.length - 1];

  return page(
    <>
      <View style={styles.cameraWrap}>
        {focused ? (
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            facing="back"
            ratio="4:3"
            pictureSize={pictureSize}
            enableTorch={torch}
            onCameraReady={onCameraReady}
          />
        ) : null}
        <View style={styles.overlay} pointerEvents="none">
          <View style={styles.frame} />
        </View>
      </View>

      {problem ? <Text style={styles.error}>{problem}</Text> : null}
      <LatestLine item={last} />
      <ScanStrip items={items} onOpen={() => setReviewing(true)} />

      <View style={[styles.shutterRow, { paddingBottom: insets.bottom + 16 }]}>
        <Pressable
          style={styles.side}
          onPress={() => setTorch((on) => !on)}
          accessibilityRole="button"
          accessibilityLabel={torch ? "Turn light off" : "Turn light on"}
        >
          <Ionicons name={torch ? "flash" : "flash-off"} size={24} color={COLORS.text} />
        </Pressable>
        <Pressable
          style={[styles.shutter, (!ready || shooting || left === 0) && styles.disabled]}
          onPress={takePhoto}
          disabled={!ready || shooting || left === 0}
          accessibilityRole="button"
          accessibilityLabel="Take photo"
        />
        {last ? (
          <Pressable
            style={styles.finish}
            onPress={() => setReviewing(true)}
            accessibilityRole="button"
            accessibilityLabel={`Finish and check ${items.length} scanned cards`}
          >
            <Image source={{ uri: last.uri }} style={styles.lastPhoto} />
            <Text style={styles.finishText}>Done ({items.length})</Text>
          </Pressable>
        ) : (
          <View style={styles.finish} />
        )}
      </View>
    </>,
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  message: { color: COLORS.textSecondary, textAlign: "center", fontSize: 14, paddingHorizontal: 24, paddingTop: 8 },
  error: { color: COLORS.error, textAlign: "center", paddingHorizontal: 24, paddingTop: 8 },

  // 3:4 like the pictures the camera takes, so the frame shows what will be in them
  cameraWrap: { width: "100%", aspectRatio: 3 / 4, backgroundColor: "#000", overflow: "hidden" },
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: "center", justifyContent: "center" },
  frame: { width: "80%", aspectRatio: 63 / 88, borderWidth: 2, borderColor: "#fff", borderRadius: 14 },
  shutterRow: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "space-around", paddingTop: 2 },
  shutter: { width: 68, height: 68, borderRadius: 34, backgroundColor: "#fff", borderWidth: 5, borderColor: COLORS.accent },
  side: { width: 72, height: 48, alignItems: "center", justifyContent: "center" },
  finish: { width: 72, alignItems: "center", gap: 4 },
  lastPhoto: { width: 40, aspectRatio: 3 / 4, borderRadius: 6 },
  finishText: { color: COLORS.accentLight, fontWeight: "800", fontSize: 13 },
  disabled: { opacity: 0.5 },

  primary: { backgroundColor: COLORS.accent, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 12 },
  primaryText: { color: "#fff", fontWeight: "800" },
});
