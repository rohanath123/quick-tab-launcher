function createFocusTrap(options) {
  const trap = { retries: [], ...options };
  return {
    arm: armFocusTrap.bind(null, trap),
    disarm: disarmFocusTrap.bind(null, trap),
    focusInput: focusTrapInput.bind(null, trap),
  };
}

function focusTrapInput(trap) {
  const input = trap.getInput();
  if (input && trap.isActive()) input.focus();
}

function armFocusTrap(trap) {
  disarmFocusTrap(trap);
  const root = document.documentElement;
  const capture = { capture: true };
  root.addEventListener("keydown", trap.onPageKey = (event) => onTrappedPageKey(trap, event), capture);
  root.addEventListener("keypress", trap.onPageKey, capture);
  root.addEventListener("keyup", trap.onPageKey, capture);
  root.addEventListener("beforeinput", trap.onPageKey, capture);
  document.addEventListener("focusin", trap.onFocusIn = () => onTrappedFocusIn(trap), capture);
  freezePage(trap);
  focusTrapInput(trap);
  requestAnimationFrame(() => focusTrapInput(trap));
  trap.retries.push(
    setTimeout(() => focusTrapInput(trap), 0),
    setTimeout(() => focusTrapInput(trap), 50),
    setTimeout(() => focusTrapInput(trap), 200),
  );
}

function disarmFocusTrap(trap) {
  const root = document.documentElement;
  const capture = { capture: true };
  if (trap.onPageKey) {
    root.removeEventListener("keydown", trap.onPageKey, capture);
    root.removeEventListener("keypress", trap.onPageKey, capture);
    root.removeEventListener("keyup", trap.onPageKey, capture);
    root.removeEventListener("beforeinput", trap.onPageKey, capture);
  }
  if (trap.onFocusIn) document.removeEventListener("focusin", trap.onFocusIn, capture);
  while (trap.retries.length) clearTimeout(trap.retries.pop());
  unfreezePage(trap);
}

function freezePage(trap) {
  const body = document.body;
  const host = trap.getHost();
  if (!body || (host && body.contains(host))) return;
  trap.bodyInert = body.getAttribute("inert");
  trap.bodyPointerEvents = body.style.pointerEvents;
  body.setAttribute("inert", "");
  body.style.pointerEvents = "none";
  blurPageFocus();
}

function unfreezePage(trap) {
  const body = document.body;
  if (!body || trap.bodyInert === undefined) return;
  if (trap.bodyInert === null) body.removeAttribute("inert");
  else body.setAttribute("inert", trap.bodyInert);
  body.style.pointerEvents = trap.bodyPointerEvents || "";
  trap.bodyInert = undefined;
}

function blurPageFocus() {
  const active = document.activeElement;
  if (!active || active === document.body || active === document.documentElement) return;
  if (typeof active.blur === "function") active.blur();
}

function eventFromFocusHost(trap, event) {
  const host = trap.getHost();
  const path = typeof event.composedPath === "function" ? event.composedPath() : [];
  return Boolean(host && path.includes(host));
}

function trapHostIsLive(trap) {
  const host = trap.getHost();
  if (host && host.isConnected) return true;
  disarmFocusTrap(trap);
  return false;
}

function onTrappedFocusIn(trap) {
  if (!trapHostIsLive(trap) || !trap.isActive()) return;
  const input = trap.getInput();
  if (!input || input.getRootNode().activeElement === input) return;
  blurPageFocus();
  focusTrapInput(trap);
}

function onTrappedPageKey(trap, event) {
  if (!trapHostIsLive(trap) || !trap.isActive() || eventFromFocusHost(trap, event)) return;
  event.preventDefault();
  event.stopPropagation();
  if (event.stopImmediatePropagation) event.stopImmediatePropagation();
  focusTrapInput(trap);
  if (event.type === "keydown") applyStolenKey(trap, event);
}

function applyStolenKey(trap, event) {
  if (event.isComposing || isModifierOnly(event.key)) return;
  const input = trap.getInput();
  if (!input) return;
  if (event.key === "Backspace") {
    insertAtCaret(input, "");
    trap.onTyped();
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.key.length !== 1) {
    trap.onCommandKey(event);
    return;
  }
  insertAtCaret(input, event.key);
  trap.onTyped();
}

function isModifierOnly(key) {
  return key === "Shift" || key === "Control" || key === "Alt" || key === "Meta";
}

function insertAtCaret(input, text) {
  const start = input.selectionStart ?? input.value.length;
  const end = input.selectionEnd ?? start;
  if (text === "") {
    const from = start === end ? Math.max(0, start - 1) : start;
    input.value = input.value.slice(0, from) + input.value.slice(end);
    input.setSelectionRange(from, from);
    return;
  }
  input.value = input.value.slice(0, start) + text + input.value.slice(end);
  const caret = start + text.length;
  input.setSelectionRange(caret, caret);
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { createFocusTrap, insertAtCaret };
}
