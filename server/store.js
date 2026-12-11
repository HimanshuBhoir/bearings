import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoKey } from './git.js';

export const home = () => process.env.BEARINGS_HOME || path.join(os.homedir(), '.bearings');
const configFile = () => path.join(home(), 'config.json');

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

export const mapDir = () => readJson(configFile())?.dir ?? null;

export function useMap(dir) {
  fs.mkdirSync(home(), { recursive: true });
  fs.writeFileSync(configFile(), `${JSON.stringify({ dir }, null, 2)}\n`);
}

// the front matter is flat "key: value" lines, quoted where YAML needs it so that GitHub renders it
const quote = (value) => (/^[A-Za-z0-9][^:#"']*$/.test(value) ? value : JSON.stringify(value));

function unquote(value) {
  if (value.startsWith('"')) {
    try {
      return JSON.parse(value);
    } catch {}
  }
  return value.replace(/^'(.*)'$/, '$1');
}

export function parse(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);
  const meta = {};
  for (const line of match ? match[1].split(/\r?\n/) : []) {
    const pair = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (pair) meta[pair[1]] = unquote(pair[2].trim());
  }
  return { meta, body: (match ? match[2] : text).trim() };
}

export const format = (meta, body) =>
  `---\n${Object.entries(meta)
    .filter(([, value]) => value)
    .map(([key, value]) => `${key}: ${quote(value)}`)
    .join('\n')}\n---\n\n${body.trim()}\n`;

export const FORMAT = 1;

const LINK = /^[-*]\s+`?(.+?)`?\s+\(([\w-]+)\):\s*(.*?)(?:\s*\[([^\]]*)\])?\s*$/;

// A card has two lists with one line format: "- <name> (<kind>): <what> [<file>:<line>]".
// "## Uses" holds what the repo needs from others. "## Provides" holds what others can use from it.
export function linksIn(body) {
  const lists = { uses: [], provides: [] };
  let list = null;
  for (const line of body.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.*?)\s*$/.exec(line)?.[1].toLowerCase();
    if (heading !== undefined) list = Object.hasOwn(lists, heading) ? lists[heading] : null;
    else if (list) {
      const m = LINK.exec(line);
      if (m) list.push({ to: m[1].trim(), kind: m[2], detail: m[3], evidence: m[4] ?? '' });
    }
  }
  return lists;
}

// the files that the lines of a card give as proof, without the line number
export const citedFiles = ({ uses, provides }) => [...new Set([...uses, ...provides].map((line) => line.evidence.replace(/:[\d\s,-]+$/, '').trim()).filter(Boolean))];

function read(dir, folder) {
  let names = [];
  try {
    names = fs.readdirSync(path.join(dir, folder)).filter((name) => name.endsWith('.md')).sort();
  } catch {}
  return names.map((name) => {
    const file = path.join(dir, folder, name);
    return { id: name.slice(0, -3), file, ...parse(fs.readFileSync(file, 'utf8')) };
  });
}

export function load(dir = mapDir()) {
  const settings = dir && readJson(path.join(dir, 'bearings.json'));
  if (!settings) return null;
  if (settings.format > FORMAT) throw new Error(`This map uses format ${settings.format} and this version of bearings reads format ${FORMAT}. Update the bearings plugin.`);
  return {
    dir,
    name: settings.name ?? 'team',
    review: settings.review ?? 'pr',
    repos: read(dir, 'repos').map((card) => ({ ...card, key: repoKey(card.meta.repo), ...linksIn(card.body) })),
    notes: read(dir, 'notes').map((note) => {
      const to = note.meta.applies_to ?? 'all';
      return { ...note, applies: to === 'all' ? null : to.split(',').map((id) => id.trim()).filter(Boolean) };
    }),
  };
}

// two cards rarely give a thing the same words: "order.created" is "orders exchange, routing key order.created"
function within(a, b) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  const at = long.indexOf(short);
  const edge = (char) => !char || !/[a-z0-9._-]/.test(char);
  return short.length > 3 && at >= 0 && edge(long[at - 1]) && edge(long[at + short.length]);
}

// A "Uses" line names a card by its id, its repo URL or its repo name. Or it names something that a card provides:
// a repo that consumes an event knows the name of the event, not the repo that publishes it.
export function find(kb, name, kind) {
  const wanted = String(name).toLowerCase();
  const provides = (test) => kb.repos.find((card) => card.provides.some((own) => test(own.to.toLowerCase(), own.kind)));
  return (
    kb.repos.find((card) => card.id === wanted || card.key === repoKey(name) || card.key.endsWith(`/${wanted}`)) ??
    provides((own) => own === wanted) ??
    provides((own, ownKind) => ownKind === kind && within(own, wanted))
  );
}

export const cardOf = (kb, origin) => (origin ? kb.repos.find((card) => card.key === repoKey(origin)) : undefined);

export const usedBy = (kb, card) =>
  kb.repos.flatMap((other) =>
    other === card ? [] : other.uses.filter((link) => find(kb, link.to, link.kind) === card).map((link) => ({ ...link, from: other.id })),
  );

export const notesFor = (kb, card) => kb.notes.filter((note) => !note.applies || (card && note.applies.includes(card.id)));
