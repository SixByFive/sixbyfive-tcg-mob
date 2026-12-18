// components/scan/ScanShareSetting.js
// The Settings switch for sharing scan photos (utils/scanShare).
import React from "react";
import { StyleSheet, Switch, Text, View } from "react-native";

import { useMeQuery } from "../../hooks/useMeQuery";
import { COLORS } from "../../theme/colors";
import { useScanShare } from "../../utils/scanShare";

export default function ScanShareSetting() {
  const { data } = useMeQuery();
  const userId = data?.me?.id;
  const [share, choose] = useScanShare(userId);

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={styles.label}>Share scan photos</Text>
        <Text style={styles.detail}>Lets us keep the photos you scan to improve matching.</Text>
      </View>
      <Switch
        value={share === true}
        onValueChange={choose}
        disabled={!userId || share === undefined}
        accessibilityLabel="Share scan photos"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  text: { flex: 1 },
  label: { color: COLORS.text, fontWeight: "700" },
  detail: { color: COLORS.textMuted, fontSize: 12.5, marginTop: 2 },
});
