/**
 * Checks which installed files scripts/build-codex-zip.mjs leaves out of the
 * Codex ZIP. Building the ZIP itself needs npm and a Mac, so CI doesn't run it.
 *
 * Run: node --test test/build-codex-zip.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { isUnused } from "../scripts/build-codex-zip.mjs";

test("files that never load on a Mac are left out", () => {
  for (const [path, isDirectory] of [
    ["node_modules/zod/index.d.ts", false],
    ["node_modules/zod/index.d.cts", false],
    ["node_modules/@swmansion/argent/dist/cli.js.map", false],
    ["node_modules/.bin", true],
    ["node_modules/tree-sitter/node_modules/.bin", true],
    ["node_modules/tree-sitter/prebuilds/linux-x64", true],
    ["node_modules/tree-sitter/prebuilds/win32-arm64", true],
    ["node_modules/@swmansion/argent/bin/win32", true],
    ["node_modules/@swmansion/argent/bin/linux", true],
    ["node_modules/@swmansion/argent/bin/linux-arm64", true],
  ]) {
    assert.equal(isUnused(path, isDirectory), true, path);
  }
});

test("everything the server can run on a Mac stays", () => {
  for (const [path, isDirectory] of [
    ["node_modules", true],
    ["node_modules/@swmansion/argent/dist/cli.js", false],
    ["node_modules/@swmansion/argent/bin/darwin", true],
    ["node_modules/@swmansion/argent/bin/network-inspector", true],
    ["node_modules/@swmansion/argent/bin/argent-android-devtools-0.4.0.apk", false],
    ["node_modules/tree-sitter/prebuilds/darwin-arm64", true],
    ["node_modules/tree-sitter/prebuilds/darwin-x64", true],
    ["node_modules/tree-sitter/prebuilds/darwin-x64+arm64", true],
    ["node_modules/some-package/bin/linux", true],
    ["node_modules/some-package/types.ts", false],
  ]) {
    assert.equal(isUnused(path, isDirectory), false, path);
  }
});
