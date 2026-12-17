import { CONDITION_INFO, LISTING_CONDITIONS, listingConditionFor } from "../utils/listingCondition";

test("there is a name and a badge colour for each listing condition, and for no other", () => {
  expect(Object.keys(CONDITION_INFO)).toEqual(LISTING_CONDITIONS);
  for (const code of LISTING_CONDITIONS) {
    expect(CONDITION_INFO[code].label).toBeTruthy();
    expect(CONDITION_INFO[code].color).toMatch(/^#[0-9a-f]{6}$/);
  }
});

test("reads every condition the app and the website save", () => {
  const saved = {
    near_mint: "NM", lightly_played: "LP", moderately_played: "MP", heavily_played: "HP", damaged: "DMG", // app
    mint: "M", played: "MP", poor: "DMG", // website
  };
  for (const [word, code] of Object.entries(saved)) expect(listingConditionFor(word)).toBe(code);
});

test("leaves a code as it is, and is null when there is no condition to give", () => {
  for (const code of LISTING_CONDITIONS) expect(listingConditionFor(code)).toBe(code);
  for (const none of [null, undefined, "", "PL", "sparkly", "constructor"]) expect(listingConditionFor(none)).toBeNull();
});
