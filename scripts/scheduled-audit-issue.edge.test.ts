// QA demonstration tests: each FAILS today and documents a defect in
// scripts/scheduled-audit-issue.mjs. Not part of the implementer's suite.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MARKER, buildAction } from './scheduled-audit-issue.mjs';

const RUN = 'https://github.com/o/r/actions/runs/1';
const A = 'https://github.com/advisories/GHSA-aaaa-aaaa-aaaa';
const fail = (output: string, existing: { number: number; body: string } | null = null, today = '2026-12-08') =>
  buildAction({ exitCode: 1, output, existing, today, runUrl: RUN });

describe('defects (expected to fail until fixed)', () => {
  it('empty --exit-code must NOT be treated as green (Number("") === 0)', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'audit-'));
    const f = path.join(dir, 'o.txt');
    writeFileSync(f, 'whatever');
    const r = spawnSync(
      'node',
      ['scripts/scheduled-audit-issue.mjs', '--dry-run', '--exit-code', '', '--output-file', f, '--run-url', 'u'],
      { encoding: 'utf8' },
    );
    // expected: usage error (exit 2), or at least not a green "none"
    expect(r.status === 2 || !r.stdout.includes('"none"')).toBe(true);
  });

  it('output containing ``` cannot break out of the fenced block', () => {
    const a = fail('ok\n```\n# injected heading\n<img src=x onerror=1>\n');
    // Adjusted from QA's original (count of lines starting with ```): the
    // agreed fix is a fence LONGER than the content's longest backtick run, so
    // the fence is 4 backticks and the content's own ``` line stays inside it.
    const lines = a.body!.split('\n');
    const fenceLines = lines.map((l, i) => (/^`{4,}$/.test(l) ? i : -1)).filter((i) => i >= 0);
    expect(fenceLines).toHaveLength(2);
    const inner = lines.slice(fenceLines[0] + 1, fenceLines[1]);
    expect(inner).toContain('```');
    expect(inner).toContain('# injected heading');
  });

  it('body stays under GitHub 65536 char limit for huge/long-line output', () => {
    expect(fail('x'.repeat(100_000)).body!.length).toBeLessThan(65_536);
  });

  it('unparseable first-seen date does not yield "Days red: NaN"', () => {
    const c = fail(A + '\n').body!;
    const u = fail(A + '\n', { number: 1, body: c.replace('2026-12-08', '2026-13-45') }, '2026-12-09');
    expect(u.body).not.toContain('NaN');
  });

  it('human-added advisory URL in prose does not produce a bogus "Removed" comment', () => {
    const c = fail(A + '\n').body!;
    const u = fail(A + '\n', { number: 1, body: c + '\nsee https://github.com/advisories/GHSA-bbbb-bbbb-bbbb' }, '2026-12-09');
    expect(u.comment).toBeUndefined();
  });

  it('parseable -> unparseable does not claim advisories were "Removed"', () => {
    const c = fail(A + '\n').body!;
    const u = fail('npm ERR! network', { number: 1, body: c }, '2026-12-09');
    expect(u.comment ?? '').not.toContain('Removed:');
  });

  it('summary line is found when wrapped in ANSI colour codes', () => {
    const a = fail(`\u001b[31m3 vulnerabilities (3 high)\u001b[0m\n${A}\n`);
    expect(a.body).toContain('Summary: 3 vulnerabilities');
  });

  it('sanity: marker present', () => {
    expect(fail(A).body).toContain(MARKER);
  });
});
