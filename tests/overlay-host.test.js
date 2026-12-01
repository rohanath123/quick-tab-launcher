import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.browser = {
  runtime: {
    getURL: (path) => `https://extension.test/${path}`,
    onMessage: { addListener: vi.fn() },
  },
};

const {
  toggleOverlayFrame,
  onOverlayHostMessage,
  onOverlayFrameMessage,
  resetOverlayHost,
  OVERLAY_FRAME_ID,
} = require("../content/overlay-host.js");

function mockFrameWindow(frame) {
  const postMessage = vi.fn();
  Object.defineProperty(frame, "contentWindow", { value: { postMessage }, configurable: true });
  return postMessage;
}

describe("overlay-host", () => {
  beforeEach(() => {
    resetOverlayHost();
  });

  afterEach(() => {
    resetOverlayHost();
  });

  it("shows the extension iframe and opens the bar after the frame is ready", () => {
    onOverlayHostMessage({ action: "toggle" });
    const frame = document.getElementById(OVERLAY_FRAME_ID);
    expect(frame.style.visibility).toBe("visible");
    expect(frame.src).toContain("content/overlay-frame.html");
    const postMessage = mockFrameWindow(frame);
    onOverlayFrameMessage({
      source: frame.contentWindow,
      data: { source: "qal", action: "ready" },
    });
    expect(postMessage).toHaveBeenCalledWith({ source: "qal", action: "open" }, "*");
  });

  it("hides the iframe when toggled closed or when the frame says it closed", () => {
    onOverlayHostMessage({ action: "toggle" });
    const frame = document.getElementById(OVERLAY_FRAME_ID);
    const postMessage = mockFrameWindow(frame);
    onOverlayFrameMessage({
      source: frame.contentWindow,
      data: { source: "qal", action: "ready" },
    });
    toggleOverlayFrame();
    expect(frame.style.visibility).toBe("hidden");
    expect(postMessage).toHaveBeenCalledWith({ source: "qal", action: "close" }, "*");
    frame.style.visibility = "visible";
    onOverlayFrameMessage({
      source: frame.contentWindow,
      data: { source: "qal", action: "closed" },
    });
    expect(frame.style.visibility).toBe("hidden");
  });

  it("closes the frame on a close message", () => {
    onOverlayHostMessage({ action: "toggle" });
    onOverlayHostMessage({ action: "close" });
    expect(document.getElementById(OVERLAY_FRAME_ID).style.visibility).toBe("hidden");
  });

  it("returns focus to the frame when the page steals it", () => {
    onOverlayHostMessage({ action: "toggle" });
    const frame = document.getElementById(OVERLAY_FRAME_ID);
    const focus = vi.spyOn(frame, "focus");
    document.body.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(focus).toHaveBeenCalled();
    focus.mockClear();
    frame.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(focus).not.toHaveBeenCalled();
  });
});
