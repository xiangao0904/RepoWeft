import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { getVersion } from "@tauri-apps/api/app";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import { openUrl } from "@tauri-apps/plugin-opener";
import Markdown from "react-markdown";
import {
  createUpdateController,
  type UpdateController,
  type UpdateState,
} from "../lib/updates";
import { useI18n, type MessageKey } from "../lib/i18n";
import { Modal } from "./ui";

const storageKey = "repoweft.v1.updates";

function ExternalLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        if (!isTauri()) return;
        event.preventDefault();
        void openUrl(href).catch((error) => console.error(error));
      }}
    >
      {children}
    </a>
  );
}

const UpdatesContext = createContext<{
  controller: UpdateController;
  version: string;
} | null>(null);
function initialPreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    return {
      autoCheck: typeof value.autoCheck === "boolean" ? value.autoCheck : true,
      skippedVersion:
        typeof value.skippedVersion === "string" ? value.skippedVersion : "",
      lastChecked:
        typeof value.lastChecked === "number" &&
        Number.isFinite(value.lastChecked)
          ? value.lastChecked
          : null,
    };
  } catch {
    return {};
  }
}
export function UpdatesProvider({
  children,
  busy,
  deferDialog,
  onInstallLock,
}: {
  children: ReactNode;
  busy: boolean;
  deferDialog: boolean;
  onInstallLock: (locked: boolean) => void;
}) {
  const { t } = useI18n();
  const current = useRef({ busy, onInstallLock });
  current.current = { busy, onInstallLock };
  const [version, setVersion] = useState(__APP_VERSION__);
  const [controller] = useState(() =>
    createUpdateController({
      initial: initialPreferences(),
      check: async (options) => {
        if (!isTauri()) throw new Error("Desktop only");
        const update = await check(options);
        if (!update) return null;
        return {
          version: update.version,
          body: update.body,
          download: (progress, downloadOptions) =>
            update.download((event) => progress(event), downloadOptions),
          install: () => update.install(),
          close: () => update.close(),
        };
      },
      canInstall: async () =>
        !current.current.busy && (await invoke<boolean>("update_can_install")),
      installLock: (locked) => current.current.onInstallLock(locked),
      restart: relaunch,
      save: (value) => {
        try {
          localStorage.setItem(storageKey, JSON.stringify(value));
        } catch {
          /* Storage may be unavailable. */
        }
      },
    }),
  );
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const autoAttempted = useRef(false);
  useEffect(() => {
    if (isTauri())
      void getVersion()
        .then(setVersion)
        .catch(() => {});
  }, []);
  useEffect(() => {
    if (
      !isTauri() ||
      import.meta.env.DEV ||
      !state.autoCheck ||
      autoAttempted.current
    )
      return;
    const timer = window.setTimeout(() => {
      autoAttempted.current = true;
      void controller.check(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [controller, state.autoCheck]);
  const locked = state.phase === "downloading" || state.phase === "installing";
  return (
    <UpdatesContext.Provider value={{ controller, version }}>
      {children}
      {state.dialog && (!deferDialog || locked) && (
        <Modal
          title={t("updateAvailable").replace("{version}", state.version)}
          onClose={() => controller.dismiss()}
        >
          <div className="modal-content update-dialog">
            <p>
              {t("updateVersionChange")
                .replace("{current}", version)
                .replace("{next}", state.version)}
            </p>
            {state.notes && (
              <div className="update-notes">
                <Markdown
                  skipHtml
                  disallowedElements={["img"]}
                  urlTransform={(url) =>
                    /^https?:\/\//i.test(url) ? url : undefined
                  }
                  components={{
                    a: ({ href, children }) =>
                      href ? (
                        <ExternalLink href={href}>{children}</ExternalLink>
                      ) : (
                        children
                      ),
                  }}
                >
                  {state.notes}
                </Markdown>
              </div>
            )}
            {state.phase === "downloading" && (
              <div role="status">
                <p>
                  {t("updateDownloading")}
                  {state.total
                    ? ` ${Math.min(100, Math.round((state.downloaded / state.total) * 100))}%`
                    : ` ${(state.downloaded / 1048576).toFixed(1)} MB`}
                </p>
                <progress
                  aria-label={t("updateDownloading")}
                  max={state.total || undefined}
                  value={state.total ? state.downloaded : undefined}
                />
              </div>
            )}
            {state.phase === "ready" && <p>{t("updateReady")}</p>}
            {state.phase === "installing" && (
              <p role="status">{t("updateInstalling")}</p>
            )}
            {state.failure && (
              <p role="alert" className="inline-error">
                {t(failureKey(state.failure))}
                {state.failure === "download" && (
                  <>
                    {" "}
                    <ExternalLink
                      href={`https://github.com/xiangao0904/RepoWeft/releases/tag/v${encodeURIComponent(state.version)}`}
                    >
                      {t("updateOpenRelease")}
                    </ExternalLink>
                  </>
                )}
              </p>
            )}
            <footer>
              {state.phase === "available" && (
                <button
                  className="text-button"
                  onClick={() => controller.skip()}
                >
                  {t("updateSkip")}
                </button>
              )}
              <button
                className="secondary-button"
                disabled={state.phase === "installing"}
                onClick={() => controller.dismiss()}
              >
                {t("updateLater")}
              </button>
              <button
                className="primary-button"
                disabled={locked}
                onClick={() =>
                  void (state.phase === "ready"
                    ? controller.install()
                    : controller.download())
                }
              >
                {t(
                  state.phase === "ready"
                    ? "updateInstall"
                    : state.phase === "installing"
                      ? "updateInstalling"
                      : "updateDownload",
                )}
              </button>
            </footer>
          </div>
        </Modal>
      )}
    </UpdatesContext.Provider>
  );
}
function failureKey(failure: NonNullable<UpdateState["failure"]>): MessageKey {
  return {
    check: "updateCheckFailed",
    download: "updateDownloadFailed",
    install: "updateInstallFailed",
    blocked: "updateInstallBlocked",
  }[failure] as MessageKey;
}
function useUpdates() {
  const value = useContext(UpdatesContext);
  if (!value) throw new Error("UpdatesProvider is required");
  return value;
}

export function AppVersion() {
  const { version } = useUpdates();
  return <>v{version}</>;
}

export function UpdateSettings() {
  const { controller, version } = useUpdates();
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
  );
  const { t, locale } = useI18n();
  return (
    <section className="settings-section">
      <h3 className="section-label">{t("updates")}</h3>
      <div className="settings-card">
        <div className="settings-row">
          <div>
            <strong>
              {t("updateCurrentVersion")} {version}
            </strong>
            <p>
              {state.lastChecked
                ? t("updateLastChecked").replace(
                    "{time}",
                    new Date(state.lastChecked).toLocaleString(locale),
                  )
                : t("updateNeverChecked")}
            </p>
          </div>
          <button
            className="secondary-button"
            disabled={
              !isTauri() ||
              ["checking", "downloading", "installing"].includes(state.phase)
            }
            onClick={() => void controller.check(true)}
          >
            {t(
              state.phase === "checking"
                ? "updateChecking"
                : state.phase === "ready"
                  ? "updateInstall"
                  : "updateCheck",
            )}
          </button>
        </div>
        <div className="settings-row">
          <label className="update-auto-check">
            <input
              type="checkbox"
              checked={state.autoCheck}
              onChange={(event) =>
                controller.setAutoCheck(event.target.checked)
              }
            />
            {t("updateAutoCheck")}
          </label>
        </div>
        <div className="update-status" role="status">
          {!isTauri() ? (
            t("updateDesktopOnly")
          ) : state.failure ? (
            t(failureKey(state.failure))
          ) : state.phase === "available" ||
            state.phase === "ready" ||
            state.phase === "downloading" ? (
            <button className="text-button" onClick={() => controller.show()}>
              {state.phase === "downloading"
                ? t("updateDownloading")
                : t("updateAvailable").replace("{version}", state.version)}
            </button>
          ) : state.latest ? (
            t("updateLatest")
          ) : null}
        </div>
      </div>
    </section>
  );
}
