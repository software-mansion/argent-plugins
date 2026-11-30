# Argent plugins

This repository holds the plugin that brings [Argent](https://argent.swmansion.com) to Claude Code and Codex. The plugin itself is the [`plugins/argent/`](plugins/argent) folder, which both tools install from, and [its README](plugins/argent/README.md) is what Anthropic's plugin directory shows to users. Argent's own code lives in [software-mansion/argent](https://github.com/software-mansion/argent).

## Install

Argent itself has to be installed too: `npm install -g @swmansion/argent`.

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

## Contributing

| Path                                               | What it is                                                             |
| -------------------------------------------------- | ---------------------------------------------------------------------- |
| `plugins/argent/`                                  | The plugin, and the only folder users get                              |
| `plugins/argent/skills/`                           | Argent's skills, copied from each Argent release                       |
| `plugins/argent/hooks/`                            | The session-start check of the `argent` command and its version        |
| `plugins/argent/.mcp.json`                         | Starts Argent's MCP server with `argent mcp`                           |
| `plugins/argent/.claude-plugin/`, `.codex-plugin/` | The Claude Code and Codex manifests                                    |
| `.claude-plugin/`, `.agents/plugins/`              | The `swmansion` marketplace for Claude Code and Codex                  |
| `scripts/sync-skills.mjs`                          | Copies the skills from an Argent release and sets the plugin's version |
| `test/`                                            | Tests for the hook and the sync script                                 |

Don't edit the skills here. They're copied from [`packages/skills/skills`](https://github.com/software-mansion/argent/tree/main/packages/skills/skills) in the argent repository with each release, and CI fails when they differ from the release that the plugin's version names. Change them in the argent repository instead.

## Privacy

The plugin itself sends nothing. Argent collects usage telemetry by default; turn it off with `argent telemetry disable`. See the [Privacy Notice](https://github.com/software-mansion/argent/blob/main/Telemetry.md).

## License

The plugin is released under the [Apache License 2.0](LICENSE). Argent, which the plugin starts, has its [own license](https://github.com/software-mansion/argent/blob/main/LICENSE.txt): Apache-2.0 for its source code, with proprietary binaries.

## Argent is created by Software Mansion

Since 2012 [Software Mansion](https://swmansion.com) is a software agency with experience in building web and mobile apps. We are Core React Native Contributors and experts in dealing with all kinds of React Native issues. We can help you build your next dream product – [Hire us](https://swmansion.com/contact/projects?utm_source=argent&utm_medium=readme).

[![swm](https://logo.swmansion.com/logo?color=white&variant=desktop&width=150&tag=argent-github "Software Mansion")](https://swmansion.com)
