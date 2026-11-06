import type { MessageKey } from "./i18n";

export const commands = [
  {
    id: "commands",
    label: "commandMenu",
    group: "shortcutGeneral",
    binding: "Mod+K",
  },
  { id: "open", label: "open", group: "shortcutGeneral", binding: "Mod+O" },
  {
    id: "clone",
    label: "clone",
    group: "shortcutGeneral",
    binding: "Mod+Shift+O",
  },
  { id: "init", label: "init", group: "shortcutGeneral", binding: "Mod+Alt+N" },
  {
    id: "settings",
    label: "settings",
    group: "shortcutGeneral",
    binding: "Mod+,",
  },
  {
    id: "home",
    label: "home",
    group: "shortcutNavigation",
    binding: "Mod+Alt+H",
  },
  {
    id: "workspaces",
    label: "workspaces",
    group: "shortcutNavigation",
    binding: "Mod+Alt+W",
  },
  {
    id: "servers",
    label: "servers",
    group: "shortcutNavigation",
    binding: "Mod+Alt+S",
  },
  {
    id: "history",
    label: "history",
    group: "shortcutNavigation",
    binding: "Mod+1",
  },
  {
    id: "changes",
    label: "changes",
    group: "shortcutNavigation",
    binding: "Mod+2",
  },
  {
    id: "branches",
    label: "branches",
    group: "shortcutNavigation",
    binding: "Mod+3",
  },
  {
    id: "remotes",
    label: "remotes",
    group: "shortcutNavigation",
    binding: "Mod+4",
  },
  {
    id: "nextRepository",
    label: "shortcutNextRepository",
    group: "shortcutNavigation",
    binding: "Mod+Alt+ArrowRight",
  },
  {
    id: "previousRepository",
    label: "shortcutPreviousRepository",
    group: "shortcutNavigation",
    binding: "Mod+Alt+ArrowLeft",
  },
  {
    id: "closeRepository",
    label: "shortcutCloseRepository",
    group: "shortcutRepository",
    binding: "Mod+Shift+X",
  },
  {
    id: "terminal",
    label: "terminal",
    group: "shortcutRepository",
    binding: "Mod+`",
  },
  {
    id: "stageAll",
    label: "stageAll",
    group: "shortcutRepository",
    binding: "Mod+Shift+A",
  },
  {
    id: "unstageAll",
    label: "unstageAll",
    group: "shortcutRepository",
    binding: "Mod+Shift+U",
  },
  {
    id: "writeCommit",
    label: "shortcutWriteCommit",
    group: "shortcutRepository",
    binding: "Mod+Shift+C",
  },
  {
    id: "commit",
    label: "commit",
    group: "shortcutRepository",
    binding: "Mod+Enter",
  },
  {
    id: "refresh",
    label: "refresh",
    group: "shortcutRepository",
    binding: "Mod+R",
  },
  {
    id: "fetch",
    label: "fetch",
    group: "shortcutRepository",
    binding: "Mod+Shift+F",
  },
  {
    id: "pull",
    label: "pull",
    group: "shortcutRepository",
    binding: "Mod+Shift+L",
  },
  {
    id: "push",
    label: "push",
    group: "shortcutRepository",
    binding: "Mod+Shift+P",
  },
  {
    id: "branch",
    label: "newBranch",
    group: "shortcutRepository",
    binding: "Mod+Shift+B",
  },
  {
    id: "remote",
    label: "addRemote",
    group: "shortcutRepository",
    binding: null,
  },
] as const satisfies readonly {
  id: string;
  label: MessageKey;
  group: MessageKey;
  binding: string | null;
}[];

export type CommandId = (typeof commands)[number]["id"];
export type Bindings = Record<CommandId, string | null>;
export const isMac = () => /Mac|iPhone|iPad/.test(navigator.platform);

// Mod follows the platform's primary modifier. Preserve letter shortcuts when
// macOS Option produces an accent or a dead key.
type KeyStroke = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
> & { code?: string };
const modifiers = ["Control", "Meta", "Alt", "Shift", "AltGraph"];
export function bindingFromEvent(
  event: KeyStroke,
  mac: boolean,
): string | null {
  const key =
    mac && event.altKey && /^Key[A-Z]$/.test(event.code ?? "")
      ? event.code!.slice(3)
      : event.key;
  if (
    modifiers.includes(key) ||
    key === "Dead" ||
    key === "Unidentified" ||
    key === "Process"
  )
    return null;
  const parts: string[] = [];
  if (mac ? event.metaKey : event.ctrlKey) parts.push("Mod");
  if (mac ? event.ctrlKey : event.metaKey) parts.push(mac ? "Ctrl" : "Meta");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  parts.push(
    key === "+"
      ? "Plus"
      : key === " "
        ? "Space"
        : key.length === 1
          ? key.toUpperCase()
          : key,
  );
  return parts.join("+");
}

export function validBinding(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parts = value.split("+");
  const key = parts.pop()!;
  if (!parts.length && !/^F([1-9]|1[0-2])$/.test(key)) return false;
  if (
    !parts.every(
      (p, i) =>
        ["Mod", "Ctrl", "Meta", "Alt", "Shift"].includes(p) &&
        parts.indexOf(p) === i,
    )
  )
    return false;
  if (parts.length && !parts.some((p) => ["Mod", "Ctrl", "Meta"].includes(p)))
    return false;
  if (
    !/^(?:[A-Z0-9!@#$%^&*()_{}:<>?~,./;='`\[\]\\-]|Plus|Space|ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End|PageUp|PageDown|Backspace|Delete|Enter|F(?:[1-9]|1[0-2]))$/.test(
      key,
    )
  )
    return false;
  return true;
}

// Leave editing, focus traversal and window management to the host.
export function reservedBinding(binding: string) {
  return (
    /^(Mod|Ctrl|Meta)\+(?:[ACVXYZWQTLN]|Tab|Backspace|Delete)$/.test(binding) ||
    /^(?:Alt\+F4|Mod\+Shift\+(?:W|T|N)|Mod\+Alt\+Delete|F(?:1|4|5|6|10|11|12))$/.test(
      binding,
    )
  );
}

export function resolveBindings(saved: unknown): Bindings {
  const result = Object.fromEntries(
    commands.map((c) => [c.id, c.binding]),
  ) as Bindings;
  if (!saved || typeof saved !== "object" || Array.isArray(saved))
    return result;
  for (const command of commands) {
    const value = (saved as Record<string, unknown>)[command.id];
    if (value === null || (validBinding(value) && !reservedBinding(value)))
      result[command.id] = value;
  }
  // Malformed or externally edited preferences must never dispatch two commands.
  const seen = new Set<string>();
  for (const command of commands) {
    const value = result[command.id];
    if (value && seen.has(value)) result[command.id] = null;
    else if (value) seen.add(value);
  }
  return result;
}

export function bindingConflict(
  bindings: Bindings,
  id: CommandId,
  value: string | null,
) {
  return value
    ? commands.find((c) => c.id !== id && bindings[c.id] === value)
    : undefined;
}

export function formatBinding(binding: string | null, mac: boolean) {
  return (
    binding
      ?.split("+")
      .map((p) =>
        p === "Mod" ? (mac ? "⌘" : "Ctrl") : p === "Meta" ? "Win" : p,
      )
      .join(" + ") ?? ""
  );
}

export interface CommandContext {
  repository: boolean;
  busy: boolean;
  repositoryCount: number;
  commitForm?: boolean;
  canStage?: boolean;
  canUnstage?: boolean;
}
export function commandEnabled(id: CommandId, context: CommandContext) {
  if (["commands", "settings", "home", "workspaces", "servers"].includes(id))
    return true;
  if (["open", "clone", "init"].includes(id)) return !context.busy;
  if (["nextRepository", "previousRepository"].includes(id))
    return !context.busy && context.repositoryCount > 1;
  if (!context.repository) return false;
  if (id === "commit") return !context.busy && Boolean(context.commitForm);
  if (id === "stageAll") return !context.busy && Boolean(context.canStage);
  if (id === "unstageAll") return !context.busy && Boolean(context.canUnstage);
  return (
    ["history", "changes", "branches", "remotes", "terminal"].includes(id) ||
    !context.busy
  );
}

export function matchShortcut(
  event: KeyboardEvent,
  bindings: Bindings,
  context: CommandContext,
  mac: boolean,
): CommandId | undefined {
  if (
    event.defaultPrevented ||
    event.repeat ||
    event.isComposing ||
    event.keyCode === 229 ||
    event.getModifierState?.("AltGraph")
  )
    return;
  const target = event.target instanceof Element ? event.target : null;
  if (
    target?.closest(
      '[data-shortcut-recorder], [role="dialog"], [role="menu"], [popover]:popover-open',
    ) ||
    document.querySelector('[aria-modal="true"]')
  )
    return;
  const binding = bindingFromEvent(event, mac);
  const command = commands.find(
    (c) => bindings[c.id] === binding && binding !== null,
  );
  if (!command || !commandEnabled(command.id, context)) return;
  if (target?.closest(".terminal-panel, .xterm") && command.id !== "terminal")
    return;
  if (
    target?.closest(
      'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
    ) &&
    command.id !== "commands" &&
    !(command.id === "commit" && target?.closest("[data-commit-form]")) &&
    !(command.id === "terminal" && target?.closest(".terminal-panel, .xterm"))
  )
    return;
  return command.id;
}
