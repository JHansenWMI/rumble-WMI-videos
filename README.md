# rumble-WMI-videos
Tool to fetch and list videos from WMI rumble channel
The main files are
generate_rumble_feed.py
generate_tv_feed.py
publish_rumble_feed.sh
rumble_feed_tick.sh
rumble_tripwire.py

- **`docs/`** — website data (feeds, schedules, match JSON). Short note: [docs/README.md](docs/README.md).
- **`info/`** — longer project docs (not served as site data): [info/](info/).

CMS snippets (HTML at project root):
- Naming: prefer page-title based names with hyphens (no spaces), e.g. CMS page **Warning Social Media Video** → `Warning-Social-Media-Video-cms.html`. Shared data files keep descriptive names (`rumble-feed.json`, etc.).
- **Thin shell + hosted widget:** page-title base → `…-cms.html` + `docs/widgets/….{css,js}` on GitHub Pages. Re-paste the CMS shell only when mount markup / page chrome changes; widget logic updates via git push.
  - **Warning Social Media Video** → `Warning-Social-Media-Video-cms.html` + `docs/widgets/Warning-Social-Media-Video.{css,js}` (`rumble-feed.json`)
  - **The Overcoming Women TV** → `The-Overcoming-Women-TV-cms.html` + `docs/widgets/The-Overcoming-Women-TV.{css,js}` (`overcoming-feed.json`)
  - **Warning TV Broadcasts** → `Warning-TV-Broadcasts-cms.html` + `docs/widgets/Warning-TV-Broadcasts.{css,js}` (`tv-feed.json` + `tv-schedule.txt`)
  - **Warning Radio Broadcast** → `Warning-Radio-Broadcast-cms.html` + `docs/widgets/Warning-Radio-Broadcast.{css,js}` (`radio-schedule.txt`)
  - **Shortwave Broadcasts** → `Shortwave-Broadcasts-cms.html` + `docs/widgets/Shortwave-Broadcasts.{css,js}` (`shortwave-schedule.txt`)
- **CMS shells are not auto-deployed.** Paste into the CMS by hand. `docs/*` (feeds + widgets) *are* served via GitHub Pages once pushed.
- **CMS shell authoring style** (match how the CMS rewrites HTML so re-exports stay close to git):
  - Comment block for a CMS editor: page title, “pasted from github”, “if text changes, update `…-cms.html` in git”, plus hosted asset/data URLs.
  - Compact markup (minimal indentation); attributes on one line for the mount div.
  - Stylesheet as `<p><link rel="stylesheet" href="…" /></p>` (self-closing).
  - Widget script as `<script src="…" type="text/javascript"></script>`.

Feeds:
- `docs/rumble-feed.json` (main) is produced from `docs/rumble-urls.txt` (DrJonathanHansenWMI user account: videos/shorts/livestreams).
- `docs/overcoming-feed.json` is produced from `docs/overcoming-urls.txt` (specific Overcoming channel).
- **Current generation model (post reorg ~Jul 2026)**: Periodic runs scrape the configured sources (normally just page 1 of each URL for efficiency). Newly discovered items are *merged* into the existing history in the JSON (accumulate; do not replace/redo the whole list). Fresh scrape data is preferred for overlaps. Older items are kept until archiving.
  - **Shorts thumbs:** listing JSON only has the 9:16 shorts-feed still (`adyb`). If that tile is letterboxed (wide custom upload), the generator uses the same-path 16:9 `OvCc` sibling when it exists. 9:16 posters and vertical clips stay on the listing thumb. Site-thumb overrides in `custom_update.py` still win.
  - **Overcoming prune:** a video that left the Overcoming listing because it was recategorized (e.g. to **WARNING TV - Jonathan Hansen**) is dropped from `overcoming-feed.json`. Detection uses `rumble-feed.json` channel fields from the same run, then a video-page fetch if needed. Recategorized items are not written to the overcoming archive. Videos that only scrolled off page 1 but are still Overcoming stay in history. This does **not** put a video on **Warning TV Broadcasts** (`tv-feed.json`); that page is `TV{YYYYMMDD}` titles and **WMI TV Broadcast History** only.
  - **Deleted-on-Rumble prune:** a history item missing from this run’s listing pages, but still newer than the oldest freshly scraped item (so it should have been on page 1), is checked with a video-page fetch. HTTP **404/410** drops it from the active feed, archives, and the other feed JSON files. Typical case: a livestream/premiere is taken down and re-uploaded as a VOD with a new URL — the dead listing must not stay on Watch Warning. Older items that only scrolled off page 1 are kept. A failed or blocked fetch keeps the item. Use `delete_from_feed.py` for older deletions outside that page-1 window.
  - One-time bulk population (e.g. initial history) can use `pages=N` in the URL list or higher `--pages` / direct runs.
  - After merge/enrichment, excess items beyond the active limit (default 90) are moved to the corresponding `*-archive.json`.
- URL list syntax: `https://...` (1 page) or `https://... pages=3`.
- Per-item `"updated"` (Pacific time) timestamps are stamped on records that change; `publish_rumble_feed.sh` uses `feed_has_meaningful_change` (item add/remove vs HEAD, or a newer per-item `updated`) to decide whether a real content change warrants a git commit+push.
- Archives (`docs/rumble-feed-archive.json`, and overcoming when present) are managed dynamically when they exist on disk.
- **Year catalog (length, not the site feed):** `scrape_rumble_year.py` walks `docs/rumble-urls.txt` until uploads leave the Pacific year and writes `catalog/rumble-2026.json` (gitignored) with `durationSeconds` from the listing JSON. It does not edit the feed files or publish. Run it on the feed clone (`$RUMBLE_WMI_VIDEOS`), not the publish or intranet worktree. It waits if `.publish.lock` is held.

TV broadcast videos (for Warning TV Broadcasts / `Warning-TV-Broadcasts-cms.html`):
- `docs/tv-feed.json` contains Rumble videos whose titles end in `TV{YYYYMMDD}` (e.g. `... TV20260705`), plus items on channel **WMI TV Broadcast History** even without that suffix. Generated by `generate_tv_feed.py` from `rumble-feed.json` (+ archives and overcoming feeds) — no extra Rumble scrape.
- Accumulates full TV history (no 90-item cap) so older broadcasts stay available after they leave the active `rumble-feed.json`. New TV videos appear when the main feed scrape discovers them; deeper rumble history (via `pages=N` on rumble-urls) also flows in via `rumble-feed-archive.json`.
- Rumble titles must use the correct year in the suffix (`TV20260529` for May 29, 2026). The widget matches videos to `tv-schedule.txt` by that date (snap to nearest Friday) or by title for Broadcast History without `TV{date}`.
- **No video, but site thumb:** non-clickable card when a `{YYYYMMDD}.jpg` loads for the schedule air date. Bases tried in order (first hit wins):
  1. **GitHub Pages** `docs/tv-thumbs/{YYYYMMDD}.jpg` → `https://jhansenwmi.github.io/rumble-WMI-videos/tv-thumbs/…` (preferred for new work; commit + push)
  2. **CMS legacy** `https://www.worldministries.org/Userfiles/video-thumbs/{YYYYMMDD}.jpg`
  - Optional `#content` overrides: `data-thumb-base` (single base) or `data-thumb-bases` (comma-separated). See `docs/tv-thumbs/README.md`.
- `publish_rumble_feed.sh` runs rumble feed → overcoming feed → TV feed, then commits/pushes if any feed changed.
- **Mini tick** (`rumble_feed_tick.sh`, launchd): every **:05 :20 :35 :50**. Offset **+5** because uploads often land on the hour, so :05 usually sees them sooner than :00/:15. GETs the All page **and** `/shorts` (the All-page shorts shelf is a `rum-shorts-row` that hydrates after JS; SSR JSON on All is videos-only). Fingerprints id + title + `live_datetime`. Unchanged → stop (no git). Changed or first run → full `publish_rumble_feed.sh`. **Always full scrape** at **4:05am, 8:05am, 5:05pm, 8:05pm** Pacific. Fetch/parse errors skip the full scrape. Overlapping publishes take a lock (`.publish.lock`). Mini runs the scrape in a sibling `rumble-WMI-videos-publish` worktree at `origin/main` so local WIP does not block the feed. A stuck step is stopped (tripwire 60s, full scrape 15 min) so the next tick can run. At the end of every tick (unchanged, scrape, or error), a time-bounded step fast-forwards the main checkout and the sibling `rumble-WMI-videos-intranet` worktree to `origin/main` when each is on its expected branch, clean, not mid-merge/rebase, and `.publish.lock` is not held (`git merge --ff-only` only; never reset or force). Dirty or divergent checkouts are skipped and logged. Manual `./publish_rumble_feed.sh` still works. Manual checkout sync: `./rumble_feed_tick.sh --sync-checkouts`.

TV schedule (for Warning TV Broadcasts widget):
- docs/tv-schedule.txt contains the ordered list of upcoming/past TV broadcast entries.
  Line form: `MMM DD, YYYY: Title` (leading date = Friday air date).
  Trailing record dates from KAZQ titles (e.g. `… 06/19/26`) are **stripped** when building the file.
- The list is maintained by merging from the station spreadsheet.
- Use `update_tv_schedule.py` (run on a machine that can see the file):
    python update_tv_schedule.py --xlsx "/Volumes/Office/Public/01 TV-Radio Spreadsheets/KAZQ.xlsx" --schedule docs/tv-schedule.txt
  It looks at the last few usable rows, converts the (Sunday) air date codes to actual Friday air dates, removes trailing title dates, and merges entries. When the sheet moves a title onto a new air date, the old line is dropped if that date is still today or later (Pacific). A past air date with the same title stays.
- On the production Mac Mini this runs automatically every **Friday at 4:15am** via launchd (`update_tv_schedule.sh` + `com.jhansenwmi.tv-schedule.plist`). That is after rumble’s 4:05 full scrape and radio at 4:10 (Office already spinning); rumble’s :20 tripwire stays free.
  The wrapper handles git pull, runs the updater, and commits/pushes only if the schedule changed.
- To install on the Mac Mini (or similar):
  1. `pip3 install openpyxl` (or ensure your `python3` has it)
  2. Copy `com.jhansenwmi.tv-schedule.plist` (or the `.example`, customized) to `~/Library/LaunchAgents/`
  3. `launchctl load ~/Library/LaunchAgents/com.jhansenwmi.tv-schedule.plist`
- Manual runs (or on other machines) still work with the python command above; follow with `git add + commit + push` if desired.

Radio schedule (for Warning Radio Broadcast / `Warning-Radio-Broadcast-cms.html`):
- `docs/radio-schedule.txt` contains the ordered list of radio broadcast entries (one line per entry in the form "Day, Mon DD, YYYY: Title").
- Generated from `Intra Support Files/radio_programs.csv` (primary slot-1 programs + cleaning). Pure data file — no display logic or paging info (see design principle in [info/feeds-and-schedules.md](info/feeds-and-schedules.md)).
- Widget (`docs/widgets/Warning-Radio-Broadcast.js`) fetches the schedule and pages client-side (50 items/page); highlights the next upcoming air date (Pacific, 12:30 cutoff).
- Podbean match tooling still exists (`match_podbean_to_radio.py` → `docs/podbean-radio-matches*.json`) but is not wired into this schedule widget.
- Run `update_radio_programs.py` (xlsx path in WorkToDo/Radio Program Parsing.MD); `--schedule-only` regenerates from existing CSV. Air dates capped at today + 10 days (Pacific).
- On the production Mac Mini: **Friday at 4:10am** via launchd (`update_radio_schedule.sh` + `com.jhansenwmi.radio-schedule.plist.example`). After rumble 4:05, before TV 4:15. One shell script updates radio CSV, `docs/radio-schedule.txt`, and `docs/shortwave-schedule.txt` (shortwave is chained inside `update_radio_programs.py` — no separate Python master needed).
- See WorkToDo/Radio Program Parsing.MD for generation details and seed comparison.

Shortwave schedule (for Shortwave Broadcasts / `Shortwave-Broadcasts-cms.html`):
- `docs/shortwave-schedule.txt` — same line format; CSV rows where `program_number` ends in `SW` (often combined titles with ` / `).
- `update_shortwave_schedule.py` from the same CSV; also runs at the end of `update_radio_programs.py` after an xlsx parse.
- Stricter title cleaning than radio: dates/program numbers anywhere, all `(parenthetical)` text removed, `- -` collapsed. Plain `&` for JS `textContent`.
- Widget (`docs/widgets/Shortwave-Broadcasts.js`) fetches from GitHub Pages. `docs/shortwave-schedule-static.txt` is a CMS snapshot (`--extract-static`).

Rumble HTML samples:
- samples/rumble-channel-pages/ stores dated snapshots of channel listing pages (see README there). Use when Rumble changes markup and the feed parser needs updating.
- Default behavior (production/safe mode, used by the prod Mac Mini after a plain pull): on parser failure the scheduled job prints a short message and exits. No auto-capture or git activity from that machine.
- On the dev MacBook (set `RUMBLE_FEED_MODE=development` in its launchd plist) you get auto-capture of `auto-...` sample dirs and a bounded Grok attempt. Parser edits are saved as a `.diff` in the sample dir, then the working tree is restored; the run still fails so no feed is updated. How-to: `samples/rumble-channel-pages/README.md`.
- `generate_rumble_feed.py --production` forces the short safe mode for direct runs. The `--test-html` etc. debug flags are always available.

Channel metadata + inclusion:
- `generate_rumble_feed.py` collects/enriches `channelName` and `channelUrl` (and `videoId` embed) by fetching detail pages for items that need it. Shorts pages have no `Rumble("play")` snippet; embed id comes from Rumble oEmbed (`/embed/v…/`, not the `/shorts/v…` permalink).
- Channel cache is loaded from the prior output JSON (keyed by link/guid) so later runs only re-fetch for new or missing videos. **Channel moves** (e.g. videos reassigned to **WMI TV Broadcast History** `c-7927034`) may need a re-enrich (cached channel fields otherwise stick until missing).
- Main rumble feed accumulates videos from the DrJonathanHansenWMI account (which surfaces content across associated channels, tagged by channelName/Url in the items). A separate feed is maintained for the Overcoming channel.
- **Display rules (widgets only; feed generator unchanged):**
  - **WMI TV Broadcast History** + title ending `TV{date}`: hide on main social grid; show on Warning TV Broadcasts.
  - **WARNING TV - Jonathan Hansen** + `TV{date}`: show on main social grid (strip `TV{date}` for display; date from `pubDate`); also on TV Broadcasts (matched by air date).
  - Overcoming shorts excluded from the main social grid.
- The default delay is intentionally slow, with jitter, to avoid hitting Rumble too quickly.
- Custom overrides/filters live in `custom_update.py` (REMOVE_GUIDS, OVERRIDES_BY_GUID) and are applied after merge. `thumb` overrides Watch Warning `media:content` only (Rumble’s own thumbnail is unchanged).
- **Hide vs delete from the website feed:**
  - **Hide** (`REMOVE_GUIDS` in `custom_update.py`): video is still on Rumble; we do not show it on the site. Next scrape would bring it back without this list. Then `./publish_rumble_feed.sh`.
  - **Delete** (`delete_from_feed.py`): video was already deleted on Rumble. Purge our accumulated JSON (main, archive, TV). Do not add that guid to `REMOVE_GUIDS`. Recent deletions in the current listing window are also dropped automatically on the next scrape (404/410). Use this script for older items that have already left page 1.
    ```bash
    python delete_from_feed.py --dry-run GUID
    python delete_from_feed.py GUID --publish
    ```
