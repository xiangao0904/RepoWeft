export type UpdatePhase =
  "idle" | "checking" | "available" | "downloading" | "ready" | "installing";
export type UpdateFailure = "check" | "download" | "install" | "blocked" | null;
export interface UpdatePackage {
  version: string;
  body?: string;
  download: (
    progress: (event: {
      event: string;
      data?: { contentLength?: number; chunkLength?: number };
    }) => void,
    options: { timeout: number },
  ) => Promise<void>;
  install: () => Promise<void>;
  close: () => Promise<void>;
}
export interface UpdateState {
  phase: UpdatePhase;
  version: string;
  notes: string;
  downloaded: number;
  total?: number;
  lastChecked: number | null;
  autoCheck: boolean;
  skippedVersion: string;
  failure: UpdateFailure;
  dialog: boolean;
  latest: boolean;
}
export function createUpdateController(deps: {
  check: (options: { timeout: number }) => Promise<UpdatePackage | null>;
  canInstall: () => Promise<boolean>;
  installLock: (locked: boolean) => void;
  restart: () => Promise<void>;
  save: (
    value: Pick<UpdateState, "autoCheck" | "skippedVersion" | "lastChecked">,
  ) => void;
  initial?: Partial<
    Pick<UpdateState, "autoCheck" | "skippedVersion" | "lastChecked">
  >;
  now?: () => number;
}) {
  let state: UpdateState = {
    phase: "idle",
    version: "",
    notes: "",
    downloaded: 0,
    lastChecked: null,
    autoCheck: true,
    skippedVersion: "",
    failure: null,
    dialog: false,
    latest: false,
    ...deps.initial,
  };
  let pending: UpdatePackage | null = null;
  let checking: Promise<void> | null = null;
  let manualRequested = false;
  const listeners = new Set<() => void>();
  const patch = (next: Partial<UpdateState>) => {
    state = { ...state, ...next };
    listeners.forEach((fn) => fn());
  };
  const save = () =>
    deps.save({
      autoCheck: state.autoCheck,
      skippedVersion: state.skippedVersion,
      lastChecked: state.lastChecked,
    });
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    setAutoCheck(value: boolean) {
      patch({ autoCheck: value });
      save();
    },
    dismiss() {
      if (state.phase !== "installing") patch({ dialog: false });
    },
    show() {
      if (pending) patch({ dialog: true });
    },
    skip() {
      if (state.phase !== "available") return;
      patch({ skippedVersion: state.version, dialog: false });
      save();
    },
    check(manual: boolean): Promise<void> {
      if (checking) {
        manualRequested ||= manual;
        return checking;
      }
      if (["downloading", "ready", "installing"].includes(state.phase)) {
        if (manual) patch({ dialog: true });
        return Promise.resolve();
      }
      patch({ phase: "checking", failure: null, latest: false });
      manualRequested = manual;
      checking = (async () => {
        try {
          const update = await deps.check({ timeout: 10_000 });
          if (pending) await pending.close().catch(() => {});
          pending = update;
          patch({
            phase: update ? "available" : "idle",
            version: update?.version ?? "",
            notes: update?.body ?? "",
            lastChecked: (deps.now ?? Date.now)(),
            dialog:
              !!update &&
              (manualRequested ||
                (state.autoCheck && update.version !== state.skippedVersion)),
            latest: !update,
          });
          save();
        } catch {
          patch({
            phase: pending ? "available" : "idle",
            failure: "check",
            dialog: false,
          });
        } finally {
          checking = null;
        }
      })();
      return checking;
    },
    async download() {
      if (!pending || state.phase !== "available") return;
      patch({
        phase: "downloading",
        downloaded: 0,
        total: undefined,
        failure: null,
        dialog: true,
      });
      try {
        await pending.download(
          (event) => {
            if (event.event === "Started")
              patch({ total: event.data?.contentLength });
            if (event.event === "Progress")
              patch({
                downloaded: state.downloaded + (event.data?.chunkLength ?? 0),
              });
          },
          { timeout: 300_000 },
        );
        patch({ phase: "ready" });
      } catch {
        patch({ phase: "available", failure: "download" });
      }
    },
    async install() {
      if (!pending || state.phase !== "ready") return;
      patch({ phase: "installing", failure: null });
      deps.installLock(true);
      try {
        if (!(await deps.canInstall())) {
          patch({ phase: "ready", failure: "blocked" });
          return;
        }
        await pending.install();
        await deps.restart();
      } catch {
        patch({ phase: "ready", failure: "install" });
      } finally {
        deps.installLock(false);
      }
    },
  };
}
export type UpdateController = ReturnType<typeof createUpdateController>;
