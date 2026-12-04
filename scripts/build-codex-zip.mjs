#!/usr/bin/env node
// Builds the Codex plugin as a ZIP for OpenAI's plugin directory, with Argent's
// MCP server inside it: dist/argent-codex-<version>-darwin.zip.
//
// The directory takes a plugin with a local (stdio) MCP server only as a
// desktop-only plugin, and asks that the package include the server and its
// dependencies. It also refuses lifecycle hooks. plugins/argent runs a global
// `argent` instead and checks it with a SessionStart hook, so this script builds
// a separate package from it:
//
//   - .codex-plugin/, skills/, assets/ and LICENSE from plugins/argent, with
//     `hooks` removed from the manifest;
//   - server/: @swmansion/argent at the plugin's version, installed from npm with
//     its dependencies, without the optional ones and without the files that
//     never run on a Mac. npm installs native addons for one kind of Mac, so the
//     script installs it once more for the other kind and merges the two builds
//     of each addon into one that runs on Apple Silicon and Intel Macs;
//   - helpers/launch-mcp.sh, which starts the server with the Node.js that comes
//     with Codex, and an .mcp.json that runs it.
//
// It then checks the package against the directory's upload limits, unpacks the
// ZIP, and starts the server from it with no Node.js on PATH to list its tools.
//
// Run it on a Mac, which has the lipo tool that merges the builds. The smoke test
// runs the build for the Mac it runs on.
//
//   node scripts/build-codex-zip.mjs [--version <X.Y.Z>] [--out <dir>] [--skip-smoke-test]
//
// --version defaults to the version in plugins/argent/.codex-plugin/plugin.json.

import { spawn, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const USAGE =
  "Usage: node scripts/build-codex-zip.mjs [--version <X.Y.Z>] [--out <dir>] [--skip-smoke-test]";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const PLUGIN = join(REPO, "plugins", "argent");
const PACKAGE = "@swmansion/argent";

// What the ZIP takes from plugins/argent. The rest stays out: hooks/, which the
// directory refuses; .claude-plugin/ and README.md, which are for Claude Code;
// and .mcp.json, which this script replaces.
const PLUGIN_FILES = [".codex-plugin", "skills", "assets", "LICENSE"];

const SERVER = "server";
const CLI = `${SERVER}/node_modules/${PACKAGE}/dist/cli.js`;
// Copied into the ZIP at the same path.
const LAUNCHER = "helpers/launch-mcp.sh";

// The Node.js that the Codex app keeps for itself, relative to the home folder.
// Starting the server with it spares the user a Node.js install. The launcher
// runs the same path, and the smoke test checks that it still does.
const CODEX_NODE = ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node";

// Codex passes a stdio MCP server only HOME, PATH and a few other basic variables
// (DEFAULT_ENV_VARS in codex-rs/rmcp-client). These are the others that Argent
// reads to find the Android SDK and Xcode, plus its home folder and the
// telemetry opt-out.
const ENV_VARS = [
  "ANDROID_HOME",
  "ANDROID_SDK_ROOT",
  "ANDROID_SDK_HOME",
  "ANDROID_AVD_HOME",
  "ANDROID_USER_HOME",
  "ANDROID_ADB_SERVER_PORT",
  "DEVELOPER_DIR",
  "XDG_CONFIG_HOME",
  "ARGENT_HOME_DIR",
  "DO_NOT_TRACK",
];

// The sentence in the listing that tells users to install Argent with npm, and
// what replaces it in this package.
const INSTALL_SENTENCE =
  "The plugin starts the argent command, so install Argent first with npm install -g @swmansion/argent.";
const BUNDLED_SENTENCE =
  "The plugin includes Argent and runs it with the Node.js that comes with Codex.";

// The directory's upload limits (https://developers.openai.com/plugins/deploy/submission-errors).
const LIMITS = {
  zipBytes: 100_000_000,
  entries: 5_000,
  fileBytes: 100 * 1024 ** 2,
  unpackedBytes: 512 * 1024 ** 2,
};

const SMOKE_TEST_TIMEOUT_MS = 120_000;

// The two kinds of Mac, as Node.js and as Mach-O files name their CPU architectures.
const MAC_ARCHS = [
  { node: "arm64", macho: "arm64" },
  { node: "x64", macho: "x86_64" },
];

// The npm flags of both installs. Leaves out the optional dependencies, electron
// and node-pty: only Argent Lens uses them, behind a flag that is off by default,
// and Electron alone would take most of the 100 MB limit.
const NPM_FLAGS = ["--omit=optional", "--omit=dev", "--no-audit", "--no-fund", "--loglevel=error"];

// Files an operating system leaves behind.
const OS_JUNK = new Set([".DS_Store", "Thumbs.db", "desktop.ini", "__MACOSX"]);

/**
 * The manifest for this package: plugins/argent's Codex manifest at `version`,
 * without `hooks`, and with a listing that no longer asks users to install Argent.
 * @param {Record<string, any>} manifest
 * @param {string} version
 */
export function codexManifest(manifest, version) {
  const result = structuredClone(manifest);
  delete result.hooks;
  result.version = version;
  const description = result.interface?.longDescription ?? "";
  if (!description.includes(INSTALL_SENTENCE)) {
    throw new Error(
      `interface.longDescription no longer contains "${INSTALL_SENTENCE}". ` +
        "Update INSTALL_SENTENCE in scripts/build-codex-zip.mjs, so the listing of the " +
        "bundled plugin doesn't tell users to install Argent."
    );
  }
  result.interface.longDescription = description.replace(INSTALL_SENTENCE, BUNDLED_SENTENCE);
  return result;
}

/** The .mcp.json of this package: Argent's server, started by the launcher. */
export function mcpConfig() {
  return {
    mcpServers: {
      argent: {
        command: `./${LAUNCHER}`,
        args: [`./${CLI}`, "mcp"],
        cwd: ".",
        // Leaves update-argent and dismiss-update out of the tool list: an update
        // of the bundled server comes with a new version of the plugin.
        env: { ARGENT_DISABLE_UPDATE_CHECK: "1" },
        env_vars: ENV_VARS,
      },
    },
  };
}

/**
 * Whether the server can do without a path under server/, "/"-separated: a file
 * or folder that no code loads on a Mac. Type declarations and
 * source maps alone are a third of the files, which keeps the package under the
 * 5,000-entry limit.
 * @param {string} path
 * @param {boolean} isDirectory
 */
export function isUnused(path, isDirectory) {
  const slash = path.lastIndexOf("/");
  const name = path.slice(slash + 1);
  const parent = slash === -1 ? "" : path.slice(0, slash);
  if (!isDirectory) return /\.(d\.[cm]?ts|map)$/.test(name);
  // The command links npm makes. The plugin starts Argent by its path.
  if (name === ".bin" && parent.endsWith("node_modules")) return true;
  // Native addons that packages ship prebuilt for each platform, like
  // prebuilds/darwin-arm64 or prebuilds/linux-x64.
  if (parent.endsWith("/prebuilds")) return !name.startsWith("darwin");
  // Argent's own helpers for Windows and Linux hosts.
  if (parent === `node_modules/${PACKAGE}/bin`) return /^(win32|linux)(-|$)/.test(name);
  return false;
}

/**
 * Runs a command and throws when it fails.
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd?: string, env?: NodeJS.ProcessEnv }} [options]
 */
function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: "inherit", ...options });
  if (result.error) throw new Error(`${command}: ${result.error.message}`);
  if (result.status !== 0)
    throw new Error(`${command} ${args.join(" ")} exited with ${result.status}.`);
}

/** @param {string} path */
function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/**
 * Removes what `isUnused` matches under `root`.
 * @param {string} root
 * @param {string} [dir]
 * @returns {number} How many files were removed.
 */
function prune(root, dir = root) {
  let removed = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const rel = relative(root, path).split(sep).join("/");
    if (isUnused(rel, entry.isDirectory())) {
      removed += entry.isDirectory() ? countFiles(path) : 1;
      rmSync(path, { recursive: true, force: true });
    } else if (entry.isDirectory()) {
      removed += prune(root, path);
    }
  }
  return removed;
}

/** @param {string} dir */
function countFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory())
    .length;
}

/**
 * Installs Argent at `version` into `dir` with npm. With `lockfile`, installs
 * exactly the versions it lists, with native addons for the `arch` CPU.
 * @param {string} dir
 * @param {string} version
 * @param {{ lockfile?: string, arch?: string }} [options]
 */
function installServer(dir, version, { lockfile, arch } = {}) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ private: true, dependencies: { [PACKAGE]: version } }, null, 2) + "\n"
  );
  if (!lockfile) return run("npm", ["install", ...NPM_FLAGS], { cwd: dir });
  cpSync(lockfile, join(dir, "package-lock.json"));
  // prebuild-install, which downloads most prebuilt addons, reads npm_config_arch.
  // The webtransport transport's install script reads BUILDARCH.
  const env = { ...process.env, npm_config_arch: arch, BUILDARCH: arch };
  run("npm", ["ci", ...NPM_FLAGS], { cwd: dir, env });
}

/**
 * The CPU architectures of a Mach-O file, or null for any other file.
 * @param {string} file
 */
function machOArchs(file) {
  const result = spawnSync("lipo", ["-archs", file], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim().split(/\s+/) : null;
}

/**
 * Makes every native file under `server` run on both kinds of Mac. A file built
 * for one kind is merged with its counterpart in `other`, the same install made
 * for the other kind. A file in a prebuilds/darwin-<arch> folder stays as it is
 * when a sibling folder has the other kind's build: the package loads the one
 * that matches the Mac.
 * @param {string} server
 * @param {string} other
 * @returns {string[]} The merged files.
 */
function makeUniversal(server, other) {
  const merged = [];
  const problems = [];
  for (const { path } of listFiles(server)) {
    const file = join(server, path);
    if (!/\.(node|dylib)$/.test(path) && (statSync(file).mode & 0o111) === 0) continue;
    const archs = machOArchs(file);
    if (!archs) continue;
    const missing = MAC_ARCHS.filter((arch) => !archs.includes(arch.macho));
    if (missing.length === 0) continue;

    const prebuilds = path.match(/^(.*\/prebuilds)\/[^/]+\//);
    if (prebuilds) {
      const siblings = readdirSync(join(server, prebuilds[1]));
      const covered = missing.every((arch) =>
        siblings.some((name) => name.startsWith("darwin") && name.includes(arch.node))
      );
      if (covered) continue;
    }

    const counterpart = join(other, path);
    const theirs = existsSync(counterpart) ? machOArchs(counterpart) : null;
    if (!theirs || !missing.every((arch) => theirs.includes(arch.macho))) {
      problems.push(`${path} (${archs.join(", ")})`);
      continue;
    }
    const universal = `${file}.universal`;
    run("lipo", ["-create", file, counterpart, "-output", universal]);
    renameSync(universal, file);
    merged.push(path);
  }
  if (problems.length > 0) {
    throw new Error(`These files run on only one kind of Mac:\n  ${problems.join("\n  ")}`);
  }
  return merged;
}

/**
 * Every file under `dir` with its size. Fails on a symbolic link, which the
 * directory doesn't accept in a ZIP.
 * @param {string} dir
 */
function listFiles(dir) {
  /** @type {{ path: string, size: number }[]} */
  const files = [];
  const links = [];
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name);
    if (entry.isSymbolicLink()) links.push(relative(dir, path));
    else if (entry.isFile()) files.push({ path: relative(dir, path), size: statSync(path).size });
  }
  if (links.length > 0) {
    throw new Error(`The package contains symbolic links:\n  ${links.join("\n  ")}`);
  }
  return files;
}

/**
 * Checks the package against the directory's upload limits.
 * @param {string} stage The unpacked package.
 * @param {string} zip
 */
function checkLimits(stage, zip) {
  const files = listFiles(stage);
  const unpacked = files.reduce((sum, file) => sum + file.size, 0);
  const largest = files.reduce((max, file) => (file.size > max.size ? file : max));
  const zipBytes = statSync(zip).size;
  const listing = spawnSync("zipinfo", ["-1", zip], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 ** 2,
  });
  if (listing.status !== 0) throw new Error(`zipinfo failed: ${listing.stderr}`);
  const entries = listing.stdout.trimEnd().split("\n").length;

  const problems = [];
  if (zipBytes > LIMITS.zipBytes) problems.push(`the ZIP is ${zipBytes} bytes`);
  if (entries > LIMITS.entries) problems.push(`the ZIP has ${entries} entries`);
  if (largest.size > LIMITS.fileBytes) problems.push(`${largest.path} is ${largest.size} bytes`);
  if (unpacked > LIMITS.unpackedBytes) problems.push(`the files take ${unpacked} bytes`);
  if (problems.length > 0) {
    throw new Error(`Over the directory's upload limits: ${problems.join(", ")}.`);
  }

  const mb = (/** @type {number} */ bytes) => `${(bytes / 1_000_000).toFixed(1)} MB`;
  console.log(
    `ZIP: ${mb(zipBytes)} of ${mb(LIMITS.zipBytes)}, ${entries} of ${LIMITS.entries} entries, ` +
      `${mb(unpacked)} unpacked, largest file ${largest.path} (${mb(largest.size)}).`
  );
}

/**
 * Starts an MCP server over stdio and returns the tools it lists. Ends the
 * server afterwards.
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd: string, env: NodeJS.ProcessEnv }} options
 * @returns {Promise<{ name: string }[]>}
 */
function listTools(command, args, options) {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(command, args, { ...options, stdio: ["pipe", "pipe", "pipe"] });
    let stderr = "";
    let stdout = "";
    let done = false;

    /**
     * @param {Error | null} error
     * @param {{ name: string }[]} [tools]
     */
    const finish = (error, tools) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const settle = () => {
        if (error) rejectPromise(new Error(`${error.message}\nServer stderr:\n${stderr}`));
        else resolvePromise(tools ?? []);
      };
      // Not started, or already ended.
      if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
        return settle();
      }
      // Closing stdin ends a stdio MCP server. Kill it if it doesn't end.
      const kill = setTimeout(() => child.kill("SIGKILL"), 10_000);
      child.once("exit", () => {
        clearTimeout(kill);
        settle();
      });
      child.stdin.end();
    };
    const timer = setTimeout(
      () => finish(new Error(`No tools/list answer in ${SMOKE_TEST_TIMEOUT_MS / 1000} s.`)),
      SMOKE_TEST_TIMEOUT_MS
    );
    /** @param {Record<string, unknown>} message */
    const send = (message) =>
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");

    child.on("error", (error) => finish(error));
    child.on("exit", (code, signal) =>
      finish(new Error(`The server exited (${signal ?? code}) before it listed its tools.`))
    );
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      let newline;
      while ((newline = stdout.indexOf("\n")) !== -1) {
        const line = stdout.slice(0, newline);
        stdout = stdout.slice(newline + 1);
        let message;
        try {
          message = JSON.parse(line);
        } catch {
          continue;
        }
        if (message.id === 1) {
          if (message.error)
            return finish(new Error(`initialize: ${JSON.stringify(message.error)}`));
          send({ method: "notifications/initialized" });
          send({ id: 2, method: "tools/list" });
        } else if (message.id === 2) {
          if (message.error)
            return finish(new Error(`tools/list: ${JSON.stringify(message.error)}`));
          finish(null, message.result?.tools);
        }
      }
    });

    send({
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "build-codex-zip", version: "1.0.0" },
      },
    });
  });
}

/**
 * Unpacks the ZIP and starts its server the way Codex does, from .mcp.json, with
 * only the variables Codex passes and no Node.js on PATH. Argent gets a
 * throwaway home folder, so the run leaves ~/.argent and any running
 * tool-server alone.
 * @param {string} zip
 */
async function smokeTest(zip) {
  const root = mkdtempSync(join(tmpdir(), "argent-codex-zip-"));
  const argentHome = join(root, "argent-home");
  try {
    const plugin = join(root, "plugin");
    run("unzip", ["-q", zip, "-d", plugin]);
    mkdirSync(argentHome, { mode: 0o700 });

    const server = readJson(join(plugin, ".mcp.json")).mcpServers.argent;
    // CODEX_NODE decides whether the test puts a node on PATH, so it has to be
    // the path the launcher runs.
    if (!readFileSync(join(plugin, LAUNCHER), "utf8").includes(`"$HOME/${CODEX_NODE}"`)) {
      throw new Error(
        `${LAUNCHER} no longer runs ~/${CODEX_NODE}. ` +
          "Update CODEX_NODE in scripts/build-codex-zip.mjs to the path it runs."
      );
    }
    // Without the Codex app on this machine, the launcher falls back to the node
    // on PATH, so put this one there.
    const codexNode = join(homedir(), CODEX_NODE);
    const node = existsSync(codexNode) ? "the Codex app's Node.js" : `${process.execPath}`;
    const path = existsSync(codexNode)
      ? "/usr/bin:/bin"
      : `${dirname(process.execPath)}:/usr/bin:/bin`;
    const env = {
      HOME: homedir(),
      PATH: path,
      ...(process.env.TMPDIR ? { TMPDIR: process.env.TMPDIR } : {}),
      ...server.env,
      ARGENT_HOME_DIR: argentHome,
      ARGENT_TOOL_SERVER_SHUTDOWN_ON_MCP_EXIT: "1",
      DO_NOT_TRACK: "1",
    };

    console.log(`Smoke test: starting the server from the ZIP with ${node}...`);
    const started = Date.now();
    const tools = await listTools(server.command, server.args, {
      cwd: join(plugin, server.cwd),
      env,
    });
    const names = new Set(tools.map((tool) => tool.name));
    const seconds = ((Date.now() - started) / 1000).toFixed(1);
    if (!names.has("list-devices")) {
      throw new Error(`The server listed ${tools.length} tools, without list-devices.`);
    }
    if (names.has("update-argent")) {
      throw new Error(
        "The server lists update-argent, so it ignored ARGENT_DISABLE_UPDATE_CHECK. " +
          "Argent reads it from version 0.36.0."
      );
    }
    console.log(`Smoke test: the server listed ${tools.length} tools in ${seconds} s.`);
  } finally {
    stopToolServers(argentHome, root);
    rmSync(root, { recursive: true, force: true });
  }
}

/**
 * Stops a tool-server the smoke test started that outlived the MCP server, by
 * the pid in its state file. Only a process that runs from `root` is stopped,
 * in case the pid already belongs to another process.
 * @param {string} argentHome
 * @param {string} root
 */
function stopToolServers(argentHome, root) {
  if (!existsSync(argentHome)) return;
  for (const name of readdirSync(argentHome)) {
    if (!/^tool-server.*\.json$/.test(name)) continue;
    try {
      const { pid } = readJson(join(argentHome, name));
      if (!Number.isInteger(pid)) continue;
      const ps = spawnSync("ps", ["-o", "command=", "-p", String(pid)], { encoding: "utf8" });
      if (ps.status === 0 && ps.stdout.includes(root)) process.kill(pid, "SIGTERM");
    } catch {
      // The server is already gone.
    }
  }
}

async function main() {
  /** @type {{ version?: string, out?: string, "skip-smoke-test": boolean }} */
  let options;
  try {
    ({ values: options } = parseArgs({
      options: {
        "version": { type: "string" },
        "out": { type: "string" },
        "skip-smoke-test": { type: "boolean", default: false },
      },
    }));
  } catch (error) {
    throw new Error(`${error.message}\n${USAGE}`);
  }

  const otherArch = MAC_ARCHS.find((arch) => arch.node !== process.arch);
  if (process.platform !== "darwin" || !otherArch) {
    throw new Error("Run this on a Mac: it merges the builds of native addons with lipo.");
  }

  const source = readJson(join(PLUGIN, ".codex-plugin", "plugin.json"));
  const version = options.version ?? source.version;
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw new Error(`${version} is not a stable X.Y.Z version.`);
  const manifest = codexManifest(source, version);

  const out = resolve(options.out ?? join(REPO, "dist"));
  const stage = join(out, "codex-plugin");
  const zip = join(out, `argent-codex-${version}-darwin.zip`);
  const other = join(out, `server-${otherArch.node}`);
  rmSync(stage, { recursive: true, force: true });
  rmSync(other, { recursive: true, force: true });
  rmSync(zip, { force: true });
  mkdirSync(stage, { recursive: true });

  for (const file of PLUGIN_FILES) {
    cpSync(join(PLUGIN, file), join(stage, file), {
      recursive: true,
      filter: (path) => !OS_JUNK.has(basename(path)),
    });
  }
  writeFileSync(
    join(stage, ".codex-plugin", "plugin.json"),
    JSON.stringify(manifest, null, 2) + "\n"
  );
  writeFileSync(join(stage, ".mcp.json"), JSON.stringify(mcpConfig(), null, 2) + "\n");
  mkdirSync(join(stage, dirname(LAUNCHER)), { recursive: true });
  cpSync(join(REPO, LAUNCHER), join(stage, LAUNCHER));
  // A checkout without file modes, such as a ZIP download of this repository,
  // loses the executable bit.
  chmodSync(join(stage, LAUNCHER), 0o755);

  // The lockfile of this install stays in the ZIP, as the list of every package
  // version the plugin runs.
  console.log(`Installing ${PACKAGE}@${version} from npm...`);
  const server = join(stage, SERVER);
  installServer(server, version);
  const installed = readJson(join(stage, CLI, "..", "..", "package.json")).version;
  if (installed !== version)
    throw new Error(`npm installed ${PACKAGE}@${installed}, not ${version}.`);
  console.log(`Installing it again with native addons for ${otherArch.node} Macs...`);
  installServer(other, version, {
    lockfile: join(server, "package-lock.json"),
    arch: otherArch.node,
  });

  console.log(`Removed ${prune(server)} files that don't run on a Mac.`);
  const merged = makeUniversal(server, other);
  rmSync(other, { recursive: true, force: true });
  console.log(
    merged.length === 0
      ? "Every native file already runs on both kinds of Mac."
      : `Made universal for both kinds of Mac: ${merged.join(", ")}.`
  );

  run("zip", ["-q", "-r", "-D", "-X", zip, "."], { cwd: stage });
  checkLimits(stage, zip);

  if (options["skip-smoke-test"]) console.log("Skipped the smoke test.");
  else await smokeTest(zip);

  console.log(`Built ${relative(process.cwd(), zip) || zip}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
