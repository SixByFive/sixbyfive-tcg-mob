// components/card/PricingHistory.js
// The chosen variant's price history: range pills, the changes over 7, 30 and 90 days, and the latest daily points.

import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS } from "../../theme/colors";
import { pickPointValue, signedGbp } from "../../utils/priceHistory";
import { formatGBP } from "../../utils/variantPrices";
import { PRICE_RANGES } from "./usePriceHistory";

function RangePill({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.pill, active && styles.pillActive]}>
      <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
    </Pressable>
  );
}

function Badge({ label, change, changePct }) {
  const value = change ?? 0;
  const color = value > 0.004 ? "#4ade80" : value < -0.004 ? "#f87171" : COLORS.textMuted;
  const pct = changePct == null ? "" : ` (${changePct > 0 ? "+" : ""}${changePct.toFixed(1)}%)`;
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeLabel}>{label}</Text>
      <Text style={[styles.badgeValue, { color }]}>
        {change == null ? "" : signedGbp(change)}
        {pct}
      </Text>
    </View>
  );
}

function formatDay(value) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { year: "numeric", month: "short", day: "2-digit" });
}

export default function PricingHistory({ history, rollups, range, onChangeRange, loading, error }) {
  const rows = Array.isArray(history) ? history : [];
  const badges = Array.isArray(rollups) ? rollups : [];
  const recent = rows.slice(-6).reverse(); // newest first

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Price history</Text>
        <View style={styles.pills}>
          {PRICE_RANGES.map((label) => (
            <RangePill key={label} label={label} active={range === label} onPress={() => onChangeRange?.(label)} />
          ))}
        </View>
      </View>

      {loading ? (
        <View style={styles.centerRow}>
          <ActivityIndicator color={COLORS.accent} />
        </View>
      ) : error ? (
        <View style={styles.centerRow}>
          <Text style={{ color: COLORS.error, textAlign: "center" }}>{error}</Text>
        </View>
      ) : rows.length === 0 ? (
        <View style={styles.centerRow}>
          <Text style={{ color: COLORS.textMuted }}>No price history for this variant yet</Text>
        </View>
      ) : (
        <>
          {badges.length > 0 && (
            <View style={styles.badgeRow}>
              {badges.map((badge) => (
                <Badge key={badge.label} {...badge} />
              ))}
            </View>
          )}
          <View style={styles.list}>
            {recent.map((point, index) => (
              <View key={`${point.date}-${index}`} style={styles.row}>
                <Text style={styles.rowDate}>{formatDay(point.date)}</Text>
                <Text style={styles.rowVal}>{formatGBP(pickPointValue(point))}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12, borderRadius: 12, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.surface, padding: 12 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: COLORS.text, fontWeight: "800" },
  pills: { flexDirection: "row", gap: 6 },
  pill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: COLORS.border, backgroundColor: COLORS.background },
  pillActive: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  pillText: { color: COLORS.textMuted, fontSize: 12, fontWeight: "700" },
  pillTextActive: { color: "#fff" },
  centerRow: { paddingVertical: 12, alignItems: "center", justifyContent: "center" },
  badgeRow: { flexDirection: "row", gap: 8, marginTop: 10, marginBottom: 4 },
  badge: { flex: 1, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: COLORS.border, backgroundColor: COLORS.background, padding: 8 },
  badgeLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: "700" },
  badgeValue: { fontSize: 12, fontWeight: "800", marginTop: 2 },
  list: { marginTop: 4 },
  row: { flexDirection: "row", alignItems: "center", paddingVertical: 6, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: COLORS.border },
  rowDate: { flex: 1, color: COLORS.textMuted, fontSize: 12 },
  rowVal: { color: COLORS.text, fontWeight: "800" },
});
