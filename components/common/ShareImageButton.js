// components/common/ShareImageButton.js
// One button for every share image (wishlist / listing / trade): downloads the
// gateway-rendered PNG and opens the native share sheet with it attached.
// Errors use Alert (not toast) so they show up inside page-sheet modals too.

import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text } from "react-native";
import { COLORS } from "../../theme/colors";
import { shareImage } from "../../utils/shareImages";

/**
 * @param {object} props
 * @param {string} props.url        gateway share-image URL
 * @param {string} props.fileName   e.g. "TestUser2-wishlist.png"
 * @param {string} [props.title]    share sheet title
 * @param {string} [props.message]  fallback text when file sharing is unavailable
 * @param {string} [props.link]     page the image points to (used in the fallback)
 * @param {string} [props.label]    button text (default "Share")
 * @param {"text"|"pill"} [props.variant]
 * @param {object} [props.style]
 */
export default function ShareImageButton({
  url,
  fileName,
  title,
  message,
  link,
  label = "Share",
  variant = "text",
  style,
}) {
  const [busy, setBusy] = useState(false);

  const onPress = useCallback(async () => {
    if (busy || !url) return;
    setBusy(true);
    try {
      await shareImage({ url, fileName, title, message, link });
    } catch (err) {
      Alert.alert("Couldn't share", err?.message || "Something went wrong — try again.");
    } finally {
      setBusy(false);
    }
  }, [busy, url, fileName, title, message, link]);

  const disabled = busy || !url;
  const pill = variant === "pill";

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`${label} image`}
      style={[pill ? styles.pill : styles.text, disabled && styles.disabled, style]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={pill ? "#fff" : COLORS.accent} />
      ) : (
        <Text style={pill ? styles.pillLabel : styles.textLabel}>{label}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: { minWidth: 44, alignItems: "center", justifyContent: "center" },
  textLabel: { color: COLORS.accent, fontWeight: "600", fontSize: 15 },
  pill: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.accent,
  },
  pillLabel: { color: "#fff", fontWeight: "700", fontSize: 14 },
  disabled: { opacity: 0.6 },
});
