---
description: Set up bearings on this machine. Start a map of your repos, or join your team's map on GitHub.
argument-hint: "[URL of the map repository] [--name \"Name\"]"
allowed-tools: Bash(node:*), AskUserQuestion
---

Set up bearings on this machine. The CLI is `node "${CLAUDE_PLUGIN_ROOT}/server/cli.js"`, called `bearings` below. Run every step yourself.

Arguments: `$ARGUMENTS` can hold the URL of a map repository and `--name "<name>"`. Both are optional.

1. Run `bearings info`. It prints JSON.
2. If `configured` is true and there is no URL in the arguments, tell the user the name of the map, how changes are reviewed (`review`) and how many repos it holds. Then stop.
3. If there is no URL, ask with AskUserQuestion: "Where do you want to keep the map?"
   - "On this machine": only you use it, and a change is saved at once.
   - "In a GitHub repository": a team shares it, and each change is a pull request.

   For GitHub, ask the user to create a new empty repository (it can be private) and to paste its URL. Stop until you have it. Never choose or create a repository for them.
4. With a URL, say in one line what will happen: bearings joins the map in that repository, or, if the repository is empty, starts a map there with one first commit.
5. Run `bearings init` for this machine, or `bearings init <url>`. Add `--name "<name>"` if the user gave a name.
   - If it fails because the repository holds other files, tell the user that a map needs its own empty repository. Stop.
   - If git cannot get access, give the error. Stop.
6. Tell the user, in three lines or less:
   - the name of the map and where it is;
   - the next step: open Claude Code in one of their repos and run `/bearings:add`;
   - for a shared map: teammates join with `/bearings:setup <url>`.
