# Contributing

Thank you for your help. bearings stays useful only if it stays small, so read this first.

## Before you write code

Open an issue and say which problem you have. A change that adds a setting, a dependency, a build step or a new screen needs a strong reason.

## Rules for a change

- No dependencies and no build step. The server runs from a git clone with Node 20 or later.
- It works with any MCP client. Do not add a feature that only one agent can use.
- The start of a session must stay fast. One git call can take 200 ms on Windows; see `brief()` in `server/context.js`.
- A person reviews each change to a shared map. Do not add a path around the pull request.
- Each text that goes on the map passes `problems()` in `server/check.js`.
- Add a test for each change of behaviour. The tests are in `test/bearings.test.js`.

## Run the tests

```
npm test
```

The tests make temporary git repositories and use no network. They take about two minutes on Windows.

## Try your change

- Claude Code: `claude --plugin-dir .`
- A different client: point its MCP configuration at `node <path to your clone>/server/cli.js mcp`.
- Set `BEARINGS_HOME` to an empty folder, so that your own map is not changed.
