---
name: using-bearings
description: How to use the bearings map of the team's repos during coding work. Use it at the start of a task that can touch more than one repo, an API contract, a queue, a shared table or a shared package; when the user asks where something is or what calls what; and when you learn a fact about the system that will stay true.
---

# Using the bearings map

The `bearings` tools read a map of the team's repos. A card says what a repo is for, what is not obvious in its code, and what it connects to. A note is a rule, a definition or a trap that holds for more than one repo. People review every change; you can only propose one.

## Read

- **At the start of a task:** call `bearings_context` with `cwd` and the task in one line. The start of the session gave you only the short card. With a task, you also get the notes in full and the cards that match the task.
- **Before you change an interface** (an endpoint, an event, a table, an exported function): look at "Used by" in the context. Those repos break without an error in this one. Use `bearings_search` to read their cards.
- **To find something:** call `bearings_search` with the name of the repo, table, queue, endpoint or term.
- **A stale card** was checked at an older commit. Where the card and the code differ, the code is right. Tell the user that `/bearings:add` updates the card.

## Write

- When you find the map wrong, find a new connection, or learn a rule that will stay true, call `bearings_propose`. Give the evidence as `file:line` in the reason.
- Set `verified: true` only if you compared the whole card with the code in this session.
- Do not say that the map is updated unless the reply says it is saved. If the reply has a link, give it to the user: a person must merge the change.
- Do not propose a change that the context lists as "in review".
- Write only what the code does not show quickly. Never write a secret value, the name of a person or an email address; the server refuses them.
