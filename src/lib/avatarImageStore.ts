import { invoke } from "@tauri-apps/api/core";
import { useEffect, useSyncExternalStore } from "react";
import {
  avatarImageIdentity,
  avatarImageUrl,
  createAvatarImageCache,
} from "./avatarImages";

async function loadImage(identity: string): Promise<string> {
  let data: string;
  if ("__TAURI_INTERNALS__" in globalThis) {
    const image = await invoke<{ mime: string; bytes: number[] }>(
      "github_avatar_image",
      { identity },
    );
    if (image.bytes.length > 72_000) throw new Error("Avatar too large");
    let binary = "";
    for (let i = 0; i < image.bytes.length; i += 8192)
      binary += String.fromCharCode(...image.bytes.slice(i, i + 8192));
    data = `data:${image.mime};base64,${btoa(binary)}`;
  } else {
    const response = await fetch(avatarImageUrl(identity)!, {
      signal: AbortSignal.timeout(8000),
      cache: "no-cache",
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!response.ok) throw new Error("Avatar unavailable");
    const reader = response.body?.getReader();
    if (!reader) throw new Error("Empty avatar");
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let length = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        length += value.length;
        if (length > 72_000) throw new Error("Avatar too large");
        chunks.push(value);
      }
    } finally {
      await reader.cancel();
    }
    const blob = new Blob(chunks, {
      type: response.headers.get("content-type")?.split(";")[0],
    });
    data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  // Publish only decoded images, keeping every consumer on the old image until ready.
  const image = new Image();
  image.src = data;
  await image.decode();
  return data;
}
let storage: Storage | undefined;
try {
  storage = localStorage;
} catch {
  /* Storage is optional. */
}
const images = createAvatarImageCache(loadImage, storage);
window.addEventListener("pagehide", images.flush);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) images.flush();
});
// One scheduler per window, regardless of the number of commit rows.
const visible = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | undefined;
function refreshVisible() {
  if (document.hidden) return;
  for (const identity of visible.keys())
    void images.refresh(avatarImageUrl(identity));
}
window.addEventListener("online", refreshVisible);
window.addEventListener("focus", refreshVisible);
document.addEventListener("visibilitychange", refreshVisible);

export function useAvatarImage(url: string | null) {
  const identity = url && avatarImageIdentity(url);
  const data = useSyncExternalStore(
    images.subscribe,
    () => images.peek(url),
    () => "",
  );
  useEffect(() => {
    if (!identity) return;
    visible.set(identity, (visible.get(identity) ?? 0) + 1);
    void images.refresh(avatarImageUrl(identity));
    timer ??= setInterval(refreshVisible, 60_000);
    return () => {
      const count = visible.get(identity)! - 1;
      if (count) visible.set(identity, count);
      else visible.delete(identity);
      if (!visible.size) {
        clearInterval(timer);
        timer = undefined;
      }
    };
  }, [identity]);
  return data;
}
