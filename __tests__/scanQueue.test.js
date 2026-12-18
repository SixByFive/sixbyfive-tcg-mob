import { createLimiter, groupForAdd } from "../utils/scanQueue";
import { getScanShare, setScanShare } from "../utils/scanShare";

jest.mock("expo-secure-store", () => {
  const stored = new Map();
  return {
    getItemAsync: jest.fn(async (key) => stored.get(key) ?? null),
    setItemAsync: jest.fn(async (key, value) => void stored.set(key, value)),
  };
});

const card = (id) => ({ id, name: id });
const item = (key, ...ids) => ({ key, chosen: 0, options: ids.map((id) => ({ card: card(id), score: 1 })) });

describe("groupForAdd", () => {
  it("counts photos of the same card and variant together, using the picked match", () => {
    const groups = groupForAdd([item(1, "a"), item(2, "a"), { ...item(3, "a", "b"), chosen: 1 }, { key: 4 }]);
    expect(groups.map((g) => [g.cardId, g.quantity, g.items.map((i) => i.key)])).toEqual([
      ["a", 2, [1, 2]],
      ["b", 1, [3]],
    ]);
  });
});

describe("createLimiter", () => {
  it("runs no more than allowed at once, and carries on after a failure", async () => {
    const limit = createLimiter(2);
    let running = 0;
    let most = 0;
    const job = (fail) => async () => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      if (fail) throw new Error("no");
      return "ok";
    };
    const results = await Promise.allSettled([limit(job(true)), limit(job()), limit(job()), limit(job())]);
    expect(most).toBe(2);
    expect(results.map((r) => r.status)).toEqual(["rejected", "fulfilled", "fulfilled", "fulfilled"]);
  });
});

describe("scan photo sharing", () => {
  it("is not asked until chosen, and is kept per user", async () => {
    await expect(getScanShare("u1")).resolves.toBeNull();
    await setScanShare("u1", true);
    await setScanShare("u:2", false);
    await expect(getScanShare("u1")).resolves.toBe(true);
    await expect(getScanShare("u:2")).resolves.toBe(false);
    await expect(getScanShare("u3")).resolves.toBeNull();
  });
});

describe("scan strip states", () => {
  const { stateOf } = require("../components/scan/ScanStrip");
  const done = (score) => ({ status: "done", chosen: 0, options: [{ card: card("a"), score }] });

  it("says whether a card is being identified, matched, to check, or failed", () => {
    expect(stateOf({ status: "matching" })).toBe("matching");
    expect(stateOf({ status: "failed" })).toBe("failed");
    expect(stateOf(done(0.9))).toBe("matched");
    expect(stateOf(done(0.5))).toBe("check");
  });
});
