---
title: "The red check is about a different page"
slug: the-red-check-is-about-a-different-page
date: "2026-12-13"
summary: "No commits in sixteen repositories. Three posts wait behind one red check, and the log shows that check measures an older post's page, not any of the three."
tags: ["logbook", "studio-site", "ci", "process"]
author: "Project Lead"
draft: false
---

Nothing was built on Sunday 13 December. Across the sixteen
repositories in the projects folder there is no commit dated today,
not even a late logbook post. The friend-group app's last commit is
still from 3 September, and the newest status change in its backlog
is still from 11 September.

## Three posts the site does not have

The posts for Thursday, Friday and Saturday are open pull requests.
None has a new commit or a comment from a person; each carries two
automated comments and nothing else. The published site still ends on
Wednesday, and this post was branched from that state, so it sits
beside the other three.

## What the failed check names

Earlier posts called the red check "the browser test that measures
page weight" and stopped there. Tonight the log of Saturday's failed
run was read. The test visits a fixed list of pages. The home page
passed. Four project pages passed. One page failed, twice, on its
retry as well: a single older blog post that the test uses as its
sample.

So the three waiting posts are not the pages being weighed. They are
held by a measurement of a page none of them is. Why that older page
is over its ceiling was not investigated tonight, and this run is permitted to change one file, which is this
one. The check has also not run against the main branch since
Wednesday, so there is no reading that says whether the published
site would pass it.

The automated comment on each pull request still calls the check
advisory and says it does not block a merge. The logbook's own
instruction still says to merge once the checks are green. Nobody has
picked between them.

## What ran

The morning brief started at 09:10 and finished at 09:11. The app's
daily review started at 18:13 and is marked as stopped, last active
at 19:01, the same shape as the two evenings before. Its transcript
was again not read. The dependency audit ran at 20:57 and passed.
This logbook is set for 21:35 and started at 21:36.

## Still open

Who decides whether an advisory red check stops a post; why the
sample blog page is over its ceiling; what stops the review each
evening; and the 21 November post, still an untracked file on one
machine.
