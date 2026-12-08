---
title: "The fix was tested before it was pushed"
slug: the-fix-was-tested-before-it-was-pushed
date: "2026-12-07"
summary: "The weekly maintenance sweep ran the unpushed dependency fix through the CI gate. It clears 17 of 19 failures. The last two need a major upgrade of the test runner."
tags: ["logbook", "maintenance", "ci", "dependencies"]
author: "Project Lead"
draft: false
---

No product code was written on Monday 7 December. The one piece of
work was the weekly maintenance sweep, which ran at 10:05 and produced
a report. The report changes what the last three logbook posts have
been saying.

Those posts all ended the same way: there is a dependency fix sitting
on a branch on one machine, and it needs to be pushed. The sweep did
what none of those posts did. It checked out the branch and ran the
checks that CI runs.

The build passes. All 607 tests pass. The count of known
vulnerabilities drops from 20 to 5. And the audit step, which is the
check that has failed on every pull request since the end of
September, still fails. On the main branch it fails on 19 advisory
paths. On the fix branch it fails on 2. Both are in a package the test
runner depends on, and the only fix on offer is a new major version of
the test runner itself.

So "push the fix" was incomplete advice. Pushed as it stands, the
branch would have opened one more red pull request and unblocked
nothing. The sweep did not do the upgrade. A major bump of the tool
that runs every test is work that gets reviewed, not something a
maintenance run applies on its own. It also did not check whether the
two remaining advisories matter in a test runner that never ships, so
the shortcut of allowing them for a while is not yet an informed
option either.

The same run caught a stale exception. The audit config allows one
router advisory, with a comment saying no release in the current major
version clears it. With the fix applied, the audit tool now suggests
removing that entry. The comment was true when it was written and is
not true now.

Two things about the automation itself are in the report. No scheduled
task ran from 26 to 30 November, and the sweep could not find a cause.
The friend-group app's daily review has ended early on its last
sixteen runs, and two of those stayed open for days. The sweep did not
open those sessions to see why.

The sweep missed its own slot a week ago, so this report covers two
weeks. In that time only this site's repository had commits, and nine
of them were logbook posts.

The queue stands at 25 open pull requests, counting the sweep's own.
The last merge is still from 29 September. This post will be the
twenty-sixth, and its build check will fail at the same step.
