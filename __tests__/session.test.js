import { AuthError, completeTwoFactorLogin, login, verifyEmail } from "../lib/authApi";
import { getFreshToken, signOut, storeSession } from "../lib/session";

const mockStore = new Map();
jest.mock("expo-secure-store", () => ({
  setItemAsync: async (key, value) => void mockStore.set(key, value),
  getItemAsync: async (key) => mockStore.get(key) ?? null,
  deleteItemAsync: async (key) => void mockStore.delete(key),
}));
jest.mock("../utils/getApiBase", () => ({ getApiBase: () => "http://gateway.test" }));

const jwt = (secondsFromNow) => {
  const exp = Math.floor(Date.now() / 1000) + secondsFromNow;
  return `x.${Buffer.from(JSON.stringify({ exp })).toString("base64url")}.y`;
};
const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const sent = (call) => ({ url: global.fetch.mock.calls[call][0], ...global.fetch.mock.calls[call][1] });

beforeEach(() => {
  mockStore.clear();
  global.fetch = jest.fn();
});

describe("auth over REST", () => {
  it("logs in with an e-mail address or a username, asking for the tokens", async () => {
    global.fetch.mockResolvedValue(answer({ accessToken: "a" }));
    await login({ identifier: " ash@example.test ", password: "p" });
    await login({ identifier: "ash", password: "p" });
    expect(sent(0).url).toBe("http://gateway.test/auth/login");
    expect(sent(0).headers["x-client-type"]).toBe("mobile");
    expect(JSON.parse(sent(0).body)).toEqual({ email: "ash@example.test", password: "p" });
    expect(JSON.parse(sent(1).body)).toEqual({ username: "ash", password: "p" });
  });

  it("finishes a 2FA login with the code and the pending token", async () => {
    global.fetch.mockResolvedValue(answer({ accessToken: "a" }));
    await completeTwoFactorLogin({ code: " 123456 ", pendingToken: "pending" });
    expect(sent(0).url).toBe("http://gateway.test/auth/2fa/challenge");
    expect(JSON.parse(sent(0).body)).toEqual({ token: "123456", pendingToken: "pending" });
  });

  it("rejects with the server's own message and status", async () => {
    global.fetch.mockResolvedValue(answer({ error: "Invalid credentials" }, 401));
    await expect(login({ identifier: "ash", password: "no" })).rejects.toMatchObject({
      message: "Invalid credentials",
      status: 401,
    });
  });

  it("says so when nothing answers", async () => {
    global.fetch.mockRejectedValue(new TypeError("Network request failed"));
    const failure = verifyEmail("t");
    await expect(failure).rejects.toBeInstanceOf(AuthError);
    await expect(failure).rejects.toMatchObject({ status: null });
  });
});

describe("the session", () => {
  it("uses a token that still has time left", async () => {
    const access = jwt(600);
    await storeSession({ accessToken: access, refreshToken: "r1" });
    expect(await getFreshToken()).toBe(access);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("renews an expiring token once for callers that ask together, and keeps the new pair", async () => {
    await storeSession({ accessToken: jwt(10), refreshToken: "r1" });
    const next = jwt(900);
    global.fetch.mockResolvedValue(answer({ accessToken: next, refreshToken: "r2" }));
    const tokens = await Promise.all([getFreshToken(), getFreshToken()]);
    expect(tokens).toEqual([next, next]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(sent(0).body)).toEqual({ refreshToken: "r1" });
    expect(mockStore.get("sb5_refresh_token")).toBe("r2");
  });

  it("forgets both tokens and revokes the refresh token on sign-out", async () => {
    await storeSession({ accessToken: "a", refreshToken: "r1" });
    global.fetch.mockResolvedValue(answer(null, 204));
    await signOut();
    expect(mockStore.size).toBe(0);
    expect(sent(0).url).toBe("http://gateway.test/auth/logout");
    expect(JSON.parse(sent(0).body)).toEqual({ refreshToken: "r1" });
  });

  it("is signed out here even when the server cannot be reached", async () => {
    await storeSession({ accessToken: "a", refreshToken: "r1" });
    global.fetch.mockRejectedValue(new TypeError("Network request failed"));
    await signOut();
    expect(mockStore.size).toBe(0);
  });

  it("does not bring tokens back when a renewal is under way at sign-out", async () => {
    await storeSession({ accessToken: jwt(10), refreshToken: "r1" });
    let finishRefresh;
    global.fetch
      .mockImplementationOnce(() => new Promise((resolve) => (finishRefresh = resolve)))
      .mockResolvedValue(answer(null, 204));
    const renewal = getFreshToken();
    while (!finishRefresh) await new Promise((resolve) => setTimeout(resolve, 0));
    const leaving = signOut();
    finishRefresh(answer({ accessToken: jwt(900), refreshToken: "r2" }));
    await Promise.all([renewal, leaving]);
    expect(mockStore.size).toBe(0);
    expect(JSON.parse(sent(1).body)).toEqual({ refreshToken: "r2" }); // the token that would have stayed good
  });
});
