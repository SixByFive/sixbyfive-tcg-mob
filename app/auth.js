// app/auth.js
import { useApolloClient } from "@apollo/client";
import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-aware-scroll-view";
import { completeTwoFactorLogin, login, register } from "../lib/authApi";
import { storeSession } from "../lib/session";
import { COLORS } from "../theme/colors";

export default function Auth() {
  const [mode, setMode] = useState("login"); // 'login' | 'register'
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);

  const idRef = useRef(null);
  const emailRef = useRef(null);
  const pwRef = useRef(null);

  // set while an account with 2FA is waiting for its code
  const [pendingToken, setPendingToken] = useState(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const apolloClient = useApolloClient();

  // focus first field when screen mounts / mode changes
  useEffect(() => {
    const t = setTimeout(() => idRef.current?.focus(), 100);
    return () => clearTimeout(t);
  }, [mode]);

  const twoFactor = !!pendingToken;

  const canSubmit = useMemo(() => {
    if (twoFactor) return code.trim().length === 6;
    if (mode === "login") return identifier.trim().length > 0 && pw.length > 0;
    return identifier.trim().length > 0 && email.trim().length > 0 && pw.length >= 8;
  }, [mode, identifier, email, pw, twoFactor, code]);

  const enter = useCallback(
    async (tokens) => {
      await storeSession(tokens);
      try {
        await apolloClient.clearStore();
      } catch (storeErr) {
        console.warn("Failed to clear Apollo store after login", storeErr);
      }
      router.replace("/home");
    },
    [apolloClient],
  );

  const leaveTwoFactor = () => {
    setPendingToken(null);
    setCode("");
    setPw("");
    setErrMsg("");
  };

  const switchMode = () => {
    setErrMsg("");
    setMode(mode === "login" ? "register" : "login");
  };

  const onSubmit = async () => {
    if (!canSubmit || busy) return;
    setBusy(true);
    setErrMsg("");
    try {
      if (twoFactor) {
        await enter(await completeTwoFactorLogin({ code, pendingToken }));
      } else if (mode === "login") {
        const result = await login({ identifier, password: pw });
        if (result.requiresTwoFactor) setPendingToken(result.pendingToken);
        else await enter(result);
      } else {
        await enter(await register({ username: identifier.trim(), email: email.trim(), password: pw }));
      }
    } catch (e) {
      // the wait for a code ran out: start again from the password
      if (twoFactor && /session expired/i.test(e.message)) leaveTwoFactor();
      setErrMsg(e.message || "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.background }}>
      <KeyboardAwareScrollView
        contentContainerStyle={styles.scroll}
        enableOnAndroid
        extraScrollHeight={24}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <Image source={require("../assets/images/tcg-logo-white.png")} style={styles.logo} resizeMode="fill" />
          <Text style={styles.title}>
            {twoFactor ? "Two-factor code" : mode === "login" ? "Welcome back" : "Create your account"}
          </Text>
          <Text style={styles.subtitle}>
            {twoFactor
              ? "Enter the 6-digit code from your authenticator app."
              : "Track your collection, build binders, and share your profile."}
          </Text>
        </View>

        {/* Card */}
        <View style={styles.card}>
          {twoFactor ? (
            <View style={styles.field}>
              <Text style={styles.label}>Code</Text>
              <TextInput
                value={code}
                onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                placeholderTextColor={COLORS.textMuted}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoFocus
                style={styles.input}
                returnKeyType="go"
                onSubmitEditing={onSubmit}
              />
            </View>
          ) : (
            <>
          {/* Username / Email */}
          <View style={styles.field}>
            <Text style={styles.label}>{mode === "login" ? "Username or Email" : "Username"}</Text>
            <TextInput
              ref={idRef}
              value={identifier}
              onChangeText={setIdentifier}
              placeholder={mode === "login" ? "username or email" : "username"}
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.input}
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => (mode === "register" ? emailRef.current?.focus() : pwRef.current?.focus())}
              textContentType={mode === "login" ? "username" : "username"}
            />
          </View>

          {/* Email (register only) */}
          {mode === "register" && (
            <View style={styles.field}>
              <Text style={styles.label}>Email</Text>
              <TextInput
                ref={emailRef}
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                placeholderTextColor={COLORS.textMuted}
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
                style={styles.input}
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => pwRef.current?.focus()}
                textContentType="emailAddress"
              />
            </View>
          )}

          {/* Password */}
          <View style={styles.field}>
            <Text style={styles.label}>Password</Text>
            <View style={{ position: "relative" }}>
              <TextInput
                ref={pwRef}
                value={pw}
                onChangeText={setPw}
                placeholder="••••••••"
                placeholderTextColor={COLORS.textMuted}
                secureTextEntry={!showPw}
                style={[styles.input, { paddingRight: 48 }]}
                returnKeyType="go"
                onSubmitEditing={onSubmit}
                textContentType={mode === "login" ? "password" : "newPassword"}
              />
              <Pressable onPress={() => setShowPw((s) => !s)} style={styles.eyeBtn}>
                <Text style={styles.eyeText}>{showPw ? "Hide" : "Show"}</Text>
              </Pressable>
            </View>
            {mode === "register" ? (
              <Text style={styles.hint}>Use at least 8 characters</Text>
            ) : (
              <Pressable onPress={() => router.push("/forgot-password")}>
                <Text style={styles.linkRight}>Forgot password?</Text>
              </Pressable>
            )}
          </View>

            </>
          )}

          {errMsg ? <Text style={styles.error}>{errMsg}</Text> : null}

          <Pressable
            onPress={onSubmit}
            disabled={!canSubmit || busy}
            style={({ pressed }) => [
              styles.cta,
              (!canSubmit || busy) && { opacity: 0.7 },
              pressed && { transform: [{ translateY: 1 }] },
            ]}
          >
            {busy ? <ActivityIndicator color="#fff" /> : (
              <Text style={styles.ctaText}>
                {twoFactor ? "Verify" : mode === "login" ? "Login" : "Create account"}
              </Text>
            )}
          </Pressable>

          {twoFactor ? (
            <View style={styles.switchRow}>
              <Pressable onPress={leaveTwoFactor}>
                <Text style={styles.switchLink}>Back to sign in</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.switchRow}>
              <Text style={styles.switchText}>
                {mode === "login" ? "No account?" : "Already have an account?"}
              </Text>
              <Pressable onPress={switchMode}>
                <Text style={styles.switchLink}>{mode === "login" ? "Register" : "Login"}</Text>
              </Pressable>
            </View>
          )}
        </View>

        <Text style={styles.footer}>By continuing, you agree to the Terms and Privacy Policy.</Text>
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingTop: 32, paddingBottom: 24, flexGrow: 1, justifyContent: "center" },
  header: { alignItems: "center", marginBottom: 16 },
  logo: { width: 250, height: 90, marginBottom: 10 },
  title: { color: COLORS.text, fontSize: 24, letterSpacing: 0.3, fontFamily: "Raleway_800ExtraBold" },
  subtitle: { marginTop: 6, color: COLORS.textSecondary, fontSize: 13.5, textAlign: "center", fontFamily: "Inter_400Regular" },
  card: { backgroundColor: COLORS.surface, borderColor: COLORS.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, padding: 16, gap: 12 },
  field: { gap: 8 },
  label: { color: COLORS.textSecondary, fontSize: 13, fontFamily: "Inter_600SemiBold" },
  input: {
    backgroundColor: COLORS.alt, color: COLORS.text, borderColor: COLORS.border, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 12, fontSize: 16, fontFamily: "Inter_400Regular",
  },
  eyeBtn: { position: "absolute", right: 8, top: 0, bottom: 0, justifyContent: "center", paddingHorizontal: 8 },
  eyeText: { color: COLORS.textMuted, fontFamily: "Inter_700Bold" },
  hint: { color: COLORS.textMuted, fontSize: 12, marginTop: 6, fontFamily: "Inter_400Regular" },
  linkRight: { color: COLORS.accentLight, fontSize: 12, fontFamily: "Inter_600SemiBold", alignSelf: "flex-end", marginTop: 6 },
  error: { color: COLORS.error, fontSize: 13, marginTop: -4, fontFamily: "Inter_600SemiBold" },
  cta: { backgroundColor: COLORS.accent, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 2 },
  ctaText: { color: "#fff", letterSpacing: 0.3, fontFamily: "Raleway_700Bold" },
  switchRow: { marginTop: 8, flexDirection: "row", justifyContent: "center", gap: 6 },
  switchText: { color: COLORS.textMuted, fontFamily: "Inter_400Regular" },
  switchLink: { color: COLORS.accentLight, fontFamily: "Inter_700Bold" },
  footer: { textAlign: "center", color: COLORS.textMuted, fontSize: 12, marginTop: 14, fontFamily: "Inter_400Regular" },
});
