/**
 * Checks the parts of scripts/build-codex-zip.mjs that decide what goes into the
 * Codex ZIP: the manifest it writes, and which installed files it leaves out.
 * Building the ZIP itself needs npm and an Apple Silicon Mac, so CI doesn't run it.
 *
 * Run: node --test test/build-codex-zip.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { codexManifest, isUnused } from "../scripts/build-codex-zip.mjs";

const REAL_MANIFEST = JSON.parse(
  readFileSync(new URL("../plugins/argent/.codex-plugin/plugin.json", import.meta.url), "utf8")
);

test("the real Codex manifest still has the sentence the build replaces", () => {
  // A reworded listing would otherwise fail only when a release is built.
  const manifest = codexManifest(REAL_MANIFEST, "1.2.3");
  assert.doesNotMatch(manifest.interface.longDescription, /npm install -g/);
});

test("the manifest drops the hooks, sets the version, and keeps the rest", () => {
  const manifest = codexManifest(REAL_MANIFEST, "1.2.3");
  assert.equal(manifest.version, "1.2.3");
  assert.equal("hooks" in manifest, false);
  assert.equal(manifest.mcpServers, REAL_MANIFEST.mcpServers);
  assert.deepEqual(manifest.extensions, REAL_MANIFEST.extensions);
  assert.equal("hooks" in REAL_MANIFEST, true, "the source manifest is left as it was");
});

test("the manifest refuses a listing without the install sentence", () => {
  const reworded = structuredClone(REAL_MANIFEST);
  reworded.interface.longDescription = "Install Argent with npm before you start.";
  assert.throws(() => codexManifest(reworded, "1.2.3"), /INSTALL_SENTENCE/);
});

test("files that never load on an Apple Silicon Mac are left out", () => {
  for (const [path, isDirectory] of [
    ["node_modules/zod/index.d.ts", false],
    ["node_modules/zod/index.d.cts", false],
    ["node_modules/@swmansion/argent/dist/cli.js.map", false],
    ["node_modules/.bin", true],
    ["node_modules/tree-sitter/node_modules/.bin", true],
    ["node_modules/tree-sitter/prebuilds/linux-x64", true],
    ["node_modules/tree-sitter/prebuilds/win32-arm64", true],
    ["node_modules/tree-sitter/prebuilds/darwin-x64", true],
    ["node_modules/@swmansion/argent/bin/win32", true],
    ["node_modules/@swmansion/argent/bin/linux", true],
    ["node_modules/@swmansion/argent/bin/linux-arm64", true],
  ]) {
    assert.equal(isUnused(path, isDirectory), true, path);
  }
});

test("everything the server can run on an Apple Silicon Mac stays", () => {
  for (const [path, isDirectory] of [
    ["node_modules", true],
    ["node_modules/@swmansion/argent/dist/cli.js", false],
    ["node_modules/@swmansion/argent/bin/darwin", true],
    ["node_modules/@swmansion/argent/bin/network-inspector", true],
    ["node_modules/@swmansion/argent/bin/argent-android-devtools-0.4.0.apk", false],
    ["node_modules/tree-sitter/prebuilds/darwin-arm64", true],
    ["node_modules/tree-sitter/prebuilds/darwin-x64+arm64", true],
    ["node_modules/some-package/bin/linux", true],
    ["node_modules/some-package/types.ts", false],
  ]) {
    assert.equal(isUnused(path, isDirectory), false, path);
  }
});
