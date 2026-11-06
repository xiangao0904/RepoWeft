import test from "node:test";
import assert from "node:assert/strict";
import {
  avatarImageIdentity,
  avatarImageUrl,
  createAvatarImageCache,
} from "../src/lib/avatarImages.ts";
const url = "https://avatars.githubusercontent.com/u/123?s=48&repoweft=old";
const oldImage = "data:image/png;base64,b2xk";
const newImage = "data:image/png;base64,bmV3";
function storage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, value),
  };
}
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};

test("account sizes and cache-busting URLs share one numeric identity", () => {
  assert.equal(avatarImageIdentity(url), "u/123");
  assert.equal(
    avatarImageIdentity("https://avatars.githubusercontent.com/u/123?s=80&v=4"),
    "u/123",
  );
  assert.equal(
    avatarImageIdentity("https://github.com/ALICE.png"),
    "login/alice",
  );
  for (const invalid of [
    "http://avatars.githubusercontent.com/u/1",
    "https://evil.test/u/1",
    "https://avatars.githubusercontent.com/u/1/other",
    "https://user@avatars.githubusercontent.com/u/1",
    "https://avatars.githubusercontent.com:123/u/1",
    "https://github.com/alice/other.png",
  ])
    assert.equal(avatarImageIdentity(invalid), null);
  assert.equal(
    avatarImageUrl("u/1"),
    "https://avatars.githubusercontent.com/u/1?s=80&v=4",
  );
  assert.equal(avatarImageUrl("u/1?x=1"), null);
});
test("one image download serves all consumers and the next mount synchronously", async () => {
  let calls = 0;
  const pending = deferred();
  const cache = createAvatarImageCache(async (id) => {
    assert.equal(id, "u/123");
    calls++;
    return pending.promise;
  });
  let updates = 0;
  const unsubscribe = cache.subscribe(() => updates++);
  const a = cache.refresh(url),
    b = cache.refresh("https://avatars.githubusercontent.com/u/123?s=80");
  assert.equal(calls, 1);
  assert.equal(cache.peek(url), "");
  pending.resolve(oldImage);
  await Promise.all([a, b]);
  assert.equal(cache.peek(url), oldImage);
  assert.equal(updates, 1);
  await cache.refresh(url);
  assert.equal(calls, 1);
  unsubscribe();
});
test("persisted image data is available before any network work after restart", async () => {
  const disk = storage();
  const first = createAvatarImageCache(async () => oldImage, disk);
  await first.refresh(url);
  first.flush();
  let calls = 0;
  const restarted = createAvatarImageCache(async () => {
    calls++;
    throw new Error("offline");
  }, disk);
  assert.equal(restarted.peek(url), oldImage);
  await restarted.refresh(url);
  assert.equal(calls, 0);
});
test("stale image remains visible during revalidation and all consumers update together", async () => {
  let now = 1000;
  let pending = null;
  let calls = 0;
  const cache = createAvatarImageCache(
    async () => {
      calls++;
      return pending ? pending.promise : oldImage;
    },
    undefined,
    () => now,
  );
  await cache.refresh(url);
  now += 900_001;
  pending = deferred();
  const refresh = cache.refresh(url);
  assert.equal(cache.peek(url), oldImage);
  assert.equal(calls, 2);
  await cache.refresh("https://evil.test/image");
  pending.resolve(newImage);
  await refresh;
  assert.equal(cache.peek(url), newImage);
});
test("failed refresh retains stale data and shares retry cooldown across remounts", async () => {
  let now = 0;
  let offline = false;
  let calls = 0;
  const cache = createAvatarImageCache(
    async () => {
      calls++;
      if (offline) throw new Error("offline");
      return oldImage;
    },
    undefined,
    () => now,
  );
  await cache.refresh(url);
  now += 900_001;
  offline = true;
  await cache.refresh(url);
  assert.equal(cache.peek(url), oldImage);
  await Promise.all(Array.from({ length: 20 }, () => cache.refresh(url)));
  assert.equal(calls, 2);
  now += 60_001;
  offline = false;
  await cache.refresh(url);
  assert.equal(calls, 3);
});
test("invalid and oversized downloads never replace a working image", async () => {
  let now = 0;
  let image = oldImage;
  const cache = createAvatarImageCache(
    async () => image,
    undefined,
    () => now,
  );
  await cache.refresh(url);
  for (const invalid of [
    "data:text/html;base64,b2xk",
    "data:image/svg+xml;base64,b2xk",
    "data:image/png;base64," + "A".repeat(100_000),
  ]) {
    now += 900_001;
    image = invalid;
    await cache.refresh(url);
    assert.equal(cache.peek(url), oldImage);
  }
});
test("image queue stays at two downloads and disk storage stays bounded", async () => {
  let active = 0,
    peak = 0;
  const disk = storage();
  const cache = createAvatarImageCache(async () => {
    active++;
    peak = Math.max(peak, active);
    await new Promise((done) => setTimeout(done, 0));
    active--;
    return oldImage;
  }, disk);
  await Promise.all(
    Array.from({ length: 20 }, (_, id) =>
      cache.refresh(`https://avatars.githubusercontent.com/u/${id}`),
    ),
  );
  assert.equal(peak, 2);
  for (let id = 20; id < 150; id++)
    await cache.refresh(`https://avatars.githubusercontent.com/u/${id}`);
  cache.flush();
  const saved = disk.getItem("repoweft.avatar.images.v1");
  assert.ok(JSON.parse(saved).length <= 128);
  assert.equal(cache.peek("https://avatars.githubusercontent.com/u/0"), "");
  assert.equal(
    cache.peek("https://avatars.githubusercontent.com/u/149"),
    oldImage,
  );
});
test("corrupt storage and quota exhaustion preserve in-memory reuse", async () => {
  const cache = createAvatarImageCache(async () => oldImage, {
    getItem: () => "{broken",
    setItem: () => {
      throw new Error("quota");
    },
  });
  await cache.refresh(url);
  assert.doesNotThrow(() => cache.flush());
  assert.equal(cache.peek(url), oldImage);
});

test("encoded image budget evicts older pictures without dropping the newest", async () => {
  const disk = storage();
  const image = "data:image/png;base64," + "A".repeat(89_000);
  const cache = createAvatarImageCache(async () => image, disk);
  for (let id = 0; id < 20; id++)
    await cache.refresh(`https://avatars.githubusercontent.com/u/${id}`);
  cache.flush();
  const saved = JSON.parse(disk.getItem("repoweft.avatar.images.v1"));
  assert.ok(
    saved.reduce((sum, [, item]) => sum + item.data.length, 0) <= 1_500_000,
  );
  assert.equal(cache.peek("https://avatars.githubusercontent.com/u/19"), image);
  assert.equal(cache.peek("https://avatars.githubusercontent.com/u/0"), "");
});
