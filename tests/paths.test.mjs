import test from "node:test";
import assert from "node:assert/strict";
import { absolutePath } from "../src/lib/paths.ts";

test("joins with the native separator on Windows", () => {
  assert.equal(
    absolutePath("D:\\myfiles\\app", "src/main.ts", "\\"),
    "D:\\myfiles\\app\\src\\main.ts",
  );
});

test("normalises a root written with forward slashes", () => {
  assert.equal(
    absolutePath("D:/myfiles/app/", "src/main.ts", "\\"),
    "D:\\myfiles\\app\\src\\main.ts",
  );
});

test("never leaves a forward slash on Windows", () => {
  assert.ok(
    !absolutePath("D:\\myfiles\\app", "src/nested/file.ts", "\\").includes("/"),
  );
});

test("collapses repeated separators inside the relative path", () => {
  assert.equal(
    absolutePath("D:\\myfiles\\app", "src//nested\\file.ts", "\\"),
    "D:\\myfiles\\app\\src\\nested\\file.ts",
  );
});

test("keeps posix paths intact", () => {
  assert.equal(
    absolutePath("/home/me/app/", "src/main.ts", "/"),
    "/home/me/app/src/main.ts",
  );
});

test("handles a repository at a drive root", () => {
  assert.equal(absolutePath("D:\\", "src/main.ts", "\\"), "D:\\src\\main.ts");
});

test("handles a repository at the filesystem root", () => {
  assert.equal(absolutePath("/", "src/main.ts", "/"), "/src/main.ts");
});
