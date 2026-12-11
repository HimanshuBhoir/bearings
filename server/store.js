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

const LINK = /^[-*]\s+`?([^\s`(]+)`?\s+\(([\w-]+)\):\s*(.*?)(?:\s*\[([^\]]*)\])?\s*$/;

// "- payments-worker (event): publishes order.created [src/events.ts:41]" under "## Connects to"
export function linksIn(body) {
  const links = [];
  let inside = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(line)) inside = /^#{1,6}\s+connects to\s*$/i.test(line);
    else if (inside) {
      const m = LINK.exec(line);
      if (m) links.push({ to: m[1], kind: m[2], detail: m[3], evidence: m[4] ?? '' });
    }
  }
  return links;
}

// the files that the connections give as proof, without the line number
export const citedFiles = (links) => [...new Set(links.map((link) => link.evidence.replace(/:[\d\s,-]+$/, '').trim()).filter(Boolean))];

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
    repos: read(dir, 'repos').map((card) => ({ ...card, key: repoKey(card.meta.repo), links: linksIn(card.body) })),
    notes: read(dir, 'notes').map((note) => {
      const to = note.meta.applies_to ?? 'all';
      return { ...note, applies: to === 'all' ? null : to.split(',').map((id) => id.trim()).filter(Boolean) };
    }),
  };
}

// a link can name a card by its id, by the repo URL, or by the repo name
export function find(kb, name) {
  const wanted = String(name).toLowerCase();
  return kb.repos.find((card) => card.id === wanted || card.key === repoKey(name) || card.key.endsWith(`/${wanted}`));
}

export const cardOf = (kb, origin) => (origin ? kb.repos.find((card) => card.key === repoKey(origin)) : undefined);

export const usedBy = (kb, card) =>
  kb.repos.flatMap((other) =>
    other === card ? [] : other.links.filter((link) => find(kb, link.to) === card).map((link) => ({ ...link, from: other.id })),
  );

export const notesFor = (kb, card) => kb.notes.filter((note) => !note.applies || (card && note.applies.includes(card.id)));
