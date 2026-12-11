# bearings

A Claude Code plugin: a map of repos that agents read before they work. What it does, the map format and the commands are in [README.md](README.md).

## Where things are

- `.claude-plugin/`: the plugin manifest and the marketplace entry. The repo root is the plugin.
- `server/`: all of the code. The README lists what each file does. `cli.js` is the only entry point; `.mcp.json` and `hooks/hooks.json` call it.
- `commands/`, `skills/`, `agents/`: the text that Claude reads. They name the MCP tools as `mcp__plugin_bearings_bearings__<tool>`.
- `test/bearings.test.js`: all of the tests. They make temporary git repositories and set `BEARINGS_HOME`.

## Rules

- No dependencies and no build step. The plugin runs from a git clone with Node 20 or later.
- The session hook must stay fast. One git call can take 200 ms on Windows, so `brief()` in `context.js` makes two.
- A person reviews every change to a shared map. Do not add a path that writes to the reviewed branch when `review` is `pr`.
- Every text that goes on the map passes `problems()` in `check.js`. Do not write a file to `repos/` or `notes/` by a different path.
- The server reads the map from disk on each call and keeps no state.
- Raise `version` in `.claude-plugin/plugin.json` and `package.json` together.
- Run `npm test` before a commit. It takes about two minutes on Windows.
