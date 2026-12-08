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
 * THE RULES (pure logic in `buildAction`, gh calls in a thin wrapper):
 *   - The tracking issue is the OPEN issue (not PR) whose body contains
 *     `<!-- scheduled-audit-tracker -->`.
 *   - FAILED + no tracker  -> create.
 *   - FAILED + tracker     -> update body in place (first-seen date kept);
 *                             comment ONLY if the advisory set changed.
 *   - PASSED + tracker     -> comment "green again" and close.
 *   - PASSED + no tracker  -> nothing.
 *   - Non-zero exit with no advisory URLs in the output (registry/network
 *     failure, etc.) is still reported as red, saying plainly the audit could
 *     not run, with the output tail. Never a false green.
 *
 * Only `gh api` (REST) is used, never `gh issue ...`. Dependency-free.
 *
 * Usage:
 *   node scripts/scheduled-audit-issue.mjs --repo owner/name --exit-code N \
 *     --output-file audit.txt --run-url URL [--today YYYY-MM-DD] \
 *     [--existing-body-file body.md] [--dry-run]
 * `--dry-run` prints the action as JSON and makes no gh calls; the existing
 * issue is then taken from `--existing-body-file` (or none).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const MARKER = '<!-- scheduled-audit-tracker -->';
export const ISSUE_TITLE = 'Dependency audit is red on main';

const ADVISORY_RE = /https:\/\/github\.com\/advisories\/GHSA-[a-z0-9-]+/gi;
const SUMMARY_RE = /^\s*\d+ vulnerabilit(?:y|ies)\b.*$/m;
const FIRST_SEEN_RE = /^First seen: (\d{4}-\d{2}-\d{2})/m;
const TAIL_LINES = 30;

/** Extract de-duplicated, sorted advisory URLs and the summary line. */
export function parseAuditOutput(output) {
  const found = String(output ?? '').match(ADVISORY_RE) ?? [];
  const advisories = [...new Set(found)].sort();
  const m = String(output ?? '').match(SUMMARY_RE);
  return { advisories, summary: m ? m[0].trim() : null };
}

/** Pick the tracking issue from a REST issue list (skips PRs). */
export function findTracker(issues) {
  for (const i of issues) {
    if (i.pull_request) continue;
    if (typeof i.body === 'string' && i.body.includes(MARKER)) {
      return { number: i.number, body: i.body };
    }
  }
  return null;
}

/** Whole days from `from` to `to` (YYYY-MM-DD, UTC). */
export function daysBetween(from, to) {
  return Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000));
}

function tail(output) {
  return String(output ?? '').trimEnd().split('\n').slice(-TAIL_LINES).join('\n');
}

function buildBody({ firstSeen, today, runUrl, parsed, exitCode, output, unparseable }) {
  const lines = [MARKER, '', `First seen: ${firstSeen}`];
  lines.push(`Last checked: ${today}`, `Days red: ${daysBetween(firstSeen, today)}`);
  lines.push(`Latest run: ${runUrl}`, '');
  if (unparseable) {
    lines.push(
      `**The audit could not run to completion** (exit code ${exitCode}, no advisories found in the output). ` +
        'This is likely a registry or network failure, or a tooling error, not a confirmed vulnerability. ' +
        'It is reported as red because a green cannot be confirmed.',
      '',
      `Last ${TAIL_LINES} lines of output:`,
      '',
      '```',
      tail(output),
      '```',
    );
  } else {
    if (parsed.summary) lines.push(`Summary: ${parsed.summary}`, '');
    lines.push('Advisories:', '', ...parsed.advisories.map((a) => `- ${a}`));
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

/**
 * Decide what to do. Pure.
 * @returns {{kind: 'create'|'update'|'close'|'none', title?: string, body?: string, comment?: string}}
 */
export function buildAction({ exitCode, output, existing, today, runUrl }) {
  if (exitCode === 0) {
    if (!existing) return { kind: 'none' };
    return { kind: 'close', comment: `Dependency audit is green again as of ${today}. Run: ${runUrl}` };
  }

  const parsed = parseAuditOutput(output);
  const unparseable = parsed.advisories.length === 0;

  if (!existing) {
    return {
      kind: 'create',
      title: ISSUE_TITLE,
      body: buildBody({ firstSeen: today, today, runUrl, parsed, exitCode, output, unparseable }),
    };
  }

  const firstSeen = existing.body.match(FIRST_SEEN_RE)?.[1] ?? today;
  const before = parseAuditOutput(existing.body).advisories;
  const added = parsed.advisories.filter((a) => !before.includes(a));
  const removed = before.filter((a) => !parsed.advisories.includes(a));
  const action = {
    kind: 'update',
    title: ISSUE_TITLE,
    body: buildBody({ firstSeen, today, runUrl, parsed, exitCode, output, unparseable }),
  };
  if (added.length > 0 || removed.length > 0) {
    const parts = [`Advisory set changed as of ${today} (run: ${runUrl}).`];
    if (added.length) parts.push('', 'Added:', ...added.map((a) => `- ${a}`));
    if (removed.length) parts.push('', 'Removed:', ...removed.map((a) => `- ${a}`));
    action.comment = parts.join('\n');
  }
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
    run(['-X', 'PATCH', `repos/${repo}/issues/${existing.number}`, '--input', '-'], json({ title: action.title, body: action.body }));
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
  const exitCode = Number(args['exit-code']);
  if (!Number.isInteger(exitCode) || !args['output-file']) {
    console.error('usage: scheduled-audit-issue.mjs --exit-code N --output-file F --run-url U [--repo R] [--today D] [--dry-run]');
    process.exitCode = 2;
    return;
  }
  const output = readFileSync(args['output-file'], 'utf8');
  const today = args.today ?? new Date().toISOString().slice(0, 10);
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
    existing = findTracker(JSON.parse(gh([`repos/${repo}/issues?state=open&per_page=100`])));
  }

  const action = buildAction({ exitCode, output, existing, today, runUrl });
  if (args.dryRun) {
    console.log(JSON.stringify(action, null, 2));
    return;
  }
  applyAction(action, { repo, existing });
  console.log(`[scheduled-audit-issue] ${action.kind}${existing ? ` (#${existing.number})` : ''}`);
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) main();
