import fs from 'node:fs';
import readline from 'node:readline';
import { context, found, status } from './context.js';
import { propose } from './propose.js';
import { load } from './store.js';

const { version } = JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS =
  "bearings is the team's map of its repos: what each repo is for, how the repos connect, and the team's notes. " +
  'Call bearings_context with your task before work that touches another repo, an API, a queue or a shared table. ' +
  'When you find the map wrong, or learn something that will stay true, call bearings_propose. A person reviews every change.';

const cwd = { type: 'string', description: 'Absolute path of the repo you work in. Default: the folder the session started in.' };

const tools = [
  {
    name: 'bearings_context',
    description:
      'What the map says about the repo at cwd: its card, the repos that use it, its neighbours and the notes that apply. With a task, it also gives the notes in full and the cards and notes that match the task. In a folder that is not on the map, it lists the map.',
    inputSchema: { type: 'object', properties: { cwd, task: { type: 'string', description: 'One line that says what you are about to do' } } },
    annotations: { readOnlyHint: true },
    run: (kb, args) => context(kb, args.cwd ?? process.cwd(), args.task),
  },
  {
    name: 'bearings_search',
    description: 'Search the cards and notes of the map for a repo, table, queue, endpoint, term or rule. It returns the full text of the best matches.',
    inputSchema: {
      type: 'object',
      required: ['query'],
      properties: { query: { type: 'string' }, limit: { type: 'integer', minimum: 1, maximum: 10, description: 'Default 5' } },
    },
    annotations: { readOnlyHint: true },
    run: (kb, args) => found(kb, String(args.query ?? ''), Math.min(Math.max(Number(args.limit) || 5, 1), 10)),
  },
  {
    name: 'bearings_status',
    description: 'The health of the map: stale cards, cards not checked against the code, links to repos that are not on the map, and changes in review. With map: true it adds a Mermaid diagram of the connections.',
    inputSchema: { type: 'object', properties: { map: { type: 'boolean' } } },
    annotations: { readOnlyHint: true },
    run: (kb, args) => status(kb, { map: args.map === true }),
  },
  {
    name: 'bearings_propose',
    description:
      'Propose a change to the map: add or correct repo cards and notes. A person reviews it; never say the map is updated unless the reply says it is saved. ' +
      'A card body has two sections. "## Not obvious": a few bullets on what a reader cannot see quickly in the code (traps, decisions and their reason, known gaps). ' +
      '"## Connects to": one line for each connection, "- <card id or system> (<http|event|package|db|other>): <what> [<file>:<line>]"; leave the brackets out when you have no proof. ' +
      'Leave out what the code shows plainly. Give variable names, never secret values, personal names or email addresses.',
    inputSchema: {
      type: 'object',
      required: ['title', 'changes'],
      properties: {
        title: { type: 'string', description: 'One line that says what changes. It becomes the commit and the pull request title.' },
        reason: { type: 'string', description: 'Why, with the evidence. The reviewer reads this.' },
        cwd,
        changes: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            description: 'A card (give "card") or a note (give "note").',
            properties: {
              card: { type: 'string', description: 'Id of a repo card. "." is the repo at cwd.' },
              repo: { type: 'string', description: 'URL of the repository. Only for a new card of a repo that is not at cwd.' },
              purpose: { type: 'string', description: 'One sentence: what the repo is for.' },
              verified: { type: 'boolean', description: 'true only when you compared the whole card with the code at cwd. It records the commit.' },
              note: { type: 'string', description: 'Id of a note, in kebab-case.' },
              title: { type: 'string', description: 'Title of the note.' },
              applies_to: { type: 'array', items: { type: 'string' }, description: 'Card ids the note applies to. Leave out for every repo.' },
              body: { type: 'string', description: 'Markdown. For a card, the two sections. For a note, the rule or fact and its reason, in a few lines.' },
            },
          },
        },
      },
    },
    run: (kb, args) => propose(kb, args),
  },
];

async function call({ name, arguments: args = {} }) {
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw Object.assign(new Error(`Unknown tool: ${name}`), { code: -32602 });
  const reply = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
  const kb = load();
  if (!kb) return reply('bearings is not set up on this machine. Tell the user to run /bearings:setup.', true);
  try {
    return reply(await tool.run(kb, args));
  } catch (error) {
    return reply(error.message, true);
  }
}

const methods = {
  initialize: ({ protocolVersion }) => ({
    protocolVersion: PROTOCOLS.includes(protocolVersion) ? protocolVersion : PROTOCOLS[0],
    capabilities: { tools: {} },
    serverInfo: { name: 'bearings', version },
    instructions: INSTRUCTIONS,
  }),
  ping: () => ({}),
  'tools/list': () => ({ tools: tools.map(({ run, ...tool }) => tool) }),
  'tools/call': call,
};

// MCP over stdio: one JSON-RPC message on each line
export function serve(input = process.stdin, output = process.stdout) {
  const send = (message) => output.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  readline.createInterface({ input }).on('line', async (line) => {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const { id, method, params = {} } = message;
    if (id === undefined || !method) return;
    if (!methods[method]) return send({ id, error: { code: -32601, message: `Method not found: ${method}` } });
    try {
      send({ id, result: await methods[method](params) });
    } catch (error) {
      send({ id, error: { code: error.code ?? -32603, message: error.message } });
    }
  });
}
