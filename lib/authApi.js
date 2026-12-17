// lib/authApi.js
// The app's calls to auth: REST routes on the gateway, /auth/... (gateway: apps/gateway/src/rest/authProxy.js, which passes
// them on to auth-service). `x-client-type: mobile` asks for the tokens in the answer; the app uses no cookies.
//
// Each function resolves with the JSON the route answered (an empty object when it answered with none) and rejects with an
// AuthError: a message fit to show (the route's own `error` when it sent one) and the HTTP `status`, null when nothing
// answered. To sign in, out or renew a session use lib/session, which also keeps the stored tokens right.
import { getApiBase } from "../utils/getApiBase";

const REQUEST_TIMEOUT_MS = 20000;

export class AuthError extends Error {
  constructor(message, { status = null } = {}) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

async function call(method, path, { body, accessToken } = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  const headers = { "x-client-type": "mobile" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  try {
    let res;
    let payload = null;
    try {
      res = await fetch(`${String(getApiBase()).replace(/\/+$/, "")}/auth${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
      payload = await res.json().catch(() => null); // a 204, or an answer that is not JSON
    } catch {
      throw new AuthError(
        timedOut ? "The server took too long to answer. Please try again." : "Could not reach the server. Please try again.",
      );
    }
    if (!res.ok) {
      throw new AuthError(
        typeof payload?.error === "string" && payload.error ? payload.error : `Request failed (${res.status})`,
        { status: res.status },
      );
    }
    return payload && typeof payload === "object" ? payload : {};
  } finally {
    clearTimeout(timer);
  }
}

const code6 = (code) => String(code ?? "").trim();

/* ----------------------------- Sessions ----------------------------- */

/**
 * Logs in with a username or an e-mail address. Resolves with { accessToken, refreshToken, user }, or with
 * { requiresTwoFactor: true, pendingToken } when the account has 2FA: go on with completeTwoFactorLogin.
 */
export function login({ identifier, password }) {
  const who = String(identifier ?? "").trim();
  return call("POST", "/login", { body: who.includes("@") ? { email: who, password } : { username: who, password } });
}

/** The 2FA code that finishes a login which answered requiresTwoFactor. Resolves with { accessToken, refreshToken, user }. */
export function completeTwoFactorLogin({ code, pendingToken }) {
  return call("POST", "/2fa/challenge", { body: { token: code6(code), pendingToken } });
}

/** Creates an account. Resolves with { accessToken, refreshToken, user }. */
export function register({ username, email, password }) {
  return call("POST", "/register", { body: { username, email, password } });
}

/** Exchanges a refresh token for new tokens; the old one stops working. */
export function refreshTokens(refreshToken) {
  return call("POST", "/refresh", { body: { refreshToken } });
}

/** Revokes the refresh token on the server. */
export function logout({ accessToken, refreshToken }) {
  return call("POST", "/logout", { accessToken, body: { refreshToken } });
}

/* ------------------------------ E-mail ------------------------------ */

/** Confirms an e-mail address with the token from the link that was mailed. */
export function verifyEmail(token) {
  return call("POST", "/email/verify", { body: { token } });
}

/** Mails a new verification link to the signed-in account. Answers 400 when its address is already verified. */
export function resendVerification(accessToken) {
  return call("POST", "/email/resend", { accessToken });
}

/** Changes the e-mail address of the account; the new address must be verified again. */
export function changeEmail({ accessToken, email, password }) {
  return call("PUT", "/email", { accessToken, body: { email, password } });
}

/* ----------------------------- Passwords ----------------------------- */

/** Mails a reset link, if there is an account with this address. Always answers the same, so it tells nothing about who has one. */
export function requestPasswordReset(email) {
  return call("POST", "/password/forgot", { body: { email } });
}

/** Sets a new password with the token from the reset link. Every session of the account is ended. */
export function resetPassword({ token, password }) {
  return call("POST", "/password/reset", { body: { token, password } });
}

/** Changes the password. Every session of the account is ended and new tokens are answered: store them. */
export function changePassword({ accessToken, currentPassword, newPassword }) {
  return call("PUT", "/password", { accessToken, body: { currentPassword, newPassword } });
}

/* ---------------------------- Two-factor ---------------------------- */

/** Starts setting up 2FA. Resolves with { otpauthUrl, qrCodeDataURL }; it is on once confirmTwoFactorSetup has a good code. */
export function startTwoFactorSetup(accessToken) {
  return call("POST", "/2fa/setup", { accessToken });
}

/** Confirms the setup with the first code of the authenticator app, which turns 2FA on. */
export function confirmTwoFactorSetup({ accessToken, code }) {
  return call("POST", "/2fa/verify", { accessToken, body: { token: code6(code) } });
}

/** Turns 2FA off. It takes a current code from the authenticator app. */
export function disableTwoFactor({ accessToken, code }) {
  return call("DELETE", "/2fa", { accessToken, body: { token: code6(code) } });
}
