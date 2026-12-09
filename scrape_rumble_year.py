#!/usr/bin/env python3
"""Walk the DrJonathanHansenWMI listings and write one year of videos with length.

This does not edit rumble-feed.json, the archive, or the TV feed, and it does
not publish. Output goes to catalog/ (gitignored) so a later feed publish
cannot commit it.

Run it on the Mini feed clone after this file is on that checkout, not in the
publish or intranet worktrees:

    cd /Users/wmiadmin/dev/rumbleScraper/rumble-WMI-videos
    python3 scrape_rumble_year.py

It refuses to start while .publish.lock is held. Listing pages are newest
first. Each source (videos, shorts, livestreams in docs/rumble-urls.txt) is
followed until a page is entirely before the Pacific year, or --max-pages.
Length is the integer ``duration`` already on the listing JSON (seconds).
No video-detail pages are fetched.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from generate_rumble_feed import (
    FeedItem,
    RumbleSource,
    fetch_html,
    page_url,
    parse_items,
    polite_sleep,
    read_urls,
    unique_by_link,
)

ROOT = Path(__file__).resolve().parent
PACIFIC = ZoneInfo("America/Los_Angeles")
DEFAULT_URLS = ROOT / "docs" / "rumble-urls.txt"
DEFAULT_OUTPUT = ROOT / "catalog" / "rumble-2026.json"
LOCK = ROOT / ".publish.lock"


def year_window(year: int) -> tuple[float, float]:
    """Pacific calendar year as [start, end) epoch seconds."""
    start = datetime(year, 1, 1, tzinfo=PACIFIC).timestamp()
    end = datetime(year + 1, 1, 1, tzinfo=PACIFIC).timestamp()
    return start, end


def consume_page(
    items: list[FeedItem], start: float, end: float
) -> tuple[list[FeedItem], bool]:
    """Keep items inside the year. Stop when this newest-first page is exhausted.

    An empty page stops. A page whose newest item is already before the year
    stops with nothing kept. A page still entirely after the year (a later
    scrape asking for 2026) keeps nothing and continues. A page that crosses
    the start of the year keeps the in-year items and stops.
    """
    if not items:
        return [], True
    newest = max(item.timestamp for item in items)
    if newest < start:
        return [], True
    kept = [item for item in items if start <= item.timestamp < end]
    oldest = min(item.timestamp for item in items)
    return kept, oldest < start


def duration_text(seconds: int | None) -> str:
    if seconds is None:
        return ""
    hours, rem = divmod(seconds, 3600)
    minutes, secs = divmod(rem, 60)
    if hours:
        return f"{hours}:{minutes:02d}:{secs:02d}"
    return f"{minutes}:{secs:02d}"


def catalog_record(item: FeedItem) -> dict:
    record = {
        "title": item.title,
        "link": item.link,
        "pubDate": item.pub_date,
        "durationSeconds": item.duration_seconds,
        "duration": duration_text(item.duration_seconds),
        "guid": item.video_id,
        "videoCode": item.video_code,
        "thumb": item.thumb,
        "channelName": item.channel_name,
        "channelUrl": item.channel_url,
        "sourcePage": item.source_page,
    }
    if item.scheduled_time:
        record["scheduledTime"] = item.scheduled_time
    return record


def scrape_year(
    sources: list[RumbleSource],
    year: int,
    *,
    delay: float,
    max_pages: int,
    fetch=fetch_html,
    verbose: bool = True,
) -> list[FeedItem]:
    start, end = year_window(year)
    found: list[FeedItem] = []
    request_count = 0

    for source in sources:
        for page in range(1, max_pages + 1):
            if request_count:
                polite_sleep(delay)
            url = page_url(source.url, page)
            if verbose:
                print(f"Fetching {url}", file=sys.stderr)
            html = fetch(url)
            request_count += 1
            items = parse_items(html, source.url)
            kept, stop = consume_page(items, start, end)
            if verbose:
                print(
                    f"  {len(items)} on page, {len(kept)} in {year}",
                    file=sys.stderr,
                )
            found.extend(kept)
            if stop:
                break
        else:
            print(
                f"Warning: stopped {source.url} at --max-pages {max_pages} "
                f"before leaving {year}. Raise --max-pages and rerun.",
                file=sys.stderr,
            )

    unique = unique_by_link(found)
    unique.sort(key=lambda item: item.timestamp, reverse=True)
    return unique


def write_catalog(
    path: Path,
    items: list[FeedItem],
    *,
    year: int,
    sources: list[RumbleSource],
) -> None:
    missing = sum(1 for item in items if item.duration_seconds is None)
    payload = {
        "title": f"Rumble videos uploaded in {year}",
        "year": year,
        "timezone": "America/Los_Angeles",
        "generated": datetime.now(PACIFIC).strftime("%Y-%m-%d %H:%M:%S %Z"),
        "sources": [source.url for source in sources],
        "itemCount": len(items),
        "missingDuration": missing,
        "note": (
            "durationSeconds is the listing-page length in seconds. "
            "null means that card had no duration (often a live or premiere). "
            "This file is not the website feed."
        ),
        "items": [catalog_record(item) for item in items],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--year", type=int, default=2026)
    parser.add_argument("--input", type=Path, default=DEFAULT_URLS)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--delay", type=float, default=2.0)
    parser.add_argument("--max-pages", type=int, default=200)
    parser.add_argument(
        "--allow-overlap",
        action="store_true",
        help="Start even if the feed publisher holds .publish.lock.",
    )
    parser.add_argument("--quiet", action="store_true")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if args.year < 2000 or args.year > 2100:
        print(f"Refusing year {args.year}", file=sys.stderr)
        return 2
    if not args.allow_overlap and LOCK.exists():
        print(
            f"Refusing to start: {LOCK.name} is held. "
            "Wait until the feed publish finishes, or pass --allow-overlap.",
            file=sys.stderr,
        )
        return 3
    if not args.input.exists():
        print(f"URL list not found: {args.input}", file=sys.stderr)
        return 2
    sources = read_urls(args.input)
    if not sources:
        print(f"No URLs in {args.input}", file=sys.stderr)
        return 2

    print(
        f"Catalog year {args.year} (Pacific) from {len(sources)} listings. "
        f"Writing {args.output}. Site feeds are not touched.",
        file=sys.stderr,
    )
    try:
        items = scrape_year(
            sources,
            args.year,
            delay=max(0.0, args.delay),
            max_pages=max(1, args.max_pages),
            verbose=not args.quiet,
        )
    except Exception as exc:
        print(f"Scrape failed: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1

    write_catalog(args.output, items, year=args.year, sources=sources)
    missing = sum(1 for item in items if item.duration_seconds is None)
    print(
        f"Wrote {args.output} ({len(items)} items, {missing} without duration)",
        file=sys.stderr,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
