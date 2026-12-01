/**
 * Logica pura condivisa tra background e content script.
 * Zero dipendenze browser - testabile in isolamento.
 */

/* global QAL_CONFIG_DEFAULTS */

const _defaults =
  typeof QAL_CONFIG_DEFAULTS !== "undefined"
    ? QAL_CONFIG_DEFAULTS
    : require("./config-storage.js").QAL_CONFIG_DEFAULTS;

const QAL_CONFIG = { ..._defaults };

const PRIVILEGED_URL_PATTERNS = [
  /^about:/,
  /^moz-extension:/,
  /^file:/,
  /^chrome:/,
  /^resource:/,
  /^data:/,
  /^javascript:/i,
  /^vbscript:/i,
  // Firefox blocks content scripts on the add-ons site.
  /^https:\/\/addons\.mozilla\.org\//,
];

function isPrivilegedUrl(url) {
  if (!url) return true;
  return PRIVILEGED_URL_PATTERNS.some((pattern) => pattern.test(url));
}

function isTypedHost(text) {
  const host = text.split(/[/?#]/)[0];
  if (/^localhost(:\d+)?$/i.test(host)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?$/i.test(host);
}

function hrefIfPublic(url) {
  return isPrivilegedUrl(url.href) ? "" : url.href;
}

/**
 * Turns a typed query into a navigable http(s) URL, or "" if it is a search.
 *
 * @param {string} query - Raw launcher input.
 * @returns {string}
 */
function parseTypedUrl(query) {
  const text = (query || "").trim();
  if (!text || /\s/.test(text)) return "";
  try {
    if (/^https?:\/\//i.test(text)) return hrefIfPublic(new URL(text));
    if (!isTypedHost(text)) return "";
    return hrefIfPublic(new URL("https://" + text));
  } catch {
    return "";
  }
}

function googleSearchUrl(query) {
  return "https://www.google.com/search?q=" + encodeURIComponent(query);
}

/**
 * What Enter should do for a typed query: open the URL, or search Google.
 *
 * @param {string} query - Raw launcher input.
 * @returns {{type: "url", url: string}|{type: "web-search", query: string}|null}
 */
function queryDestination(query) {
  const text = (query || "").trim();
  if (!text) return null;
  const url = parseTypedUrl(text);
  if (url) return { type: "url", url };
  return { type: "web-search", query: text };
}

function extractDomain(url) {
  if (!url) return "";
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function escapeHtml(text) {
  if (!text) return "";
  const map = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  };
  return text.replace(/[&<>"']/g, (char) => map[char]);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlightMatch(text, query) {
  if (!query || !text) return escapeHtml(text || "");
  const escaped = escapeHtml(text);
  const escapedQuery = escapeRegExp(escapeHtml(query));
  const regex = new RegExp(`(${escapedQuery})`, "gi");
  return escaped.replace(regex, '<mark class="qal-highlight">$1</mark>');
}

function formatUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    const path = parsed.pathname === "/" ? "" : parsed.pathname;
    return `${parsed.hostname}${path}`;
  } catch {
    return url;
  }
}

function deduplicateResults(tabs, bookmarks, history) {
  const tabUrls = new Set(tabs.map((tab) => normalizeUrl(tab.url)));

  const dedupedBookmarks = bookmarks.filter(
    (bm) => !tabUrls.has(normalizeUrl(bm.url)),
  );

  const bookmarkUrls = new Set(
    dedupedBookmarks.map((bm) => normalizeUrl(bm.url)),
  );
  const dedupedHistory = history.filter((h) => {
    const normalized = normalizeUrl(h.url);
    return !tabUrls.has(normalized) && !bookmarkUrls.has(normalized);
  });

  return {
    tabs,
    bookmarks: dedupedBookmarks,
    history: dedupedHistory,
  };
}

function normalizeUrl(url) {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`.replace(
      /\/$/,
      "",
    );
  } catch {
    return url.replace(/\/$/, "");
  }
}

/**
 * Flattens results in the order rows appear on screen, so a row index points
 * at the item Enter or a click must open.
 *
 * @param {object} results - { tabs, bookmarks, history }.
 * @param {{grouped?: boolean}} [options] - grouped: tabs are shown by site.
 * @returns {Array<object>}
 */
function buildFlatResults(results, { grouped = false } = {}) {
  const flat = [];
  const tabs = grouped
    ? groupTabsByDomain(results.tabs).flatMap((group) => group.tabs)
    : results.tabs;
  for (const tab of tabs) {
    flat.push({ ...tab, type: "tab" });
  }
  for (const bm of results.bookmarks) {
    flat.push({ ...bm, type: "bookmark" });
  }
  for (const h of results.history) {
    flat.push({ ...h, type: "history" });
  }
  return flat;
}

function groupTabsByDomain(tabs) {
  const groups = new Map();
  for (const tab of tabs) {
    let domain;
    try {
      domain = new URL(tab.url).hostname;
    } catch {
      domain = "other";
    }
    if (!groups.has(domain)) groups.set(domain, []);
    groups.get(domain).push(tab);
  }
  return Array.from(groups, ([domain, domainTabs]) => ({
    domain,
    tabs: domainTabs,
  }));
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    QAL_CONFIG,
    isPrivilegedUrl,
    parseTypedUrl,
    googleSearchUrl,
    queryDestination,
    extractDomain,
    escapeHtml,
    escapeRegExp,
    highlightMatch,
    formatUrl,
    deduplicateResults,
    normalizeUrl,
    buildFlatResults,
    groupTabsByDomain,
  };
}
