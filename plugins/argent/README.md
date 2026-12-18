# Argent for Claude

[Argent](https://argent.swmansion.com) gives Claude Code direct control of iOS simulators, Android emulators and devices, TVs (Apple TV, Android TV, Fire TV), Electron/Chromium apps and native Mac apps. Claude can tap, swipe and type, record and replay e2e tests, diff screenshots against a baseline, read logs and network traffic, and profile with Hermes, React DevTools, Xcode Instruments and Perfetto.

This plugin registers Argent's MCP server and adds Argent's skills, which teach Claude the workflows for each platform. It works in Claude Code, and in Cowork when the session runs on your computer. Chat on claude.ai can't start Argent's server. The plugin also works in Cursor, where the setup is different: see [Cursor](#cursor).

## Setup

The plugin starts the `argent` command, so install Argent globally first:

```bash
npm install -g @swmansion/argent
```

Argent needs a supported version of Node.js, plus the tools for the platforms you work with, such as Xcode for iOS and tvOS, or the Android SDK Platform Tools and Android Emulator for Android. [Installation](https://docs.swmansion.com/argent/docs/fundamentals/installation) lists every requirement, including the Node.js versions.

Then add the plugin from Anthropic's plugin directory, or with this command in Claude Code:

```
/plugin install argent --marketplace software-mansion/argent-plugins
```

Once it's installed, ask _"What can Argent do?"_ to list every tool.

The plugin doesn't check your Argent install. If Argent's tools don't appear, check that the `argent` command is on your PATH, then select **Reconnect** for `plugin:argent:argent` in `/mcp`, or restart Claude Code. The skills come from the Argent release with the plugin's version number, so update the two together: Argent with `argent update`, and the plugin from the **Installed** tab of `/plugin`.

If you already set Argent up for Claude Code with `argent init`, you don't need this plugin: it adds the same MCP server and a second copy of the skills.

## Tool approvals in Claude Code

Claude Code asks before each Argent tool runs. To let them run without asking, add this rule to `permissions.allow` in `~/.claude/settings.json`:

```json
"mcp__plugin_argent_argent__*"
```

## What the plugin runs

In Claude Code the plugin runs one thing: **Argent's MCP server**, by starting the `argent mcp` command you installed. It has no hooks. In Cursor it also runs a check at the start of each session: see [Cursor](#cursor).

## Cursor

In Cursor the plugin starts Argent with `npx`, at the plugin's own version, so skip the global install from Setup. The other requirements listed there still apply: a supported version of Node.js on PATH, and the tools for the platforms you work with. The first start downloads Argent, so it takes longer and needs a network connection. If Argent shows no tools after installing, restart Cursor.

To install the plugin, follow the [Cursor steps](https://github.com/software-mansion/argent-plugins#cursor) in the repository's README.

In Cursor the plugin also runs a check at the start of each session (`hooks/check-argent.mjs`, run with Node.js). It looks for `npx` and `argent` on your PATH and runs `argent --version`. If `npx` is missing, it tells the agent that Argent's server couldn't start. If `argent` is missing, or isn't the plugin's version, it tells the agent to run the `argent` commands from the skills through `npx` instead. The check sends nothing anywhere.

## Privacy

Argent collects usage telemetry by default. Turn it off with `argent telemetry disable`. See the [Privacy Notice](https://github.com/software-mansion/argent/blob/main/Telemetry.md).

If the `argent` command isn't installed, as in Cursor, the [repository's README](https://github.com/software-mansion/argent-plugins#privacy) shows how to turn telemetry off with a file.
