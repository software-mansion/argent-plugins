#!/bin/bash
# Starts Argent's MCP server with the Node.js that comes with the Codex app.
# Without it, as in the Codex CLI, it uses the node on PATH.
#
# codex-zip/build.mjs copies this file into the Codex ZIP as
# scripts/launch-mcp.sh, and the ZIP's .mcp.json runs it with the server's cli.js
# and arguments.
set -eu

codex_node="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node"
if [[ -x "$codex_node" ]]; then
  exec "$codex_node" "$@"
fi
exec node "$@"
