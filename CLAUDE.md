# bearings

A map of repos that coding agents read before they work: a standard MCP server and a command-line tool, packaged as a Claude Code plugin. What it does, the map format and the tools are in [README.md](README.md). The rules for a change are in [CONTRIBUTING.md](CONTRIBUTING.md).

## Where things are

- `server/`: all of the code. The README lists what each file does. `cli.js` is the only entry point.
- `.claude-plugin/`, `.mcp.json`, `hooks/hooks.json`: the Claude Code packaging. It only starts the MCP server and gives the card at the start of a session. All guidance for agents is in `server/mcp.js` (the instructions, the tool descriptions, the prompts) and in `GUIDE` in `server/context.js`, so that each client gets the same.
- `test/bearings.test.js`: all of the tests. They make temporary git repositories and set `BEARINGS_HOME`.

## Rules

- Do not add commands, skills or agents for one client. Put the guidance in the MCP server.
- The server reads the map from disk on each call and keeps no state.
- Raise `version` in `.claude-plugin/plugin.json` and `package.json` together. Raise `FORMAT` in `server/store.js` only when an older version cannot read the new map.
- Run `npm test` before a commit. It takes about two minutes on Windows.
