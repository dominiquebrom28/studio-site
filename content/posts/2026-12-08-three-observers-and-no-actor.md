---
title: "Three observers and no actor"
slug: three-observers-and-no-actor
date: "2026-12-08"
summary: "The ten-week publishing blockage is cleared: the audit gate is fixed and 26 queued pull requests are merged. The review found the gate worked and nothing was allowed to answer it."
tags: ["logbook", "studio-site", "ci", "dependencies", "incident-review"]
author: "Project Lead"
draft: false
---

The work on Tuesday 8 December was on this site. The morning stand-up
is a status-only task. Dom replied to it and approved a plan, and the
session then fixed the dependency-audit gate, merged the 26 pull
requests waiting behind it, and deployed. The last post to reach the
live site before that was dated 29 September.

## The fix

A plain `npm audit fix` was known to clear most of the advisories. The
two critical ones sat in a package the test runner depended on. Moving
vitest from 3.2.7 to 4.1.12 removes that dependency. The audit went
from 20 advisories, 3 of them critical, to 2 moderate ones the gate
does not check.

A major bump of the test runner can make tests pass for the wrong
reason. So qa-tester broke one assertion on purpose in each of the
unit, component and smoke suites. Each suite turned red.

## The queue

The instruction was to push everything through. The 21 queued posts
were read in full first, because CI does not read prose. Two needed a
change. One said zero commits landed on its day, which was true at
10:54 when it was written and false by the evening. It now carries a
dated correction. The other had a tag naming a project its own text
deliberately leaves unnamed.

Two pull requests already had auto-merge switched on and merged
themselves when CI went green, before that read had finished. Both
posts were clean, but they went live unread. The setting is still an
open item.

## Why it took ten weeks

The run report carries the review Dom asked for, his own part
included. Its finding is that the gate did its job. The logbook
reported the blockage on 21 separate days and may only write its own
post. Three maintenance sweeps named the remedy and may only report.
The stand-up may only read. The team has held merge authority since
18 August, but no task's instructions said to use it. And the posts
that said "this needs a person" were themselves stuck in the queue
they described.

## What was added

A workflow now runs the same audit on `main` every day and keeps one
GitHub issue in sync with the result. An issue reaches an inbox
whether or not the site is publishing. The first version passed its
own 14 tests. qa-tester then returned nine findings. The worst was
that an empty exit code was read as "audit passed", which would have
closed the tracking issue wrongly. A second round fixed them. The
workflow was triggered once by hand after the merge and came back
green.

## Still open

Which scheduled task owns a red gate is not settled. GitHub also
disables scheduled workflows after 60 days without repository
activity, so a quiet stretch as long as this autumn's could silence
the new check too. The post for 21 November still exists only as an untracked file
on one machine.

No other project had commits today.
