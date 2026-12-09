#!/usr/bin/env python3
"""Year window and listing duration. No network."""

from __future__ import annotations

import unittest
from datetime import datetime
from zoneinfo import ZoneInfo

from generate_rumble_feed import FeedItem, listing_duration_seconds, parse_items
from scrape_rumble_year import catalog_record, consume_page, duration_text, year_window

PACIFIC = ZoneInfo("America/Los_Angeles")

LISTING_HTML = """
<html><body><script>
{"items":[
  {"object_type":"video","title":"With length","url":"https://rumble.com/v1-with-length.html","thumb":"https://example.com/a.jpg","id":1,"permalink_id":"v1","upload_date":"2026-06-02T08:37:00+00:00","duration":1717,"by":{"type":"channel","name":"WARNING TV - Jonathan Hansen","url":"https://rumble.com/c/WarningTVJonathanHansen"}},
  {"object_type":"video","title":"Premiere","url":"https://rumble.com/v2-premiere.html","thumb":"https://example.com/b.jpg","id":2,"permalink_id":"v2","upload_date":"2026-08-27T02:41:21+00:00","duration":null,"live_placeholder":true,"live_datetime":"2026-08-27T15:00:00+00:00","by":{"type":"channel","name":"WARNING TV - Jonathan Hansen","url":"https://rumble.com/c/WarningTVJonathanHansen"}}
]}
</script></body></html>
"""


def item(title: str, when: str, **kwargs) -> FeedItem:
    stamp = datetime.fromisoformat(when).timestamp()
    return FeedItem(
        title=title,
        link=f"https://rumble.com/{title}.html",
        pub_date=when,
        thumb="",
        source_page="https://rumble.com/user/DrJonathanHansenWMI/videos",
        video_id=title,
        timestamp=stamp,
        **kwargs,
    )


class ListingDurationTests(unittest.TestCase):
    def test_integer_and_null(self):
        self.assertEqual(listing_duration_seconds({"duration": 1717}), 1717)
        self.assertEqual(listing_duration_seconds({"duration": 0}), 0)
        self.assertIsNone(listing_duration_seconds({"duration": None}))
        self.assertIsNone(listing_duration_seconds({}))
        self.assertIsNone(listing_duration_seconds({"duration": "nope"}))

    def test_parse_keeps_duration_off_the_site_feed(self):
        items = parse_items(LISTING_HTML, "https://rumble.com/user/DrJonathanHansenWMI/videos")
        self.assertEqual([item.duration_seconds for item in items], [1717, None])
        self.assertNotIn("durationSeconds", items[0].as_json())
        record = catalog_record(items[0])
        self.assertEqual(record["durationSeconds"], 1717)
        self.assertEqual(record["duration"], "28:37")
        self.assertEqual(record["channelName"], "WARNING TV - Jonathan Hansen")
        self.assertEqual(duration_text(3661), "1:01:01")
        self.assertEqual(duration_text(None), "")


class YearWindowTests(unittest.TestCase):
    def test_pacific_year_bounds(self):
        start, end = year_window(2026)
        self.assertEqual(
            datetime.fromtimestamp(start, PACIFIC).isoformat(),
            "2026-01-01T00:00:00-08:00",
        )
        self.assertEqual(
            datetime.fromtimestamp(end, PACIFIC).isoformat(),
            "2027-01-01T00:00:00-08:00",
        )

    def test_keeps_year_and_stops_at_the_boundary_page(self):
        start, end = year_window(2026)
        page = [
            item("new", "2026-01-02T08:00:00+00:00"),
            item("nye", "2025-12-31T20:00:00+00:00"),
        ]
        kept, stop = consume_page(page, start, end)
        self.assertEqual([row.title for row in kept], ["new"])
        self.assertTrue(stop)

    def test_page_after_the_year_does_not_stop(self):
        start, end = year_window(2026)
        kept, stop = consume_page([item("later", "2027-02-01T18:00:00+00:00")], start, end)
        self.assertEqual(kept, [])
        self.assertFalse(stop)

    def test_page_before_the_year_stops_empty(self):
        start, end = year_window(2026)
        kept, stop = consume_page([item("old", "2025-06-01T18:00:00+00:00")], start, end)
        self.assertEqual(kept, [])
        self.assertTrue(stop)

    def test_empty_page_stops(self):
        start, end = year_window(2026)
        self.assertEqual(consume_page([], start, end), ([], True))


if __name__ == "__main__":
    unittest.main()
