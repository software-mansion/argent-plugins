/**
 * Pins the plugin's session-start hook (plugins/argent/hooks). For Claude Code:
 * that hooks.json still starts check-argent.mjs, and that the script stays silent
 * when `argent` is on PATH at the plugin's version, tells the agent how to install
 * it when it isn't on PATH, and how to update Argent or the plugin when the
 * versions differ. For Cursor, where the plugin starts Argent with npx: that
 * cursor.json still starts the script, and that the script tells the agent how to
 * run `argent` commands when the command on PATH isn't the plugin's Argent, and
 * that the server can't start without npx. The script is run for real against a
 * PATH this test controls.
 *
 * Run: node --test test/check-argent.test.mjs
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PLUGIN_ROOT = fileURLToPath(new URL("../plugins/argent/", import.meta.url));
const HOOK_SCRIPT = join(PLUGIN_ROOT, "hooks", "check-argent.mjs");
const PLUGIN_VERSION = JSON.parse(
  readFileSync(join(PLUGIN_ROOT, ".claude-plugin", "plugin.json"), "utf8")
).version;
const isWindows = process.platform === "win32";

/**
 * Runs the hook with PATH set to `pathDirs` alone. node itself is spawned by its
 * absolute path, so the PATH under test decides only whether `argent` is found.
 * @param {string[]} pathDirs
 * @param {string} [script] the hook to run, by default the plugin's own
 * @param {string[]} [args] what the hooks file passes after the script
 */
function runHook(pathDirs, script = HOOK_SCRIPT, args = []) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key.toUpperCase() !== "PATH")
  );
  env.PATH = pathDirs.join(isWindows ? ";" : ":");
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env });
}

/**
 * A throwaway directory, removed after the test.
 * @param {import("node:test").TestContext} t
 */
function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), "claude-plugin-hook-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * An `argent` stand-in the way npm installs one globally: an executable script on
 * macOS and Linux, a .cmd shim on Windows. Whatever it's run with, it prints
 * `version`, if given, and exits with `exitCode`. `name` makes it a stand-in for
 * another command, such as `npx`.
 * @param {string} dir
 * @param {{ name?: string, executable?: boolean, version?: string, exitCode?: number }} [options]
 */
function writeFakeArgent(dir, { name = "argent", executable = true, version, exitCode = 0 } = {}) {
  if (isWindows) {
    const lines = ["@echo off", ...(version ? [`echo ${version}`] : []), `exit /b ${exitCode}`];
    writeFileSync(join(dir, `${name}.cmd`), lines.join("\r\n") + "\r\n");
  } else {
    const lines = ["#!/bin/sh", ...(version ? [`echo ${version}`] : []), `exit ${exitCode}`];
    writeFileSync(join(dir, name), lines.join("\n") + "\n", {
      mode: executable ? 0o755 : 0o644,
    });
  }
}

/**
 * A copy of the hook in a plugin folder of its own, whose manifests name
 * `version`, so a test can pick the plugin's version. Returns the copied script.
 * @param {import("node:test").TestContext} t
 * @param {string} version
 */
function pluginCopy(t, version) {
  const root = tempDir(t);
  mkdirSync(join(root, "hooks"));
  const script = join(root, "hooks", "check-argent.mjs");
  copyFileSync(HOOK_SCRIPT, script);
  for (const folder of [".claude-plugin", ".cursor-plugin"]) {
    mkdirSync(join(root, folder));
    writeFileSync(join(root, folder, "plugin.json"), JSON.stringify({ name: "argent", version }));
  }
  return script;
}

/**
 * Runs a copy of the hook whose plugin is at `pluginVersion`, with an `argent`
 * on PATH that reports `argentVersion`.
 * @param {import("node:test").TestContext} t
 * @param {string} pluginVersion
 * @param {string} argentVersion
 */
function runWithVersions(t, pluginVersion, argentVersion) {
  const bin = tempDir(t);
  writeFakeArgent(bin, { version: argentVersion });
  return runHook([bin], pluginCopy(t, pluginVersion));
}

test("hooks.json starts check-argent.mjs with node on every SessionStart", () => {
  const config = JSON.parse(readFileSync(join(PLUGIN_ROOT, "hooks", "hooks.json"), "utf8"));
  const groups = config.hooks.SessionStart;
  assert.equal(groups.length, 1);
  // No matcher: the note has to come back after /clear and compaction too.
  assert.equal(groups[0].matcher, undefined);
  assert.deepEqual(groups[0].hooks, [
    {
      type: "command",
      command: "node",
      args: ["${CLAUDE_PLUGIN_ROOT}/hooks/check-argent.mjs"],
    },
  ]);
  assert.ok(existsSync(HOOK_SCRIPT), `${HOOK_SCRIPT} is missing`);
});

test("prints nothing when argent on PATH is at the plugin's version", (t) => {
  const bin = tempDir(t);
  writeFakeArgent(bin, { version: PLUGIN_VERSION });
  const result = runHook([tempDir(t), bin]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
});

test("prints nothing when argent on PATH doesn't report a version", (t) => {
  for (const fake of [{}, { version: "unknown" }, { version: "0.1.0", exitCode: 1 }]) {
    const bin = tempDir(t);
    writeFakeArgent(bin, fake);
    const result = runHook([bin]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "", JSON.stringify(fake));
  }
});

test("tells Claude to offer an Argent update when argent is older than the plugin", (t) => {
  // 0.9.0 sorts after 0.35.0 as text, so this also pins the numeric comparison.
  const result = runWithVersions(t, "0.35.0", "0.9.0");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.match(
    result.stdout,
    /The Argent plugin for Claude Code has the skills from Argent 0\.35\.0/
  );
  assert.match(result.stdout, /the `argent` command on PATH is the older Argent 0\.9\.0/);
  assert.match(result.stdout, /`argent update --yes --global --version 0\.35\.0`/);
  // Tied to Argent's first use, not to whether the request "needs Argent": an
  // agent asked to run an app and check it judged that it didn't, then used
  // Argent for every step and never mentioned the mismatch.
  assert.match(result.stdout, /The first time you call an Argent tool or run an `argent` command/);
  assert.match(result.stdout, /Run the update only after they agree\./);
  assert.match(result.stdout, /Reconnect for plugin:argent:argent in \/mcp/);
  assert.doesNotMatch(result.stdout, /not on PATH/);
});

test("tells Claude to offer a plugin update when argent is newer than the plugin", (t) => {
  const result = runWithVersions(t, "0.35.0", "0.36.1");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /the `argent` command on PATH is the newer Argent 0\.36\.1/);
  assert.match(result.stdout, /follow the server/);
  assert.match(result.stdout, /The first time you call an Argent tool or run an `argent` command/);
  assert.match(result.stdout, /`claude plugin update`/);
  assert.match(result.stdout, /\/reload-plugins/);
  assert.doesNotMatch(result.stdout, /argent update/);
});

test("a prerelease counts as the release it leads up to", (t) => {
  assert.equal(runWithVersions(t, "0.36.0", "0.36.0-next.3").stdout, "");
  assert.match(
    runWithVersions(t, "0.35.0", "0.36.0-next.3").stdout,
    /the newer Argent 0\.36\.0-next\.3/
  );
  assert.match(runWithVersions(t, "0.37.0", "0.36.0-next.3").stdout, /the older Argent/);
});

test("tells Claude to offer the install when argent is missing", (t) => {
  const result = runHook([tempDir(t)]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.match(result.stdout, /The Argent plugin for Claude Code is enabled/);
  assert.match(result.stdout, /the `argent` command is not on PATH/);
  assert.match(result.stdout, /offer to install it with `npm install -g @swmansion\/argent`/);
  assert.match(result.stdout, /Run the install only after they agree\./);
  assert.match(result.stdout, /Reconnect for plugin:argent:argent in \/mcp/);
  assert.ok(result.stdout.includes(`The Node.js on PATH is ${process.version}.`), result.stdout);
  assert.match(result.stdout, /npm view @swmansion\/argent engines\.node/);
});

test("an empty PATH counts as argent missing", () => {
  const result = runHook([]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /the `argent` command is not on PATH/);
});

test(
  "an argent file without the execute bit counts as missing",
  { skip: isWindows && "Windows has no execute bit" },
  (t) => {
    const bin = tempDir(t);
    writeFakeArgent(bin, { executable: false });
    const result = runHook([bin]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /the `argent` command is not on PATH/);
  }
);

/**
 * Runs a copy of the hook the way Cursor does, with the plugin at 0.37.2 and an
 * `npx` on PATH. `argent` describes the `argent` on PATH; without it there is none.
 * Returns the context the hook gives the agent, or "" when it prints nothing.
 * @param {import("node:test").TestContext} t
 * @param {{ version?: string, exitCode?: number }} [argent]
 */
function cursorContext(t, argent) {
  const bin = tempDir(t);
  writeFakeArgent(bin, { name: "npx" });
  if (argent) writeFakeArgent(bin, argent);
  const result = runHook([bin], pluginCopy(t, "0.37.2"), ["cursor"]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  return result.stdout === "" ? "" : JSON.parse(result.stdout).additional_context;
}

test("cursor.json starts check-argent.mjs for Cursor on every session start", () => {
  const manifest = JSON.parse(
    readFileSync(join(PLUGIN_ROOT, ".cursor-plugin", "plugin.json"), "utf8")
  );
  assert.equal(manifest.hooks, "./hooks/cursor.json");
  const config = JSON.parse(readFileSync(join(PLUGIN_ROOT, "hooks", "cursor.json"), "utf8"));
  // Cursor runs plugin hooks from the plugin's folder, hence the relative path.
  assert.deepEqual(config.hooks.sessionStart, [
    { command: "node ./hooks/check-argent.mjs cursor" },
  ]);
});

test("Cursor starts the Argent that the hook tells the agent to run", () => {
  const manifest = JSON.parse(
    readFileSync(join(PLUGIN_ROOT, ".cursor-plugin", "plugin.json"), "utf8")
  );
  assert.equal(manifest.mcpServers, "./.cursor-plugin/mcp.json");
  const { argent } = JSON.parse(
    readFileSync(join(PLUGIN_ROOT, ".cursor-plugin", "mcp.json"), "utf8")
  ).mcpServers;
  assert.equal(argent.command, "npx");
  // The hook builds the same command from the manifest's version.
  assert.deepEqual(argent.args, ["-y", `@swmansion/argent@${manifest.version}`, "mcp"]);
});

test("in Cursor, prints nothing when argent on PATH is at the plugin's version", (t) => {
  assert.equal(cursorContext(t, { version: "0.37.2" }), "");
});

test("in Cursor, tells the agent to run argent through npx when it isn't on PATH", (t) => {
  const context = cursorContext(t);
  assert.match(context, /The `argent` command is not on PATH/);
  assert.match(context, /run `npx -y @swmansion\/argent@0\.37\.2 <arguments>` instead/);
  // npx starts the server, so there is nothing to install or to reload for.
  assert.doesNotMatch(context, /npm install|Reload Window/);
});

test("in Cursor, tells the agent to run argent through npx when the one on PATH differs", (t) => {
  const older = cursorContext(t, { version: "0.35.0" });
  assert.match(older, /the `argent` command on PATH is Argent 0\.35\.0/);
  assert.match(older, /run `npx -y @swmansion\/argent@0\.37\.2 <arguments>` instead/);

  const silent = cursorContext(t, { exitCode: 1 });
  assert.match(silent, /an Argent that doesn't report its version/);
  assert.match(silent, /run `npx -y @swmansion\/argent@0\.37\.2 <arguments>` instead/);
});

test("in Cursor, says the server could not start when npx isn't on PATH", (t) => {
  const bin = tempDir(t);
  writeFakeArgent(bin, { version: "0.37.2" });
  const result = runHook([bin], pluginCopy(t, "0.37.2"), ["cursor"]);
  assert.equal(result.status, 0, result.stderr);
  const context = JSON.parse(result.stdout).additional_context;
  assert.match(context, /starts Argent with `npx`, which is not on PATH/);
  assert.match(context, /Argent MCP server could not start/);
  assert.match(context, /Developer: Reload Window, or restart the app,/);
  // The app is being renamed, so the messages leave its name to the agent.
  assert.doesNotMatch(context, /Cursor|Grok/);
});
