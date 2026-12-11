import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { problems } from './check.js';
import { baseOf, git, ok, originOf, repoKey, topOf, tryGit } from './git.js';
import { citedFiles, format, linksIn, load } from './store.js';

const one = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'change';

const mainOf = (dir) =>
  tryGit(dir, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'])?.replace(/^origin\//, '') ??
  tryGit(dir, ['symbolic-ref', '--short', 'HEAD']) ??
  'main';

// host and path of a repo on a git website, or null for a local path
const web = (remote) => /^([\w.-]+\.[a-z]+)\/(.+)$/.exec(repoKey(remote))?.slice(1) ?? null;

export function reviewOf(kb) {
  const origin = originOf(kb.dir);
  if (!origin) return 'Changes are saved on this machine only.';
  const where = web(origin)?.join('/') ?? origin;
  return kb.review === 'direct' ? `Changes are pushed straight to ${where}.` : `Each change goes to ${where} for review.`;
}

// the page that opens a pull request (GitHub) or a merge request (GitLab) for a pushed branch; the host takes the title and the text from the commit
export function requestUrl(remote, branch, main) {
  const [host, repo] = web(remote) ?? [];
  if (host?.includes('github')) return `https://${host}/${repo}/compare/${main}...${branch}?expand=1`;
  if (host?.includes('gitlab')) return `https://${host}/${repo}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${encodeURIComponent(branch)}`;
  return null;
}

function openRequest(dir, remote, branch, main, title, body) {
  const [host, repo] = web(remote) ?? [];
  if (host?.includes('github')) {
    try {
      const args = ['pr', 'create', '--repo', `${host}/${repo}`, '--head', branch, '--base', main, '--title', title, '--body', body || title];
      const out = execFileSync('gh', args, { cwd: dir, encoding: 'utf8', timeout: 30_000, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      return { url: out.trim().split(/\s+/).pop(), opened: true };
    } catch {}
  }
  return { url: requestUrl(remote, branch, main), opened: false };
}

// true when the map has, or had, branches in review; it needs no git call
export const hasReviewRefs = (dir) => fs.existsSync(path.join(dir, '.git', 'refs', 'remotes', 'origin', 'bearings'));

// branches that wait for review: a branch counts until the main branch holds the same files
export function pending(kb) {
  const refs = tryGit(kb.dir, ['for-each-ref', '--format=%(refname:short)%09%(subject)', 'refs/remotes/origin/bearings/']);
  if (!refs) return [];
  const main = `origin/${mainOf(kb.dir)}`;
  return refs
    .split('\n')
    .map((line) => {
      const [ref, title] = line.split('\t');
      const paths = (tryGit(kb.dir, ['diff', '--name-only', `${main}...${ref}`]) ?? '').split('\n').filter(Boolean);
      return { ref, branch: ref.replace(/^origin\//, ''), title, paths };
    })
    .filter(({ ref, paths }) => paths.length && !ok(kb.dir, ['diff', '--quiet', main, ref, '--', ...paths]));
}

function fileFor(at, change, cwd) {
  if (change.note !== undefined) {
    const applies = change.applies_to?.length ? change.applies_to.map(one).join(', ') : 'all';
    return { folder: 'notes', id: one(change.note).toLowerCase(), text: format({ title: one(change.title), applies_to: applies }, String(change.body ?? '')) };
  }
  // the working copy that the card describes: its own "path", or the folder of the session
  const dir = change.path ?? cwd;
  const origin = dir && originOf(dir);
  const here = origin ? { key: repoKey(origin), base: baseOf(dir), top: topOf(dir) } : null;
  const wanted = one(change.card ?? (change.path ? '.' : '')).toLowerCase();
  if (!wanted) throw new Error('Each change needs "card" or "note".');
  if (wanted === '.' && !here) throw new Error(`${dir} is not a git repository with an origin remote, so it cannot have a card.`);

  const key = wanted === '.' ? here.key : repoKey(change.repo);
  const old = at.repos.find((card) => (wanted !== '.' && card.id === wanted) || (key && card.key === key));
  const repo = old?.key ?? key;
  if (!repo) throw new Error(`There is no card "${wanted}". To add one, give "repo": the URL of the repository.`);

  const [name, owner] = repo.split('/').reverse();
  const id = old?.id ?? (wanted !== '.' ? wanted : at.repos.some((card) => card.id === name) ? `${owner}-${name}` : name);
  const body = String(change.body ?? old?.body ?? '');
  if (here?.key === repo) {
    const missing = citedFiles(linksIn(body)).filter((file) => !fs.existsSync(path.join(here.top, file)));
    if (missing.length) throw new Error(`Not saved. The card of ${id} gives proof in files that are not in its repo: ${missing.join(', ')}. Correct the path, or leave the brackets out.`);
  }
  const checked = change.verified && here?.key === repo ? here.base : old?.meta.checked;
  return { folder: 'repos', id, repo, text: format({ repo, purpose: one(change.purpose) || old?.meta.purpose, checked }, body) };
}

function write(root, changes, cwd) {
  const at = load(root);
  const files = [];
  for (const change of changes) {
    const file = fileFor(at, change, cwd);
    files.push(file);
    // a later card of the same call must not take the id of this one
    if (file.repo && !at.repos.some((card) => card.id === file.id)) at.repos.push({ id: file.id, key: file.repo, meta: {}, body: '', uses: [], provides: [] });
  }
  const bad = files.flatMap(({ folder, id, text }) => problems(folder, id, text).map((problem) => `${folder}/${id}.md: ${problem}`));
  if (bad.length) throw new Error(`Not saved.\n${bad.join('\n')}`);
  for (const { folder, id, text } of files) {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    fs.writeFileSync(path.join(root, folder, `${id}.md`), text);
  }
  const paths = files.map(({ folder, id }) => `${folder}/${id}.md`);
  git(root, ['add', '--', ...paths]);
  return paths;
}

export function propose(kb, { title, reason, cwd, changes }) {
  const subject = one(title);
  const why = String(reason ?? '').trim();
  if (!subject) throw new Error('Give a title: one line that says what changes.');
  if (!Array.isArray(changes) || !changes.length) throw new Error('Give at least one change.');

  const origin = originOf(kb.dir);
  const direct = !origin || kb.review === 'direct';
  const main = mainOf(kb.dir);
  if (origin) tryGit(kb.dir, ['fetch', '--prune', '--quiet', 'origin']);

  let root = kb.dir;
  if (direct && origin) tryGit(kb.dir, ['merge', '--ff-only', '--quiet', `origin/${main}`]);
  if (!direct) {
    // the change is made in a temporary worktree, so the map that agents read stays on the reviewed branch
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'bearings-'));
    git(kb.dir, ['worktree', 'add', '--quiet', '--detach', root, `origin/${main}`]);
  }
  try {
    const paths = write(root, changes, cwd);
    if (ok(root, ['diff', '--cached', '--quiet'])) return 'Nothing to change: the map already says this.';
    git(root, ['commit', '--quiet', '-m', subject, ...(why ? ['-m', why] : [])]);
    if (direct) {
      if (origin) git(root, ['push', '--quiet', 'origin', `HEAD:${main}`]);
      return `Saved on the map${origin ? ' and pushed' : ''}: ${paths.join(', ')}.`;
    }
    // the same change can come twice: an agent tries again, or two sessions find the same thing
    const same = pending(kb).find((change) => ok(root, ['diff', '--quiet', change.ref, 'HEAD', '--', ...paths]));
    if (same) return `This change is already in review, on branch ${same.branch}. ${requestUrl(origin, same.branch, main) ?? ''}`.trim();
    const branch = `bearings/${slug(subject)}-${Date.now().toString(36)}`;
    git(root, ['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`]);
    tryGit(kb.dir, ['fetch', '--quiet', 'origin']);
    const { url, opened } = openRequest(kb.dir, origin, branch, main, subject, why);
    const next = opened
      ? `Pull request opened: ${url}`
      : url
        ? `Branch ${branch} is pushed. Give the user this link; it opens the request for review: ${url}`
        : `Branch ${branch} is pushed. Tell the user to open a request for it on their git host.`;
    return `${next}\nThe map changes when a person merges it. Files: ${paths.join(', ')}.`;
  } finally {
    if (!direct) {
      // Windows can hold the folder for a moment; that must not turn a change that is pushed into an error
      tryGit(kb.dir, ['worktree', 'remove', '--force', root]);
      try {
        fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {}
    }
  }
}
