import { describe, expect, it } from 'vitest';
import {
  ISSUE_TITLE,
  MARKER,
  applyAction,
  buildAction,
  daysBetween,
  findTracker,
  parseAuditOutput,
} from './scheduled-audit-issue.mjs';

const FAILING = `20 vulnerabilities (10 moderate, 7 high, 3 critical)
Found vulnerable allowlisted advisories: GHSA-qwww-vcr4-c8h2.
Found vulnerable advisory paths:
Failed security audit due to critical, high vulnerabilities.
Vulnerable advisories are:
https://github.com/advisories/GHSA-2m5v-pch6-74hx
https://github.com/advisories/GHSA-2rq8-3rm6-2w8f
https://github.com/advisories/GHSA-5gmw-xhrv-c9v3
`;
const PASSING = 'some output\nPassed npm security audit.\n';
const RUN = 'https://github.com/o/r/actions/runs/1';
const RUN2 = 'https://github.com/o/r/actions/runs/2';

describe('parseAuditOutput', () => {
  it('extracts advisories and summary', () => {
    const p = parseAuditOutput(FAILING);
    expect(p.advisories).toEqual([
      'https://github.com/advisories/GHSA-2m5v-pch6-74hx',
      'https://github.com/advisories/GHSA-2rq8-3rm6-2w8f',
      'https://github.com/advisories/GHSA-5gmw-xhrv-c9v3',
    ]);
    expect(p.summary).toBe('20 vulnerabilities (10 moderate, 7 high, 3 critical)');
  });
  it('de-duplicates and sorts', () => {
    const z = 'https://github.com/advisories/GHSA-zzzz-zzzz-zzzz';
    const a = 'https://github.com/advisories/GHSA-aaaa-aaaa-aaaa';
    expect(parseAuditOutput(`${z}\n${a}\n${z}\n${a}\n`).advisories).toEqual([a, z]);
  });
  it('returns no summary when absent', () => {
    expect(parseAuditOutput('nothing').summary).toBeNull();
  });
});

describe('buildAction', () => {
  it('failed + no tracker creates an issue', () => {
    const a = buildAction({ exitCode: 1, output: FAILING, existing: null, today: '2026-12-08', runUrl: RUN });
    expect(a.kind).toBe('create');
    expect(a.title).toBe(ISSUE_TITLE);
    expect(a.body).toContain(MARKER);
    expect(a.body).toContain('First seen: 2026-12-08');
    expect(a.body).toContain('GHSA-2m5v-pch6-74hx');
    expect(a.body).toContain('20 vulnerabilities (10 moderate, 7 high, 3 critical)');
    expect(a.body).toContain(RUN);
    expect(a.body).toContain('npm audit fix');
    expect(a.body).toContain('never `--force`');
    expect(a.body).toContain("Every PR's required `build` check fails");
    expect(a.comment).toBeUndefined();
  });

  it('failed + tracker updates in place, keeping first-seen, no comment when unchanged', () => {
    const created = buildAction({ exitCode: 1, output: FAILING, existing: null, today: '2026-12-08', runUrl: RUN });
    const a = buildAction({
      exitCode: 1,
      output: FAILING,
      existing: { number: 7, body: created.body! },
      today: '2026-12-11',
      runUrl: RUN2,
    });
    expect(a.kind).toBe('update');
    expect(a.body).toContain(MARKER);
    expect(a.body).toContain('First seen: 2026-12-08');
    expect(a.body).toContain('Last checked: 2026-12-11');
    expect(a.body).toContain('Days red: 3');
    expect(a.body).toContain(RUN2);
    expect(a.comment).toBeUndefined();
  });

  it('first-seen survives repeated updates', () => {
    let body = buildAction({ exitCode: 1, output: FAILING, existing: null, today: '2026-12-08', runUrl: RUN }).body!;
    for (const d of ['2026-12-09', '2026-12-10', '2026-12-20']) {
      body = buildAction({ exitCode: 1, output: FAILING, existing: { number: 1, body }, today: d, runUrl: RUN }).body!;
    }
    expect(body).toContain('First seen: 2026-12-08');
    expect(body).toContain('Days red: 12');
  });

  it('comments only when the advisory set changes', () => {
    const created = buildAction({ exitCode: 1, output: FAILING, existing: null, today: '2026-12-08', runUrl: RUN });
    const changed = FAILING + 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc\n';
    const a = buildAction({ exitCode: 1, output: changed, existing: { number: 7, body: created.body! }, today: '2026-12-09', runUrl: RUN2 });
    expect(a.kind).toBe('update');
    expect(a.comment).toContain('Added:');
    expect(a.comment).toContain('GHSA-aaaa-bbbb-cccc');
    expect(a.body).toContain(MARKER);

    const removed = FAILING.replace('https://github.com/advisories/GHSA-5gmw-xhrv-c9v3\n', '');
    const b = buildAction({ exitCode: 1, output: removed, existing: { number: 7, body: created.body! }, today: '2026-12-09', runUrl: RUN2 });
    expect(b.comment).toContain('Removed:');
    expect(b.comment).toContain('GHSA-5gmw-xhrv-c9v3');
  });

  it('passed + tracker comments green and closes', () => {
    const a = buildAction({ exitCode: 0, output: PASSING, existing: { number: 7, body: MARKER }, today: '2026-12-15', runUrl: RUN2 });
    expect(a.kind).toBe('close');
    expect(a.comment).toContain('green again as of 2026-12-15');
    expect(a.comment).toContain(RUN2);
  });

  it('passed + no tracker does nothing', () => {
    expect(buildAction({ exitCode: 0, output: PASSING, existing: null, today: '2026-12-15', runUrl: RUN })).toEqual({ kind: 'none' });
  });

  it('unparseable non-zero output is red, says so, includes the tail, never green', () => {
    const output = Array.from({ length: 50 }, (_, i) => `line ${i + 1}`).join('\n') + '\nnpm ERR! network ENOTFOUND\n';
    const a = buildAction({ exitCode: 1, output, existing: null, today: '2026-12-08', runUrl: RUN });
    expect(a.kind).toBe('create');
    expect(a.body).toContain(MARKER);
    expect(a.body).toContain('could not run');
    expect(a.body).toContain('```');
    expect(a.body).toContain('npm ERR! network ENOTFOUND');
    expect(a.body).toContain('line 22');
    expect(a.body).not.toContain('line 20\n');

    const u = buildAction({ exitCode: 1, output, existing: { number: 3, body: a.body! }, today: '2026-12-09', runUrl: RUN2 });
    expect(u.kind).toBe('update');
    expect(u.body).toContain('could not run');
    expect(u.body).toContain('First seen: 2026-12-08');
    expect(u.comment).toBeUndefined();
  });

  it('marker is present in every created/updated body', () => {
    const c = buildAction({ exitCode: 1, output: FAILING, existing: null, today: '2026-12-08', runUrl: RUN });
    const u = buildAction({ exitCode: 2, output: 'boom', existing: { number: 1, body: c.body! }, today: '2026-12-09', runUrl: RUN });
    expect(c.body).toContain(MARKER);
    expect(u.body).toContain(MARKER);
  });
});

describe('findTracker', () => {
  it('skips PRs and unmarked issues', () => {
    const t = findTracker([
      { number: 1, body: MARKER, pull_request: {} },
      { number: 2, body: 'unrelated' },
      { number: 3, body: null },
      { number: 4, body: `x ${MARKER}` },
    ]);
    expect(t?.number).toBe(4);
    expect(findTracker([])).toBeNull();
  });
});

describe('daysBetween', () => {
  it('counts whole days', () => {
    expect(daysBetween('2026-12-08', '2026-12-08')).toBe(0);
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
  });
});

describe('applyAction', () => {
  it('issues the expected REST calls', () => {
    const calls: string[][] = [];
    const run = (args: string[]) => {
      calls.push(args);
      return '';
    };
    applyAction({ kind: 'close', comment: 'ok' }, { repo: 'o/r', existing: { number: 9, body: '' }, run });
    expect(calls.map((c) => `${c[1]} ${c[2]}`)).toEqual([
      'POST repos/o/r/issues/9/comments',
      'PATCH repos/o/r/issues/9',
    ]);
  });
});
