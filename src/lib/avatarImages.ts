const STORAGE_KEY = "repoweft.avatar.images.v1";
const TTL = 15 * 60_000;
const RETRY = 60_000;
const MAX_ENTRIES = 128;
const MAX_IMAGE = 96_000;
const MAX_TOTAL = 1_500_000;
const DATA_IMAGE =
  /^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export function avatarImageIdentity(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return null;
    if (url.hostname === "avatars.githubusercontent.com") {
      const id = url.pathname.match(/^\/u\/(\d{1,20})\/?$/)?.[1];
      return id ? `u/${id}` : null;
    }
    if (url.hostname === "github.com") {
      const login = url.pathname.match(
        /^\/([a-z\d](?:[a-z\d-]*[a-z\d])?)\.png$/i,
      )?.[1];
      return login ? `login/${login.toLowerCase()}` : null;
    }
  } catch {
    /* Invalid or unsupported image URL. */
  }
  return null;
}
export function avatarImageUrl(identity: string): string | null {
  if (/^u\/\d{1,20}$/.test(identity))
    return `https://avatars.githubusercontent.com/${identity}?s=80&v=4`;
  if (/^login\/[a-z\d](?:[a-z\d-]*[a-z\d])?$/.test(identity))
    return `https://github.com/${identity.slice(6)}.png?s=80`;
  return null;
}
type Entry = { data: string; checked: number };
type ImageStorage = Pick<Storage, "getItem" | "setItem">;
export function createAvatarImageCache(
  load: (identity: string) => Promise<string>,
  storage?: ImageStorage,
  now: () => number = Date.now,
) {
  const entries = new Map<string, Entry>();
  const pending = new Map<string, Promise<void>>();
  const retryAt = new Map<string, number>();
  const listeners = new Set<() => void>();
  let bytes = 0;
  let active = 0;
  const queue: (() => void)[] = [];
  const emit = () => {
    for (const listener of listeners) listener();
  };
  function trim() {
    while (entries.size > MAX_ENTRIES || bytes > MAX_TOTAL) {
      const key = entries.keys().next().value!;
      bytes -= entries.get(key)!.data.length;
      entries.delete(key);
    }
  }
  function put(key: string, entry: Entry) {
    bytes -= entries.get(key)?.data.length ?? 0;
    entries.delete(key);
    entries.set(key, entry);
    bytes += entry.data.length;
    trim();
  }
  try {
    const saved: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) || "null");
    if (Array.isArray(saved))
      for (const item of saved.slice(-MAX_ENTRIES)) {
        if (
          Array.isArray(item) &&
          typeof item[0] === "string" &&
          avatarImageUrl(item[0]) &&
          typeof item[1]?.data === "string" &&
          item[1].data.length <= MAX_IMAGE &&
          DATA_IMAGE.test(item[1].data) &&
          Number.isFinite(item[1].checked) &&
          item[1].checked >= 0
        ) {
          put(item[0], {
            data: item[1].data,
            checked: Math.min(item[1].checked, now()),
          });
        }
      }
  } catch {
    /* Storage is optional; memory caching still works. */
  }
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    // Shrink only the persisted copy if the shared origin's quota is tight.
    const saved = [...entries];
    while (saved.length) {
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(saved));
        return;
      } catch {
        saved.shift();
      }
    }
  }
  function save() {
    if (saveTimer === undefined) saveTimer = setTimeout(flush, 50);
  }
  function peek(url: string | null) {
    const identity = url && avatarImageIdentity(url);
    const entry = identity ? entries.get(identity) : undefined;
    if (identity && entry) {
      entries.delete(identity);
      entries.set(identity, entry);
    }
    return entry?.data ?? "";
  }
  function refresh(url: string | null): Promise<void> {
    const identity = url && avatarImageIdentity(url);
    if (!identity) return Promise.resolve();
    const running = pending.get(identity);
    if (running) return running;
    const entry = entries.get(identity);
    if (
      (entry && entry.checked + TTL > now()) ||
      (retryAt.get(identity) ?? 0) > now() ||
      pending.size >= MAX_ENTRIES
    )
      return Promise.resolve();
    const task = (async () => {
      if (active >= 2) await new Promise<void>((done) => queue.push(done));
      else active++;
      try {
        const data = await load(identity);
        if (data.length > MAX_IMAGE || !DATA_IMAGE.test(data))
          throw new Error("Invalid avatar image");
        put(identity, { data, checked: now() });
        retryAt.delete(identity);
        save();
        emit();
      } catch {
        if (retryAt.size >= MAX_ENTRIES)
          retryAt.delete(retryAt.keys().next().value!);
        retryAt.set(identity, now() + RETRY);
        // A failed update must never replace a previously successful image.
      } finally {
        const next = queue.shift();
        if (next) next();
        else active--;
      }
    })();
    pending.set(identity, task);
    void task.then(() => pending.delete(identity));
    return task;
  }
  return {
    peek,
    refresh,
    flush,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
