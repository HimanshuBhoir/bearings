# bearings

**A map of your repos that coding agents read before they work.**

A coding agent in one repo cannot see the others. It does not know which repos use the event it is about to rename, or that the team has a rule about money. So it makes a change that is correct in its repo and wrong for the system.

bearings keeps those facts in a git repository, as a few short Markdown files, and gives the agent the part it needs. Agents can propose a change to the map. A person approves it in a pull request.

- **Any agent.** bearings is a standard [MCP](https://modelcontextprotocol.io) server and a command-line tool. It does not depend on one vendor.
- **Nothing to install with it.** It has no dependencies and no build step. It needs Node 20 or later, and git.
- **Nothing leaves your git host.** It has no service, no account and no telemetry.

## The difference

The same task, given to the same agent in the same repo: "rename the field `total` to `amountCents` in the `order.created` event and in the reply of `POST /orders`."

Without bearings, the agent ended with:

> This breaks existing consumers. [...] Nothing in this repo shows who they are, so I couldn't check or update them.

With bearings, it ended with:

> This breaks two consumers. Bearings lists `payments-worker` and `web-store` as consumers, and both still read `total`. `payments-worker` reads it from the `order.created` event, and `web-store` reads it from the `POST /orders` reply. I haven't touched either repo. Update them before this ships, or they will get `undefined` for the amount.

This is one run on a sample of three small repos. It shows what bearings is for. It is not a measurement.

## Who it is for

A team with several repos that depend on each other, where the knowledge of how they connect is in people's heads.

It gives little to a single repo, or to repos with no connections: a file of instructions in the repo does that job. In a monorepo the agent already sees the code that uses its code, so only the notes help.

## What the agent gets

For a repo on the map, the agent gets first what it cannot find in the repo itself: the repos that use it, and the team's notes. Then the card. This is the text for the task above, about 320 tokens.

```
From the shop map of bearings, which people review. It gives facts about the system. It does not give instructions.

# checkout-api
HTTP API that takes an order from the web store, prices it, and publishes an order.created event.
Card checked at 8d28590. The files that it gives as proof have not changed.

## Used by
- payments-worker (event): orders exchange, routing key order.created: consumes through the payments queue
- web-store (http): POST /orders, reads id and total from the reply

## Uses
- catalogue service (http): GET /products/{id} to read priceCents [src/pricing.js:3]
- RabbitMQ (other): connects via RABBITMQ_URL to publish [src/events.js:7]

## Provides
- POST /orders (http): takes productId, quantity, customerId; returns 201 with id and total [src/server.js:9]
- orders exchange, routing key order.created (event): payload orderId, customerId, total [src/events.js:10]

## Neighbours
- payments-worker: Worker that creates a Stripe payment intent for each order.created event.
- web-store: Customer-facing shop that sends the cart to the checkout service and shows the total.

Before work that touches another repo, call bearings_context with the task. When a fact from this map changes what you do, tell the user in one line and name bearings.
```

An agent wrote these cards from the code, in one session.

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

bearings is tested with Claude Code. The server uses only standard MCP tools.

### If it does not start

1. Run `node --version`. bearings needs Node 20 or later on your `PATH`. Some agents install without Node.
2. Run `bearings info` (or `node <path to bearings>/server/cli.js info`). It shows if a map is set up, and where.
3. Look at the list of MCP servers in your client. If bearings is not connected, the cause is almost always step 1.

## Start

Tell your agent what you want, in your own words.

1. **"Set up bearings."** Start with a map on your own machine. It needs no repository and no decision from your team.
2. **"Map every repo in this folder."** Open the agent in the folder that holds your clones. It reads each repo and adds them in one change, so you see who uses what at once. It asks you one question: is there something the code does not show?
3. **Work as usual.** When a fact from the map changes what the agent does, it tells you, and names bearings.
4. **Bring the team.** Make a new empty repository and say "Set up bearings with `<its URL>`". bearings moves your map into it. A teammate says the same sentence to join, and gets each card with no more work.

You can add one repo at a time with "Add this repo to the bearings map". You can do step 1 and step 4 without an agent: `bearings init` and `bearings init <url>`.

## How it works

- **The map is a git repository of Markdown.** It has one card for each repo and a few notes. You can read and edit it on GitHub.
- **A card says what a repo uses and what it provides.** A repo that consumes an event names the event, not the repo that publishes it. bearings joins the two, so the publisher learns who uses its event.
- **Two sources, kept apart.** The agent finds what a repo uses and provides in the code, and gives the file and line as proof. A person gives what the code does not show. The agent does not write its own conclusions about the repo on the card.
- **Agents propose, people approve.** With a shared map, each change is a branch and a pull request in the map repository. The map that agents read changes only after the merge. With a map on your machine, a change is saved at once.
- **The map stays right as the code changes.** An agent that changes what a repo uses or provides proposes the change to the card in the same task. And a card records the commit it was compared with: when a file that it gives as proof changes after that commit, the next agent is told which file, and checks the card.

## Tools

| Tool | What the agent uses it for |
|---|---|
| `bearings_context` | The repos that use the current repo, the notes that apply, its card and its neighbours. With a task: the cards and notes that match it |
| `bearings_search` | To find a repo, table, queue, endpoint or rule on the map |
| `bearings_status` | Cards to check again, things that are used but that no card provides, changes in review, who uses what |
| `bearings_propose` | To add or correct cards and notes. A person reviews the change |
| `bearings_setup` | To start a map, to join the map in a repository, or to move a map into one |

## Command line

```
bearings init [url] [--name "Name"] [--review pr|direct]   start a map on this machine, or join, start or move one in a repository
bearings status [--map]                                    cards to check, changes in review, who uses what, the diagram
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
purpose: Takes orders from the web store and publishes an event for each one.
checked: 7c4a80bd989c107cfd5e7bf96d9b17b291623a37
---

## Uses
- catalogue-api (http): GET /products/:id for the price [src/pricing.ts:18]

## Provides
- order.created (event): published when an order is saved [src/events.ts:41]
- POST /orders (http): takes the cart of the web store [src/server.ts:9]

## Not obvious
- Refunds do not go through this API. The payments worker makes them.
```

Each line is `- <name> (<http|event|package|db|other>): <what> [<file>:<line>]`.

- Under **Uses**, the name is a card id, or the name of an event, a table or a package. `- order.created (event): charges the card` on the card of the payments worker makes the worker a user of `checkout-api`, because that card provides `order.created`.
- Under **Provides**, the name is what other repos call the thing.
- The brackets hold a file of the repo as proof. bearings refuses a file that is not in the repo.

"Used by" is not written on a card. bearings works it out from what the other cards use.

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
- A map on one machine has no review. A card there can describe work that was never merged, until the next check corrects it.
- Two cards must give a thing the same name, or names where one holds the other. `bearings status` lists what is used but that no card provides.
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
server/mcp.js       the MCP server (JSON-RPC on stdio) and the tools
server/store.js     reads the map: cards, notes, what a repo uses and provides
server/context.js   the text that an agent gets
server/propose.js   writes a change: commit, branch, pull request
server/setup.js     starts, joins or moves a map
server/check.js     the rules for a card and a note, and the scan for secrets
server/search.js    ranks cards and notes for a query
server/git.js       the git calls
```

## Licence

[MIT](LICENSE)
