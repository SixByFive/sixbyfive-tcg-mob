import { pickPictureSize, reportScan, ScanError, scanPhoto } from "../utils/scanApi";

jest.mock("expo-file-system/legacy", () => ({
  uploadAsync: jest.fn(),
  FileSystemUploadType: { BINARY_CONTENT: 0 },
}));
jest.mock("../lib/session", () => ({ getFreshToken: jest.fn() }));
jest.mock("../utils/getApiBase", () => ({ getApiBase: () => "http://gateway.test/" }));

const FileSystem = require("expo-file-system/legacy");
const { getFreshToken } = require("../lib/session");

beforeEach(() => {
  getFreshToken.mockResolvedValue("t");
  FileSystem.uploadAsync.mockReset();
});

const answer = (status, body) => FileSystem.uploadAsync.mockResolvedValue({ status, body });
const failure = () => scanPhoto("file:///p.jpg").catch((e) => e);

describe("scanPhoto", () => {
  it("sends the file as the body with the session token, and gives the matches", async () => {
    answer(200, JSON.stringify({ matches: [{ cardId: "sv01-001", score: 0.9 }] }));
    await expect(scanPhoto("file:///p.jpg")).resolves.toEqual({ matches: [{ cardId: "sv01-001", score: 0.9 }], scanId: null, quota: null });
    expect(FileSystem.uploadAsync).toHaveBeenCalledWith("http://gateway.test/scan", "file:///p.jpg", {
      httpMethod: "POST",
      uploadType: 0,
      headers: { "content-type": "image/jpeg", authorization: "Bearer t" },
    });
  });

  it("passes on the day's quota, and says so when the daily limit stops a scan", async () => {
    answer(200, JSON.stringify({ matches: [], quota: { used: 3, limit: 50 } }));
    await expect(scanPhoto("file:///p.jpg")).resolves.toMatchObject({ quota: { used: 3, limit: 50 } });
    answer(429, JSON.stringify({ code: "daily_limit", error: "You've used your 50 scans for today.", quota: { used: 50, limit: 50 } }));
    expect(await failure()).toMatchObject({ status: 429, message: "You've used your 50 scans for today.", quota: { used: 50, limit: 50 } });
    answer(429, "{}"); // the per-minute limit keeps its own words
    expect(await failure()).toMatchObject({ message: expect.stringMatching(/Too many/), quota: null });
  });

  it("allows the photo to be kept only when told to", async () => {
    answer(200, JSON.stringify({ matches: [], scanId: "abc" }));
    await expect(scanPhoto("file:///p.jpg", { share: true })).resolves.toMatchObject({ matches: [], scanId: "abc" });
    expect(FileSystem.uploadAsync.mock.calls[0][2].headers["x-scan-share"]).toBe("1");
  });

  it("says what went wrong in words fit to show", async () => {
    answer(429, "{}");
    expect(await failure()).toMatchObject({ status: 429, message: expect.stringMatching(/Too many/) });
    answer(400, JSON.stringify({ error: "The photo is too dark to read." }));
    expect(await failure()).toMatchObject({ status: 400, message: "The photo is too dark to read." });
    answer(502, "<html>");
    expect(await failure()).toBeInstanceOf(ScanError);
    answer(200, "<html>");
    expect((await failure()).message).toMatch(/could not be read/);
    FileSystem.uploadAsync.mockRejectedValue(new Error("offline"));
    expect((await failure()).message).toMatch(/Could not reach/);
  });

  it("does not upload when signed out", async () => {
    getFreshToken.mockResolvedValue(null);
    expect((await failure()).status).toBe(401);
    expect(FileSystem.uploadAsync).not.toHaveBeenCalled();
  });
});

describe("reportScan", () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({ status: 204 });
  });

  it("sends the added card for a kept scan", async () => {
    await reportScan("abc", "sv01-001");
    expect(global.fetch).toHaveBeenCalledWith("http://gateway.test/scan/abc/outcome", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer t" },
      body: JSON.stringify({ cardId: "sv01-001" }),
    });
  });

  it("does nothing for a scan that was not kept, and ignores failures", async () => {
    await reportScan(null, "sv01-001");
    expect(global.fetch).not.toHaveBeenCalled();
    global.fetch.mockRejectedValue(new Error("offline"));
    await expect(reportScan("abc", null)).resolves.toBeUndefined();
  });
});

describe("pickPictureSize", () => {
  it("takes the smallest 4:3 size that is big enough", () => {
    expect(pickPictureSize(["4000x3000", "1920x1080", "1600x1200", "640x480", "1280x960"])).toBe("1280x960");
    expect(pickPictureSize(["3000x4000", "1200x1600"])).toBe("1200x1600");
  });

  it("leaves the default when none fits", () => {
    expect(pickPictureSize(["640x480", "1920x1080", "Photo", "High"])).toBeUndefined();
    expect(pickPictureSize(undefined)).toBeUndefined();
  });
});
