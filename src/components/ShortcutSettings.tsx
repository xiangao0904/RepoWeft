import { useState } from "react";
import { useI18n } from "../lib/i18n";
import {
  commands,
  bindingFromEvent,
  bindingConflict,
  formatBinding,
  isMac,
  validBinding,
  reservedBinding,
  type Bindings,
  type CommandId,
} from "../lib/shortcuts";

export function ShortcutSettings({
  bindings,
  onChange,
}: {
  bindings: Bindings;
  onChange: (value: Bindings) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState("");
  const [recording, setRecording] = useState<CommandId | null>(null);
  const [error, setError] = useState("");
  const mac = isMac();
  function assign(id: CommandId, value: string | null) {
    const conflict = bindingConflict(bindings, id, value);
    if (conflict) {
      setError(
        `${t("shortcutConflict")} ${t(conflict.label)} (${formatBinding(value, mac)})`,
      );
      return;
    }
    onChange({ ...bindings, [id]: value });
    setError("");
    setRecording(null);
  }
  const filtered = commands.filter((c) =>
    `${t(c.label)} ${t(c.group)} ${formatBinding(bindings[c.id], mac)}`
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  return (
    <section className="settings-section shortcut-settings">
      <div className="shortcut-heading">
        <h3 className="section-label">{t("shortcuts")}</h3>
        <button
          className="text-button"
          onClick={() => {
            onChange(
              Object.fromEntries(
                commands.map((c) => [c.id, c.binding]),
              ) as Bindings,
            );
            setRecording(null);
            setError("");
          }}
        >
          {t("shortcutResetAll")}
        </button>
      </div>
      <p className="shortcut-description">{t("shortcutDescription")}</p>
      <input
        className="shortcut-search"
        type="search"
        aria-label={t("shortcutSearch")}
        placeholder={t("shortcutSearch")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setRecording(null);
          setError("");
        }}
      />
      <p className="shortcut-feedback" role={error ? "alert" : "status"}>
        {error || (recording ? t("shortcutRecordHint") : "")}
      </p>
      {(
        ["shortcutGeneral", "shortcutNavigation", "shortcutRepository"] as const
      ).map((group) => {
        const items = filtered.filter((c) => c.group === group);
        return (
          items.length > 0 && (
            <div className="shortcut-group" key={group}>
              <h4>{t(group)}</h4>
              <div className="settings-card">
                {items.map((command) => (
                  <div className="settings-row shortcut-row" key={command.id}>
                    <div>
                      <strong>{t(command.label)}</strong>
                      {bindings[command.id] !== command.binding && (
                        <small>{t("shortcutCustomized")}</small>
                      )}
                    </div>
                    <div className="shortcut-controls">
                      <button
                        className={`shortcut-binding ${recording === command.id ? "recording" : ""}`}
                        data-shortcut-recorder
                        aria-label={`${t("shortcutChange")}: ${t(command.label)}`}
                        aria-pressed={recording === command.id}
                        onClick={() => {
                          setRecording(
                            recording === command.id ? null : command.id,
                          );
                          setError("");
                        }}
                        onBlur={() => setRecording(null)}
                        onKeyDown={(event) => {
                          if (recording !== command.id) return;
                          if (event.key === "Tab") {
                            setRecording(null);
                            return;
                          }
                          event.preventDefault();
                          event.stopPropagation();
                          if (event.key === "Escape") {
                            setRecording(null);
                            setError("");
                            return;
                          }
                          if (
                            event.repeat ||
                            event.nativeEvent.isComposing ||
                            event.keyCode === 229 ||
                            event.getModifierState("AltGraph")
                          )
                            return;
                          const value = bindingFromEvent(event, mac);
                          if (!value) return;
                          if (!validBinding(value)) {
                            setError(t("shortcutInvalid"));
                            return;
                          }
                          if (reservedBinding(value)) {
                            setError(t("shortcutReserved"));
                            return;
                          }
                          assign(command.id, value);
                        }}
                      >
                        <kbd>
                          {recording === command.id
                            ? t("shortcutRecord")
                            : formatBinding(bindings[command.id], mac) ||
                              t("shortcutUnassigned")}
                        </kbd>
                      </button>
                      <button
                        className="text-button"
                        disabled={!bindings[command.id]}
                        aria-label={`${t("shortcutClear")}: ${t(command.label)}`}
                        onClick={() => assign(command.id, null)}
                      >
                        {t("shortcutClear")}
                      </button>
                      <button
                        className="text-button"
                        disabled={bindings[command.id] === command.binding}
                        aria-label={`${t("shortcutReset")}: ${t(command.label)}`}
                        onClick={() => assign(command.id, command.binding)}
                      >
                        {t("shortcutReset")}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )
        );
      })}
      {!filtered.length && <p>{t("noResults")}</p>}
    </section>
  );
}
