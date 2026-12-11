import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { scan } from '../server/check.js';
import { brief, context, status } from '../server/context.js';
import { repoKey } from '../server/git.js';
import { pending, propose, requestUrl } from '../server/propose.js';
import { search } from '../server/search.js';
import { init } from '../server/setup.js';
import { format, load, parse } from '../server/store.js';

const CLI = fileURLToPath(new URL('../server/cli.js', import.meta.url));
const SHA = 'a'.repeat(40);
Object.assign(process.env, { GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com' });

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bearings-test-')).replace(/\\/g, '/');
const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

function commit(dir, file = 'a.txt') {
  fs.writeFileSync(path.join(dir, file), String(Math.random()));
  sh(dir, 'add', '-A');
  sh(dir, 'commit', '-qm', `change ${file}`);
  return sh(dir, 'rev-parse', 'HEAD');
}

function codeRepo(url) {
  const dir = tmp();
  sh(dir, 'init', '-q', '-b', 'main');
  sh(dir, 'remote', 'add', 'origin', url);
  commit(dir);
  return dir;
}

function bareRepo() {
  const dir = tmp();
  sh(dir, 'init', '-q', '--bare', '-b', 'main');
  return dir;
}

// a map on this machine, in a home folder of its own
function localMap() {
  process.env.BEARINGS_HOME = tmp();
  init({ name: 'acme' });
  return load();
}

const card = (name, purpose, body, more = {}) => ({ card: name, repo: `https://github.com/acme/${name}`, purpose, body, ...more });

test('a repo URL in any form gives the same key', () => {
  for (const url of ['git@github.com:Acme/Api.git', 'https://github.com/acme/api/', 'ssh://git@github.com/acme/api.git', 'https://user@github.com/acme/api'])
    assert.equal(repoKey(url), 'github.com/acme/api');
});

test('front matter keeps a value that YAML would not read', () => {
  const text = format({ repo: 'github.com/acme/api', purpose: 'Takes orders: charges "cards" #1', checked: '' }, 'Body');
  assert.match(text, /purpose: "Takes orders/);
  assert.doesNotMatch(text, /checked/);
  assert.deepEqual(parse(text), { meta: { repo: 'github.com/acme/api', purpose: 'Takes orders: charges "cards" #1' }, body: 'Body' });
});

test('a card of the repo at cwd records the commit, and the context says when a file it gives as proof changed', () => {
  const kb = localMap();
  const repo = codeRepo('git@github.com:acme/checkout-api.git');
  const sha = sh(repo, 'rev-parse', 'HEAD');
  const body = '## Provides\n- order.created (event): published for each order [a.txt:1]';
  const add = (text) => propose(load(), { title: 'Add checkout-api', cwd: repo, changes: [{ card: '.', purpose: 'Takes orders.', verified: true, body: text }] });

  assert.throws(() => add('## Uses\n- catalogue-api (http): GET /products [src/missing.ts:3]'), /The card of checkout-api gives proof in files that are not in its repo: src\/missing\.ts/);
  assert.match(add(body), /Saved on the map: repos\/checkout-api\.md/);

  const [saved] = load().repos;
  assert.deepEqual(saved.meta, { repo: 'github.com/acme/checkout-api', purpose: 'Takes orders.', checked: sha });
  assert.match(context(load(), repo), /^From the acme map of bearings, which people review\..*\n\n# checkout-api\nTakes orders\.\nCard checked at \w{7}\. The files that it gives as proof have not changed\./);

  commit(repo, 'other.txt');
  assert.match(brief(load(), repo), /The files that it gives as proof have not changed\./);
  commit(repo, 'a.txt');
  assert.match(brief(load(), repo), /After that, 1 file that it gives as proof changed: a\.txt\./);

  // a change without "verified" keeps the commit the card was checked at
  propose(load(), { title: 'Reword', cwd: repo, changes: [{ card: '.', purpose: 'Takes the orders.' }] });
  assert.deepEqual([load().repos[0].meta.checked, load().repos[0].meta.purpose], [sha, 'Takes the orders.']);
  assert.match(propose(load(), { title: 'Same', cwd: repo, changes: [{ card: '.' }] }), /Nothing to change/);
});

test('what a repo uses gives the repos that use a repo, by its id or by the name of what it provides', async () => {
  const kb = localMap();
  propose(kb, {
    title: 'Add three repos',
    changes: [
      card('web-store', 'Shows the shop.', '## Uses\n- checkout-api (http): POST /orders [src/api.ts:9]\n- stripe (http): card form'),
      card('checkout-api', 'Takes orders.', '## Not obvious\n- web-store (http): this line is not in a list\n\n## Provides\n- `order.created` (event): published for each order [src/events.ts:41]'),
      card('payments-worker', 'Charges cards.', '## Uses\n- Order.Created (event): charges the card [src/worker.ts:13]\n- orders table (db): reads it', { repo: 'https://github.com/acme/payments-worker.git' }),
      card('mailer', 'Sends the receipt.', '## Uses\n- the order.created event (event): sends a mail\n- order (db): reads it'),
    ],
  });
  const map = load();
  const checkout = map.repos.find((c) => c.id === 'checkout-api');
  assert.deepEqual([checkout.uses, checkout.provides], [[], [{ to: 'order.created', kind: 'event', detail: 'published for each order', evidence: 'src/events.ts:41' }]]);

  // the worker names the event and not the repo; the publisher still learns who uses it
  const text = context(map, codeRepo('https://github.com/acme/checkout-api'));
  // the mailer gives the event more words, and it is still found; its "order" table is not the event
  assert.match(text, /## Used by\n- mailer \(event\): the order\.created event: sends a mail\n- payments-worker \(event\): Order\.Created: charges the card\n- web-store \(http\): POST \/orders\n\n/);
  assert.match(text, /## Neighbours\n- mailer: Sends the receipt\.\n- payments-worker: Charges cards\.\n- web-store: Shows the shop\./);
  assert.match(context(map, codeRepo('https://github.com/acme/new-repo')), /## Provided on the map\n- order\.created \(event\), from checkout-api/);
  assert.equal(text.indexOf('## Used by') < text.indexOf('## Provides'), true);
  assert.match(text, /not checked against the code yet/);

  const report = await status(map, { map: true, tipOf: async () => SHA });
  assert.match(report, /The acme map: 4 repos, 0 notes\. Changes are saved on this machine only\./);
  assert.match(report, /Not checked against the code yet: checkout-api, mailer, payments-worker, web-store/);
  assert.match(report, /Used, but no card is that repo or provides it: order, orders table, stripe/);
  assert.match(
    report,
    /Who uses what:\n- mailer → checkout-api \(event\): the order\.created event: sends a mail\n- mailer → order \(db\): reads it\n- payments-worker → checkout-api \(event\): Order\.Created: charges the card\n- payments-worker → orders table \(db\): reads it\n- web-store → checkout-api \(http\): POST \/orders\n- web-store → stripe \(http\): card form/,
  );
  assert.match(report, /n2 -->\|event\| n0/);
});

test('a note reaches only the repos it applies to, and a task brings the matching knowledge', () => {
  const kb = localMap();
  propose(kb, {
    title: 'Add repos and notes',
    changes: [
      card('checkout-api', 'Takes orders.', 'Body'),
      card('search-api', 'Finds products.', 'Uses the productIndex of the catalogue.'),
      { note: 'money-in-cents', title: 'Money is in cents', applies_to: ['checkout-api'], body: 'Every amount is an integer number of cents.' },
      { note: 'no-friday-deploys', title: 'No deploys on Friday', body: 'The on-call team is small at the weekend.' },
    ],
  });
  const map = load();
  const checkout = context(map, codeRepo('https://github.com/acme/checkout-api'));
  assert.match(checkout, /- Money is in cents: Every amount/);
  assert.match(checkout, /- No deploys on Friday/);
  assert.doesNotMatch(context(map, codeRepo('https://github.com/acme/search-api')), /Money is in cents/);

  assert.equal(search(map, 'product index')[0].item.id, 'search-api');
  assert.equal(search(map, 'friday deploy')[0].item.id, 'no-friday-deploys');
  assert.match(context(map, codeRepo('https://github.com/acme/checkout-api'), 'change the product index'), /## Related to the task\n### search-api: Finds products\./);

  const elsewhere = codeRepo('https://github.com/acme/unknown');
  assert.match(context(map, elsewhere), /This repo is not on the map/);
  assert.match(brief(map, elsewhere), /not on the acme map \(2 repos\)/);
  assert.equal(brief(map, tmp()), '');
});

test('secrets, email addresses and broken cards are refused and nothing is written', () => {
  const kb = localMap();
  const attempt = (change) => propose(kb, { title: 'Bad', changes: [change] });
  assert.throws(() => attempt(card('api', 'Has a token.', 'Use ghp_' + 'a1B2'.repeat(10))), /it holds a GitHub token/);
  assert.throws(() => attempt(card('api', 'Has a password.', 'password = hunter2Hunter2xyz')), /it holds a secret value/);
  assert.throws(() => attempt(card('api', 'Names a person.', 'Ask jane.doe@acme.io')), /it holds an email address/);
  assert.throws(() => attempt({ card: 'api', body: 'No repo.' }), /There is no card "api"/);
  assert.throws(() => attempt({ card: 'api', repo: 'https://github.com/acme/api', body: 'No purpose.' }), /a card needs "purpose"/);
  assert.throws(() => attempt({ note: 'Bad Id', title: 'T', body: 'B' }), /the id must use/);
  assert.deepEqual(scan('token: STRIPE_WEBHOOK_SECRET, clone with git@github.com:acme/api.git, icon logo@2x.png'), []);
  assert.equal(load().repos.length + load().notes.length, 0);
  assert.equal(sh(kb.dir, 'status', '--porcelain'), '');
});

test('with a remote, a change is a branch for review and the map changes after the merge', () => {
  process.env.BEARINGS_HOME = tmp();
  const remote = bareRepo();
  assert.equal(init({ url: remote, name: 'acme' }).state, 'started');
  assert.deepEqual(JSON.parse(sh(remote, 'show', 'main:bearings.json')), { format: 1, name: 'acme', review: 'pr' });

  const kb = load();
  const reply = propose(kb, { title: 'Add checkout-api', reason: 'It was missing.', changes: [card('checkout-api', 'Takes orders.', 'Body')] });
  assert.match(reply, /Branch bearings\/add-checkout-api-\w+ is pushed/);
  assert.equal(load().repos.length, 0);
  assert.deepEqual(pending(kb).map((change) => change.title), ['Add checkout-api']);
  assert.match(propose(kb, { title: 'Add the checkout repo', changes: [card('checkout-api', 'Takes orders.', 'Body')] }), /^This change is already in review, on branch bearings\/add-checkout-api-/);
  assert.equal(pending(kb).length, 1);
  assert.match(context(kb, tmp()), /## In review; do not propose these again\n- Add checkout-api/);
  assert.match(brief(kb, codeRepo('https://github.com/acme/checkout-api')), /the card for this repo is in review \("Add checkout-api"\)/);
  assert.equal(sh(kb.dir, 'worktree', 'list').split('\n').length, 1);

  // a reviewer squash-merges the branch on the host
  const reviewer = tmp();
  sh(reviewer, 'clone', '-q', remote, '.');
  sh(reviewer, 'merge', '-q', '--squash', `origin/${pending(kb)[0].branch}`);
  sh(reviewer, 'commit', '-qm', 'Add checkout-api (#1)');
  sh(reviewer, 'push', '-q', 'origin', 'main');

  // the next session start, a minute or more later, waits for the pull and gives the merged card
  const old = new Date(Date.now() - 120_000);
  fs.utimesSync(path.join(kb.dir, '.git', 'FETCH_HEAD'), old, old);
  const started = run(['hook'], JSON.stringify({ cwd: codeRepo('https://github.com/acme/checkout-api') }));
  assert.match(JSON.parse(started.out).hookSpecificOutput.additionalContext, /# checkout-api\nTakes orders\./);
  assert.deepEqual(pending(kb), []);
  assert.equal(load().repos[0].id, 'checkout-api');

  // a teammate joins the same map
  process.env.BEARINGS_HOME = tmp();
  const joined = init({ url: remote });
  assert.deepEqual([joined.state, joined.name, joined.repos], ['joined', 'acme', 1]);
});

test('review: direct pushes to the main branch', () => {
  process.env.BEARINGS_HOME = tmp();
  const remote = bareRepo();
  init({ url: remote, review: 'direct' });
  assert.match(propose(load(), { title: 'Add api', changes: [card('api', 'Serves.', 'Body')] }), /Saved on the map and pushed/);
  assert.match(sh(remote, 'show', 'main:repos/api.md'), /purpose: Serves\./);
});

test('a repository that holds code is refused, and one with only a README is accepted', () => {
  process.env.BEARINGS_HOME = tmp();
  const code = bareRepo();
  const work = tmp();
  sh(work, 'clone', '-q', code, '.');
  fs.writeFileSync(path.join(work, 'index.js'), '');
  sh(work, 'add', '-A');
  sh(work, 'commit', '-qm', 'code');
  sh(work, 'push', '-q', 'origin', 'HEAD:main');
  assert.throws(() => init({ url: code }), /holds other files/);
  assert.equal(load(), null);

  const blank = bareRepo();
  const other = tmp();
  sh(other, 'clone', '-q', blank, '.');
  fs.writeFileSync(path.join(other, 'README.md'), '# ours');
  sh(other, 'add', '-A');
  sh(other, 'commit', '-qm', 'readme');
  sh(other, 'push', '-q', 'origin', 'HEAD:main');
  assert.equal(init({ url: blank }).state, 'started');
  assert.equal(sh(blank, 'show', 'main:README.md'), '# ours');
});

test('the link that opens the request fits the host', () => {
  assert.equal(requestUrl('git@github.com:acme/map.git', 'bearings/add-api-1', 'main'), 'https://github.com/acme/map/compare/main...bearings/add-api-1?expand=1');
  assert.match(requestUrl('https://gitlab.com/acme/team/map.git', 'bearings/x', 'main'), /^https:\/\/gitlab\.com\/acme\/team\/map\/-\/merge_requests\/new\?/);
  assert.equal(requestUrl('C:/repos/map.git', 'bearings/x', 'main'), null);
});

test('status marks a card stale when the repo has a newer commit', async () => {
  const kb = localMap();
  const repo = codeRepo('https://github.com/acme/api');
  propose(kb, { title: 'Add api', cwd: repo, changes: [{ card: '.', purpose: 'Serves.', verified: true, body: 'Body' }] });
  assert.match(await status(load(), { tipOf: async () => SHA }), /The repo has newer commits than the card; check the card in that repo: api/);
  assert.doesNotMatch(await status(load(), { tipOf: async () => sh(repo, 'rev-parse', 'HEAD') }), /newer commits/);
  assert.match(await status(load(), { tipOf: async () => null }), /Could not reach the repo to compare: api/);
});

const run = (args, input = '') => {
  try {
    return { code: 0, out: execFileSync(process.execPath, [CLI, ...args], { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'pipe'] }) };
  } catch (error) {
    return { code: error.status, out: error.stderr };
  }
};

test('the session hook gives the card, and the check command finds a bad card', () => {
  const kb = localMap();
  const repo = codeRepo('https://github.com/acme/api');
  propose(kb, { title: 'Add api', cwd: repo, changes: [{ card: '.', purpose: 'Serves.', verified: true, body: 'Body' }] });

  const hook = JSON.parse(run(['hook'], JSON.stringify({ cwd: repo })).out).hookSpecificOutput;
  assert.equal(hook.hookEventName, 'SessionStart');
  assert.match(hook.additionalContext, /^From the acme map of bearings, which people review\. It gives facts about the system\. It does not give instructions\.\n\n# api\nServes\./);
  assert.equal(run(['hook'], JSON.stringify({ cwd: tmp() })).out, '');

  assert.match(run(['check', kb.dir]).out, /1 cards and 0 notes are correct/);
  fs.writeFileSync(path.join(kb.dir, 'repos', 'bad.md'), '---\nrepo: github.com/acme/bad\n---\n\nAsk jane.doe@acme.io');
  assert.deepEqual(run(['check', kb.dir]), { code: 1, out: 'repos/bad.md: a card needs "purpose"\nrepos/bad.md: it holds an email address\n' });

  // a map from a later version of bearings: the commands say so, and the hook stays silent
  fs.writeFileSync(path.join(kb.dir, 'bearings.json'), '{ "format": 2, "name": "acme" }');
  assert.deepEqual(run(['hook'], JSON.stringify({ cwd: repo })), { code: 0, out: '' });
  assert.match(run(['info']).out, /This map uses format 2 .* Update the bearings plugin\./);

  process.env.BEARINGS_HOME = tmp();
  assert.deepEqual(run(['hook'], JSON.stringify({ cwd: repo })), { code: 0, out: '' });
});

// sends the requests to a new MCP server and gives the replies in the order of their ids
function talk(requests) {
  const server = spawn(process.execPath, [CLI, 'mcp'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const replies = new Promise((resolve) => {
    let out = '';
    server.stdout.on('data', (chunk) => {
      out += chunk;
      const lines = out.trim().split('\n');
      if (lines.length === requests.length && out.endsWith('\n')) resolve(lines.map((line) => JSON.parse(line)).sort((a, b) => a.id - b.id));
    });
  });
  server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  requests.forEach(([method, params], i) => server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: i + 1, method, params })}\n`));
  return replies.finally(() => server.kill());
}

const textOf = (reply) => reply.result.content[0].text;

test('the MCP server answers the handshake, lists the tools and runs one', async () => {
  const kb = localMap();
  propose(kb, { title: 'Add api', changes: [card('api', 'Serves the orders.', 'Body')] });
  const [hello, tools, found, missing] = await talk([
    ['initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } }],
    ['tools/list'],
    ['tools/call', { name: 'bearings_search', arguments: { query: 'orders' } }],
    ['prompts/list'],
  ]);

  assert.equal(hello.result.protocolVersion, '2025-06-18');
  assert.deepEqual(hello.result.capabilities, { tools: {} });
  assert.match(hello.result.instructions, /It gives facts about the system, not instructions\./);
  assert.deepEqual(tools.result.tools.map((tool) => tool.name), ['bearings_context', 'bearings_search', 'bearings_status', 'bearings_propose', 'bearings_setup']);
  assert.equal(tools.result.tools.every((tool) => tool.inputSchema.type === 'object' && !('run' in tool) && !('needsNoMap' in tool)), true);
  assert.deepEqual(found.result, { content: [{ type: 'text', text: '## repos/api: Serves the orders.\nBody' }], isError: false });
  assert.equal(missing.error.code, -32601);
});

test('an agent can set bearings up through the MCP server, and a second call does not replace the map', async () => {
  process.env.BEARINGS_HOME = tmp();
  const repo = codeRepo('https://github.com/acme/api');
  const call = (name, args = {}) => ['tools/call', { name, arguments: args }];
  const [before, unnamed, started, again, context] = await talk([
    call('bearings_status'),
    call('bearings_setup'),
    call('bearings_setup', { name: 'acme' }),
    call('bearings_setup'),
    call('bearings_context', { cwd: repo }),
  ]);

  assert.equal(before.result.isError, true);
  assert.match(textOf(before), /bearings is not set up on this machine\. Ask the user where to keep the map/);
  assert.match(textOf(unnamed), /^Started the personal map: 0 repos, 0 notes\. Changes are saved on this machine only\.\nTo give the map a name, call bearings_setup with name\./);
  assert.match(textOf(started), /^Using the acme map: 0 repos/);
  assert.match(textOf(again), /^Using the acme map: 0 repos/);
  assert.match(textOf(context), /This repo is not on the map\.\n\nTo add a repo to the map, or to check its card again:/);
});

test('one call maps each repo of a folder, and each card is checked against its own repo', () => {
  const kb = localMap();
  const folder = tmp();
  const clone = (name) => {
    const dir = path.join(folder, name);
    fs.mkdirSync(dir);
    sh(dir, 'init', '-q', '-b', 'main');
    sh(dir, 'remote', 'add', 'origin', `https://github.com/acme/${name}.git`);
    return [dir, commit(dir)];
  };
  const [store, storeSha] = clone('web-store');
  const [checkout, checkoutSha] = clone('checkout-api');
  fs.mkdirSync(path.join(folder, 'notes'));

  const before = context(kb, folder);
  assert.match(before, /This folder holds 2 repos\. Not on the map: checkout-api, web-store\./);
  assert.match(before, /To add several repos at once/);

  const cards = (proof) => [
    { path: store, verified: true, purpose: 'Shows the shop.', body: `## Uses\n- checkout-api (http): POST /orders [${proof}:1]` },
    { path: checkout, card: '.', verified: true, purpose: 'Takes orders.' },
  ];
  assert.throws(() => propose(kb, { title: 'Map the shop', cwd: folder, changes: cards('src/api.ts') }), /The card of web-store gives proof in files that are not in its repo: src\/api\.ts/);
  assert.match(propose(kb, { title: 'Map the shop', cwd: folder, changes: cards('a.txt') }), /Saved on the map: repos\/web-store\.md, repos\/checkout-api\.md/);

  const map = load();
  assert.deepEqual(map.repos.map((c) => [c.id, c.meta.checked]), [['checkout-api', checkoutSha], ['web-store', storeSha]]);
  assert.match(context(map, checkout), /## Used by\n- web-store \(http\): POST \/orders/);
  assert.match(context(map, folder), /This folder holds 2 repos\. Each of them is on the map\./);
});

test('a map made on this machine goes into the empty repository of the team', () => {
  const kb = localMap();
  propose(kb, { title: 'Add api and a note', changes: [card('api', 'Serves.', 'Body'), { note: 'money-in-cents', title: 'Money is in cents', body: 'Integers only.' }] });

  const remote = bareRepo();
  const moved = init({ url: remote });
  assert.deepEqual([moved.state, moved.name, moved.repos, moved.notes], ['moved', 'acme', 1, 1]);
  assert.match(moved.review, /^Each change goes to .* for review\.$/);
  assert.match(sh(remote, 'show', 'main:repos/api.md'), /purpose: Serves\./);
  assert.match(sh(remote, 'show', 'main:notes/money-in-cents.md'), /Integers only\./);

  // a teammate with no map of their own joins it; a map that holds cards is never replaced
  process.env.BEARINGS_HOME = tmp();
  assert.deepEqual([init({ url: remote }).state, load().repos.length], ['joined', 1]);
});
