# Planning Style (user preference)

When entering plan mode or writing a plan.md:

- Keep the high-level/overall plan extremely concise — usually less information that would be needed to implement the change directly in code.
- For small or straightforward projects, the entire plan can be just a few bullets.
- Do not add lengthy Context, Trade-offs, Verification, Best Practices, or "Execution Order" sections unless the task has genuine architectural ambiguity.
- Details (exact files, function names, steps) belong only in the implementation sections when they are actually required to code.
- The user explicitly prefers concise plans over comprehensive ones.

## Project notes
- Do not create GitHub Actions workflows (`.yml` files in `.github/workflows`). Rumble's bot protection blocks scrapers running from GitHub; scheduled automation is handled locally via launchd + `rumble_feed_tick.sh` on the Macs.
- On the Mini, MediaSite Website Update uses a **sibling** git worktree `rumble-WMI-videos-intranet`, not this feed clone (`$RUMBLE_WMI_VIDEOS` in `~/dev/thismac.env`). Leave this folder for the feed publisher.
- Each `rumble_feed_tick.sh` run ends with a safe auto-pull: if a persistent checkout is clean and on its expected branch (`main`, or `intranet-draft-*` for the Website Update worktree), it is fast-forwarded to `origin/main`. It never resets, force-pushes, or fails the tick. Fully merged leftover `intranet-draft-*` branches (not the one currently checked out) are deleted with `git branch -d` only.
