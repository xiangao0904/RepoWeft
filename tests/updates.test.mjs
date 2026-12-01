import test from "node:test";
import assert from "node:assert/strict";
import { createUpdateController } from "../src/lib/updates.ts";

function setup(overrides = {}) {
  const events = [];
  const update = {
    version: "0.2.0",
    body: "Release notes",
    async download(progress, options) {
      events.push(["download", options.timeout]);
      progress({ event: "Started", data: { contentLength: 20 } });
      progress({ event: "Progress", data: { chunkLength: 20 } });
    },
    async install() {
      events.push("install");
    },
    async close() {
      events.push("close");
    },
  };
  const deps = {
    async check(options) {
      events.push(["check", options.timeout]);
      return update;
    },
    async canInstall() {
      return true;
    },
    installLock(value) {
      events.push(["lock", value]);
    },
    async restart() {
      events.push("restart");
    },
    save(value) {
      events.push(["save", value]);
    },
    now: () => 1234,
    ...overrides,
  };
  return { controller: createUpdateController(deps), events, update };
}

test("startup check defaults on, checks with timeout, prompts without downloading", async () => {
  const { controller, events } = setup();
  assert.equal(controller.getSnapshot().autoCheck, true);
  await controller.check(false);
  assert.equal(controller.getSnapshot().dialog, true);
  assert.equal(controller.getSnapshot().lastChecked, 1234);
  assert.deepEqual(events[0], ["check", 10000]);
  assert.equal(
    events.some((event) => event[0] === "download"),
    false,
  );
});

test("offline startup is silent, preserves last successful time and permits manual retry", async () => {
  let fail = true;
  const { controller } = setup({
    initial: { lastChecked: 100 },
    check: async () => {
      if (fail) throw new Error("network timeout");
      return null;
    },
  });
  await controller.check(false);
  assert.equal(controller.getSnapshot().dialog, false);
  assert.equal(controller.getSnapshot().failure, "check");
  assert.equal(controller.getSnapshot().lastChecked, 100);
  fail = false;
  await controller.check(true);
  assert.equal(controller.getSnapshot().latest, true);
  assert.equal(controller.getSnapshot().failure, null);
  assert.equal(controller.getSnapshot().lastChecked, 1234);
});

test("skipped versions remain discoverable by manual check, concurrent checks share one request", async () => {
  let resolve;
  let calls = 0;
  const { controller, update } = setup({
    initial: { skippedVersion: "0.2.0" },
    check: () => {
      calls++;
      return new Promise((done) => {
        resolve = done;
      });
    },
  });
  const first = controller.check(false);
  const second = controller.check(true);
  assert.equal(first, second);
  resolve(update);
  await first;
  assert.equal(calls, 1);
  assert.equal(controller.getSnapshot().dialog, true);
  controller.skip();
  assert.equal(controller.getSnapshot().dialog, false);
  const next = controller.check(false);
  resolve(update);
  await next;
  assert.equal(controller.getSnapshot().dialog, false);
});

test("download and verified installation require separate actions, active tasks block installation", async () => {
  let idle = false;
  const { controller, events } = setup({ canInstall: async () => idle });
  await controller.check(true);
  await controller.download();
  assert.equal(controller.getSnapshot().phase, "ready");
  assert.equal(controller.getSnapshot().downloaded, 20);
  assert.equal(events.includes("install"), false);
  controller.dismiss();
  assert.equal(controller.getSnapshot().dialog, false);
  await controller.check(true);
  assert.equal(controller.getSnapshot().dialog, true);
  await controller.install();
  assert.equal(controller.getSnapshot().failure, "blocked");
  assert.equal(events.includes("install"), false);
  idle = true;
  await controller.install();
  assert.equal(events.includes("install"), true);
  assert.equal(events.includes("restart"), true);
  assert.deepEqual(events.at(-1), ["lock", false]);
});

test("failed downloads can retry and never invoke the installer", async () => {
  const { controller, update, events } = setup();
  update.download = async () => {
    throw new Error("signature mismatch");
  };
  await controller.check(true);
  await controller.download();
  assert.equal(controller.getSnapshot().phase, "available");
  assert.equal(controller.getSnapshot().failure, "download");
  await controller.install();
  assert.equal(events.includes("install"), false);
  update.download = async () => {};
  await controller.download();
  assert.equal(controller.getSnapshot().phase, "ready");
});

test("downloads continue in the background and cannot start twice", async () => {
  let finish;
  let downloads = 0;
  const { controller, update } = setup();
  update.download = () => {
    downloads++;
    return new Promise((resolve) => {
      finish = resolve;
    });
  };
  await controller.check(true);
  const request = controller.download();
  controller.dismiss();
  assert.equal(controller.getSnapshot().dialog, false);
  assert.equal(controller.getSnapshot().phase, "downloading");
  await controller.download();
  assert.equal(downloads, 1);
  controller.show();
  assert.equal(controller.getSnapshot().dialog, true);
  finish();
  await request;
  assert.equal(controller.getSnapshot().phase, "ready");
});

test("automatic-check preference is saved immediately and respected while check is in flight", async () => {
  let resolve;
  const { controller, update, events } = setup({
    check: () =>
      new Promise((done) => {
        resolve = done;
      }),
  });
  const request = controller.check(false);
  controller.setAutoCheck(false);
  assert.equal(events.at(-1)[1].autoCheck, false);
  resolve(update);
  await request;
  assert.equal(controller.getSnapshot().dialog, false);
});
