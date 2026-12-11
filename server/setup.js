import fs from 'node:fs';
import path from 'node:path';
import { git, originOf, repoKey, tryGit } from './git.js';
import { reviewOf } from './propose.js';
import { FORMAT, home, load, mapDir, useMap } from './store.js';

const BLANK = /^(?:readme(?:\.md)?|licen[sc]e(?:\.md|\.txt)?|\.gitignore)$/i;

const readme = (name) => `# The ${name} map

A map of our repos for coding agents, made with [bearings](https://github.com/HimanshuBhoir/bearings).
Agents read it before they work. They can only propose a change; a person reviews it.

- \`repos/<id>.md\`: one card for each repo. It says what the repo is for, what it uses from other repos and what it provides to them. People add what is not obvious in its code.
- \`notes/<id>.md\`: rules, definitions and traps that hold for more than one repo.
- \`bearings.json\`: the name of the map, and \`review\`: \`pr\` (each change is a pull request) or \`direct\`.

## A card

\`\`\`markdown
---
repo: github.com/acme/checkout-api
purpose: Takes orders from the web store and charges the card.
checked: 3f2a91c0d1e5b7a9c2f4e6a8b0d2c4e6f8a0b1c3
---

## Not obvious
- Refunds do not go through this API. The payments worker makes them.

## Uses
- catalogue-api (http): GET /products/:id for the price [src/pricing.ts:18]

## Provides
- order.created (event): published when an order is saved [src/events.ts:41]
- POST /orders (http): takes the cart of the web store [src/server.ts:9]
\`\`\`

\`checked\` is the commit of the repo that the card was compared with. When a file that the card gives as proof changes after that commit, the agent is told to check the card again.

Each line is \`- <name> (<http|event|package|db|other>): <what> [<file>:<line>]\`. Under "Uses", the name is a card id, or the exact name of an event, a table or a package. A repo that consumes \`order.created\` writes that name, and bearings finds the card that provides it. The agent of that repo then sees who uses the event before it changes it.

## A note

\`\`\`markdown
---
title: Money is in cents
applies_to: checkout-api, payments-worker
---

Every amount is an integer number of cents. A float caused a rounding error in refunds.
\`\`\`

\`applies_to\` is a list of card ids, or \`all\`.

## Rules

- Write only what the code does not show quickly. A short card is read; a long card is not.
- Never write a secret value, a personal name or an email address. bearings refuses them.
- When a card and the code differ, the code is right. Correct the card.
`;

// "from" is a map whose cards and notes the new map takes
function start(dir, name, review = 'pr', from) {
  fs.writeFileSync(path.join(dir, 'bearings.json'), `${JSON.stringify({ format: FORMAT, name, review }, null, 2)}\n`);
  if (!fs.existsSync(path.join(dir, 'README.md'))) fs.writeFileSync(path.join(dir, 'README.md'), readme(name));
  for (const folder of from ? ['repos', 'notes'] : []) {
    if (fs.existsSync(path.join(from, folder))) fs.cpSync(path.join(from, folder), path.join(dir, folder), { recursive: true });
  }
  git(dir, ['add', '-A']);
  git(dir, ['commit', '--quiet', '-m', 'Start the bearings map']);
}

export function info() {
  const kb = load();
  if (!kb) return { configured: false, dir: mapDir() };
  return { configured: true, dir: kb.dir, name: kb.name, review: reviewOf(kb), repos: kb.repos.length, notes: kb.notes.length };
}

// What the setup tool does. It never puts a different map in the place of one that is set up, unless it gets a URL.
// With only a name, it names the map of this machine.
export function setup(args = {}) {
  const kb = load();
  const keep = kb && !args.url && (!args.name || args.name === kb.name || originOf(kb.dir));
  return keep ? { state: 'joined', ...info() } : init(args);
}

// With no URL: a map on this machine. With a URL: join the map in that repository, or start one if it is empty.
// A map made on this machine goes with its owner into the empty repository.
export function init({ url, name, review } = {}) {
  const root = path.join(home(), 'maps');
  const local = path.join(root, 'local');
  const dir = url ? path.join(root, repoKey(url).split(/[\\/]/).pop()) : local;
  const hasMap = () => fs.existsSync(path.join(dir, 'bearings.json'));
  let state = 'joined';

  if (!url) {
    if (!hasMap()) {
      fs.mkdirSync(dir, { recursive: true });
      git(dir, ['init', '--quiet', '-b', 'main']);
      start(dir, name ?? 'personal');
      state = 'started';
    } else if (name && load(dir).name !== name) {
      const file = path.join(dir, 'bearings.json');
      fs.writeFileSync(file, `${JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), name }, null, 2)}\n`);
      git(dir, ['commit', '--quiet', '-m', `Name the map ${name}`, '--', 'bearings.json']);
    }
  } else {
    fs.mkdirSync(root, { recursive: true });
    if (!fs.existsSync(dir)) git(root, ['clone', '--quiet', url, dir], 300_000);
    else if (repoKey(originOf(dir)) !== repoKey(url)) throw new Error(`${dir} already holds a different repository.`);
    else tryGit(dir, ['pull', '--ff-only', '--quiet']);

    if (!hasMap()) {
      const files = tryGit(dir, ['ls-files'])?.split('\n').filter(Boolean) ?? [];
      if (!files.every((file) => BLANK.test(file))) {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
        throw new Error('That repository holds other files. A map needs its own repository: create a new empty one and give its URL.');
      }
      if (!tryGit(dir, ['rev-parse', '--verify', '--quiet', 'HEAD'])) git(dir, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
      const mine = dir !== local && mapDir() === local ? load(local) : null;
      const from = mine && mine.repos.length + mine.notes.length ? mine : null;
      const owner = /[:/]([^/:]+)\/[^/]+?\/?$/.exec(url)?.[1];
      start(dir, name ?? (from && from.name !== 'personal' ? from.name : owner ?? path.basename(dir)), review, from?.dir);
      git(dir, ['push', '--quiet', '-u', 'origin', 'HEAD']);
      state = from ? 'moved' : 'started';
    }
  }
  useMap(dir);
  return { state, ...info() };
}
