---
description: Record a rule, a definition or a trap that holds for more than one repo
argument-hint: "<what to record>"
allowed-tools: mcp__plugin_bearings_bearings__bearings_search, mcp__plugin_bearings_bearings__bearings_propose
---

Record this on the map as a note: "$ARGUMENTS"

1. If there is no text, ask the user what to record. Stop.
2. Call `bearings_search` with the subject. If a note already covers it, change that note (use its id). Do not add a second one.
3. Write the note.
   - `note`: a short id in kebab-case, for example `money-in-cents`.
   - `title`: the rule or fact in a few words.
   - `applies_to`: the ids of the cards it applies to. Leave it out if it applies to every repo.
   - `body`: the rule or fact, then the reason for it. Ten lines or less. Never give a secret, the name of a person or an email address.
4. Call `bearings_propose` with a `title` and the note. Use the user's words as the `reason`.
5. Report in one or two lines. If the reply has a link, tell the user to open it: the note is not on the map until that pull request is merged.
