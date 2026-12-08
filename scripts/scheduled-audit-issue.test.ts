import { describe, expect, it } from 'vitest';
import {
  ISSUE_TITLE,
  MARKER,
  applyAction,
  buildAction,
  daysBetween,
  fetchTracker,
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

describe('findTracker / fetchTracker', () => {
  it('picks the oldest tracker and reports duplicates', () => {
    const t = findTracker([
      { number: 9, body: MARKER },
      { number: 5, body: `a ${MARKER}` },
      { number: 7, body: MARKER },
    ]);
    expect(t).toEqual({ number: 5, body: `a ${MARKER}`, duplicates: [7, 9] });
    const a = buildAction({ exitCode: 1, output: FAILING, existing: t, today: '2026-12-08', runUrl: RUN });
    expect(a.body).toContain('#7, #9');
    expect(a).not.toHaveProperty('title');
  });

  it('lists exactly the open issues, 100 per page', () => {
    const calls: string[][] = [];
    const t = fetchTracker('o/r', (args: string[]) => {
      calls.push(args);
      return JSON.stringify([{ number: 4, body: MARKER }]);
    });
    expect(calls).toEqual([['repos/o/r/issues?state=open&per_page=100']]);
    expect(t?.number).toBe(4);
  });
});

describe('body hardening', () => {
  it('strips ANSI and CRLF, finds the summary, caps advisories and size', () => {
    const many = Array.from({ length: 250 }, (_, i) => `https://github.com/advisories/GHSA-aaaa-aaaa-${String(i).padStart(4, '0')}`);
    const out = `\u001b[31m3 vulnerabilities (3 high)\u001b[0m\r\n${many.join('\r\n')}\r\n`;
    const a = buildAction({ exitCode: 1, output: out, existing: null, today: '2026-12-08', runUrl: RUN });
    expect(a.body).toContain('Summary: 3 vulnerabilities (3 high)');
    expect(a.body).toContain('- …and 50 more');
    expect(a.body).not.toContain('\u001b');
    expect(a.body!.length).toBeLessThanOrEqual(60_000);
  });

  it('distinguishes failed-without-list, could-not-run, empty output and install failure', () => {
    const f = buildAction({ exitCode: 1, output: 'Failed security audit due to high.\n', existing: null, today: '2026-12-08', runUrl: RUN });
    expect(f.body).toContain('failed (exit code 1) but did not list advisory URLs');
    expect(f.body).not.toContain('could not run');
    const e = buildAction({ exitCode: 1, output: '', existing: null, today: '2026-12-08', runUrl: RUN });
    expect(e.body).toContain('could not run');
    expect(e.body).toContain('no output');
    const i = buildAction({ exitCode: 1, output: 'npm ERR! ci failed\n', existing: null, today: '2026-12-08', runUrl: RUN, stage: 'install' });
    expect(i.kind).toBe('create');
    expect(i.body).toContain('could not run: dependency install failed');
    expect(i.body).toContain('npm ERR! ci failed');
    expect(buildAction({ exitCode: 0, output: '', existing: null, today: '2026-12-08', runUrl: RUN, stage: 'install' }).kind).toBe('create');
  });

  it('says so when first-seen is unreadable and notes the reset', () => {
    const u = buildAction({ exitCode: 1, output: FAILING, existing: { number: 1, body: `${MARKER}\nFirst seen: 2026-13-45\n` }, today: '2026-12-09', runUrl: RUN });
    expect(u.body).toContain('First seen: 2026-12-09');
    expect(u.body).toContain('first-seen date was unreadable; reset on 2026-12-09');
  });

  it('comments when the audit stops and resumes listing advisories', () => {
    const c = buildAction({ exitCode: 1, output: FAILING, existing: null, today: '2026-12-08', runUrl: RUN });
    const down = buildAction({ exitCode: 1, output: 'npm ERR! net', existing: { number: 1, body: c.body! }, today: '2026-12-09', runUrl: RUN });
    expect(down.comment).toContain('could not produce an advisory list');
    const up = buildAction({ exitCode: 1, output: FAILING, existing: { number: 1, body: down.body! }, today: '2026-12-10', runUrl: RUN });
    expect(up.comment).toContain('ran again');
    expect(up.comment).toContain('GHSA-2m5v-pch6-74hx');
  });
});

describe('applyAction', () => {
  type Call = { args: string[]; input?: string };
  const record = () => {
    const calls: Call[] = [];
    const run = (args: string[], input?: string) => {
      calls.push({ args, input });
      return '';
    };
    return { calls, run };
  };

  it('create: POSTs title and body to the issues collection', () => {
    const { calls, run } = record();
    applyAction({ kind: 'create', title: 'T', body: 'B' }, { repo: 'o/r', existing: null, run });
    expect(calls).toEqual([{ args: ['-X', 'POST', 'repos/o/r/issues', '--input', '-'], input: JSON.stringify({ title: 'T', body: 'B' }) }]);
  });

  it('update: PATCHes only the body, then posts the comment', () => {
    const { calls, run } = record();
    applyAction({ kind: 'update', body: 'B', comment: 'C' }, { repo: 'o/r', existing: { number: 9, body: '' }, run });
    expect(calls).toEqual([
      { args: ['-X', 'PATCH', 'repos/o/r/issues/9', '--input', '-'], input: JSON.stringify({ body: 'B' }) },
      { args: ['-X', 'POST', 'repos/o/r/issues/9/comments', '--input', '-'], input: JSON.stringify({ body: 'C' }) },
    ]);
  });

  it('update without a comment makes exactly one call', () => {
    const { calls, run } = record();
    applyAction({ kind: 'update', body: 'B' }, { repo: 'o/r', existing: { number: 9, body: '' }, run });
    expect(calls).toHaveLength(1);
  });

  it('close: comments, then PATCHes state closed/completed', () => {
    const { calls, run } = record();
    applyAction({ kind: 'close', comment: 'ok' }, { repo: 'o/r', existing: { number: 9, body: '' }, run });
    expect(calls).toEqual([
      { args: ['-X', 'POST', 'repos/o/r/issues/9/comments', '--input', '-'], input: JSON.stringify({ body: 'ok' }) },
      { args: ['-X', 'PATCH', 'repos/o/r/issues/9', '--input', '-'], input: JSON.stringify({ state: 'closed', state_reason: 'completed' }) },
    ]);
  });

  it('none makes no calls', () => {
    const { calls, run } = record();
    applyAction({ kind: 'none' }, { repo: 'o/r', existing: null, run });
    expect(calls).toEqual([]);
  });
});
