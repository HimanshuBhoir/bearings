# bearings

**A map of your repos that coding agents read before they work.**

A coding agent in one repo cannot see the others. It does not know that a different repo consumes the event it is about to rename, or that the team has a rule about money. People keep this in their heads.

bearings keeps it in a git repository, as a few short Markdown files, and gives the agent the part it needs at the start of each session. Agents can propose a change to the map. A person approves it.

bearings is a [Claude Code](https://claude.com/claude-code) plugin. It has no dependencies and no build step: it needs only Node 20 or later, and git.

## What the agent gets

When a session starts in a repo that is on the map, the agent gets its card: what the repo is for, what is not obvious in its code, what it connects to, which repos use it, and the notes that apply. This sample is about 280 tokens.

```
# checkout-api, on the acme map
Takes orders from the web store and charges the card.
Card checked at 7c4a80b, 1 commit behind the default branch. Where the card and the code differ, the code is right; /bearings:add updates the card.

## Not obvious
- Refunds do not go through this API. The payments worker makes them from the order.refund event.
- The price comes from the catalogue at the time of the order. Do not trust the price that the browser sends.

## Connects to
- payments-worker (event): publishes order.created and order.refund [src/events.ts:41]
- catalogue-api (http): GET /products/:id for the price [src/pricing.ts:18]

## Used by
- web-store (http): POST /orders

## Neighbours
- payments-worker: Charges and refunds cards from order events.
- catalogue-api: Products, prices and stock.
- web-store: The shop that customers see.

## Notes that apply
- Event names are a contract: An event name or field can be added, but not renamed or removed, without a change in every repo that consumes it.
- Money is in cents: Every amount is an integer number of cents. A float caused a rounding error in refunds.
```

When the agent knows its task, it calls `bearings_context` with the task. It then gets the notes in full and the cards that match the task.

## Start

```
claude plugin marketplace add HimanshuBhoir/bearings
claude plugin install bearings@bearings
```

Then, in Claude Code:

1. `/bearings:setup` starts a map. You can keep it on your machine, or in a new empty GitHub repository that your team shares.
2. Open Claude Code in one of your repos and run `/bearings:add`. The agent reads the code and writes the card. Do this in each repo.
3. Work as usual. Each session starts with the card of the repo you are in.

A teammate joins a shared map with `/bearings:setup <URL of the map repository>`.

## How it works

- **The map is a git repository of Markdown.** It has one card for each repo and a few notes. You can read and edit it on GitHub.
- **The agent gets it at the start.** A session hook gives the card of the current repo. Four MCP tools give more when the task needs it.
- **Agents propose, people approve.** With a shared map, each change is a branch and a pull request in the map repository. The map that agents read changes only after the merge. With a map on your machine, a change is saved at once.
- **A card knows its age.** It records the commit of the repo it was compared with. When the repo has newer commits, the agent is told that the card is stale and that the code is right.

## Commands

| Command | What it does |
|---|---|
| `/bearings:setup [url]` | Starts a map, or joins the map in a repository |
| `/bearings:add` | Adds the current repo to the map, or updates its card from the code |
| `/bearings:note <text>` | Records a rule, a definition or a trap that holds for more than one repo |
| `/bearings:status` | Shows stale cards, changes in review, and a diagram of the connections |

## Tools

| Tool | What the agent uses it for |
|---|---|
| `bearings_context` | The card of the current repo, its neighbours and the notes that apply. With a task: the cards and notes that match it |
| `bearings_search` | To find a repo, table, queue, endpoint or rule on the map |
| `bearings_status` | Stale cards, links to repos that are not on the map, changes in review, the diagram |
| `bearings_propose` | To add or correct cards and notes. A person reviews the change |

## The map

```
bearings.json        the name of the map, and how a change is reviewed
repos/<id>.md        one card for each repo
notes/<id>.md        rules, definitions and traps that hold for more than one repo
```

A card:

```markdown
---
repo: github.com/acme/checkout-api
purpose: Takes orders from the web store and charges the card.
checked: 7c4a80bd989c107cfd5e7bf96d9b17b291623a37
---

## Not obvious
- Refunds do not go through this API. The payments worker makes them.

## Connects to
- payments-worker (event): publishes order.created [src/events.ts:41]
- orders-db (db): reads and writes the orders table [src/db.ts:12]
```

A connection is one line: `- <card id or system> (<http|event|package|db|other>): <what> [<file>:<line>]`. The brackets hold the proof. A line without them is a guess, and it reads as one.

A note:

```markdown
---
title: Money is in cents
applies_to: checkout-api, payments-worker
---

Every amount is an integer number of cents. A float caused a rounding error in refunds.
```

`applies_to` is a list of card ids, or `all`.

A card holds only what the code does not show quickly. The stack, the list of endpoints and the steps to run the repo are in the code, and an agent can read them there. A card is limited to 6,000 characters.

## Review

`bearings.json` has `"review": "pr"` or `"review": "direct"`.

- **`pr`** (the default for a shared map): bearings pushes a branch named `bearings/<title>` and opens a pull request. If the [GitHub CLI](https://cli.github.com) is installed, it opens the pull request itself. If not, it gives a link that opens the pull request with the title and text filled in.
- **`direct`**: bearings commits to the main branch and pushes. Use it when you are the only writer.

On GitHub, set **Automatically delete head branches** in the map repository. bearings counts a branch as "in review" until the main branch holds the same files.

To check each pull request, including one that a person edited by hand, add this workflow to the map repository:

```yaml
name: bearings
on: pull_request
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: git clone --depth 1 https://github.com/HimanshuBhoir/bearings /tmp/bearings
      - run: node /tmp/bearings/server/cli.js check .
```

## Safety

- bearings refuses a card or note that holds a token, a private key, a password, a URL with a password or an email address. The same check runs in `bearings check`.
- An agent can write only to `repos/` and `notes/` of the map, and only through `bearings_propose`.
- It uses your git login for the map repository and for nothing else. It has no telemetry and makes no network call other than git, and `gh` if you have it.
- All of the code is in `server/`, in nine small files. Read it before you trust it.

## Limits

- One map on each machine.
- `bearings_status` compares a card with its repo over HTTPS. It reports a repo that it cannot reach as "could not reach", not as stale.
- There is no tool to delete a card or a note. Delete the file in the map repository.
- The tests cover a map on one machine, the review branch and the direct push. The call to the GitHub CLI is not covered by the tests.
- It is made and tested as a Claude Code plugin. The MCP server is standard (`node server/cli.js mcp`), so a different client can use the four tools, but not the commands or the session hook.

## Develop

```
npm test
```

The tests make temporary git repositories and use no network. To try the plugin from a clone: `claude --plugin-dir .`

```
server/cli.js       the commands: mcp, hook, init, info, context, search, status, check
server/mcp.js       the MCP server (JSON-RPC on stdio) and the four tools
server/store.js     reads the map: cards, notes, connections
server/context.js   the text that an agent gets
server/propose.js   writes a change: commit, branch, pull request
server/setup.js     starts or joins a map
server/check.js     the rules for a card and a note, and the scan for secrets
server/search.js    ranks cards and notes for a query
server/git.js       the git calls
```

## Licence

[MIT](LICENSE)
