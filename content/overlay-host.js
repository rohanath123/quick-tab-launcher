const OVERLAY_FRAME_ID = "qal-overlay-frame";
const OVERLAY_MESSAGE_SOURCE = "qal";
let overlayWantOpen = false;
let overlayFrameReady = false;

function overlayFrame() {
  return document.getElementById(OVERLAY_FRAME_ID);
}

function ensureOverlayFrame() {
  let frame = overlayFrame();
  if (frame) return frame;
  document.getElementById("qal-shadow-host-modal")?.remove();
  document.getElementById("qal-shadow-host")?.remove();
  frame = document.createElement("iframe");
  frame.id = OVERLAY_FRAME_ID;
  frame.src = browser.runtime.getURL("content/overlay-frame.html");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;inset:0;width:100%;height:100%;border:none;z-index:2147483647;background:transparent;color-scheme:none;visibility:hidden;pointer-events:none;";
  document.documentElement.append(frame);
  window.addEventListener("message", onOverlayFrameMessage);
  document.addEventListener("focusin", onPageFocusIn, true);
  return frame;
}

function sendOverlayFrameAction(action) {
  const frame = overlayFrame();
  if (!overlayFrameReady || !frame?.contentWindow) return;
  frame.contentWindow.postMessage({ source: OVERLAY_MESSAGE_SOURCE, action }, "*");
}

function setOverlayFrameOpen(open) {
  const frame = ensureOverlayFrame();
  frame.style.visibility = open ? "visible" : "hidden";
  frame.style.pointerEvents = open ? "auto" : "none";
  if (open) frame.focus();
}

function toggleOverlayFrame() {
  if (overlayWantOpen) {
    overlayWantOpen = false;
    setOverlayFrameOpen(false);
    sendOverlayFrameAction("close");
    return;
  }
  overlayWantOpen = true;
  setOverlayFrameOpen(true);
  sendOverlayFrameAction("open");
}

function onOverlayFrameMessage(event) {
  const frame = overlayFrame();
  if (!frame || event.source !== frame.contentWindow) return;
  if (event.data?.source !== OVERLAY_MESSAGE_SOURCE) return;
  if (event.data.action === "ready") {
    overlayFrameReady = true;
    if (overlayWantOpen) sendOverlayFrameAction("open");
  }
  if (event.data.action === "closed") {
    overlayWantOpen = false;
    setOverlayFrameOpen(false);
  }
}

function onPageFocusIn(event) {
  const frame = overlayFrame();
  if (!overlayWantOpen || !frame || event.target === frame) return;
  frame.focus();
}

function onOverlayHostMessage(message) {
  if (message.action === "toggle") toggleOverlayFrame();
  if (message.action === "close") {
    overlayWantOpen = false;
    setOverlayFrameOpen(false);
    sendOverlayFrameAction("close");
  }
}

function resetOverlayHost() {
  overlayWantOpen = false;
  overlayFrameReady = false;
  overlayFrame()?.remove();
}

if (typeof browser !== "undefined") {
  browser.runtime.onMessage.addListener(onOverlayHostMessage);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    ensureOverlayFrame,
    toggleOverlayFrame,
    onOverlayHostMessage,
    onOverlayFrameMessage,
    resetOverlayHost,
    OVERLAY_FRAME_ID,
  };
}
