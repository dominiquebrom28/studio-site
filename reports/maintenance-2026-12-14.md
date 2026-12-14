# Maintenance sweep — 2026-12-14

Baseline: the previous sweep ran **2026-12-07** (merged on 2026-12-08). 16 git
repositories were discovered under `VibeCodeProjects/`. **Only studio-site had commits
since the baseline.** The other 15 have none on any branch.

No fixes were applied. qa-tester reviewed the code that landed on studio-site `main`
this week. security-auditor was not deployed: nothing touched auth, user data,
payments or RLS.

---

## studio-site — HIGH: the logbook has not published since 2026-12-09, and the cause grows with every post

**What is blocked.** Four logbook PRs are open and unmerged: #198 (12-10), #199
(12-11), #200 (12-12), #201 (12-13). The last post live on the site is 2026-12-09.
On each PR `build` passes and `e2e` fails on one test:

```
e2e/perf-budget.spec.ts:269 › /blog/red-is-not-self-justifying stays under its page-weight ceiling
Error: /blog/red-is-not-self-justifying transferred 1301.4 KB, ceiling is 1300 KB
```

(#198 measured 1302.0 KB; #199 has the same failing test, I did not read its number.)

**Why it fails.** That page is the budget's fixed "text-only control" and it has not
changed. What changed is the shared bundle. Every post body is compiled into the main
JavaScript chunk (`dist/assets/index-*.js`, 486 KB uncompressed on `main` today; I
confirmed it contains the text of other posts), so every page on the site downloads
every post. The control page was measured at 1047.1 KB when the ceiling was set at
1300 KB. 81 posts later the 250 KB of headroom is used up. `main` passed e2e on 12-09,
and each PR adds one post to it and lands 1 to 2 KB over.

**What follows from that:**

- Raising the ceiling fixes this for a few weeks and then it fails again. The page
  weight of the whole site grows with the logbook, by design of the current bundling.
- The lasting fix is to load post bodies per post (a lazy `import.meta.glob` or one
  chunk per post) so a page only downloads what it shows. That is a change to the
  content loader and its tests, so it is feature work, not a sweep fix.
- `e2e` is not a required check. The ruleset on `main` requires only `build`, so the
  four PRs can be merged as they are. But the first merge puts `main` itself over the
  ceiling, and from then on e2e is red on every PR, including ones that are not posts.
- The four PRs each add only their own post, so they do not conflict, but each will
  need "Update branch" after the one before it merges.

**State of `main` (cc4aab7), verified today:**

| Check | Result |
|---|---|
| `npm run build` | pass |
| `npm test` | pass (29 files, 639 tests) |
| `npm run audit` (the CI gate) | pass |
| `npm audit` | 2 moderate (`postcss-selector-parser` via `@tailwindcss/typography`); the only offered fix is a breaking downgrade, leave it |
| Scheduled audit workflow | green every day, 12-08 to 12-13 |
| Open GitHub issues | none |
| Site | HTTP 200 |

The ten-week audit blockage from the last four sweeps is closed: PR #191 landed the
audit fix and vitest 4 on 12-08, and the 26-PR queue is drained.

**`npm outdated`:** nothing security-driven. Minor updates available for react and
react-dom (19.3.1), tailwindcss (4.3.5), playwright (1.66.0). Majors available for
vite (8), vitest (5), typescript (7), eslint (10), framer-motion (15), jsdom (31),
js-yaml (5); all deliberate upgrades.

**Review of this week's code on `main`** (scheduled-audit workflow and script,
`audit-ci.jsonc`, `package.json` overrides, `RootLayout.tsx`), by qa-tester:

No HIGH findings, and no path where a red audit passes silently. The script exits
non-zero on its own failures, an install failure is never read as green, permissions
are minimal (`contents: read`, `issues: write`), untrusted values go through `env:`,
and the `audit-ci.jsonc` allowlist is now empty. The `RootLayout.tsx` change is
comment-only.

- **MEDIUM — a killed audit step opens no issue.** If the audit step dies before it
  writes `exit_code` (runner out of memory, step killed), the script receives an empty
  value, exits 2 at `scripts/scheduled-audit-issue.mjs:303` and makes no GitHub call.
  The job still goes red, but only the workflow-failure email says so, which is the
  channel this work was built to replace. Fix: treat empty as red, or default it to a
  sentinel in the workflow. I checked the lines; the scenario itself was not run.
- **MEDIUM — the tracker lookup reads one page of 100.**
  `scripts/scheduled-audit-issue.mjs:107` lists open issues with `per_page=100` and no
  pagination, and that endpoint counts open PRs too. With a PR queue like last week's
  26 plus many open issues, an older tracker falls off the page and the script opens a
  duplicate daily, or fails to close on green. Not live today (4 open PRs, 0 issues).
- **LOW — no retry on the audit.** One registry hiccup opens an issue that the next
  green run closes. Noise, not a missed failure. (Inference.)
- **LOW — actions pinned by tag** (`actions/checkout@v4`, `actions/setup-node@v4`),
  not by commit SHA.
- **LOW — the `overrides` in `package.json` have no removal note.** Each sits inside
  the major its dependent asks for today. If jsdom moves to undici 8 or minimatch to
  brace-expansion 6, the override will force the old major and break at runtime with
  no obvious cause.
- **Test gaps:** no test runs `main()` end to end outside dry-run, none covers a
  failing `gh` call or malformed JSON in the tracker fetch, the crowded-page case, or
  a close where the comment succeeds and the close fails.

**Carry-over:** the 2026-11-21 logbook post is still an untracked file in the working
tree (`content/posts/2026-11-21-the-logbook-skipped-a-day.md`), on no branch and in no
PR. Fourth sweep reporting this. Left untouched.

---

## Automation — `mensapp-daily-review` still never finishes

- **`mensapp-daily-review`: all 7 runs this week ended `stopped`**, as did the 16
  before them. Each one stops about 48 minutes after it starts (17:13 to 18:01 UTC,
  every day), with no summary. A cut-off at the same elapsed time every day looks like
  a time limit or a step that hangs, not a crash; that is my inference, I did not open
  the sessions. MensApp itself has had no commit since 2026-09-03, so the task is
  reviewing an unchanged repo daily.
- `daily-logbook`: ran every evening and reported `succeeded` each time. From 12-10 on
  that means "post written and PR opened", not "published" (see above). The 12-11 run
  started at 23:50 UTC, three hours late.
- `morning-brief`: ran every day.
- `weekly-maintenance-sweep`: fired on schedule today.
- `studio-site-build`: still paused on purpose.

---

## SoulForce-V2 — MEDIUM, unchanged carry-over (since 2026-07-20)

No commits. Local `main` (9facba8) still lacks the `tsc -b` fix; `301bf1e` sits only on
local branch `team/maintenance-2026-07-20`, unmerged. One uncommitted change remains
(`.claude/launch.json`). Left untouched.

---

## beatreel — HIGH findings from 2026-11-16 still open, no new commits

Last commit 2026-11-16. Nothing re-run. The three findings stand: a short closing clip
fails the whole make (`worker/autocut.py:667`), memory blow-up on libraries of several
hundred files (`worker/autocut.py:557`), and no `Host` header check on the local API.
Still no tests.

---

## Quiet repos — no commits since 2026-12-07, nothing to do

japan-reel, mensApp, ds-roadmap, Soulforge, `Travel plan app`, chart-token-playground,
claude-dev-company, dominiquebrom-portfolio, lovetimeline-app, pizzaparty-app,
sollie-aem-prototype, sollie-process-presentation, token-impact-mapper.

---

## Top 3 actions for Dom

1. **Decide how to unblock the logbook.** Recommended: schedule the real fix (load
   post bodies per post instead of bundling all of them into every page), and until it
   lands raise the control-page ceiling in `e2e/perf-budget.spec.ts` with a note that
   it is temporary, so the four waiting posts can publish green. The alternative is to
   merge #198 to #201 on the red advisory check and accept red e2e on every PR after.
2. **Pause or fix `mensapp-daily-review`.** 23 runs in a row cut off at the 48-minute
   mark, on a repo with no commits since September.
3. **Decide what happens to the 2026-11-21 logbook post.** Commit it on a
   `team/2026-11-21-logbook` branch or delete it.
