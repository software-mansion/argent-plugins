# Argent plugin for Claude Code

This version doesn't start Argent's MCP server and has no hooks. Users install Argent and add its server to Claude Code themselves.

## Contributing

Don't edit the skills here. To move this branch to another Argent release, copy `plugins/argent/skills/` and the `version` in `plugins/argent/.claude-plugin/plugin.json` from `main`.

To check the plugin the way the directory does, run `npm run validate`. It needs Claude Code.

## License

The plugin is released under the [Apache License 2.0](LICENSE). Argent has its [own license](https://github.com/software-mansion/argent/blob/main/LICENSE.txt): Apache-2.0 for its source code, with proprietary binaries.
