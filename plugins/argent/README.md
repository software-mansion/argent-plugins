# Argent skills for Claude

[Argent](https://argent.swmansion.com) gives Claude Code direct control of iOS simulators, Android emulators and devices, TVs (Apple TV, Android TV, Fire TV), Electron/Chromium apps and native Mac apps. Claude can tap, swipe and type, record and replay e2e tests, diff screenshots against a baseline, read logs and network traffic, and profile with Hermes, React DevTools, Xcode Instruments and Perfetto.

This plugin adds Argent's skills, which teach Claude the workflows for each platform. It doesn't include Argent and doesn't start Argent's MCP server, which has the tools that the skills use. You install Argent and add its server to Claude Code yourself, in the steps below. The plugin is for Claude Code on the computer where Argent is installed.

## Setup

1. Install Argent globally:

   ```bash
   npm install -g @swmansion/argent
   ```

   Argent needs a supported version of Node.js, plus the tools for the platforms you work with, such as Xcode for iOS and tvOS, or the Android SDK Platform Tools and Android Emulator for Android. [Installation](https://docs.swmansion.com/argent/docs/fundamentals/installation) lists every requirement, including the Node.js versions.

2. Add Argent's MCP server to Claude Code, for all your projects:

   ```bash
   claude mcp add --scope user argent -- argent mcp
   ```

3. Add this plugin from Anthropic's plugin directory.

Then, in a new Claude Code session, ask _"What can Argent do?"_ to list every tool.

If Argent's tools don't appear, check that the `argent` command is on your PATH and that `claude mcp list` shows `argent`. The skills come from the Argent release with the plugin's version number, so update the two together: Argent with `argent update`, and the plugin from the **Installed** tab of `/plugin`.

If you already set Argent up for Claude Code with `argent init`, you have the server and the skills, and you don't need this plugin.

## Tool approvals in Claude Code

Claude Code asks before each Argent tool runs. To let them run without asking, add this rule to `permissions.allow` in `~/.claude/settings.json`:

```json
"mcp__argent__*"
```

## What the plugin runs

Nothing. The plugin has only skills: no MCP server, no hooks and no scripts. The skills tell Claude which tools of Argent's MCP server to call and which `argent` commands to run. Both come from the Argent you installed.

## Privacy

The plugin itself sends nothing. Argent collects usage telemetry by default. Turn it off with `argent telemetry disable`. See the [Privacy Notice](https://github.com/software-mansion/argent/blob/main/Telemetry.md).
