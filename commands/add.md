---
description: Add this repo to the map, or update its card from the code
allowed-tools: Read, Grep, Glob, Bash(git status:*), Bash(git branch:*), Bash(git log:*), Bash(git diff:*), Bash(git ls-files:*), mcp__plugin_bearings_bearings__bearings_context, mcp__plugin_bearings_bearings__bearings_propose
---

Write or update the card of the repo in the current folder.

1. Call `bearings_context` with `cwd`. The reply shows if the repo has a card and how many commits the card is behind.
2. Run `git status --short` and `git branch --show-current`. A card describes the default branch. If you are on a different branch, or there is work that is not committed, tell the user before you continue.
3. Read the code.
   - **No card:** read the README, the manifest and deploy files, the entry points, the routes and handlers, the clients of other services, the queues and topics, and the SQL or schema files. In a large repo, give each area to a `repo-reader` agent and keep only the summaries.
   - **A card:** run `git diff --stat <checked commit>..HEAD`. Read only what changed, and compare each line of the card with it.
4. Write the card.
   - `purpose`: one sentence that says what the repo is for, not how it is built.
   - `## Not obvious`: seven bullets or less. Give traps, decisions with their reason, and known gaps. Leave out what the code shows plainly: the stack, the list of endpoints, how to run it.
   - `## Connects to`: one line for each connection to a different repo or system, with the file and line that prove it:
     `- payments-worker (event): publishes order.created [src/events.ts:41]`
     The kind is `http`, `event`, `package`, `db` or `other`. Use the card id if the target is on the map. If you have no proof, leave out the brackets. Do not guess a path.
   - Give names of variables. Never give their values, a secret, the name of a person or an email address.
5. Show the card to the user. Then call `bearings_propose` with `card: "."`, `verified: true`, a `title`, and a `reason` that says what you read.
6. Report in two lines. If the reply has a link, tell the user to open it: the map does not change until that pull request is merged. If the code uses repos that are not on the map, name them.
