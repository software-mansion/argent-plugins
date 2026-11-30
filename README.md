# Argent plugins

This repository holds the plugin that brings [Argent](https://argent.swmansion.com) to Claude Code and Codex. The plugin itself is the [`plugins/argent/`](plugins/argent) folder, which both tools install from, and [its README](plugins/argent/README.md) is what Anthropic's plugin directory shows to users. Argent's own code lives in [software-mansion/argent](https://github.com/software-mansion/argent).

## Install

Argent itself has to be installed too: `npx @swmansion/argent init`.

### Claude Code

From Anthropic's plugin directory: find Argent under **Customize > Plugins** on claude.ai, or run `/plugin directory` in Claude Code.

From this repository, which is also a plugin marketplace named `swmansion`:

```
/plugin install argent --marketplace software-mansion/argent-plugins
```

That adds the marketplace and installs the plugin in one step, in Claude Code 2.1.275 or later. On older versions, run `/plugin marketplace add software-mansion/argent-plugins`, then `/plugin install argent@swmansion`.

### Codex

This repository is also a Codex marketplace named `swmansion`:

```
codex plugin marketplace add software-mansion/argent-plugins
codex plugin add argent@swmansion
```

Or, after adding the marketplace, install Argent from `/plugins` in Codex. Codex runs the plugin's session-start check only after you trust it in `/hooks`.

The plugin isn't in OpenAI's plugin directory: it doesn't accept plugins with hooks, and plugins that start a local MCP server are limited to approved partners.

## Layout

| Path                                        | What it is                                                                                                              |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `plugins/argent/`                           | The plugin: the folder submitted to Anthropic's directory, and the only folder users get                                |
| `plugins/argent/.claude-plugin/plugin.json` | The Claude Code manifest                                                                                                |
| `plugins/argent/.codex-plugin/plugin.json`  | The Codex manifest, including its listing details under `interface`                                                     |
| `plugins/argent/.mcp.json`                  | Argent's MCP server, `argent mcp`, for both tools                                                                       |
| `plugins/argent/skills/`                    | Argent's skills, copied from the argent repository by the sync workflow. Don't edit here                                |
| `plugins/argent/hooks/`                     | The check at session start of `argent` and of its version: `hooks.json` starts it in Claude Code, `codex.json` in Codex |
| `plugins/argent/assets/icon.png`            | The plugin's icon, for both tools                                                                                       |
| `.claude-plugin/marketplace.json`           | Makes this repository a Claude Code marketplace named `swmansion`, listing the plugin                                   |
| `.agents/plugins/marketplace.json`          | Makes this repository a Codex marketplace named `swmansion`, listing the plugin                                         |
| `scripts/sync-skills.mjs`                   | Copies the skills from an Argent release and sets the plugin version                                                    |
| `test/`                                     | Tests for the hook and the sync script                                                                                  |

## License

Apache License 2.0. See [LICENSE](LICENSE).
