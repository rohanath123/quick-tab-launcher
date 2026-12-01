/* global createElement, appendIcon, createEnterHint, createSection, createResultItem, setResultsRole, updateSelection, renderEmpty, renderNoResults, groupTabsByDomain, escapeHtml, highlightFuzzyMatch, t, queryDestination, formatUrl */
const SECTION_KEYS = ["tabs", "bookmarks", "history"];

function renderResults(container, results, query, selectedIndex) {
  container.innerHTML = "";
  setResultsRole(container, "listbox");
  const totalCount =
    results.tabs.length + results.bookmarks.length + results.history.length;
  if (totalCount === 0) {
    renderNoResults(container, query);
    return;
  }
  let globalIndex = 0;
  for (const sectionKey of SECTION_KEYS) {
    const items = results[sectionKey];
    if (items.length === 0) continue;
    const section = createSection(sectionKey, items.length);
    for (const item of items) {
      section.appendChild(
        createResultItem(item, sectionKey, query, globalIndex),
      );
      globalIndex++;
    }
    container.appendChild(section);
  }
  updateSelection(container, selectedIndex);
}

function createDomainGroup(group) {
  const domainGroup = createElement("div", "qal-domain-group");
  const header = createElement("div", "qal-domain-header");
  const domainLabel = createElement("span", "qal-domain-label");
  domainLabel.textContent = group.domain;
  const domainCount = createElement("span", "qal-domain-count");
  domainCount.textContent = group.tabs.length;
  // Mouse-only like the per-row close control: a listbox may own only options
  // and groups, and keyboard focus never leaves the input anyway.
  const closeAllBtn = createElement("span", "qal-domain-close-all");
  closeAllBtn.setAttribute("aria-hidden", "true");
  closeAllBtn.textContent = "\u2715";
  closeAllBtn.title = t("actions.closeDomainTabs", {
    domain: group.domain,
  });
  closeAllBtn.dataset.domain = group.domain;
  header.append(domainLabel, domainCount, closeAllBtn);
  domainGroup.appendChild(header);
  return domainGroup;
}

function appendGroupedTabs(container, tabs, query, startIndex) {
  let globalIndex = startIndex || 0;
  if (tabs.length === 0) return globalIndex;
  const groups = groupTabsByDomain(tabs);
  const section = createSection("tabs", tabs.length);
  for (const group of groups) {
    const domainGroup = createDomainGroup(group);
    for (const tab of group.tabs) {
      domainGroup.appendChild(
        createResultItem(tab, "tabs", query, globalIndex),
      );
      globalIndex++;
    }
    section.appendChild(domainGroup);
  }
  container.appendChild(section);
  return globalIndex;
}

function renderGroupedResults(container, results, query, selectedIndex) {
  container.innerHTML = "";
  setResultsRole(container, "listbox");
  const totalCount =
    results.tabs.length + results.bookmarks.length + results.history.length;
  if (totalCount === 0) {
    renderNoResults(container, query);
    return;
  }
  let globalIndex = appendGroupedTabs(container, results.tabs, query);
  for (const sectionKey of ["bookmarks", "history"]) {
    const items = results[sectionKey];
    if (items.length === 0) continue;
    const section = createSection(sectionKey, items.length);
    for (const item of items) {
      section.appendChild(
        createResultItem(item, sectionKey, query, globalIndex),
      );
      globalIndex++;
    }
    container.appendChild(section);
  }
  updateSelection(container, selectedIndex);
}

function createCommandItem(cmd, index) {
  const el = createElement("div", "qal-result-item qal-command-item");
  el.setAttribute("role", "option");
  el.setAttribute("aria-selected", "false");
  el.dataset.type = "command";
  el.dataset.id = cmd.id;
  el.dataset.index = index;
  const icon = createElement("span", "qal-command-icon");
  appendIcon(icon, cmd.icon);
  const textContainer = createElement("div", "qal-result-text");
  const label = createElement("span", "qal-result-title");
  label.innerHTML =
    cmd.matchIndices && typeof highlightFuzzyMatch === "function"
      ? highlightFuzzyMatch(cmd.label, cmd.matchIndices)
      : escapeHtml(cmd.label);
  const desc = createElement("span", "qal-result-url qal-command-desc");
  desc.textContent = cmd.description;
  textContainer.append(label, desc);
  el.append(icon, textContainer, createEnterHint("command"));
  return el;
}

/**
 * Appends a section of commands after the rows already in the container.
 *
 * @param {HTMLElement} container - Results container.
 * @param {Array<object>} commands - Commands to list.
 * @param {number} startIndex - Index of the first command in the flat list.
 * @param {string} [sectionKey] - Section title key under "sections.".
 */
function appendCommandSection(
  container,
  commands,
  startIndex,
  sectionKey = "commands",
) {
  const section = createSection(sectionKey, commands.length);
  commands.forEach((cmd, i) => {
    section.appendChild(createCommandItem(cmd, startIndex + i));
  });
  container.appendChild(section);
}

function createActionRow(row) {
  const el = createElement("div", "qal-result-item qal-command-item");
  el.setAttribute("role", "option");
  el.setAttribute("aria-selected", "false");
  el.dataset.type = row.type;
  el.dataset.index = row.index;
  const icon = createElement("span", "qal-command-icon");
  appendIcon(icon, row.iconName);
  const text = createElement("div", "qal-result-text");
  const title = createElement("span", "qal-result-title");
  title.textContent = row.titleText;
  const desc = createElement("span", "qal-result-url qal-command-desc");
  desc.textContent = row.descText;
  text.append(title, desc);
  el.append(icon, text, createEnterHint(row.hintKind));
  return el;
}

function createWebSearchItem(query, index) {
  return createActionRow({
    type: "web-search",
    index,
    iconName: "search",
    titleText: t("webSearch.title", { query }),
    descText: t("webSearch.desc"),
    hintKind: "web-search",
  });
}

function createUrlItem(url, index) {
  return createActionRow({
    type: "url",
    index,
    iconName: "tabs",
    titleText: formatUrl(url),
    descText: url,
    hintKind: "url",
  });
}

function renderSingleOption(container, itemEl, selectedIndex) {
  container.innerHTML = "";
  setResultsRole(container, "listbox");
  const section = createSection("web", 1);
  section.appendChild(itemEl);
  container.appendChild(section);
  updateSelection(container, selectedIndex);
}

function renderFallbackSearch(container, query, selectedIndex, tips) {
  const destination = queryDestination(query);
  if (destination?.type === "url") {
    renderSingleOption(container, createUrlItem(destination.url, 0), selectedIndex);
    return;
  }
  if (destination?.type === "web-search") {
    renderSingleOption(
      container,
      createWebSearchItem(destination.query, 0),
      selectedIndex,
    );
    return;
  }
  renderNoResults(container, query, tips);
}

function appendDestination(container, query) {
  const destination = queryDestination(query);
  if (!destination) return 0;
  const item =
    destination.type === "url"
      ? createUrlItem(destination.url, 0)
      : createWebSearchItem(destination.query, 0);
  const section = createSection("web", 1);
  section.appendChild(item);
  container.appendChild(section);
  return 1;
}

function appendResultSection(container, section) {
  if (section.items.length === 0) return section.startIndex;
  const el = createSection(section.key, section.items.length);
  section.items.forEach((item, i) => {
    el.appendChild(createResultItem(item, section.key, section.query, section.startIndex + i));
  });
  container.appendChild(el);
  return section.startIndex + section.items.length;
}

/**
 * Search view shared by the overlay and the popup: URL or Google first, then
 * bookmarks, history and matching actions. Open tabs are not listed.
 *
 * @param {HTMLElement} container - Results container.
 * @param {object} view - { results, commands, query, selectedIndex, grouped, tips }.
 */
function renderSearchView(container, view) {
  const { results, commands, query, selectedIndex, tips } = view;
  const total =
    results.tabs.length + results.bookmarks.length + results.history.length;
  if (total === 0 && commands.length === 0) {
    renderFallbackSearch(container, query, selectedIndex, tips);
    return;
  }
  container.innerHTML = "";
  setResultsRole(container, "listbox");
  let index = appendDestination(container, query);
  index = view.grouped
    ? appendGroupedTabs(container, results.tabs, query, index)
    : appendResultSection(container, {
      items: results.tabs, key: "tabs", query, startIndex: index,
    });
  index = appendResultSection(container, {
    items: results.bookmarks, key: "bookmarks", query, startIndex: index,
  });
  index = appendResultSection(container, {
    items: results.history, key: "history", query, startIndex: index,
  });
  if (commands.length > 0) appendCommandSection(container, commands, index);
  updateSelection(container, selectedIndex);
}

function renderCommandResults(container, commands, query, selectedIndex) {
  container.innerHTML = "";
  setResultsRole(container, "listbox");
  if (commands.length === 0) {
    renderNoResults(container, query || ">");
    return;
  }

  // Unfiltered list: one section per group, in the registry order the caller
  // already uses for its flat list. Filtered list: one section by relevance.
  const isGrouped = !query && commands.every((cmd) => cmd.group);
  if (isGrouped) {
    let index = 0;
    for (const group of ["tabs", "current"]) {
      const inGroup = commands.filter((cmd) => cmd.group === group);
      if (inGroup.length === 0) continue;
      appendCommandSection(container, inGroup, index, `command-${group}`);
      index += inGroup.length;
    }
  } else {
    appendCommandSection(container, commands, 0);
  }
  updateSelection(container, selectedIndex);
}

function renderRecentTabs(container, recentData) {
  container.innerHTML = "";
  setResultsRole(container, "listbox");
  const { recentActive, recentlyClosed } = recentData;

  if (recentActive.length === 0 && recentlyClosed.length === 0) {
    renderEmpty(container);
    return;
  }

  let globalIndex = 0;

  for (const [sectionKey, items] of [
    ["recent-active", recentActive],
    ["recent-closed", recentlyClosed],
  ]) {
    if (items.length === 0) continue;
    const section = createSection(sectionKey, items.length);
    for (const item of items) {
      section.appendChild(createResultItem(item, sectionKey, "", globalIndex));
      globalIndex++;
    }
    container.appendChild(section);
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    renderResults,
    renderGroupedResults,
    createCommandItem,
    appendCommandSection,
    createWebSearchItem,
    createUrlItem,
    renderSearchView,
    renderCommandResults,
    renderRecentTabs,
  };
}
