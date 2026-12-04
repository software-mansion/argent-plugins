// Starts Argent's MCP server from a Codex ZIP that codex-zip/build.mjs built,
// the way Codex does, and checks the tools it lists.
// scripts/smoke-test-codex-zip.mjs runs it.
//
// It runs the server for the Mac it runs on: on Apple Silicon, the arm64 part
// of each merged addon.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { CODEX_NODE, LAUNCHER, SMOKE_TEST_TIMEOUT_MS } from "./constants.mjs";
import { readJson, run } from "./utils.mjs";

/**
 * Unpacks the ZIP and starts its server the way Codex does, from .mcp.json, with
 * only the variables Codex passes and no Node.js on PATH. Argent gets a
 * throwaway home folder, so the run leaves ~/.argent and any running
 * tool-server alone.
 * @param {string} zip
 */
export async function smokeTestCodexZip(zip) {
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
          "Update CODEX_NODE in codex-zip/constants.mjs to the path it runs."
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
        clientInfo: { name: "smoke-test-codex-zip", version: "1.0.0" },
      },
    });
  });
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
