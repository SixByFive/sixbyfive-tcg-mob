// lib/session.js
// The signed-in session: its two stored tokens, renewing them, and signing out. A refresh token works once, so all
// renewing goes through here and only one is ever under way.
import { clearRefreshToken, clearToken, getRefreshToken, getToken, setRefreshToken, setToken } from "./auth";
import { logout, refreshTokens } from "./authApi";
import { endPurchases } from "./purchases";

const RENEW_BEFORE_MS = 60_000;

/** The expiry of a JWT in milliseconds, or 0 when it cannot be read. */
function jwtExpMs(token) {
  try {
    const part = token.split(".")[1];
    if (!part) return 0;
    const { exp } = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    return typeof exp === "number" ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

/** Keeps the tokens of an answer from auth (login, register, refresh, password change). */
export async function storeSession({ accessToken, refreshToken } = {}) {
  if (accessToken) await setToken(accessToken);
  if (refreshToken) await setRefreshToken(refreshToken);
}

/** Forgets the tokens on this device only. */
export async function clearSession() {
  await clearToken();
  await clearRefreshToken();
}

let renewing = null;

async function renew() {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;
  try {
    const tokens = await refreshTokens(refreshToken);
    await storeSession(tokens);
    return tokens.accessToken ?? null;
  } catch {
    return null;
  }
}

/** The access token, renewed first when it has expired or is about to. Null when signed out. */
export async function getFreshToken() {
  const token = await getToken();
  if (!token) return null;
  const expires = jwtExpMs(token);
  if (!expires || Date.now() < expires - RENEW_BEFORE_MS) return token;
  if (!renewing) {
    renewing = renew().finally(() => {
      renewing = null;
    });
  }
  return (await renewing) ?? token;
}

/** Signs out: forgets the tokens here and revokes the refresh token on the server. Never rejects. */
export async function signOut() {
  if (renewing) await renewing; // or it could store new tokens after they were cleared
  const accessToken = await getToken();
  const refreshToken = await getRefreshToken();
  await clearSession();
  await endPurchases(); // the next person to sign in must not buy as this one
  if (!refreshToken) return;
  try {
    await logout({ accessToken, refreshToken });
  } catch {
    // the server is unreachable or no longer knows the token: the device is signed out either way
  }
}
