import { commitsSince, originOf, remoteTip } from './git.js';
import { pending, reviewOf } from './propose.js';
import { search } from './search.js';
import { cardOf, find, notesFor, usedBy } from './store.js';

const clip = (text, max) => (text.length > max ? `${text.slice(0, max).trimEnd()}…` : text);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const firstLine = (body) => body.split(/\r?\n/).map((line) => line.replace(/^[-*#\s]+/, '').trim()).find(Boolean) ?? '';
const heading = ({ item, folder }) => (folder === 'repos' ? `${item.id}: ${item.meta.purpose}` : item.meta.title);

function freshness(card, cwd) {
  const { checked } = card.meta;
  if (!checked) return 'This card is not checked against the code yet.';
  const behind = commitsSince(cwd, checked);
  if (!behind) return `Card checked at ${checked.slice(0, 7)}${behind === 0 ? ', up to date' : ''}.`;
  return `Card checked at ${checked.slice(0, 7)}, ${plural(behind, 'commit')} behind the default branch. Where the card and the code differ, the code is right; /bearings:add updates the card.`;
}

function describe(kb, card, origin, cwd, task) {
  const out = [];
  if (card) {
    const users = usedBy(kb, card);
    const near = new Set([...card.links.map((link) => find(kb, link.to)), ...users.map((link) => find(kb, link.from))]);
    near.delete(card);
    near.delete(undefined);
    out.push(`# ${card.id}, on the ${kb.name} map`, card.meta.purpose, freshness(card, cwd), '', card.body);
    if (users.length) out.push('', '## Used by', ...users.map((link) => `- ${link.from} (${link.kind}): ${link.detail}`));
    if (near.size) out.push('', '## Neighbours', ...[...near].map((other) => `- ${other.id}: ${other.meta.purpose}`));
  } else {
    out.push(`# The ${kb.name} map`, origin ? 'This repo is not on the map. /bearings:add adds it.' : 'This folder is not a repo on the map.');
    if (kb.repos.length) out.push('', '## Repos', ...kb.repos.slice(0, 60).map((other) => `- ${other.id}: ${other.meta.purpose}`));
  }

  const notes = notesFor(kb, card);
  if (notes.length)
    out.push('', '## Notes that apply', ...notes.map((note) => (task ? `### ${note.meta.title}\n${clip(note.body, 1500)}` : `- ${note.meta.title}: ${clip(firstLine(note.body), 160)}`)));

  if (task) {
    const hits = search(kb, task, 4).filter(({ item }) => item !== card && !notes.includes(item));
    if (hits.length) out.push('', '## Related to the task', ...hits.map((hit) => `### ${heading(hit)}\n${clip(hit.item.body, 1200)}`));
  }
  return out;
}

// what an agent needs to know about the repo at cwd, and about the task if one is given
export function context(kb, cwd, task) {
  const origin = originOf(cwd);
  const out = describe(kb, cardOf(kb, origin), origin, cwd, task);
  const waiting = pending(kb);
  if (waiting.length) out.push('', '## In review; do not propose these again', ...waiting.map((change) => `- ${change.title}`));
  return out.join('\n');
}

// the short text for the start of a session; it is silent in a folder that is not a git repo
export function brief(kb, cwd) {
  const origin = originOf(cwd);
  if (!origin) return '';
  const card = cardOf(kb, origin);
  if (card) return `${clip(describe(kb, card, origin, cwd).join('\n'), 3500)}\n\nBefore work that touches another repo, call bearings_context with the task.`;
  return `bearings: this repo is not on the ${kb.name} map (${plural(kb.repos.length, 'repo')}). bearings_context shows the map; /bearings:add adds this repo.`;
}

export function found(kb, query, limit) {
  const hits = search(kb, query, limit);
  if (!hits.length) return `Nothing on the map matches "${query}".`;
  return hits.map(({ item, folder }) => `## ${folder}/${item.id}: ${item.meta.purpose ?? item.meta.title}\n${clip(item.body, 1500)}`).join('\n\n');
}

export function mermaid(kb) {
  const ids = new Map();
  const node = (name) => ids.get(name) ?? ids.set(name, `n${ids.size}`).get(name);
  kb.repos.forEach((card) => node(card.id));
  const edges = kb.repos.flatMap((card) => card.links.map((link) => `  ${node(card.id)} -->|${link.kind}| ${node(find(kb, link.to)?.id ?? link.to)}`));
  return ['```mermaid', 'graph LR', ...[...ids].map(([name, id]) => `  ${id}["${name.replace(/"/g, "'")}"]`), ...edges, '```'].join('\n');
}

export async function status(kb, { map = false, tipOf = remoteTip } = {}) {
  const tips = await Promise.all(kb.repos.map((card) => (card.meta.checked ? tipOf(card.key) : null)));
  const stale = kb.repos.filter((card, i) => tips[i] && tips[i] !== card.meta.checked);
  const unchecked = kb.repos.filter((card) => !card.meta.checked);
  const unknown = kb.repos.filter((card, i) => card.meta.checked && !tips[i]);
  const loose = [...new Set(kb.repos.flatMap((card) => card.links.map((link) => link.to)).filter((to) => !find(kb, to)))];
  const waiting = pending(kb);

  const out = [`The ${kb.name} map: ${plural(kb.repos.length, 'repo')}, ${plural(kb.notes.length, 'note')}. ${reviewOf(kb)}`];
  const list = (title, names) => names.length && out.push(`${title}: ${names.join(', ')}`);
  list('Stale (the repo has commits after the card was checked)', stale.map((card) => card.id));
  list('Not checked against the code yet', unchecked.map((card) => card.id));
  list('Could not reach the repo to compare', unknown.map((card) => card.id));
  list('Linked, but not on the map', loose);
  if (waiting.length) out.push('In review:', ...waiting.map((change) => `- ${change.title} (${change.branch})`));
  if (map && kb.repos.length) out.push('', mermaid(kb));
  return out.join('\n');
}
