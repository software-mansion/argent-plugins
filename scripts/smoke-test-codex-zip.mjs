#!/usr/bin/env node
// Starts Argent's MCP server from a Codex ZIP that scripts/build-codex-zip.mjs
// built, the way Codex does, and checks the tools it lists. The test is in
// codex-zip/smoke-test.mjs. Run it on a Mac.
//
//   node scripts/smoke-test-codex-zip.mjs <zip>

import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { smokeTestCodexZip } from "../codex-zip/smoke-test.mjs";

const USAGE = "Usage: node scripts/smoke-test-codex-zip.mjs <zip>";

try {
  /** @type {string[]} */
  let zips;
  try {
    ({ positionals: zips } = parseArgs({ allowPositionals: true }));
  } catch (error) {
    throw new Error(`${error.message}\n${USAGE}`);
  }
  if (zips.length !== 1) throw new Error(`Pass one ZIP, not ${zips.length}.\n${USAGE}`);
  if (!existsSync(zips[0])) throw new Error(`${zips[0]} doesn't exist.`);

  await smokeTestCodexZip(zips[0]);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
