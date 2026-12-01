import { describe, it, expect, vi, beforeEach } from "vitest";
import { createBrowserMock, loadBackground } from "./helpers/load-background.js";
const { QAL_CONFIG } = require("../src/search-utils.js");
const { CONFIG_STORAGE_KEY } = require("../src/config-storage.js");

describe("background.js - command listener", () => {
  let browserMock;
  let commandListener;

  beforeEach(() => {
    browserMock = createBrowserMock();
    ({ commandListener } = loadBackground(browserMock));
  });

  it("sends toggle message to active tab on toggle-launcher command", async () => {
    const activeTab = { id: 42, url: "https://example.com" };
    browserMock.tabs.query.mockResolvedValue([activeTab]);

    await commandListener("toggle-launcher");

    expect(browserMock.tabs.query).toHaveBeenCalledWith({
      active: true,
      currentWindow: true,
    });
    expect(browserMock.tabs.sendMessage).toHaveBeenCalledWith(42, {
      action: "toggle",
    });
  });

  it("ignores non-toggle commands", async () => {
    await commandListener("some-other-command");
    expect(browserMock.tabs.query).not.toHaveBeenCalled();
  });

  it("handles sendMessage failure gracefully on unsupported pages", async () => {
    browserMock.tabs.query.mockResolvedValue([{ id: 10, url: "https://example.com" }]);
    browserMock.tabs.sendMessage.mockRejectedValue(
      new Error("Could not establish connection"),
    );

    await expect(commandListener("toggle-launcher")).resolves.toBeUndefined();
  });
});

describe("background.js - browserAction click", () => {
  let browserMock;
  let browserActionListener;

  beforeEach(() => {
    browserMock = createBrowserMock();
    ({ browserActionListener } = loadBackground(browserMock));
  });

  it("sends toggle message to active tab on icon click", async () => {
    const activeTab = { id: 7, url: "https://example.com" };
    browserMock.tabs.query.mockResolvedValue([activeTab]);

    await browserActionListener();

    expect(browserMock.tabs.query).toHaveBeenCalledWith({
      active: true,
      currentWindow: true,
    });
    expect(browserMock.tabs.sendMessage).toHaveBeenCalledWith(7, {
      action: "toggle",
    });
  });

  it("handles click failure gracefully on unsupported pages", async () => {
    browserMock.tabs.query.mockResolvedValue([{ id: 5, url: "https://example.com" }]);
    browserMock.tabs.sendMessage.mockRejectedValue(
      new Error("Could not establish connection"),
    );

    await expect(browserActionListener()).resolves.toBeUndefined();
  });
});

describe("background.js - isPrivilegedUrl", () => {
  beforeEach(() => {
    const browserMock = createBrowserMock();
    loadBackground(browserMock);
  });

  it("returns true for about: URLs", () => {
    expect(globalThis.isPrivilegedUrl("about:config")).toBe(true);
    expect(globalThis.isPrivilegedUrl("about:blank")).toBe(true);
  });

  it("returns true for moz-extension: URLs", () => {
    expect(
      globalThis.isPrivilegedUrl("moz-extension://fake-id/page.html"),
    ).toBe(true);
  });

  it("returns true for file: URLs", () => {
    expect(globalThis.isPrivilegedUrl("file:///home/user/doc.html")).toBe(true);
  });

  it("returns true for chrome: URLs", () => {
    expect(globalThis.isPrivilegedUrl("chrome://newtab")).toBe(true);
  });

  it("returns true for resource: URLs", () => {
    expect(globalThis.isPrivilegedUrl("resource://gre/")).toBe(true);
  });

  it("returns true for data: URLs", () => {
    expect(globalThis.isPrivilegedUrl("data:text/html,<h1>Hi</h1>")).toBe(true);
  });

  it("returns false for https: URLs", () => {
    expect(globalThis.isPrivilegedUrl("https://example.com")).toBe(false);
  });

  it("returns false for http: URLs", () => {
    expect(globalThis.isPrivilegedUrl("http://localhost:3000")).toBe(false);
  });

  it("returns true for undefined", () => {
    expect(globalThis.isPrivilegedUrl(undefined)).toBe(true);
  });

  it("returns true for null", () => {
    expect(globalThis.isPrivilegedUrl(null)).toBe(true);
  });

  it("returns true for empty string", () => {
    expect(globalThis.isPrivilegedUrl("")).toBe(true);
  });
});

describe("background.js - toolbar popup", () => {
  it("clears the toolbar popup so clicks use the overlay", () => {
    const browserMock = createBrowserMock();
    loadBackground(browserMock);
    expect(browserMock.browserAction.setPopup).toHaveBeenCalledWith({ popup: "" });
  });
});

describe("background.js - storage.onChanged listener", () => {
  let browserMock;

  beforeEach(() => {
    browserMock = createBrowserMock();
  });

  afterEach(() => {
    delete globalThis.browser;
  });

  it("updates QAL_CONFIG when storage changes with config key", async () => {
    loadBackground(browserMock);
    await new Promise((r) => setTimeout(r, 0));

    const storageListener =
      browserMock.storage.onChanged.addListener.mock.calls[0][0];

    storageListener(
      { [CONFIG_STORAGE_KEY]: { newValue: { MAX_TAB_RESULTS: 20 } } },
      "local",
    );

    expect(QAL_CONFIG.MAX_TAB_RESULTS).toBe(20);
  });

  it("ignores storage changes from non-local area", async () => {
    loadBackground(browserMock);
    await new Promise((r) => setTimeout(r, 0));

    const original = QAL_CONFIG.MAX_TAB_RESULTS;
    const storageListener =
      browserMock.storage.onChanged.addListener.mock.calls[0][0];

    storageListener(
      { [CONFIG_STORAGE_KEY]: { newValue: { MAX_TAB_RESULTS: 99 } } },
      "sync",
    );

    expect(QAL_CONFIG.MAX_TAB_RESULTS).toBe(original);
  });
});

describe("background.js - shortcut on pages without the overlay (N1)", () => {
  let browserMock;
  let commandListener;
  let tabActivatedListener;

  beforeEach(() => {
    browserMock = createBrowserMock();
    ({ commandListener, tabActivatedListener } = loadBackground(browserMock));
  });

  it("opens a centered window on a privileged tab without switching", async () => {
    browserMock.tabs.get.mockResolvedValue({ id: 5, url: "about:newtab" });
    await tabActivatedListener({ tabId: 5 });

    await commandListener("toggle-launcher");

    expect(browserMock.browserAction.openPopup).not.toHaveBeenCalled();
    expect(browserMock.tabs.update).not.toHaveBeenCalled();
    expect(browserMock.tabs.sendMessage).not.toHaveBeenCalled();
    expect(browserMock.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "moz-extension://fake-id/popup/popup.html",
        type: "popup",
        width: 640,
        height: 480,
      }),
    );
  });

  it("opens a centered launcher window when the active tab is privileged", async () => {
    browserMock.tabs.query.mockResolvedValue([{ id: 5, url: "about:newtab" }]);

    await commandListener("toggle-launcher");

    expect(browserMock.browserAction.openPopup).not.toHaveBeenCalled();
    expect(browserMock.tabs.sendMessage).not.toHaveBeenCalled();
    expect(browserMock.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "moz-extension://fake-id/popup/popup.html",
        type: "popup",
      }),
    );
  });

  it("places the window from cached bounds", async () => {
    browserMock.tabs.get.mockResolvedValue({ id: 5, url: "about:newtab" });
    await tabActivatedListener({ tabId: 5 });
    await vi.waitFor(() => expect(browserMock.windows.getCurrent).toHaveBeenCalled());

    await commandListener("toggle-launcher");

    expect(browserMock.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({ type: "popup", left: 320, top: 107 }),
    );
  });

  it("logs when the centered window cannot be opened", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    browserMock.tabs.query.mockResolvedValue([{ id: 5, url: "about:newtab" }]);
    browserMock.windows.getCurrent.mockRejectedValue(new Error("no window"));
    browserMock.windows.create.mockRejectedValue(new Error("blocked"));

    await commandListener("toggle-launcher");

    expect(log).toHaveBeenCalledWith(
      "Quick TAB Launcher: overlay window failed",
      "blocked",
    );
    log.mockRestore();
  });

  it("does nothing when there is no active tab", async () => {
    browserMock.tabs.query.mockResolvedValue([]);
    await commandListener("toggle-launcher");
    expect(browserMock.tabs.sendMessage).not.toHaveBeenCalled();
    expect(browserMock.windows.create).not.toHaveBeenCalled();
  });

  it("messages the content script on a normal tab", async () => {
    browserMock.tabs.query.mockResolvedValue([{ id: 6, url: "https://a.com" }]);

    await commandListener("toggle-launcher");

    expect(browserMock.browserAction.openPopup).not.toHaveBeenCalled();
    expect(browserMock.windows.create).not.toHaveBeenCalled();
    expect(browserMock.tabs.sendMessage).toHaveBeenCalledWith(6, {
      action: "toggle",
    });
  });

  it("injects the launcher into tabs opened before install, then retries", async () => {
    browserMock.tabs.query.mockResolvedValue([{ id: 7, url: "https://example.com" }]);
    browserMock.tabs.sendMessage
      .mockRejectedValueOnce(new Error("Receiving end does not exist"))
      .mockResolvedValueOnce(undefined);

    await commandListener("toggle-launcher");

    expect(browserMock.tabs.executeScript).toHaveBeenCalledWith(7, {
      file: "content/overlay-host.js",
    });
    expect(browserMock.tabs.sendMessage).toHaveBeenCalledTimes(2);
  });

  it("does not inject when the content script answers", async () => {
    browserMock.tabs.query.mockResolvedValue([{ id: 7, url: "https://example.com" }]);
    await commandListener("toggle-launcher");
    expect(browserMock.tabs.executeScript).not.toHaveBeenCalled();
  });

  it("treats the add-ons site as a page without the overlay", () => {
    expect(globalThis.isPrivilegedUrl("https://addons.mozilla.org/it/")).toBe(
      true,
    );
    expect(globalThis.isPrivilegedUrl("https://mozilla.org/")).toBe(false);
  });
});

describe("background.js - toolbar title shows the shortcut (N2)", () => {
  it("sets the title with the current shortcut", async () => {
    const browserMock = createBrowserMock();
    loadBackground(browserMock);
    await vi.waitFor(() =>
      expect(browserMock.browserAction.setTitle).toHaveBeenCalledWith({
        title: "Quick Tab Launcher (Ctrl+Shift+Space)",
      }),
    );
  });

  it("falls back to the plain name when no shortcut is set", async () => {
    const browserMock = createBrowserMock();
    browserMock.commands.getAll.mockResolvedValue([
      { name: "toggle-launcher", shortcut: "" },
    ]);
    loadBackground(browserMock);
    await vi.waitFor(() =>
      expect(browserMock.browserAction.setTitle).toHaveBeenCalledWith({
        title: "Quick Tab Launcher",
      }),
    );
  });
});

describe("background.js - panel messages", () => {
  let browserMock;
  let messageListener;

  beforeEach(() => {
    browserMock = createBrowserMock();
    ({ messageListener } = loadBackground(browserMock));
  });

  it("open-options opens the settings page (S6)", () => {
    messageListener({ action: "open-options" }, { tab: { id: 1 } }, vi.fn());
    expect(browserMock.runtime.openOptionsPage).toHaveBeenCalled();
  });

  it("get-recent-tabs leaves out the tab the panel is open on (A2)", async () => {
    globalThis.getRecentTabs = vi.fn().mockResolvedValue({});
    const sendResponse = vi.fn();
    messageListener(
      { action: "get-recent-tabs" },
      { tab: { id: 42 } },
      sendResponse,
    );
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalled());
    expect(globalThis.getRecentTabs).toHaveBeenCalledWith(42);
    delete globalThis.getRecentTabs;
  });

  it("get-recent-tabs from the popup uses the active tab", async () => {
    globalThis.getRecentTabs = vi.fn().mockResolvedValue({});
    browserMock.tabs.query.mockResolvedValue([{ id: 8 }]);
    const sendResponse = vi.fn();
    messageListener({ action: "get-recent-tabs" }, {}, sendResponse);
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalled());
    expect(globalThis.getRecentTabs).toHaveBeenCalledWith(8);
    delete globalThis.getRecentTabs;
  });
});

describe("background.js - overlay fallback", () => {
  it("opens a centered window when the page cannot host the overlay", async () => {
    const browserMock = createBrowserMock();
    const { commandListener } = loadBackground(browserMock);
    browserMock.tabs.query.mockResolvedValue([{ id: 7, url: "https://example.com" }]);
    browserMock.tabs.sendMessage.mockRejectedValue(new Error("fail"));
    browserMock.tabs.executeScript.mockRejectedValue(new Error("blocked"));
    await commandListener("toggle-launcher");
    expect(browserMock.windows.create).toHaveBeenCalled();
  });

  it("ignores focus leaving all Firefox windows", async () => {
    const browserMock = createBrowserMock();
    loadBackground(browserMock);
    const onFocus = browserMock.windows.onFocusChanged.addListener.mock.calls[0][0];
    await onFocus(-1);
    expect(browserMock.tabs.query).not.toHaveBeenCalled();
  });

  it("refreshes context for the active tab of a focused window", async () => {
    const browserMock = createBrowserMock();
    loadBackground(browserMock);
    browserMock.tabs.query.mockResolvedValue([{ id: 9, url: "https://example.com" }]);
    const onFocus = browserMock.windows.onFocusChanged.addListener.mock.calls[0][0];
    await onFocus(3);
    expect(browserMock.tabs.get).toHaveBeenCalledWith(9);
  });

  it("skips context refresh when the focused window has no active tab", async () => {
    const browserMock = createBrowserMock();
    loadBackground(browserMock);
    browserMock.tabs.query.mockResolvedValue([{}]);
    const onFocus = browserMock.windows.onFocusChanged.addListener.mock.calls[0][0];
    await onFocus(3);
    expect(browserMock.tabs.get).not.toHaveBeenCalled();
  });

  it("refreshes when the active tab's url changes", async () => {
    const browserMock = createBrowserMock();
    const { tabUpdatedListener } = loadBackground(browserMock);
    browserMock.tabs.query.mockResolvedValue([{ id: 42 }]);
    await tabUpdatedListener(42, { url: "https://changed.com" });
    expect(browserMock.tabs.get).toHaveBeenCalledWith(42);
  });

  it("ignores tab updates that are not a url change or not the active tab", async () => {
    const browserMock = createBrowserMock();
    const { tabUpdatedListener } = loadBackground(browserMock);
    await tabUpdatedListener(1, {});
    browserMock.tabs.query.mockResolvedValue([{ id: 2 }]);
    await tabUpdatedListener(1, { url: "https://other.com" });
    expect(browserMock.tabs.get).not.toHaveBeenCalled();
  });

  it("keeps going when the active tab disappears", async () => {
    const browserMock = createBrowserMock();
    const { tabActivatedListener } = loadBackground(browserMock);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    browserMock.tabs.get.mockRejectedValue(new Error("gone"));
    browserMock.windows.getCurrent.mockRejectedValue(new Error("no window"));
    await tabActivatedListener({ tabId: 8 });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("uses default window size when cached bounds omit width and height", async () => {
    const browserMock = createBrowserMock();
    const { commandListener, tabActivatedListener } = loadBackground(browserMock);
    browserMock.windows.getCurrent.mockResolvedValue({ left: 10, top: 20 });
    browserMock.tabs.get.mockResolvedValue({ id: 5, url: "about:newtab" });
    await tabActivatedListener({ tabId: 5 });
    await commandListener("toggle-launcher");
    expect(browserMock.windows.create).toHaveBeenCalledWith(
      expect.objectContaining({ left: 10, top: 20 }),
    );
  });
});

describe("background.js - welcome page on first install (B1)", () => {
  function load() {
    const browserMock = createBrowserMock();
    browserMock.runtime.onInstalled = { addListener: vi.fn() };
    browserMock.runtime.getURL = vi.fn((p) => `moz-extension://id/${p}`);
    loadBackground(browserMock);
    const onInstalled =
      browserMock.runtime.onInstalled.addListener.mock.calls[0][0];
    return { browserMock, onInstalled };
  }

  it("opens the welcome page after a new install", async () => {
    const { browserMock, onInstalled } = load();
    await onInstalled({ reason: "install" });
    expect(browserMock.tabs.create).toHaveBeenCalledWith({
      url: "moz-extension://id/welcome/welcome.html",
    });
  });

  it("stays quiet on updates and browser updates", async () => {
    const { browserMock, onInstalled } = load();
    await onInstalled({ reason: "update" });
    await onInstalled({ reason: "browser_update" });
    expect(browserMock.tabs.create).not.toHaveBeenCalled();
  });

  it("tells open extension pages that the shortcut was used", async () => {
    const browserMock = createBrowserMock();
    browserMock.runtime.onInstalled = { addListener: vi.fn() };
    browserMock.runtime.sendMessage = vi.fn().mockResolvedValue(undefined);
    const { commandListener } = loadBackground(browserMock);
    browserMock.tabs.query.mockResolvedValue([{ id: 1 }]);
    await commandListener("toggle-launcher");
    expect(browserMock.runtime.sendMessage).toHaveBeenCalledWith({
      action: "shortcut-used",
    });
  });
});
