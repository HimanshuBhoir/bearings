#!/usr/bin/env node
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { problems } from './check.js';
import { brief, context, found, status } from './context.js';
import { tryGit } from './git.js';
import { serve } from './mcp.js';
import { hasReviewRefs, pending } from './propose.js';
import { info, init } from './setup.js';
import { load } from './store.js';

const USAGE = `bearings: a map of your repos for coding agents

  bearings init [url] [--name "Name"] [--review pr|direct]   start a map on this machine, or join or start one in a repository
  bearings info                                              where the map is, as JSON
  bearings context [--cwd dir] [--task "..."]                what an agent gets for a repo
  bearings search <words>                                    search the cards and notes
  bearings status [--map]                                    stale cards, changes in review, the diagram
  bearings check [dir]                                       check every card and note of a map; for CI
  bearings mcp | hook                                        run by the plugin`;

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { name: { type: 'string' }, review: { type: 'string' }, task: { type: 'string' }, cwd: { type: 'string' }, map: { type: 'boolean' } },
});
const [command = 'help', ...args] = positionals;

function fail(message) {
  console.error(message);
  process.exit(1);
}

const map = () => load() ?? fail('bearings is not set up. Run: bearings init [url]');

// Brings what the team merged. While a change is in review, the session waits for the pull, so that it starts
// with the result of a merge. At other times the pull runs in the background, at most every 15 minutes.
function refresh(kb) {
  const dotGit = path.join(kb.dir, '.git');
  let age = Infinity;
  try {
    if (!fs.readFileSync(path.join(dotGit, 'config'), 'utf8').includes('[remote "origin"]')) return kb;
    age = Date.now() - fs.statSync(path.join(dotGit, 'FETCH_HEAD')).mtimeMs;
  } catch {}
  const pull = ['pull', '--ff-only', '--prune', '--quiet'];
  if (age > 60_000 && hasReviewRefs(kb.dir) && pending(kb).length) {
    tryGit(kb.dir, pull, 6000);
    return load();
  }
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' };
  if (age > 15 * 60_000) spawn('git', pull, { cwd: kb.dir, env, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  return kb;
}

const commands = {
  help: () => console.log(USAGE),
  mcp: () => serve(),
  hook() {
    // a problem with the map must never disturb the start of a session
    try {
      let cwd = process.cwd();
      try {
        cwd = JSON.parse(fs.readFileSync(0, 'utf8')).cwd || cwd;
      } catch {}
      const kb = load();
      if (!kb) return;
      const text = brief(refresh(kb), cwd);
      if (text) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: text } }));
    } catch {}
  },
  init: () => console.log(JSON.stringify(init({ url: args[0], name: flags.name, review: flags.review }), null, 2)),
  info: () => console.log(JSON.stringify(info(), null, 2)),
  context: () => console.log(context(map(), flags.cwd ?? process.cwd(), flags.task)),
  search: () => console.log(found(map(), args.join(' '))),
  status: async () => console.log(await status(map(), { map: flags.map })),
  check() {
    const dir = path.resolve(args[0] ?? '.');
    const kb = load(dir) ?? fail(`${dir} is not a bearings map: it has no bearings.json.`);
    const bad = ['repos', 'notes'].flatMap((folder) =>
      kb[folder].flatMap((item) => problems(folder, item.id, fs.readFileSync(item.file, 'utf8')).map((problem) => `${folder}/${item.id}.md: ${problem}`)),
    );
    if (bad.length) fail(bad.join('\n'));
    console.log(`${kb.repos.length} cards and ${kb.notes.length} notes are correct.`);
  },
};

try {
  await (commands[command] ?? (() => fail(USAGE)))();
} catch (error) {
  fail(error.message);
}
