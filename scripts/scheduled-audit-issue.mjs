#!/usr/bin/env node
/**
 * Sync the "Dependency audit is red on main" tracking issue with the result
 * of the scheduled audit (`.github/workflows/scheduled-audit.yml`).
 *
 * Exists because of a real incident (2026-12-08): from 2026-09-30 to
 * 2026-12-08 the required `build` check was red at the `npm run audit` step
 * because advisories were published against already-installed dependencies.
 * That gate only runs on PRs, so nobody was told. A GitHub issue is a channel
 * that reaches the owner's inbox.
 *
 * HARD RULE: never report a false green. Anything that is not a confirmed
 * exit code 0 is red.
 *
 * THE RULES (pure logic in `buildAction`, gh calls in a thin wrapper):
 *   - The tracking issue is the OPEN issue (not PR) whose body contains
 *     `<!-- scheduled-audit-tracker -->`. If several are open, the OLDEST
 *     (lowest number) is used and the others are named in the body. The title
 *     is only set on create, never overwritten on update.
 *   - FAILED + no tracker  -> create.
 *   - FAILED + tracker     -> update body in place (first-seen date kept);
 *                             comment ONLY if the advisory set changed (or the
 *                             audit stopped / started producing a list).
 *   - PASSED + tracker     -> comment "green again" and close.
 *   - PASSED + no tracker  -> nothing.
 *   - Three red cases, worded differently: advisories listed; audit failed
 *     without listing advisory URLs; audit could not run (registry/network,
 *     tooling, or `--stage install` = dependency install failed).
 *   - Output is stripped of ANSI colour and CRLF, fenced with a backtick run
 *     longer than any inside it, tail-capped by lines AND characters; the
 *     advisory list is capped; the whole body is guarded to <= 60,000 chars
 *     (GitHub's limit is 65,536).
 *   - The previous advisory set is read ONLY from the delimited Advisories
 *     section of the existing body, never from prose a human added.
 *
 * KNOWN LIMIT: the tracker lookup reads one page of 100 open issues
 * (`per_page=100`, no pagination). A tracker beyond the 100 most recent open
 * issues would not be found and a duplicate would be created. Acceptable for
 * this repo's issue volume; add pagination if that changes. Likewise changes
 * to advisories past the first 200 are not detected.
 *
 * Only `gh api` (REST) is used, never `gh issue ...`. Dependency-free.
 *
 * Usage:
 *   node scripts/scheduled-audit-issue.mjs --repo owner/name --exit-code N \
 *     --output-file audit.txt --run-url URL [--stage audit|install] \
 *     [--today YYYY-MM-DD] [--existing-body-file body.md] [--dry-run]
 * `--exit-code` must match /^\d+$/ (anything else is a usage error, exit 2,
 * and no gh calls). `--dry-run` prints the action as JSON and makes no gh
 * calls; the existing issue is then taken from `--existing-body-file`.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MARKER = '<!-- scheduled-audit-tracker -->';
export const ISSUE_TITLE = 'Dependency audit is red on main';
export const ADV_START = '<!-- scheduled-audit-advisories:start -->';
export const ADV_END = '<!-- scheduled-audit-advisories:end -->';

const ADVISORY_RE = /https:\/\/github\.com\/advisories\/GHSA-[a-z0-9-]+/gi;
const SUMMARY_RE = /^\s*\d+ vulnerabilit(?:y|ies)\b.*$/m;
const FIRST_SEEN_RE = /^First seen: (\d{4}-\d{2}-\d{2})/m;
const ANSI_RE = /\x1b\[[0-9;]*m/g; // eslint-disable-line no-control-regex
const TAIL_LINES = 30;
const TAIL_CHARS = 4000;
const ADVISORY_CAP = 200;
const BODY_MAX = 60000;

/** Strip ANSI colour codes and normalise line endings. */
export function cleanOutput(output) {
  return String(output ?? '').replace(ANSI_RE, '').replace(/\r\n?/g, '\n');
}

/** Extract de-duplicated, sorted advisory URLs and the summary line. */
export function parseAuditOutput(output) {
  const text = cleanOutput(output);
  const found = text.match(ADVISORY_RE) ?? [];
  const advisories = [...new Set(found)].sort();
  const m = text.match(SUMMARY_RE);
  return { advisories, summary: m ? m[0].trim().slice(0, 300) : null };
}

/** Advisory URLs from the delimited Advisories section only; null if absent. */
export function parseAdvisorySection(body) {
  const m = String(body ?? '').match(new RegExp(`${ADV_START}([\\s\\S]*?)${ADV_END}`));
  if (!m) return null;
  return [...new Set(m[1].match(ADVISORY_RE) ?? [])].sort();
}

/**
 * Pick the tracking issue from a REST issue list (skips PRs). With several
 * candidates the lowest issue number wins; the rest are returned as
 * `duplicates` (numbers, ascending).
 */
export function findTracker(issues) {
  const found = issues
    .filter((i) => !i.pull_request && typeof i.body === 'string' && i.body.includes(MARKER))
    .sort((a, b) => a.number - b.number);
  if (found.length === 0) return null;
  return { number: found[0].number, body: found[0].body, duplicates: found.slice(1).map((i) => i.number) };
}

/** gh api args for listing open issues (one page; see KNOWN LIMIT). */
export function listOpenIssuesArgs(repo) {
  return [`repos/${repo}/issues?state=open&per_page=100`];
}

/** List open issues and pick the tracker. `run` is injectable for tests. */
export function fetchTracker(repo, run = gh) {
  return findTracker(JSON.parse(run(listOpenIssuesArgs(repo))));
}

/** Whole days from `from` to `to` (YYYY-MM-DD, UTC). */
export function daysBetween(from, to) {
  return Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000));
}

/** True only for a real calendar date written YYYY-MM-DD. */
export function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function tail(output, maxChars) {
  // Neutralise HTML comment openers so output can never forge our markers.
  let t = cleanOutput(output).trimEnd().split('\n').slice(-TAIL_LINES).join('\n').replace(/<!--/g, '<!-​-');
  if (t.length > maxChars) t = '…' + t.slice(t.length - maxChars);
  return maxChars > 0 ? t : '';
}

/** Fence longer than the longest backtick run in `text` (min 3). */
function fenced(text) {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return [fence, text, fence];
}

function capList(items) {
  const shown = items.slice(0, ADVISORY_CAP).map((a) => `- ${a}`);
  if (items.length > ADVISORY_CAP) shown.push(`- …and ${items.length - ADVISORY_CAP} more`);
  return shown;
}

function classify({ stage, parsed, output }) {
  if (stage === 'install') return 'install';
  if (parsed.advisories.length > 0) return 'advisories';
  if (/Failed security audit/.test(cleanOutput(output))) return 'failed-no-list';
  return 'could-not-run';
}

function buildBody({ firstSeen, firstSeenNote, today, runUrl, parsed, exitCode, output, kind, duplicates }, tailChars) {
  const lines = [MARKER, '', `First seen: ${firstSeen}`];
  lines.push(`Last checked: ${today}`, `Days red: ${daysBetween(firstSeen, today)}`);
  lines.push(`Latest run: ${runUrl}`, '');
  if (firstSeenNote) lines.push(`Note: first-seen date was unreadable; reset on ${today}.`, '');
  if (duplicates?.length) {
    lines.push(`Duplicate tracking issues are also open: ${duplicates.map((n) => `#${n}`).join(', ')}. Please close them; this issue (the oldest) is the one that is maintained.`, '');
  }
  const outputBlock = () => {
    const t = tail(output, tailChars);
    return t.trim() === '' ? ['The audit produced no output.'] : [`Last ${TAIL_LINES} lines of output:`, '', ...fenced(t)];
  };
  if (parsed.summary && kind !== 'install') lines.push(`Summary: ${parsed.summary}`, '');
  if (kind === 'advisories') {
    lines.push('Advisories:', '', ADV_START, ...capList(parsed.advisories), ADV_END);
  } else if (kind === 'failed-no-list') {
    lines.push(
      `**The audit failed (exit code ${exitCode}) but did not list advisory URLs.** ` +
        'Review the output below and the run log; this is reported as red.',
      '',
      ...outputBlock(),
    );
  } else if (kind === 'install') {
    lines.push(
      `**The audit could not run: dependency install failed** (\`npm ci\` exit code ${exitCode}). ` +
        'No audit result is available, so this is reported as red because a green cannot be confirmed.',
      '',
      ...outputBlock(),
    );
  } else {
    lines.push(
      `**The audit could not run to completion** (exit code ${exitCode}, no advisories found in the output). ` +
        'This is likely a registry or network failure, or a tooling error, not a confirmed vulnerability. ' +
        'It is reported as red because a green cannot be confirmed.',
      '',
      ...outputBlock(),
    );
  }
  lines.push(
    '',
    '## What to do',
    '',
    '1. On a branch, run `npm audit fix` (never `--force`).',
    '2. Re-run `npm run audit` and confirm it passes.',
    '3. Open a PR.',
    '',
    "Every PR's required `build` check fails until this is fixed.",
    '',
    'This issue is maintained by `.github/workflows/scheduled-audit.yml` and closes itself when the audit is green again.',
  );
  return lines.join('\n') + '\n';
}

/** Build the body and guarantee it is <= BODY_MAX characters. */
function guardedBody(ctx) {
  let body = buildBody(ctx, TAIL_CHARS);
  if (body.length > BODY_MAX) body = buildBody(ctx, 0);
  if (body.length > BODY_MAX) body = body.slice(0, BODY_MAX - 40) + '\n\n(truncated to fit GitHub limit)\n';
  return body;
}

function changeComment({ before, after, today, runUrl, kind }) {
  const head = `as of ${today} (run: ${runUrl})`;
  if ((!before || before.length === 0) && after.length === 0) return undefined;
  if (before && before.length > 0 && after.length === 0) {
    return [
      `The audit could not produce an advisory list ${head}: ${kind === 'install' ? 'dependency install failed' : 'it failed or could not run'}.`,
      'The previously listed advisories are NOT confirmed fixed. See the issue body for details.',
    ].join('\n');
  }
  if ((!before || before.length === 0) && after.length > 0) {
    return [`The audit ran again ${head} and lists advisories:`, '', ...capList(after)].join('\n');
  }
  const added = after.filter((a) => !before.includes(a));
  const removed = before.filter((a) => !after.includes(a));
  if (added.length === 0 && removed.length === 0) return undefined;
  const parts = [`Advisory set changed ${head}.`];
  if (added.length) parts.push('', 'Added:', ...capList(added));
  if (removed.length) parts.push('', 'Removed:', ...capList(removed));
  return parts.join('\n');
}

/**
 * Decide what to do. Pure.
 * `stage` is 'audit' (default) or 'install' (dependency install failed).
 * @returns {{kind: 'create'|'update'|'close'|'none', title?: string, body?: string, comment?: string}}
 */
export function buildAction({ exitCode, output, existing, today, runUrl, stage = 'audit' }) {
  if (exitCode === 0 && stage === 'audit') {
    if (!existing) return { kind: 'none' };
    return { kind: 'close', comment: `Dependency audit is green again as of ${today}. Run: ${runUrl}` };
  }

  const parsed = stage === 'install' ? { advisories: [], summary: null } : parseAuditOutput(output);
  const kind = classify({ stage, parsed, output });
  const ctx = { today, runUrl, parsed, exitCode, output, kind, duplicates: existing?.duplicates };

  if (!existing) {
    return { kind: 'create', title: ISSUE_TITLE, body: guardedBody({ ...ctx, firstSeen: today }) };
  }

  const prev = existing.body.match(FIRST_SEEN_RE)?.[1];
  const valid = prev !== undefined && isValidDate(prev);
  const action = {
    kind: 'update',
    body: guardedBody({ ...ctx, firstSeen: valid ? prev : today, firstSeenNote: !valid }),
  };
  const comment = changeComment({
    before: parseAdvisorySection(existing.body),
    after: parsed.advisories,
    today,
    runUrl,
    kind,
  });
  if (comment !== undefined) action.comment = comment.length > BODY_MAX ? comment.slice(0, BODY_MAX) : comment;
  return action;
}

function gh(args, input) {
  return execFileSync('gh', ['api', ...args], { encoding: 'utf8', input });
}

/** Thin gh wrapper: apply an action. `run` is injectable for tests. */
export function applyAction(action, { repo, existing, run = gh }) {
  const json = (o) => JSON.stringify(o);
  const comment = (n, body) => run(['-X', 'POST', `repos/${repo}/issues/${n}/comments`, '--input', '-'], json({ body }));
  if (action.kind === 'create') {
    run(['-X', 'POST', `repos/${repo}/issues`, '--input', '-'], json({ title: action.title, body: action.body }));
  } else if (action.kind === 'update') {
    run(['-X', 'PATCH', `repos/${repo}/issues/${existing.number}`, '--input', '-'], json({ body: action.body }));
    if (action.comment) comment(existing.number, action.comment);
  } else if (action.kind === 'close') {
    comment(existing.number, action.comment);
    run(['-X', 'PATCH', `repos/${repo}/issues/${existing.number}`, '--input', '-'], json({ state: 'closed', state_reason: 'completed' }));
  }
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') out.dryRun = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const rawCode = args['exit-code'];
  const stage = args.stage ?? 'audit';
  const today = args.today ?? new Date().toISOString().slice(0, 10);
  if (
    typeof rawCode !== 'string' ||
    !/^\d+$/.test(rawCode) ||
    !args['output-file'] ||
    !['audit', 'install'].includes(stage) ||
    !isValidDate(today)
  ) {
    console.error(
      'usage: scheduled-audit-issue.mjs --exit-code N (digits only) --output-file F --run-url U [--repo R] [--stage audit|install] [--today YYYY-MM-DD] [--dry-run]',
    );
    process.exitCode = 2;
    return;
  }
  const exitCode = Number(rawCode);
  const output = readFileSync(args['output-file'], 'utf8');
  const runUrl = args['run-url'] ?? '(unknown run)';
  const repo = args.repo ?? process.env.GITHUB_REPOSITORY;

  let existing = null;
  if (args.dryRun) {
    if (args['existing-body-file']) existing = { number: 0, body: readFileSync(args['existing-body-file'], 'utf8') };
  } else {
    if (!repo) {
      console.error('--repo or GITHUB_REPOSITORY is required');
      process.exitCode = 2;
      return;
    }
    existing = fetchTracker(repo);
  }

  const action = buildAction({ exitCode, output, existing, today, runUrl, stage });
  if (args.dryRun) {
    console.log(JSON.stringify(action, null, 2));
    return;
  }
  applyAction(action, { repo, existing });
  console.log(`[scheduled-audit-issue] ${action.kind}${existing ? ` (#${existing.number})` : ''}`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) main();
