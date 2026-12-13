#!/usr/bin/env python3
"""
Update docs/tv-schedule.txt from the KAZQ Excel spreadsheet.

Usage (run weekly or as needed on a machine that can see the spreadsheet):

    python update_tv_schedule.py \
        --xlsx "/Volumes/Office/Public/01 TV-Radio Spreadsheets/KAZQ.xlsx" \
        --schedule docs/tv-schedule.txt

    # Preview only:
    python update_tv_schedule.py --xlsx ... --schedule ... --dry-run

The script:
- Looks at the last usable rows of the first sheet.
- Parses the "air date" column (MMDDYY code).
- Adjusts the listed date to the actual Friday air date (the spreadsheet date is typically 2 days off / Sunday).
- Produces lines: "Jul 17, 2026: Title"
  - Leading date = Friday air date
  - Trailing record/source dates in the KAZQ title (e.g. "… 06/19/26") are **removed**
    so the public schedule shows a clean title only.
- Merges entries (deduped by air date + cleaned title) and rewrites newest first.
  Prefers the cleaned title when an older line still has a trailing date.
- If Excel moves a title to a new air date, drops that title from any other
  date that is still today or later (America/Los_Angeles). A past air date
  with the same title stays. Two future dates both listed in Excel both stay.

Requires: pip install openpyxl   (only needed on the machine running the update)
"""

import argparse
import re
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import sys
try:
    from openpyxl import load_workbook
except ImportError:
    print("ERROR: openpyxl not installed. Run: pip install openpyxl", file=sys.stderr)
    raise

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

# Trailing record/source date sometimes embedded in KAZQ titles
# (e.g. "Does God CELEBRATE Diversity in Marriage? 06/19/26").
TRAILING_DATE_RE = re.compile(r"\s+\d{1,2}/\d{1,2}/\d{2,4}\s*$")


def parse_air_to_friday(air_val) -> datetime | None:
    """Parse MMDDYY code (str or int) and return the previous Friday."""
    if air_val is None:
        return None
    s = str(air_val).strip().zfill(6)
    if len(s) != 6 or not s.isdigit():
        return None
    try:
        mm = int(s[0:2])
        dd = int(s[2:4])
        yy = int(s[4:6])
        year = 2000 + yy if yy < 50 else 1900 + yy
        listed = datetime(year, mm, dd)
    except Exception:
        return None

    # Adjustment: listed date is usually a Sunday in the sheet; actual air = previous Friday.
    # General: back up to the nearest Friday on or before the listed date.
    dow = listed.weekday()  # 0=Mon ... 4=Fri ... 6=Sun
    days_back = (dow - 4) % 7
    friday = listed - timedelta(days=days_back)
    return friday


def strip_trailing_date(title: str) -> str:
    """Remove trailing MM/DD/YY (or MM/DD/YYYY) record dates from a title."""
    if not title:
        return ""
    t = title.strip()
    # Loop in case of odd double suffixes
    while True:
        cleaned = TRAILING_DATE_RE.sub("", t).strip()
        if cleaned == t:
            return cleaned
        t = cleaned


def has_trailing_date(title: str) -> bool:
    return bool(TRAILING_DATE_RE.search(title or ""))


def format_schedule_line(friday: datetime, title: str) -> str:
    title = strip_trailing_date(title)
    return f"{MONTHS[friday.month-1]} {friday.day:02d}, {friday.year}: {title}"


def extract_from_excel(xlsx_path: Path, max_recent: int = 15) -> list[str]:
    """Return schedule lines (newest first) from the bottom of the first sheet."""
    wb = load_workbook(xlsx_path, data_only=False)
    ws = wb.active

    candidates: list[tuple[datetime, str]] = []

    # Scan from the bottom up, collect recent usable rows
    for row_idx in range(ws.max_row, 0, -1):
        row = [c.value for c in ws[row_idx][:5]]
        rec = row[0]
        title = row[1]
        sent = row[2]
        air = row[3]

        if rec is None or title is None:
            if candidates and len(candidates) >= 3:
                # we've passed the active block
                break
            continue

        # Column C is the sent date; a program without one hasn't been
        # supplied to the TV station yet, so keep it out of the schedule.
        if sent is None:
            continue

        try:
            rec = int(rec)
        except (ValueError, TypeError):
            continue

        if not isinstance(title, str) or not title.strip():
            continue

        friday = parse_air_to_friday(air)
        if not friday:
            continue

        # Only recent/future-ish entries (tune for weekly updates)
        if friday.year < 2025:
            if candidates:
                break
            continue

        line = format_schedule_line(friday, title)
        candidates.append((friday, line))

        if len(candidates) >= max_recent:
            break

    # Newest first
    candidates.sort(reverse=True, key=lambda x: x[0])
    return [line for _, line in candidates]


def load_existing(path: Path) -> list[str]:
    if not path.exists():
        return []
    lines = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            lines.append(line)
    return lines


def parse_date_from_line(line: str) -> datetime | None:
    """Parse the leading 'Jun 26, 2026:' date from a schedule line."""
    m = re.match(r"^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4}):", line)
    if not m:
        return None
    mon_str, day, year = m.groups()
    try:
        mon = MONTHS.index(mon_str) + 1
        return datetime(int(year), mon, int(day))
    except Exception:
        return None


def title_part(line: str) -> str:
    if ":" not in line:
        return line.strip()
    return line.split(":", 1)[1].strip()


def pacific_today() -> datetime:
    """Today in America/Los_Angeles, as a naive midnight datetime."""
    now = datetime.now(ZoneInfo("America/Los_Angeles"))
    return datetime(now.year, now.month, now.day)


def merge_schedules(
    existing: list[str],
    new_lines: list[str],
    today: datetime | None = None,
) -> list[str]:
    """Union + sort newest first.

    Dedup by (air date, title without trailing record date) so
    "Title" and "Title 06/19/26" collapse to one row. Prefer the version
    without the trailing date.

    When Excel has a title on one or more dates, drop that title from any
    other schedule date that is still today or later. A past broadcast with
    the same title stays. Two future Fridays both present in Excel both stay.
    """
    if today is None:
        today = pacific_today()
    today_d = today.date()

    excel_dates: dict[str, set] = {}
    for line in new_lines:
        dt = parse_date_from_line(line)
        if dt is None:
            continue
        tit = strip_trailing_date(title_part(line))
        if tit:
            excel_dates.setdefault(tit.lower(), set()).add(dt.date())

    seen: dict[tuple, str] = {}
    for line in existing + new_lines:
        dt = parse_date_from_line(line)
        if dt is None:
            continue
        # Normalize stored line so old file rows with trailing dates get cleaned
        tit = strip_trailing_date(title_part(line))
        if not tit:
            continue
        cleaned_line = f"{MONTHS[dt.month-1]} {dt.day:02d}, {dt.year}: {tit}"
        key = (dt.date(), tit.lower())
        if key not in seen:
            seen[key] = cleaned_line
            continue
        old = seen[key]
        old_tit = title_part(old)
        # Prefer cleaned title (no trailing date)
        if has_trailing_date(old_tit) and not has_trailing_date(tit):
            seen[key] = cleaned_line
        elif not has_trailing_date(old_tit) and has_trailing_date(tit):
            pass
        else:
            # new_lines come second → Excel wins over stale file text
            seen[key] = cleaned_line

    merged = []
    for (air_d, tit_key), cleaned_line in seen.items():
        assigned = excel_dates.get(tit_key)
        if assigned and air_d >= today_d and air_d not in assigned:
            continue
        merged.append(cleaned_line)
    merged.sort(key=lambda ln: parse_date_from_line(ln) or datetime.min, reverse=True)
    return merged


def main():
    ap = argparse.ArgumentParser(description="Merge KAZQ Excel TV schedule into tv-schedule.txt")
    ap.add_argument("--xlsx", required=True, help="Path to KAZQ.xlsx")
    ap.add_argument("--schedule", default="docs/tv-schedule.txt", help="Path to tv-schedule.txt")
    ap.add_argument("--dry-run", action="store_true", help="Show what would change, do not write")
    ap.add_argument("--max-recent", type=int, default=15, help="How many recent Excel rows to consider")
    args = ap.parse_args()

    xlsx_path = Path(args.xlsx).expanduser().resolve()
    schedule_path = Path(args.schedule).expanduser().resolve()

    print(f"Reading Excel: {xlsx_path}")
    new_lines = extract_from_excel(xlsx_path, max_recent=args.max_recent)
    print(f"Found {len(new_lines)} recent entries from Excel (newest first):")
    for ln in new_lines[:5]:
        print("  ", ln)
    if len(new_lines) > 5:
        print(f"  ... (+{len(new_lines)-5} more)")

    existing = load_existing(schedule_path)
    print(f"\nExisting schedule has {len(existing)} entries.")

    merged = merge_schedules(existing, new_lines)

    added = [ln for ln in merged if ln not in existing]
    removed = [ln for ln in existing if ln not in merged]  # should normally be empty

    print(f"\nAfter merge: {len(merged)} entries")
    if added:
        print(f"  NEW ({len(added)}):")
        for a in added:
            print("   +", a)
    else:
        print("  No new entries (already up to date).")

    if removed:
        print(f"  Would remove ({len(removed)}):")
        for r in removed[:3]:
            print("   -", r)

    if args.dry_run:
        print("\n--dry-run: not writing.")
        return

    if merged == existing:
        print("No changes needed.")
        return

    # Write atomically-ish
    schedule_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = schedule_path.with_suffix(schedule_path.suffix + ".tmp")
    tmp.write_text("\n".join(merged) + "\n", encoding="utf-8")
    tmp.replace(schedule_path)
    print(f"Updated {schedule_path}")


if __name__ == "__main__":
    main()
