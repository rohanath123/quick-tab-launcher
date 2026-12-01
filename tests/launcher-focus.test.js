import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { createFocusTrap, insertAtCaret } = require("../content/launcher-focus.js");

describe("insertAtCaret", () => {
  it("inserts at the caret and advances it", () => {
    const input = document.createElement("input");
    input.value = "ab";
    input.setSelectionRange(1, 1);
    insertAtCaret(input, "x");
    expect(input.value).toBe("axb");
    expect(input.selectionStart).toBe(2);
  });

  it("deletes the selection or the previous character", () => {
    const input = document.createElement("input");
    input.value = "abcd";
    input.setSelectionRange(1, 3);
    insertAtCaret(input, "");
    expect(input.value).toBe("ad");
    input.setSelectionRange(1, 1);
    insertAtCaret(input, "");
    expect(input.value).toBe("d");
  });

  it("treats a missing caret as the end of the value", () => {
    const fake = {
      value: "ab",
      selectionStart: null,
      selectionEnd: null,
      setSelectionRange(start) {
        this.selectionStart = start;
        this.selectionEnd = start;
      },
    };
    insertAtCaret(fake, "x");
    expect(fake.value).toBe("abx");
  });
});

describe("createFocusTrap", () => {
  let host;
  let input;
  let onTyped;
  let onCommandKey;
  let trap;

  beforeEach(() => {
    host = document.createElement("div");
    input = document.createElement("input");
    host.append(input);
    document.documentElement.append(host);
    onTyped = vi.fn();
    onCommandKey = vi.fn();
    trap = createFocusTrap({
      getHost: () => host,
      getInput: () => input,
      isActive: () => true,
      onTyped,
      onCommandKey,
    });
  });

  afterEach(() => {
    trap.disarm();
    host.remove();
  });

  it("steals a printable key from the page and types it into the input", () => {
    trap.arm();
    const event = new KeyboardEvent("keydown", { key: "g", bubbles: true, cancelable: true, composed: true });
    expect(document.body.dispatchEvent(event)).toBe(false);
    expect(input.value).toBe("g");
    expect(onTyped).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(input);
  });

  it("lets keys that already target the overlay reach the input natively", () => {
    trap.arm();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "g", bubbles: true, cancelable: true, composed: true }));
    expect(onTyped).not.toHaveBeenCalled();
    expect(input.value).toBe("");
  });

  it("forwards shortcuts stolen from the page", () => {
    trap.arm();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true, composed: true }),
    );
    expect(onCommandKey).toHaveBeenCalledOnce();
  });

  it("deletes with Backspace and ignores modifier-only keys", () => {
    input.value = "ab";
    input.setSelectionRange(2, 2);
    trap.arm();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Backspace", bubbles: true, cancelable: true, composed: true }),
    );
    expect(input.value).toBe("a");
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Shift", bubbles: true, cancelable: true, composed: true }),
    );
    expect(onCommandKey).not.toHaveBeenCalled();
  });

  it("freezes the page while armed so site editors cannot keep focus", () => {
    const editor = document.createElement("textarea");
    document.body.append(editor);
    editor.focus();
    trap.arm();
    expect(document.body.getAttribute("inert")).toBe("");
    expect(document.body.style.pointerEvents).toBe("none");
    trap.disarm();
    expect(document.body.hasAttribute("inert")).toBe(false);
    expect(document.body.style.pointerEvents).toBe("");
    editor.remove();
  });

  it("cancels beforeinput on the page so composers cannot insert text", () => {
    trap.arm();
    const event = new InputEvent("beforeinput", { bubbles: true, cancelable: true, composed: true, data: "x" });
    expect(document.body.dispatchEvent(event)).toBe(false);
    expect(input.value).toBe("");
  });

  it("restores a page that already used inert", () => {
    document.body.setAttribute("inert", "true");
    trap.arm();
    trap.disarm();
    expect(document.body.getAttribute("inert")).toBe("true");
    document.body.removeAttribute("inert");
  });

  it("does not freeze the page when the overlay lives inside body", () => {
    host.remove();
    document.body.append(host);
    trap.arm();
    expect(document.body.hasAttribute("inert")).toBe(false);
    trap.disarm();
    host.remove();
    document.documentElement.append(host);
  });

  it("steals keys even when composedPath is missing", () => {
    trap.arm();
    const event = new KeyboardEvent("keydown", { key: "h", bubbles: true, cancelable: true });
    Object.defineProperty(event, "composedPath", { value: undefined });
    document.body.dispatchEvent(event);
    expect(input.value).toBe("h");
  });

  it("pulls focus back when the page steals it", () => {
    const editor = document.createElement("textarea");
    document.body.append(editor);
    trap.arm();
    editor.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    expect(document.activeElement).toBe(input);
    editor.remove();
  });

  it("skips stolen keys when the overlay input is gone", () => {
    const empty = createFocusTrap({
      getHost: () => host,
      getInput: () => null,
      isActive: () => true,
      onTyped,
      onCommandKey,
    });
    empty.arm();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "g", bubbles: true, cancelable: true, composed: true }),
    );
    expect(onTyped).not.toHaveBeenCalled();
    empty.disarm();
  });

  it("disarms itself when the host is removed from the document", () => {
    trap.arm();
    host.remove();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "z", bubbles: true, cancelable: true, composed: true }),
    );
    expect(onTyped).not.toHaveBeenCalled();
  });

  it("ignores composing input and forwards modified keys", () => {
    trap.arm();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "g", bubbles: true, cancelable: true, composed: true, isComposing: true }),
    );
    expect(onTyped).not.toHaveBeenCalled();
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", { key: "g", bubbles: true, cancelable: true, composed: true, ctrlKey: true }),
    );
    expect(onCommandKey).toHaveBeenCalledOnce();
  });
});
