---
description: Show the map. Stale cards, changes in review, and the diagram of how the repos connect.
allowed-tools: mcp__plugin_bearings_bearings__bearings_status
---

Call `bearings_status` with `map: true` and show the result:

1. One line with the size of the map and how changes are reviewed.
2. The stale cards and the cards that are not checked. For each, the fix is `/bearings:add` in that repo.
3. The changes in review.
4. The Mermaid diagram, in a code block, without changes.

Do not add advice that the result does not support.
