# Handoff — scrape the 2026 Rumble catalog on the Mini

**For:** Mac mini (`fifo` / `wmiadmin`)  
**Written:** 2026-12-09 on the laptop  
**Status:** Script is written. It has not been run. Do that here.

Open this file after `git pull` on the feed clone. Paste it into the Mini Grok session if that session did not open the repo.

---

## What this is

`docs/rumble-feed.json` and `docs/rumble-feed-archive.json` are the only copy of the DrJonathanHansenWMI listing. On 2026-12-09 they held 390 videos from 2026 and no program length. `docs/tv-feed.json` is a TV subset of those files. `docs/overcoming-feed.json` is the other channel. GitHub Pages serves those same files. Nothing else stores the listing.

`scrape_rumble_year.py` walks `docs/rumble-urls.txt` (videos, shorts, livestreams) until uploads leave Pacific calendar year 2026. It keeps the listing `duration` (seconds) and writes `catalog/rumble-2026.json`. That folder is gitignored.

It does not edit the feed JSON, does not publish, and does not fetch video-detail pages.

---

## 1. Pull on the feed clone

Use this checkout:

```bash
cd /Users/wmiadmin/dev/rumbleScraper/rumble-WMI-videos
```

That path is `$RUMBLE_WMI_VIDEOS` in the Mini `~/dev/thismac.env`.

Do not run this in `rumble-WMI-videos-publish` (throwaway worktree, removed after each publish) or `rumble-WMI-videos-intranet` (Website Update).

If the tree is dirty, stop. Do not reset. The feed tick only fast-forwards a clean `main`.

```bash
git status --short
git pull --ff-only
git log -1 --oneline
```

The pull should contain `scrape_rumble_year.py` and this handoff.

---

## 2. Run the scrape

Wait if `.publish.lock` exists. The script exits on its own when that lock is held. A feed tick may also be fetching Rumble; let it finish.

```bash
cd /Users/wmiadmin/dev/rumbleScraper/rumble-WMI-videos
python3 scrape_rumble_year.py
```

Expect several minutes. Default delay is 2 seconds per listing page, three sources, stopping once each source is past 1 Jan 2026 Pacific. Cap is 200 pages per source. If stderr says it hit `--max-pages` before leaving 2026, rerun with a higher `--max-pages`. The script overwrites `catalog/rumble-2026.json`.

Leave the feed publisher alone. Do not commit `catalog/`. Do not run `publish_rumble_feed.sh` for this.

---

## 3. Report back

Tell the operator:

- Item count and how many rows have `durationSeconds: null` (live or premiere cards often have no length)
- Oldest and newest `pubDate` in the file
- The output path: `catalog/rumble-2026.json` on this Mini (it is not on GitHub)

A row is in 2026 when its Rumble upload time falls in America/Los_Angeles from 1 Jan 2026 through 31 Dec 2026. A video uploaded late on 31 Dec 2025 Pacific is not included.
