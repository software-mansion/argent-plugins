// Builds the Codex plugin as a ZIP for OpenAI's plugin directory, with Argent's
// MCP server inside it. scripts/build-codex-zip.mjs runs it.
//
// The directory takes a plugin with a local (stdio) MCP server only as a
// desktop-only plugin, and asks that the package include the server and its
// dependencies. The ZIP holds:
//
//   - .codex-plugin/, skills/, assets/ and LICENSE from plugins/argent;
//   - server/: @swmansion/argent at the manifest's version, the release the
//     skills come from (the "Sync with Argent" workflow sets both), installed
//     from npm with its dependencies, without the optional ones and without the
//     files that never run on a Mac. npm installs native addons for one kind of
//     Mac, so the build installs it once more with an Intel Node.js under Rosetta
//     and merges the two builds of each addon into one that runs on Apple Silicon
//     and Intel Macs;
//   - scripts/launch-mcp.sh, a copy of codex-zip/launch-mcp.sh, which starts the
//     server with the Node.js that comes with Codex, and an .mcp.json that runs it.
//
// It then checks the package against the directory's upload limits.
// codex-zip/smoke-test.mjs checks that the server starts from the finished ZIP.
//
// It runs only on an Apple Silicon Mac with Rosetta, which runs the Intel
// Node.js, and with the lipo tool, which merges the builds.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import {
  CLI,
  ENV_VARS,
  LAUNCHER,
  LAUNCHER_SOURCE,
  LIMITS,
  MAC_ARCHS,
  NODE_DIST,
  NPM_FLAGS,
  OS_JUNK,
  PACKAGE,
  PLUGIN,
  PLUGIN_FILES,
  REPO,
  SERVER,
} from "./constants.mjs";
import { readJson, run } from "./utils.mjs";

/**
 * Builds the ZIP and returns its path.
 * @param {{ out?: string }} [options] `out` defaults to dist/ in this repository.
 */
export async function buildCodexZip({ out } = {}) {
  if (process.platform !== "darwin" || process.arch !== "arm64") {
    throw new Error(
      "Run this on an Apple Silicon Mac: it installs the Intel build of the server under Rosetta."
    );
  }
  if (spawnSync("arch", ["-x86_64", "/usr/bin/true"]).status !== 0) {
    throw new Error(
      "Rosetta isn't installed. Install it with: softwareupdate --install-rosetta --agree-to-license"
    );
  }
  // Without a working lipo, no file would look native, and the ZIP would keep
  // addons that run on only one kind of Mac.
  if (spawnSync("lipo", ["-archs", process.execPath]).status !== 0) {
    throw new Error(
      "lipo doesn't work. Install the Xcode Command Line Tools with: xcode-select --install"
    );
  }

  const { version } = readJson(join(PLUGIN, ".codex-plugin", "plugin.json"));
  if (!/^\d+\.\d+\.\d+$/.test(version))
    throw new Error(`The manifest's version, ${version}, is not a stable X.Y.Z version.`);

  const outDir = resolve(out ?? join(REPO, "dist"));
  const stage = join(outDir, "codex-plugin");
  const zip = join(outDir, `argent-codex-${version}-darwin.zip`);
  const other = join(outDir, "server-x64");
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
  writeFileSync(join(stage, ".mcp.json"), JSON.stringify(mcpConfig(), null, 2) + "\n");
  mkdirSync(join(stage, dirname(LAUNCHER)), { recursive: true });
  cpSync(LAUNCHER_SOURCE, join(stage, LAUNCHER));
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
  const intel = await intelNode(outDir);
  console.log(`Installing it again for Intel Macs, with Intel Node.js ${process.version}...`);
  installServer(other, version, { lockfile: join(server, "package-lock.json"), nodeBin: intel });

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
  return zip;
}

/** The .mcp.json of this package: Argent's server, started by the launcher. */
function mcpConfig() {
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
 * exactly the versions it lists, with the npm and Node.js in `nodeBin`.
 * @param {string} dir
 * @param {string} version
 * @param {{ lockfile?: string, nodeBin?: string }} [options]
 */
function installServer(dir, version, { lockfile, nodeBin } = {}) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ private: true, dependencies: { [PACKAGE]: version } }, null, 2) + "\n"
  );
  if (!lockfile || !nodeBin) return run("npm", ["install", ...NPM_FLAGS], { cwd: dir });
  cpSync(lockfile, join(dir, "package-lock.json"));
  // Install scripts run on the first node on PATH. A script that picks a prebuilt
  // addon loads it to check it, so it has to run on the Mac the addon is for:
  // under Apple Silicon Node.js, tree-sitter's check of its Intel addon fails, and
  // compiling it instead fails against Node.js 24's headers.
  const env = { ...process.env, PATH: `${nodeBin}:${process.env.PATH}` };
  run(join(nodeBin, "npm"), ["ci", ...NPM_FLAGS], { cwd: dir, env });
}

/**
 * The bin folder of the Intel build of the Node.js that runs this script, from
 * nodejs.org and checked against its SHA-256 sum. It stays in `outDir` for the
 * next build.
 * @param {string} outDir
 */
async function intelNode(outDir) {
  const name = `node-${process.version}-darwin-x64`;
  const bin = join(outDir, name, "bin");
  if (existsSync(join(bin, "node"))) return bin;

  console.log(`Downloading ${name} from nodejs.org...`);
  const base = `${NODE_DIST}/${process.version}`;
  const sums = (await download(`${base}/SHASUMS256.txt`)).toString("utf8");
  const expected = sums
    .split("\n")
    .find((line) => line.endsWith(`  ${name}.tar.gz`))
    ?.split(" ")[0];
  if (!expected) throw new Error(`${base}/SHASUMS256.txt has no ${name}.tar.gz.`);
  const archive = await download(`${base}/${name}.tar.gz`);
  if (createHash("sha256").update(archive).digest("hex") !== expected) {
    throw new Error(`${name}.tar.gz doesn't match its SHA-256 sum.`);
  }

  // Unpacked next to its final place and then moved, so an interrupted build
  // doesn't leave half a Node.js for the next one.
  const temp = mkdtempSync(join(outDir, `.${name}-`));
  try {
    writeFileSync(join(temp, `${name}.tar.gz`), archive);
    run("tar", ["-xzf", `${name}.tar.gz`], { cwd: temp });
    renameSync(join(temp, name), join(outDir, name));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
  return bin;
}

/** @param {string} url */
async function download(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status} ${response.statusText}`);
  return Buffer.from(await response.arrayBuffer());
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
    const addon = /\.(node|dylib)$/.test(path);
    if (!addon && (statSync(file).mode & 0o111) === 0) continue;
    const archs = machOArchs(file);
    if (!archs) {
      // Other executable files are often scripts.
      if (addon) throw new Error(`lipo can't read ${path}, a native addon.`);
      continue;
    }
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
