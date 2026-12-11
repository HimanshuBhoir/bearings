import { parse } from './store.js';

export const ID = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const LIMIT = 6000;

const SECRETS = [
  ['a GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
  ['a GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}/],
  ['an AWS access key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['an API key', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['a URL with a password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i],
];
// "token: STRIPE_WEBHOOK_SECRET" names a variable, which is allowed; a mixed-case value is not
const ASSIGNED = /\b(?:password|passwd|secret|api[_-]?key|token)\b\s*[:=]\s*["']?([A-Za-z0-9/+_-]{12,})/gi;
const EMAIL = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const EMAIL_OK = /^(?:git|noreply|no-reply|user|name|someone)@|@(?:example\.(?:com|org|net)|users\.noreply\.github\.com)$|\.(?:png|jpe?g|gif|svg|webp)$/i;

// what the text must not hold; a finding never repeats the secret
export function scan(text) {
  const found = SECRETS.filter(([, pattern]) => pattern.test(text)).map(([name]) => name);
  if ([...text.matchAll(ASSIGNED)].some((m) => !/^[A-Z][A-Z0-9_]*$/.test(m[1]))) found.push('a secret value');
  if ((text.match(EMAIL) ?? []).some((address) => !EMAIL_OK.test(address))) found.push('an email address');
  return found;
}

export function problems(folder, id, text) {
  const { meta, body } = parse(text);
  const found = [];
  if (!ID.test(id)) found.push('the id must use lower-case letters, digits, dots, dashes and underscores only');
  if (folder === 'repos' && !meta.repo) found.push('a card needs "repo"');
  if (folder === 'repos' && !meta.purpose) found.push('a card needs "purpose"');
  if (folder === 'notes' && !meta.title) found.push('a note needs "title"');
  if (folder === 'notes' && !body) found.push('the body is empty');
  if (text.length > LIMIT) found.push(`it has ${text.length} characters and the limit is ${LIMIT}; keep only what the code does not show`);
  return [...found, ...scan(text).map((thing) => `it holds ${thing}`)];
}
