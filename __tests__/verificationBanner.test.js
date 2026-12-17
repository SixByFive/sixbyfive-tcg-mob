// The "Verify your email" banner on Home: its Resend link asks auth to mail a new link, without leaving the screen.
import { router } from "expo-router";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import VerificationBanner from "../components/home/VerificationBanner";

// plain stand-ins: this preset's mock of React Native's Text throws when rendered
jest.mock("react-native", () => ({
  Pressable: "Pressable",
  Text: "Text",
  View: "View",
  StyleSheet: { create: (styles) => styles },
}));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));
jest.mock("../lib/session", () => ({ getFreshToken: async () => "tok" }));
jest.mock("../utils/getApiBase", () => ({ getApiBase: () => "http://gateway.test" }));

const answer = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const shown = (tree) => JSON.stringify(tree.toJSON());
const link = (tree) =>
  tree.root.findAll((n) => n.props.accessibilityRole === "button" && typeof n.props.onPress === "function")[0];
const press = (tree) =>
  act(async () => {
    link(tree).props.onPress();
  });

function render(props) {
  let tree;
  act(() => {
    tree = TestRenderer.create(<VerificationBanner {...props} />);
  });
  return tree;
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  global.fetch = jest.fn().mockResolvedValue(answer({ message: "Verification email sent" }));
});
afterEach(() => jest.useRealTimers());

describe("verification banner", () => {
  it("sends a new verification email and stays on Home", async () => {
    const tree = render();
    await press(tree);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, request] = global.fetch.mock.calls[0];
    expect(url).toBe("http://gateway.test/auth/email/resend");
    expect(request.method).toBe("POST");
    expect(request.headers.Authorization).toBe("Bearer tok");
    expect(router.push).not.toHaveBeenCalled();
    expect(shown(tree)).toContain("Check your inbox");
  });

  it("does not send a second one while the first is on its way", async () => {
    let finish;
    global.fetch = jest.fn(() => new Promise((resolve) => (finish = resolve)));
    const tree = render();
    await press(tree);
    await press(tree);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(shown(tree)).toContain("Sending");
    await act(async () => finish(answer({})));
  });

  it("can be sent again after a minute, not before", async () => {
    const tree = render();
    await press(tree);
    await press(tree);
    expect(global.fetch).toHaveBeenCalledTimes(1);

    act(() => jest.advanceTimersByTime(60000));
    expect(shown(tree)).toContain("Resend");
    await press(tree);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("says why it could not be sent, and lets the user try again", async () => {
    global.fetch.mockResolvedValueOnce(answer({ error: "Mail is down" }, 500));
    const onVerified = jest.fn();
    const tree = render({ onVerified });
    await press(tree);

    expect(shown(tree)).toContain("Mail is down");
    expect(onVerified).not.toHaveBeenCalled();
    await press(tree);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(shown(tree)).not.toContain("Mail is down");
  });

  it("asks Home to reload the user when the address turns out to be verified already", async () => {
    global.fetch.mockResolvedValueOnce(answer({ error: "Email is already verified" }, 400));
    const onVerified = jest.fn();
    const tree = render({ onVerified });
    await press(tree);

    expect(onVerified).toHaveBeenCalledTimes(1);
    expect(shown(tree)).toContain("Email is already verified");
  });
});
