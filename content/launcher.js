/* global createPanelState, browser, QAL_CONFIG, loadStoredConfig, applyConfigChange, CONFIG_STORAGE_KEY, t, loadLocale, onLocaleChange, I18N_STORAGE_KEY, I18N_SUPPORTED_LOCALES, setLocaleFromStorage, detectLocale, createOverlayDOM, translateOverlayDOM, createLauncherHost, setOverlayOpen, createDuplicatesBanner, createFocusTrap, renderEmpty, filterCommands, tCount, renderGuide, renderQuickActions, buildToast, loadGuideState, saveGuideState, registerGuideOpen, dismissGuide, shouldShowGuide, createPanelController */

(function () {
  "use strict";

  const HOST_ELEMENT_ID = "qal-shadow-host";
  const GENERATION_KEY = "__qalLauncherGeneration";
  const generation = (window[GENERATION_KEY] = (window[GENERATION_KEY] || 0) + 1);
  const PAGE_TOAST_MS = 6000;
  const QUICK_COMMAND_IDS = [
    "close-duplicates",
    "mute-tab",
    "unmute-tab",
    "pin-tab",
    "unpin-tab",
  ];

  const state = {
    ...createPanelState(),
    isVisible: false,
    pageUndoCount: 0,
    pageToastTimeout: null,
    guideState: null,
    shadowRoot: null,
    elements: {},
  };

  let panelView;
  let panelController;
  let duplicatesBanner;
  let focusTrap;

  function isCurrentLauncher() {
    return window[GENERATION_KEY] === generation;
  }

  function init() {
    const host = createLauncherHost(HOST_ELEMENT_ID);

    state.shadowRoot = host.attachShadow({ mode: "closed" });
    loadStyles();
    state.elements = createOverlayDOM(state.shadowRoot);
    setupPanelController();
    panelView = panelController.view;
    applyOverlayTranslations();
    duplicatesBanner = createDuplicatesBanner({
      slot: state.elements.duplicatesSlot, browser,
      isActive: () => state.isVisible,
      onClosed: (closed) => {
        panelView.showPanelToast(tCount("done.close-duplicates", closed), closed);
        panelController.refreshCurrentView();
      },
    });
    setupListeners();
    setupFocusTrap(host);
  }

  function setupFocusTrap(host) {
    focusTrap = createFocusTrap({
      getHost: () => host,
      getInput: () => state.elements.input,
      isActive: () => state.isVisible,
      onTyped: () => panelController.handleInput(),
      onCommandKey: (event) => panelController.handleKeydown(event),
    });
  }

  function loadStyles() {
    const cssUrl = browser.runtime.getURL("content/launcher.css");
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = cssUrl;
    state.shadowRoot.appendChild(link);
  }

  function setupPanelController() {
    panelController = createPanelController({
      state, elements: state.elements,
      hooks: {
        isActive: () => state.isVisible,
        close: closeLauncher,
        afterNavigate: (item) => {
          if (["recent-closed", "web-search", "url"].includes(item.type)) closeLauncher();
        },
        runCommand,
        onNothingToConfirm: () => {
          closeLauncher();
          showPageToast(t("done.nothing"));
        },
        onQueryChange: (query) => {
          state.elements.quickActions.hidden = Boolean(query.trim());
          state.elements.duplicatesSlot.hidden = Boolean(query.trim());
        },
        onActiveTabState: () => renderQuickActions(state.elements.quickActions, quickCommands()),
      },
    });
  }

  function applyOverlayTranslations() {
    translateOverlayDOM(state.elements);
    panelController.updateToggleStates();
    panelView.renderFooter();
  }

  function setupListeners() {
    state.elements.backdrop.addEventListener("click", closeLauncher);
    state.elements.input.addEventListener("input", panelController.handleInput);
    state.elements.input.addEventListener("keydown", panelController.handleKeydown);
    state.elements.results.addEventListener("click", panelController.handleResultClick);
    state.elements.fulltextToggle.addEventListener(
      "click",
      panelController.toggleFulltextSearch,
    );
    state.elements.groupToggle.addEventListener("click", panelController.toggleGroupedView);
    state.elements.panel.addEventListener("click", handlePanelAction);
    state.elements.duplicatesSlot.addEventListener("click", duplicatesBanner.handleClick);
    state.elements.pageToastSlot.addEventListener("click", (e) => {
      if (e.target.closest('[data-qal-action="undo"]')) undoFromPage();
    });

    onLocaleChange(() => {
      applyOverlayTranslations();
    });
  }

  function toggleLauncher() {
    if (state.isVisible) {
      closeLauncher();
    } else {
      openLauncher();
    }
  }

  function openLauncher() {
    if (!state.elements.overlay || !focusTrap) return;
    state.isVisible = true;
    setOverlayOpen(state.elements.overlay, true);
    state.elements.input.value = "";
    state.selectedIndex = -1;
    state.flatResults = [];
    state.isHelpExpanded = false;
    state.footerMode = "recent";
    panelView.renderFooter();
    panelController.updateToggleStates();
    panelView.clearPendingConfirm();
    panelView.hidePanelToast();
    renderEmpty(state.elements.results);
    state.elements.quickActions.hidden = false;
    state.elements.duplicatesSlot.replaceChildren();
    state.elements.duplicatesSlot.hidden = false;
    renderQuickActions(state.elements.quickActions, quickCommands());

    panelController.fetchRecentTabs();
    duplicatesBanner.checkDuplicates();
    panelController.fetchActiveTabState();
    panelController.fetchWebSearchState();
    showGuideIfNeeded();
    focusTrap.arm();
  }

  function closeLauncher() {
    state.isVisible = false;
    if (focusTrap) focusTrap.disarm();
    if (state.elements.overlay) setOverlayOpen(state.elements.overlay, false);
    panelController.cancelPendingSearch();
    state.results = { tabs: [], bookmarks: [], history: [] };
    state.searchCommands = [];
    state.selectedIndex = -1;
    state.flatResults = [];
    state.pendingConfirmId = null;
    panelView.hidePanelToast();
    notifyParent("closed");
  }

  function notifyParent(action) {
    if (window.parent === window) return;
    window.parent.postMessage({ source: "qal", action }, "*");
  }

  function quickCommands() {
    return filterCommands("", state.activeTabState).filter((cmd) =>
      QUICK_COMMAND_IDS.includes(cmd.id),
    );
  }

  async function showGuideIfNeeded() {
    const { guide } = state.elements;
    try {
      state.guideState = registerGuideOpen(await loadGuideState());
      await saveGuideState(state.guideState);
      guide.hidden = !shouldShowGuide(state.guideState);
      if (!guide.hidden) renderGuide(guide);
    } catch (err) {
      guide.hidden = true;
      console.warn("Quick TAB Launcher: guide state unavailable", err);
    }
  }

  function hideGuideForGood() {
    state.elements.guide.hidden = true;
    if (!state.guideState) return;
    state.guideState = dismissGuide(state.guideState);
    saveGuideState(state.guideState).catch((err) =>
      console.warn("Quick TAB Launcher: save failed", err),
    );
  }

  function handlePanelAction(e) {
    const target = e.target.closest("[data-qal-action]");
    if (!target) return;
    const action = target.dataset.qalAction;
    if (action === "toggle-help") panelView.toggleHelp();
    else if (action === "dismiss-guide") hideGuideForGood();
    else if (action === "run-command") runCommand(target.dataset.commandId);
    else if (action === "show-commands") showCommandMode();
    else if (action === "undo") panelController.undoLastClose();
    else if (action === "enable-fulltext") enableFulltextSearch();
    else if (action === "open-options") openOptions();
  }

  function showCommandMode() {
    state.elements.input.value = ">";
    panelController.handleInput();
    state.elements.input.focus();
  }

  function enableFulltextSearch() {
    if (!QAL_CONFIG.ENABLE_FULLTEXT_SEARCH) panelController.toggleFulltextSearch();
  }

  function openOptions() {
    browser.runtime.sendMessage({ action: "open-options" });
    closeLauncher();
  }

  function showToastIn(slot, message, undoCount) {
    slot.replaceChildren(buildToast(message, undoCount > 0));
  }

  function showPageToast(message, undoCount = 0) {
    clearTimeout(state.pageToastTimeout);
    state.pageUndoCount = undoCount;
    showToastIn(state.elements.pageToastSlot, message, undoCount);
    state.pageToastTimeout = setTimeout(() => {
      state.elements.pageToastSlot.replaceChildren();
    }, PAGE_TOAST_MS);
  }

  async function undoFromPage() {
    const count = state.pageUndoCount;
    state.pageUndoCount = 0;
    state.elements.pageToastSlot.replaceChildren();
    await panelController.requestUndo(count);
  }

  function outcomeMessage(commandId, result) {
    if (!result?.success) return t("done.failed");
    if (result.closed === undefined) return t(`done.${commandId}`);
    if (result.closed === 0) return t("done.nothing");
    return tCount(`done.${commandId}`, result.closed);
  }

  async function runCommand(commandId) {
    closeLauncher();
    let result = null;
    try {
      result = await browser.runtime.sendMessage({
        action: "execute-command",
        commandId,
      });
    } catch (err) {
      console.warn("Quick TAB Launcher: command failed", err);
    }
    showPageToast(outcomeMessage(commandId, result), result?.closed ?? 0);
  }

  async function loadConfig() {
    try {
      await loadStoredConfig(QAL_CONFIG);
    } catch (err) {
      console.warn("Quick TAB Launcher: config load failed", err);
    }
  }

  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes[CONFIG_STORAGE_KEY]) {
      applyConfigChange(QAL_CONFIG, changes);
    }
    if (changes[I18N_STORAGE_KEY]) {
      const newLang = changes[I18N_STORAGE_KEY].newValue;
      // No value: the user went back to following Firefox's language.
      const lang = newLang ?? detectLocale();
      if (I18N_SUPPORTED_LOCALES.includes(lang)) {
        setLocaleFromStorage(lang);
        applyOverlayTranslations();
      }
    }
  });

  // Registered before the async bootstrap so a toggle sent right after an
  // on-demand injection is not lost: it waits until the panel exists.
  let isReady = false;
  let hasPendingToggle = false;

  function handleHostMessage(message) {
    if (!isCurrentLauncher()) return;
    if (!isReady) {
      if (message.action === "open" || message.action === "toggle") hasPendingToggle = true;
      if (message.action === "close") hasPendingToggle = false;
      return;
    }
    if (message.action === "open") {
      if (!state.isVisible) openLauncher();
      return;
    }
    if (message.action === "toggle") toggleLauncher();
    if (message.action === "close") closeLauncher();
  }

  browser.runtime.onMessage.addListener(handleHostMessage);
  window.addEventListener("message", (event) => {
    if (event.source !== window.parent || event.data?.source !== "qal") return;
    handleHostMessage(event.data);
  });

  async function bootstrap() {
    await Promise.all([loadConfig(), loadLocale()]);
    init();
    isReady = true;
    notifyParent("ready");
    if (hasPendingToggle) openLauncher();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
  } else {
    bootstrap();
  }
})();
