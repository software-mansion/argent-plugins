#!/usr/bin/env node
// Builds the Codex plugin as a ZIP for OpenAI's plugin directory, with Argent's
// MCP server inside it: dist/argent-codex-<version>-darwin.zip. The build is in
// codex-zip/build.mjs. Run it on a Mac.
//
//   node scripts/build-codex-zip.mjs [--version <X.Y.Z>] [--out <dir>] [--skip-smoke-test]
//
// --version defaults to the version in plugins/argent/.codex-plugin/plugin.json.

import { relative } from "node:path";
import { parseArgs } from "node:util";
import { buildCodexZip } from "../codex-zip/build.mjs";

const USAGE =
  "Usage: node scripts/build-codex-zip.mjs [--version <X.Y.Z>] [--out <dir>] [--skip-smoke-test]";

try {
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

  const zip = await buildCodexZip({
    version: options.version,
    out: options.out,
    smokeTest: !options["skip-smoke-test"],
  });
  console.log(`Built ${relative(process.cwd(), zip) || zip}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
