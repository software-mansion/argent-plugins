# Argent plugin for Anthropic's plugin directory

This branch holds the version of the [Argent](https://argent.swmansion.com) plugin that is submitted to Anthropic's plugin directory. The plugin is the [`plugins/argent/`](plugins/argent) folder, and its [README](plugins/argent/README.md) has the setup steps.

This version has Argent's skills only. It doesn't start Argent's MCP server and has no hooks, because the directory accepts those only from Verified organizations, which Software Mansion isn't yet. Users install Argent and add its server to Claude Code themselves.

The full plugin for Claude Code, Codex and Cursor is on the [`main`](https://github.com/software-mansion/argent-plugins/tree/main) branch, with its tests and scripts. Once the organization is Verified, the directory follows `main` and this branch goes away.

## Contributing

Don't edit the skills here. To move this branch to another Argent release, copy `plugins/argent/skills/` and the `version` in `plugins/argent/.claude-plugin/plugin.json` from `main`.

To check the plugin the way the directory does, run `npm run validate`. It needs Claude Code.

## License

The plugin is released under the [Apache License 2.0](LICENSE). Argent has its [own license](https://github.com/software-mansion/argent/blob/main/LICENSE.txt): Apache-2.0 for its source code, with proprietary binaries.
