import test from "node:test";
import assert from "node:assert/strict";
import {
  commands,
  bindingFromEvent,
  bindingConflict,
  resolveBindings,
  validBinding,
  reservedBinding,
  formatBinding,
  commandEnabled,
  matchShortcut,
} from "../src/lib/shortcuts.ts";

const idle = {
  repository: true,
  busy: false,
  repositoryCount: 2,
  commitForm: true,
  canStage: true,
  canUnstage: true,
};
const event = (key, extra = {}) => ({
  key,
  ctrlKey: true,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...extra,
});

test("all defaults are valid, unique and survive preference loading", () => {
  const defaults = resolveBindings({});
  assert.equal(new Set(commands.map((c) => c.id)).size, commands.length);
  const keys = Object.values(defaults).filter(Boolean);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) {
    assert.ok(validBinding(key), key);
    assert.equal(reservedBinding(key), false, key);
  }
  assert.deepEqual(resolveBindings(defaults), defaults);
});
test("preferences survive a JSON round trip, including removed bindings", () => {
  const saved = { ...resolveBindings({}), open: "Mod+Shift+J", refresh: null };
  assert.deepEqual(resolveBindings(JSON.parse(JSON.stringify(saved))), saved);
});
test("corrupt preferences fall back and duplicate bindings dispatch once", () => {
  for (const saved of [null, [], "bad", 42])
    assert.deepEqual(resolveBindings(saved), resolveBindings({}));
  const loaded = resolveBindings({
    open: 12,
    refresh: "Mod+C",
    clone: "oops",
    commands: "Mod+O",
  });
  assert.equal(loaded.refresh, "Mod+R");
  assert.equal(loaded.clone, "Mod+Shift+O");
  assert.equal(
    Object.values(loaded).filter((key) => key === "Mod+O").length,
    1,
  );
});
test("recording handles primary modifiers, exact modifiers and punctuation", () => {
  assert.equal(bindingFromEvent(event("k"), false), "Mod+K");
  assert.equal(
    bindingFromEvent(event("K", { shiftKey: true }), false),
    "Mod+Shift+K",
  );
  assert.equal(
    bindingFromEvent(event("k", { ctrlKey: false, metaKey: true }), true),
    "Mod+K",
  );
  assert.equal(
    bindingFromEvent(event("k", { metaKey: true }), false),
    "Mod+Meta+K",
  );
  assert.equal(
    bindingFromEvent(
      event("Dead", {
        ctrlKey: false,
        metaKey: true,
        altKey: true,
        code: "KeyN",
      }),
      true,
    ),
    "Mod+Alt+N",
  );
  assert.equal(
    bindingFromEvent(event("+", { shiftKey: true }), false),
    "Mod+Shift+Plus",
  );
  assert.equal(bindingFromEvent(event(" "), false), "Mod+Space");
  for (const key of ["Control", "Shift", "Dead", "Process", "Unidentified"])
    assert.equal(bindingFromEvent(event(key), false), null);
  for (const key of ["Mod+Shift+Plus", "Mod+Space", "Mod+Shift+?", "F8"])
    assert.ok(validBinding(key));
});
test("unsafe and incomplete recordings are rejected", () => {
  for (const key of [
    "A",
    "Shift+A",
    "Alt+X",
    "Mod+Mod+A",
    "Mod+Escape",
    "Mod+Tab",
    "Mod+",
    "",
  ])
    assert.equal(validBinding(key), false, key);
  for (const key of ["Mod+C", "Mod+V", "Mod+W", "Mod+Shift+W", "F5", "F11"])
    assert.ok(reservedBinding(key), key);
});
test("conflicts identify their owner and clearing frees the binding", () => {
  const bindings = resolveBindings({});
  assert.equal(bindingConflict(bindings, "refresh", "Mod+K")?.id, "commands");
  assert.equal(bindingConflict(bindings, "commands", "Mod+K"), undefined);
  assert.equal(
    bindingConflict({ ...bindings, commands: null }, "refresh", "Mod+K"),
    undefined,
  );
  assert.equal(formatBinding("Mod+Shift+K", false), "Ctrl + Shift + K");
  assert.equal(formatBinding("Mod+K", true), "⌘ + K");
  assert.equal(formatBinding(null, false), "");
});
test("command availability follows repository, working tree and operation state", () => {
  for (const id of [
    "refresh",
    "push",
    "terminal",
    "branch",
    "stageAll",
    "commit",
  ])
    assert.equal(commandEnabled(id, { ...idle, repository: false }), false);
  for (const id of [
    "open",
    "push",
    "refresh",
    "closeRepository",
    "nextRepository",
    "stageAll",
    "commit",
  ])
    assert.equal(commandEnabled(id, { ...idle, busy: true }), false);
  for (const id of ["commands", "settings", "history", "changes", "terminal"])
    assert.equal(commandEnabled(id, { ...idle, busy: true }), true);
  assert.equal(
    commandEnabled("nextRepository", { ...idle, repositoryCount: 1 }),
    false,
  );
  assert.equal(commandEnabled("commit", { ...idle, commitForm: false }), false);
  assert.equal(commandEnabled("stageAll", { ...idle, canStage: false }), false);
});
test("dispatch respects composition, repeats, editing, dialogs and terminal ownership", () => {
  class Target {
    constructor(selectors = []) {
      this.selectors = selectors;
    }
    closest(selector) {
      return this.selectors.some((s) => selector.includes(s)) ? this : null;
    }
  }
  const previousElement = globalThis.Element;
  const previousDocument = globalThis.document;
  globalThis.Element = Target;
  globalThis.document = { querySelector: () => null };
  try {
    const bindings = resolveBindings({});
    const match = (key, extra) =>
      matchShortcut(event(key, extra), bindings, idle, false);
    assert.equal(match("o"), "open");
    assert.equal(match("o", { shiftKey: true }), "clone");
    for (const extra of [
      { repeat: true },
      { isComposing: true },
      { keyCode: 229 },
      { defaultPrevented: true },
      { getModifierState: () => true },
    ])
      assert.equal(match("o", extra), undefined);
    for (const selector of [
      "input",
      "textarea",
      "contenteditable",
      'role="dialog"',
      'role="menu"',
      "data-shortcut-recorder",
      ".xterm",
    ])
      assert.equal(
        match("o", { target: new Target([selector]) }),
        undefined,
        selector,
      );
    assert.equal(match("k", { target: new Target(["input"]) }), "commands");
    assert.equal(
      match("`", { target: new Target(["textarea", ".xterm"]) }),
      "terminal",
    );
    assert.equal(
      match("Enter", { target: new Target(["input", "data-commit-form"]) }),
      "commit",
    );
    assert.equal(
      match("Enter", { target: new Target(["textarea"]) }),
      undefined,
    );
    globalThis.document.querySelector = () => ({});
    assert.equal(match("o"), undefined);
  } finally {
    globalThis.Element = previousElement;
    globalThis.document = previousDocument;
  }
});
