# Maintenance sweep — 2026-12-07

Baseline: the previous sweep ran **2026-11-23** (PR #179, still open). **There was no
sweep on 2026-11-30**, so this report covers two weeks. 16 git repositories were
discovered under `VibeCodeProjects/`. **Only studio-site had commits since the
baseline**: nine logbook posts and one dependency fix that exists only on a local
branch.

No fixes were applied. No specialist agents were deployed: the only code change is a
lockfile-only commit, which I checked directly by building, testing and auditing it.
Nothing touched auth, user data or RLS.

---

## studio-site — HIGH: the audit fix exists but is local, and alone it will not turn CI green

**What changed.** On 2026-12-04 at 14:18 the `npm audit fix` (no `--force`) that the
last three sweeps asked for was run. It is commit `f376628` on local branch
`team/2026-12-04-audit-fix`, based on current `main` (c336de0). It changes only
`package-lock.json`. **It has not been pushed**, so nothing on GitHub has moved.

**What I verified on that branch today:**

| Check | Result |
|---|---|
| `npm run build` | pass |
| `npm test` | pass (27 files, 607 tests) |
| `npm audit` | 5 vulnerabilities (2 critical, 3 moderate), down from 20 on `main` |
| `npm run audit` (the CI gate) | **still fails**: 2 advisories left, down from 19 |

The two advisories that still fail the gate are both on `vitest>tinypool`:
GHSA-5gmw-xhrv-c9v3 and GHSA-85c8-ppgw-ccpr. npm's only offered fix is vitest 5.1.2,
a major bump from the installed 3.2.7. The 3 moderates (`@vitest/mocker`,
`postcss-selector-parser`, `@tailwindcss/typography`) do not fail the gate.

**Consequence: pushing `f376628` as it stands produces one more red PR.** The queue
only unblocks once the vitest advisories are also dealt with. Two ways:

1. Bump vitest to 5.x on the same branch and get the 607 tests green on it. This is
   the real fix. It is a major bump of the test runner, so it is reviewed work, not
   something a sweep applies.
2. Add a time-boxed allowlist entry for the two tinypool advisories in
   `audit-ci.jsonc`. I did not assess whether they are exploitable in a dev-only test
   runner, so this option needs that check first.

**Second finding on the same branch: the react-router allowlist entry is now stale.**
With the fix applied (react-router 7.18.1 to 7.18.7), audit-ci prints "Consider not
allowlisting advisory: GHSA-qwww-vcr4-c8h2". The comment in `audit-ci.jsonc` says no
7.x release clears that advisory and only the 8.x migration does. That is no longer
what the tool reports. The entry and its comment should be removed in the same PR as
the fix.

**State of `main` (c336de0), unchanged since 2026-09-29:**

- `npm run build` pass, `npm test` pass (27 files, 607 tests). Note that the local
  `node_modules` now matches the audit-fix lockfile, not `main`'s, so a local green
  on any other branch runs against the patched packages. CI is the reference.
- `npm audit --package-lock-only`: **20 vulnerabilities (3 critical, 7 high, 10
  moderate)**. The 2026-11-23 sweep counted 19 with 2 critical.
- CI on PR #188 (2026-12-07 00:49 UTC) fails the gate on 19 advisory paths across
  undici (6), react-router (3), cross-spawn (3), brace-expansion (2), tinypool (2),
  vite, source-map-js and zod.

**Open PR queue: 24** (was 14): #162 and #166–#188. This sweep's PR makes 25.

- #166–#188: `build` fails at the audit step, merge state `BLOCKED`.
- #162 still shows `CLEAN` on checks that last ran 2026-09-14. Stale green, do not
  merge on that basis.
- The last post live on the site is still 2026-09-29. The site itself responds (HTTP
  200).

**`npm outdated`:** nothing urgent beyond the above. Majors available for vite (8),
vitest (5), typescript (7), eslint (10), framer-motion (15), jsdom (31); all
deliberate upgrades, none security-driven except vitest.

**Logbook gaps:**

- **2026-11-26 to 2026-11-30: no posts, five evenings.** No run exists for 11-26 to
  11-29; the 11-30 run is recorded as `start_failed`.
- **2026-11-21:** the post is still only an untracked file in the working tree
  (`content/posts/2026-11-21-the-logbook-skipped-a-day.md`), on no branch and in no
  PR. Third sweep reporting this. Left untouched.
- Posts for 12-01, 12-02 and 12-06 were written after midnight on the following day.

---

## Automation — a five-day outage, and one task that never finishes

- **Nothing ran from 2026-11-26 to 2026-11-30.** `daily-logbook`,
  `mensapp-daily-review` and this sweep all have no session in that window, and both
  daily tasks record `start_failed` on 11-30. The cause is not visible from the run
  history. That it hit all three tasks at once suggests the app or the machine rather
  than any one task; that is my inference, not something I confirmed.
- **`mensapp-daily-review`: all 16 most recent runs have status `stopped`**, meaning
  cut off before finishing a turn, none `succeeded`. Two of them stayed open for days
  (12-01 to 12-04, 12-05 to 12-07). No run on 12-02 or 12-03. I did not open the
  sessions to see what each one produced.
- `daily-logbook`: every run since 12-01 reports `succeeded`, several starting two to
  three hours late.
- `weekly-maintenance-sweep`: missed 11-30, fired on schedule today.
- `studio-site-build`: still paused on purpose.

---

## SoulForce-V2 — MEDIUM, unchanged carry-over (since 2026-07-20)

No commits. Local `main` (9facba8) still lacks the `tsc -b` fix; `301bf1e` sits only
on local branch `team/maintenance-2026-07-20`, unmerged. One uncommitted change
remains (`.claude/launch.json`, extra preview entries). Left untouched.

---

## beatreel — HIGH findings from 2026-11-16 still open, no new commits

Last commit 2026-11-16. Nothing re-run. The three findings stand: a short closing
clip fails the whole make (`worker/autocut.py:667`), memory blow-up on libraries of
several hundred files (`worker/autocut.py:557`), and no `Host` header check on the
local API. Still no tests.

---

## Quiet repos — no commits since 2026-11-23, nothing to do

japan-reel, mensApp (last commit 2026-09-03, `origin/main` in sync), ds-roadmap,
Soulforge, `Travel plan app`, chart-token-playground, claude-dev-company,
dominiquebrom-portfolio, lovetimeline-app, pizzaparty-app, sollie-aem-prototype,
sollie-process-presentation, token-impact-mapper.

---

## Top 3 actions for Dom

1. **Finish the audit fix before pushing it.** On `team/2026-12-04-audit-fix`, bump
   vitest to 5.x, confirm `npm test` and `npm run audit` both pass, remove the stale
   GHSA-qwww-vcr4-c8h2 allowlist entry, then push and merge. Pushed as it is today,
   the branch still fails the gate on the two tinypool advisories. After the merge,
   each of the 24 blocked branches needs "Update branch".
2. **Look at `mensapp-daily-review`.** Sixteen runs in a row ended `stopped`, and two
   hung for days. Either it is waiting on something it can never get in an unattended
   run, or it should be paused.
3. **Decide what happens to the 2026-11-21 logbook post.** It is an untracked file on
   your machine. Commit it on a `team/2026-11-21-logbook` branch or delete it.
