// What codex-zip/build.mjs builds the Codex ZIP from, and the limits it checks.

import { fileURLToPath } from "node:url";

export const REPO = fileURLToPath(new URL("..", import.meta.url));
export const PLUGIN = fileURLToPath(new URL("../plugins/argent/", import.meta.url));
export const PACKAGE = "@swmansion/argent";

// What the ZIP takes from plugins/argent. The rest is for Claude Code:
// .claude-plugin/, hooks/, README.md, and .mcp.json, which runs a global
// `argent` and which the build replaces.
export const PLUGIN_FILES = [".codex-plugin", "skills", "assets", "LICENSE"];

// Paths in the ZIP.
export const SERVER = "server";
export const CLI = `${SERVER}/node_modules/${PACKAGE}/dist/cli.js`;
export const LAUNCHER = "scripts/launch-mcp.sh";

// The launcher in this repository, which the build copies to LAUNCHER.
export const LAUNCHER_SOURCE = fileURLToPath(new URL("launch-mcp.sh", import.meta.url));

// The Node.js that the Codex app keeps for itself, relative to the home folder.
// Starting the server with it spares the user a Node.js install. The launcher
// runs the same path, and the smoke test checks that it still does.
export const CODEX_NODE = ".cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node";

// Codex passes a stdio MCP server only HOME, PATH and a few other basic variables
// (DEFAULT_ENV_VARS in codex-rs/rmcp-client). These are the others that Argent
// reads to find the Android SDK and Xcode, plus its home folder and the two
// telemetry opt-outs.
export const ENV_VARS = [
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
  "ARGENT_TELEMETRY",
];

// The directory's upload limits (https://developers.openai.com/plugins/deploy/submission-errors).
export const LIMITS = {
  zipBytes: 100_000_000,
  entries: 5_000,
  fileBytes: 100 * 1024 ** 2,
  unpackedBytes: 512 * 1024 ** 2,
};

export const SMOKE_TEST_TIMEOUT_MS = 120_000;

// The two kinds of Mac, as Node.js and as Mach-O files name their CPU architectures.
export const MAC_ARCHS = [
  { node: "arm64", macho: "arm64" },
  { node: "x64", macho: "x86_64" },
];

// Where the build downloads the Intel Node.js that installs the server for Intel Macs.
export const NODE_DIST = "https://nodejs.org/dist";

// The npm flags of both installs. Leaves out the optional dependencies, electron
// and node-pty: only Argent Lens uses them, behind a flag that is off by default,
// and Electron alone would take most of the 100 MB limit.
export const NPM_FLAGS = [
  "--omit=optional",
  "--omit=dev",
  "--no-audit",
  "--no-fund",
  "--loglevel=error",
];

// Files an operating system leaves behind.
export const OS_JUNK = new Set([".DS_Store", "Thumbs.db", "desktop.ini", "__MACOSX"]);
