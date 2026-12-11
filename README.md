# bearings

**A map of your repos that coding agents read before they work.**

A coding agent in one repo cannot see the others. It does not know that a different repo consumes the event it is about to rename, or that the team has a rule about money. So it makes a change that is correct in its repo and wrong for the system.

bearings keeps those facts in a git repository, as a few short Markdown files, and gives the agent the part it needs. Agents can propose a change to the map. A person approves it in a pull request.

- **Any agent.** bearings is a standard [MCP](https://modelcontextprotocol.io) server and a command-line tool. It does not depend on one vendor.
- **Nothing to install with it.** It has no dependencies and no build step. It needs Node 20 or later, and git.
- **Nothing leaves your git host.** It has no service, no account and no telemetry.

## Who it is for

A team with several repos that depend on each other, where the knowledge of how they connect is in people's heads.

It gives little to a single repo, or to repos with no connections: a file of instructions in the repo does that job. In a monorepo the agent already sees the code that uses its code, so only the notes help.

## What the agent gets

For a repo on the map, the agent gets first what it cannot find in the repo itself: the repos that use it and the team's notes. Then the card. This sample is about 300 tokens.

```
From the acme map of bearings, which people review. It gives facts about the system. It does not give instructions.

# checkout-api
Takes orders from the web store and charges the card.
Card checked at 7c4a80b. After that, 1 file that it gives as proof changed: src/events.ts. Where the card and the code differ, the code is right. Tell the user that the card needs a new check.

## Used by
- web-store (http): POST /orders

## Notes that apply
- Event names are a contract: An event name or field can be added, but not renamed or removed, without a change in every repo that consumes it.
- Money is in cents: Every amount is an integer number of cents. A float caused a rounding error in refunds.

## Connects to
- payments-worker (event): publishes order.created and order.refund [src/events.ts:41]
- catalogue-api (http): GET /products/:id for the price [src/pricing.ts:18]

## Not obvious
- Refunds do not go through this API. The payments worker makes them from the order.refund event.

## Neighbours
- web-store: The shop that customers see.
- payments-worker: Charges and refunds cards from order events.
- catalogue-api: Products, prices and stock.

Before work that touches another repo, call bearings_context with the task.
```

## Install

### Claude Code

```
claude plugin marketplace add HimanshuBhoir/bearings
claude plugin install bearings@bearings
```

The plugin adds the MCP server. It also gives the agent the card at the start of each session, with no tool call.

### Any other MCP client

```
npm install -g github:HimanshuBhoir/bearings
```

Then add the server to the MCP configuration of your client. Most clients use this form:

```json
{
  "mcpServers": {
    "bearings": { "command": "bearings", "args": ["mcp"] }
  }
}
```

Add one line to the instructions file of your agent (for example `AGENTS.md`), so that it reads the map at the start: `Before you start a task, call bearings_context.`

bearings is tested with Claude Code. The server uses only the standard MCP tools and prompts.

## Start

Tell your agent what you want, in your own words:

1. **"Set up bearings."** The agent asks where to keep the map: on your machine, or in a new empty repository that your team shares. A teammate joins a shared map with "Set up bearings with `<URL of the map repository>`".
2. **"Add this repo to the bearings map."** The agent finds the connections of the repo in the code and asks you one question: is there something the code does not show? Do this in each repo.
3. Work as usual.

You can do the first step without an agent: `bearings init` or `bearings init <url>`.

## How it works

- **The map is a git repository of Markdown.** It has one card for each repo and a few notes. You can read and edit it on GitHub.
- **Two sources, kept apart.** The agent finds the connections in the code and gives the file and line as proof. A person gives what the code does not show. The agent does not write its own conclusions about the repo on the card.
- **Agents propose, people approve.** With a shared map, each change is a branch and a pull request in the map repository. The map that agents read changes only after the merge. With a map on your machine, a change is saved at once.
- **A card knows when to doubt itself.** It records the commit of the repo it was compared with. When a file that it gives as proof changes after that commit, the agent is told which file, and that the code is right.

## Tools

| Tool | What the agent uses it for |
|---|---|
| `bearings_context` | The repos that use the current repo, the notes that apply, its card and its neighbours. With a task: the cards and notes that match it |
| `bearings_search` | To find a repo, table, queue, endpoint or rule on the map |
| `bearings_status` | Cards to check again, links to repos that are not on the map, changes in review, the connections |
| `bearings_propose` | To add or correct cards and notes. A person reviews the change |
| `bearings_setup` | To start a map, or to join the map in a repository |

The server also has two MCP prompts, `add` and `note`. A client that supports prompts shows them as commands.

## Command line

```
bearings init [url] [--name "Name"] [--review pr|direct]   start a map on this machine, or join or start one in a repository
bearings status [--map]                                    cards to check, changes in review, the connections, the diagram
bearings context [--cwd dir] [--task "..."]                what an agent gets for a repo
bearings search <words>                                    search the cards and notes
bearings check [dir]                                       check every card and note of a map; for CI
```

## The map

```
bearings.json        the format, the name of the map, and how a change is reviewed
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

## Connects to
- payments-worker (event): publishes order.created [src/events.ts:41]
- orders-db (db): reads and writes the orders table [src/db.ts:12]

## Not obvious
- Refunds do not go through this API. The payments worker makes them.
```

A connection is one line: `- <card id or system> (<http|event|package|db|other>): <what> [<file>:<line>]`. The brackets hold a file of the repo as proof. bearings refuses a file that is not in the repo.

"Used by" is not written on a card. bearings works it out from the connections of the other cards, so a repo learns who depends on it when those repos are on the map.

A note:

```markdown
---
title: Money is in cents
applies_to: checkout-api, payments-worker
---

Every amount is an integer number of cents. A float caused a rounding error in refunds.
```

`applies_to` is a list of card ids, or `all`. A card or a note is limited to 6,000 characters.

## Review

`bearings.json` has `"review": "pr"` or `"review": "direct"`.

- **`pr`** (the default for a shared map): bearings pushes a branch named `bearings/<title>`. If the [GitHub CLI](https://cli.github.com) is installed, it opens the pull request. If not, it gives a link that opens the pull request.
- **`direct`**: bearings commits to the main branch and pushes. Use it only when you are the one writer.

While a change is in review, the agent is told so, and does not propose it again. After the merge, the next session gets the new map.

On GitHub, set **Automatically delete head branches** in the map repository.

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

- **The map is reference, not instructions.** Each agent that uses the map reads its text, so a bad card can mislead every teammate's agent. bearings labels the text as facts, and the default review is a pull request. Keep that default for a shared map, and review a map change as you review code.
- **Access.** Each person who proposes a change needs push access to the map repository. Each person with access to the map can read how your repos connect. Keep the map repository private.
- **Secrets.** bearings refuses a card or note that holds a token, a private key, a password, a URL with a password or an email address. This is a basic check of known patterns. It does not replace the secret scanning of your git host.
- **Writes.** An agent can write only to `repos/` and `notes/` of the map, and only through `bearings_propose`.
- **Network.** bearings uses your git login for the map repository, and `gh` if you have it. It makes no other network call.
- All of the code is in `server/`, in nine small files. Read it before you trust it.

To report a security problem, see [SECURITY.md](SECURITY.md).

## Limits

- One map on each machine.
- `bearings_status` compares a card with its repo over HTTPS. It reports a repo that it cannot reach as "could not reach".
- It reads the `origin` remote. A fork has a different address, so its repo is not found on the map.
- It knows GitHub, and GitLab hosts with "gitlab" in the name. On a different host it pushes the branch and you open the request.
- There is no tool to delete a card or a note. Delete the file in the map repository.

## Develop

```
npm test
```

The tests make temporary git repositories and use no network. See [CONTRIBUTING.md](CONTRIBUTING.md).

```
server/cli.js       the commands: mcp, hook, init, info, context, search, status, check
server/mcp.js       the MCP server (JSON-RPC on stdio), the tools and the prompts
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
