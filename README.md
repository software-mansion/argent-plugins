# Argent plugins

This repository holds the plugin that brings [Argent](https://argent.swmansion.com) to Claude Code, Codex and Cursor. The plugin itself is the [`plugins/argent/`](plugins/argent) folder. Claude Code and Cursor install that folder, and the Codex plugin is built from it with Argent's MCP server inside. Argent's own code lives in [software-mansion/argent](https://github.com/software-mansion/argent).

## Install

### Claude Code

Install Argent itself first: `npm install -g @swmansion/argent`. Then install the plugin from this repository, which is also a plugin marketplace named `swmansion`:

```
/plugin install argent --marketplace software-mansion/argent-plugins
```

That adds the marketplace and installs the plugin in one step, in Claude Code 2.1.275 or later. On older versions, run `/plugin marketplace add software-mansion/argent-plugins`, then `/plugin install argent@swmansion`.

### Cursor

In Cursor the plugin starts Argent with `npx`, so it needs no separate install of Argent, only a supported version of Node.js on PATH. [Installation](https://docs.swmansion.com/argent/docs/fundamentals/installation) lists the Node.js versions. You can install it manually:

1. Clone this repository and copy the plugin into Cursor's folder for local plugins:

   ```
   git clone https://github.com/software-mansion/argent-plugins.git
   mkdir -p ~/.cursor/plugins/local
   cp -R argent-plugins/plugins/argent ~/.cursor/plugins/local/argent
   ```

2. In Cursor, run **Developer: Reload Window** and check that Argent is listed under **Customize**.
3. In a new agent chat, ask _"What can Argent do?"_.

Notes:

- The first start downloads Argent, so its tools can take a moment to appear.
- To update, pull the repository, delete `~/.cursor/plugins/local/argent`, copy the folder again and reload the window. Cursor doesn't load a symlink to the repository instead.
- On Cursor's Enterprise plan, an admin has to turn on **Allow Local Plugin Imports** first. Teams and Enterprise plans can instead import this repository as a team marketplace under **Dashboard > Plugins & MCPs**.
- If you set Argent up for Cursor with `argent init`, use either that or the plugin. Both together add Argent's MCP server and skills twice.

## Contributing

| Path                                               | What it is                                                                                                   |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `plugins/argent/`                                  | The plugin, and the only folder Claude Code and Cursor users get                                             |
| `plugins/argent/skills/`                           | Argent's skills, copied from each Argent release                                                             |
| `plugins/argent/hooks/`                            | The session-start check: of the `argent` command and its version in Claude Code, and of `npx` in Cursor      |
| `plugins/argent/.mcp.json`                         | Starts Argent's MCP server with `argent mcp` in Claude Code                                                  |
| `plugins/argent/.claude-plugin/`, `.codex-plugin/` | The Claude Code and Codex manifests                                                                          |
| `plugins/argent/.cursor-plugin/`                   | The Cursor manifest, and the MCP file that starts Argent with `npx` at the plugin's version                  |
| `.claude-plugin/`, `.cursor-plugin/`               | The `swmansion` marketplace for Claude Code and for Cursor                                                   |
| `scripts/sync-skills.mjs`                          | Copies the skills from an Argent release and sets the plugin's version, also where Cursor's MCP file pins it |
| `scripts/build-codex-zip.mjs`                      | Builds the Codex plugin as a ZIP, with Argent's MCP server inside                                            |
| `scripts/smoke-test-codex-zip.mjs`                 | Starts the server from a built Codex ZIP and checks its tools                                                |
| `codex-zip/`                                       | The Codex ZIP's build, smoke test, constants, and launcher                                                   |
| `test/`                                            | Tests for the hook and the scripts                                                                           |

Don't edit the skills here. They're copied from [`packages/skills/skills`](https://github.com/software-mansion/argent/tree/main/packages/skills/skills) in the argent repository with each release. Change them in the argent repository instead.

## Privacy

The plugin itself sends nothing. Argent collects usage telemetry by default; turn it off with `argent telemetry disable`. See the [Privacy Notice](https://github.com/software-mansion/argent/blob/main/Telemetry.md).

If the `argent` command isn't installed, create `~/.argent/config.json` with the content below, or add the `telemetry` entry to that file if it exists.

```json
{
  "telemetry": {
    "enabled": false
  }
}
```

## License

The plugin is released under the [Apache License 2.0](LICENSE). Argent, which the plugin starts, has its [own license](https://github.com/software-mansion/argent/blob/main/LICENSE.txt): Apache-2.0 for its source code, with proprietary binaries.

## Argent is created by Software Mansion

Since 2012 [Software Mansion](https://swmansion.com) is a software agency with experience in building web and mobile apps. We are Core React Native Contributors and experts in dealing with all kinds of React Native issues. We can help you build your next dream product – [Hire us](https://swmansion.com/contact/projects?utm_source=argent&utm_medium=readme).

[![swm](https://logo.swmansion.com/logo?color=white&variant=desktop&width=150&tag=argent-github "Software Mansion")](https://swmansion.com)
