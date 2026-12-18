// components/scan/ShareConsent.js
// Asked once, before the first scan. Scanning works whichever is picked.
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { COLORS } from "../../theme/colors";

export default function ShareConsent({ onChoose }) {
  return (
    <View style={styles.wrap}>
      <Ionicons name="images-outline" size={40} color={COLORS.accentLight} />
      <Text style={styles.title}>Help improve card scanning?</Text>
      <Text style={styles.text}>
        If you allow it, we may keep the photos you scan and which card you chose, and use them to make matching better.
        Your name and account aren&apos;t saved with them. A photo can show whatever is around the card.
      </Text>
      <Text style={styles.small}>
        Scanning works either way. You can change this in Settings. Turning it off stops new photos being kept; ones
        already shared can&apos;t be traced back to you to remove them.
      </Text>
      <View style={styles.row}>
        <Pressable style={styles.button} onPress={() => onChoose(false)} accessibilityRole="button">
          <Text style={styles.buttonText}>Don&apos;t allow</Text>
        </Pressable>
        <Pressable style={styles.button} onPress={() => onChoose(true)} accessibilityRole="button">
          <Text style={styles.buttonText}>Allow</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 14 },
  title: { color: COLORS.text, fontSize: 20, fontWeight: "800", textAlign: "center" },
  text: { color: COLORS.textSecondary, textAlign: "center", lineHeight: 21 },
  small: { color: COLORS.textMuted, textAlign: "center", fontSize: 12.5, lineHeight: 18 },
  row: { flexDirection: "row", gap: 12, marginTop: 8 },
  // the two look the same, so neither is pushed
  button: {
    minWidth: 130,
    alignItems: "center",
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: COLORS.borderMid,
    backgroundColor: COLORS.alt,
  },
  buttonText: { color: COLORS.text, fontWeight: "800" },
});
