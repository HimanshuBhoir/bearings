import { execFile, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const options = (cwd, timeout) => ({
  cwd,
  timeout,
  encoding: 'utf8',
  windowsHide: true,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
});

export function git(cwd, args, timeout = 60_000) {
  try {
    return execFileSync('git', args, { ...options(cwd, timeout), stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (error) {
    throw new Error(`git ${args[0]} did not work: ${String(error.stderr ?? '').trim().slice(-600) || error.message}`);
  }
}

export const tryGit = (cwd, args, timeout) => {
  try {
    return git(cwd, args, timeout);
  } catch {
    return null;
  }
};

export const ok = (cwd, args) => tryGit(cwd, args) !== null;

// git@github.com:Acme/Api.git and https://github.com/acme/api/ both give github.com/acme/api
export const repoKey = (url) =>
  String(url ?? '')
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/^[^@/]+@/, '')
    .replace(/^([^/:]+):(?!\d+\/)/, '$1/')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
    .toLowerCase();

export const originOf = (cwd) => tryGit(cwd, ['remote', 'get-url', 'origin']);

// the origin of a clone, read from its config file: fast enough to look at each folder of a workspace
export function originInConfig(dir) {
  try {
    return /\[remote "origin"\][^[]*?\burl\s*=\s*(\S+)/.exec(fs.readFileSync(path.join(dir, '.git', 'config'), 'utf8'))?.[1] ?? null;
  } catch {
    return null;
  }
}

const tipOf = (cwd) => (ok(cwd, ['rev-parse', '--verify', '--quiet', 'origin/HEAD']) ? 'origin/HEAD' : 'HEAD');

// the newest commit of the default branch that this working copy holds
export const baseOf = (cwd) => tryGit(cwd, ['merge-base', 'HEAD', tipOf(cwd)]);

export const topOf = (cwd) => tryGit(cwd, ['rev-parse', '--show-toplevel']);

// which of these files changed on the default branch after the commit; null when git cannot tell
export function changedSince(cwd, sha, files) {
  const diff = (tip) => tryGit(cwd, ['diff', '--name-only', `${sha}..${tip}`, '--', ...files.map((file) => `:(top)${file}`)]);
  const changed = diff('origin/HEAD') ?? diff('HEAD');
  return changed === null ? null : changed.split('\n').filter(Boolean);
}

export async function remoteTip(key) {
  try {
    const { stdout } = await promisify(execFile)('git', ['ls-remote', `https://${key}.git`, 'HEAD'], options(undefined, 8000));
    return stdout.split(/\s/)[0] || null;
  } catch {
    return null;
  }
}
