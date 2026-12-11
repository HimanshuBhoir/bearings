import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

const options = (cwd, timeout) => ({
  cwd,
  timeout,
  encoding: 'utf8',
  windowsHide: true,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
});

export const git = (cwd, args, timeout = 60_000) =>
  execFileSync('git', args, { ...options(cwd, timeout), stdio: ['ignore', 'pipe', 'pipe'] }).trim();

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

const tipOf = (cwd) => (ok(cwd, ['rev-parse', '--verify', '--quiet', 'origin/HEAD']) ? 'origin/HEAD' : 'HEAD');

// the newest commit of the default branch that this working copy holds
export const baseOf = (cwd) => tryGit(cwd, ['merge-base', 'HEAD', tipOf(cwd)]);

export function commitsSince(cwd, sha) {
  const count = tryGit(cwd, ['rev-list', '--count', `${sha}..origin/HEAD`]) ?? tryGit(cwd, ['rev-list', '--count', `${sha}..HEAD`]);
  return count === null ? null : Number(count);
}

export async function remoteTip(key) {
  try {
    const { stdout } = await promisify(execFile)('git', ['ls-remote', `https://${key}.git`, 'HEAD'], options(undefined, 8000));
    return stdout.split(/\s/)[0] || null;
  } catch {
    return null;
  }
}
