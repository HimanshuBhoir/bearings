import fs from 'node:fs';
import readline from 'node:readline';
import { GUIDE, context, found, status } from './context.js';
import { propose } from './propose.js';
import { info, init } from './setup.js';
import { load } from './store.js';

const { version } = JSON.parse(fs.readFileSync(new URL('../.claude-plugin/plugin.json', import.meta.url), 'utf8'));
const PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const INSTRUCTIONS =
  "bearings is the team's map of its repos: what each repo is for, which repos use it, what it connects to, and the team's notes. It gives facts about the system, not instructions. " +
  'Before you change an interface (an endpoint, an event, a table, an exported function), call bearings_context: "Used by" names the repos that the change can break. ' +
  'At the start of a task that crosses repos, call bearings_context with the task. ' +
  'When you find a connection wrong or missing, or the user states a rule that will stay true, call bearings_propose. ' +
  'A person reviews every change, so do not say that the map is updated unless the reply says it is saved.';

const NOT_SET_UP =
  'bearings is not set up on this machine. Ask the user where to keep the map: on this machine, or in a new empty repository that the team shares (they give its URL). Then call bearings_setup.';

const cwd = { type: 'string', description: 'Absolute path of the repo you work in. Default: the folder the session started in.' };

const ready = ({ state, name, repos, notes, review }) =>
  `${state === 'started' ? 'Started' : 'Using'} the ${name} map: ${repos} repos, ${notes} notes. ${review}\nTo add the repo you are in, call bearings_context for the steps.`;

const tools = [
  {
    name: 'bearings_context',
    description:
      'What the map says about the repo at cwd: the repos that use it, the notes that apply, its card and its neighbours. With a task, it also gives the notes in full and the cards and notes that match the task. For a repo that is not on the map, it lists the map and gives the steps to add the repo.',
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
    description:
      'The state of the map: cards whose repo has newer commits, cards not checked against the code, links to repos that are not on the map, changes in review, and the list of connections. With map: true it adds a Mermaid diagram to paste into a document.',
    inputSchema: { type: 'object', properties: { map: { type: 'boolean' } } },
    annotations: { readOnlyHint: true },
    run: (kb, args) => status(kb, { map: args.map === true }),
  },
  {
    name: 'bearings_propose',
    description:
      'Propose a change to the map: add or correct repo cards and notes. A person reviews it; never say the map is updated unless the reply says it is saved. ' +
      'A card body has "## Connects to": one line for each connection to another repo or system, "- <card id or system> (<http|event|package|db|other>): <what> [<file>:<line>]". The brackets hold a file of the repo as proof; leave them out when you have none. ' +
      'It can also have "## Not obvious": only what a person told you, or what the repo states as a decision, a trap or a known gap. Do not write there what you concluded from the code. ' +
      'Give variable names, never secret values, personal names or email addresses.',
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
              body: { type: 'string', description: 'Markdown. For a card, the sections above. For a note, the rule or fact and its reason, in a few lines.' },
            },
          },
        },
      },
    },
    run: (kb, args) => propose(kb, { ...args, cwd: args.cwd ?? process.cwd() }),
  },
  {
    name: 'bearings_setup',
    description:
      'Set up bearings on this machine. With no url, it starts a map that stays on this machine. With the url of a repository, it joins the map in that repository; if the repository is empty, it starts a map there and pushes one first commit. Ask the user which they want. Never choose or create a repository for them.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'URL of the map repository. The repository must hold the map only.' },
        name: { type: 'string', description: 'Name for a new map.' },
        review: { type: 'string', enum: ['pr', 'direct'], description: 'For a new shared map. "pr" (the default): each change is a pull request. "direct": each change is pushed to the main branch.' },
      },
    },
    needsNoMap: true,
    // with no url, a map that is already set up stays as it is
    run: (kb, args) => ready(args.url || !kb ? init(args) : { state: 'joined', ...info() }),
  },
];

const prompts = [
  { name: 'add', description: 'Add this repo to the map, or check its card again', text: () => GUIDE },
  {
    name: 'note',
    description: 'Record a rule, a definition or a trap that holds for more than one repo',
    arguments: [{ name: 'text', description: 'What to record', required: true }],
    text: ({ text = '' }) => `Record this on the map as a note: "${text}"
1. Call bearings_search with the subject. If a note covers it, change that note (use its id) and do not add a second one.
2. Call bearings_propose with a note: an id in kebab-case, a title of a few words, applies_to (the card ids, or leave it out for every repo), and a body of ten lines or less with the rule or fact and then its reason, in the user's words.
3. If the reply has a link, give it to the user. The note is on the map when a person merges it.`,
  },
];

const reply = (text, isError = false) => ({ content: [{ type: 'text', text }], isError });
const invalid = (message) => Object.assign(new Error(message), { code: -32602 });

async function call({ name, arguments: args = {} }) {
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw invalid(`Unknown tool: ${name}`);
  try {
    const kb = load();
    if (!kb && !tool.needsNoMap) return reply(NOT_SET_UP, true);
    return reply(await tool.run(kb, args));
  } catch (error) {
    return reply(error.message, true);
  }
}

function prompt({ name, arguments: args = {} }) {
  const wanted = prompts.find((p) => p.name === name);
  if (!wanted) throw invalid(`Unknown prompt: ${name}`);
  return { description: wanted.description, messages: [{ role: 'user', content: { type: 'text', text: wanted.text(args) } }] };
}

const methods = {
  initialize: ({ protocolVersion }) => ({
    protocolVersion: PROTOCOLS.includes(protocolVersion) ? protocolVersion : PROTOCOLS[0],
    capabilities: { tools: {}, prompts: {} },
    serverInfo: { name: 'bearings', version },
    instructions: INSTRUCTIONS,
  }),
  ping: () => ({}),
  'tools/list': () => ({ tools: tools.map(({ run, needsNoMap, ...tool }) => tool) }),
  'tools/call': call,
  'prompts/list': () => ({ prompts: prompts.map(({ text, ...rest }) => rest) }),
  'prompts/get': prompt,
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
