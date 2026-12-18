// components/home/VerificationBanner.js

import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { resendVerification } from "../../lib/authApi";
import { getFreshToken } from "../../lib/session";
import { COLORS } from "../../theme/colors";

// how long "Sent" stays before another one can be asked for
const AGAIN_AFTER_MS = 60000;

export default function VerificationBanner({ onVerified }) {
  const [status, setStatus] = useState("idle"); // idle | sending | sent | error
  const [problem, setProblem] = useState("");
  const busy = status === "sending" || status === "sent";

  useEffect(() => {
    if (status !== "sent") return undefined;
    const timer = setTimeout(() => setStatus("idle"), AGAIN_AFTER_MS);
    return () => clearTimeout(timer);
  }, [status]);

  const resend = async () => {
    if (busy) return;
    setStatus("sending");
    try {
      await resendVerification(await getFreshToken());
      setStatus("sent");
    } catch (err) {
      setProblem(err.message);
      setStatus("error");
      // the route's only 400: verified already (from the emailed link, say), so the banner is out of date
      if (err.status === 400) onVerified?.();
    }
  };

  return (
    <View style={styles.banner}>
      <View style={styles.message}>
        <Text style={styles.title}>Verify your email</Text>
        {status === "sent" && <Text style={styles.note}>Check your inbox for the new link.</Text>}
        {status === "error" && <Text style={styles.problem}>{problem}</Text>}
      </View>
      <Pressable accessibilityRole="button" onPress={resend} disabled={busy} hitSlop={6}>
        <Text style={styles.link}>{status === "sending" ? "Sending…" : status === "sent" ? "Sent ✓" : "Resend →"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
    backgroundColor: COLORS.alt, borderColor: COLORS.border, borderWidth: 1,
    borderLeftWidth: 4, borderLeftColor: COLORS.accent, borderRadius: 12,
    padding: 10, marginBottom: 12,
  },
  message: { flex: 1 },
  title: { color: COLORS.text, fontWeight: "900" },
  note: { color: COLORS.textMuted, marginTop: 2 },
  problem: { color: COLORS.error, marginTop: 2 },
  link: { color: COLORS.accent, fontWeight: "800" },
});
