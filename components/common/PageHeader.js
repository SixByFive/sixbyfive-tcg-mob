// components/common/PageHeader.js

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../theme/colors";

// `right`: optional content at the right of the header, such as a button
export default function PageHeader({ title, subtitle, right = null }) {
  return (
    <View style={styles.pageHeader}>
      <View style={styles.titles}>
        <Text style={styles.pageTitle}>{title}</Text>
        {!!subtitle && <Text style={styles.pageSubtitle}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  pageHeader: { paddingHorizontal: 16, paddingTop: 35, paddingBottom: 6, flexDirection: "row", alignItems: "center", gap: 12 },
  titles: { flex: 1 },
  pageTitle: { color: COLORS.text, fontSize: 22, fontWeight: "800" },
  pageSubtitle: { color: COLORS.textMuted, marginTop: 4, fontSize: 13.5 },
});
