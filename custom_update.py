# Hide from the website while the video is still on Rumble (or may come back
# on the next scrape). The generator accumulates history, so a live Rumble
# video will reappear unless it stays in this set.
#
# If you already deleted the video on Rumble, do not add it here.
# Purge our accumulated copy instead:
#   python delete_from_feed.py GUID
#   ./publish_rumble_feed.sh
from dataclasses import replace

REMOVE_GUIDS = {
    "434910718",  # Duplicate part listing
    "434910604",  # Duplicate part listing
}

SITE_THUMB_BASE = "https://jhansenwmi.github.io/rumble-WMI-videos/site-thumbs/"

OVERRIDES_BY_GUID = {
    "435104480": {
        "pub_date": "Thu, 29 Apr 2026 22:07:53 -0400",
    },
    "434910266": {
        "title": "Reverends Dr. Jonathan Hansen & Dr Adalia Hansen - Deliverance Church Kitengala Kenya",
    },
    # Watch Warning card only; Rumble keeps its own thumb.
    "444441534": {
        "thumb": SITE_THUMB_BASE + "take-the-territory-16x9.jpg",
    },
    "445010476": {
        "thumb": SITE_THUMB_BASE + "silent-no-more-promo-16x9.jpg",
    },
    "445132574": {
        "thumb": SITE_THUMB_BASE + "baberton-nelspruit-sunday-service-16x9.jpg",
    },
    # Wide site card; Rumble keeps the tall short thumb.
    "446666834": {
        "thumb": SITE_THUMB_BASE + "we-behold-him-and-are-transformed-16x9.jpg",
    },
    # Watch Warning date: 15 Sep 2026 PDT (16:00 PDT = 23:00 UTC)
    "445756090": {
        "pub_date": "Tue, 15 Sep 2026 23:00:00 +0000",
    },
    # KRC worship. Rumble published 22 Sep; the service date is Sunday 20 Sep 2026
    # (12:00 PDT = 19:00 UTC).
    "446226758": {
        "pub_date": "Sun, 20 Sep 2026 19:00:00 +0000",
    },
    # How to Move Mountains. Rumble published 5 Oct 2026.
    # Publish time is Sunday 4 Oct 2026, 02:00 PDT (09:00 UTC).
    "447208916": {
        "pub_date": "Sun, 04 Oct 2026 09:00:00 +0000",
    },
    # Help Us Help Them. Livestream 30 Dec 2026, 06:00 PST (14:00 UTC).
    # Rumble's own title has no date; the site title follows Title:.
    "454615898": {
        "title": "Help Us Help Them - Dec 30",
        "pub_date": "Wed, 30 Dec 2026 14:00:00 +0000",
    },
}

_FEEDITEM_FIELDS = {
    "title",
    "link",
    "pub_date",
    "thumb",
    "source_page",
    "video_code",
    "video_embed_id",
    "channel_name",
    "channel_url",
    "scheduled_time",
}


def apply_custom_updates(items, parse_datetime):
    fixed = []

    for item in items:
        if item.video_id in REMOVE_GUIDS:
            continue

        overrides = OVERRIDES_BY_GUID.get(item.video_id)
        if not overrides:
            fixed.append(item)
            continue

        fields = {key: overrides[key] for key in _FEEDITEM_FIELDS if key in overrides}
        if "pub_date" in overrides:
            pub_date, parsed_timestamp = parse_datetime(overrides["pub_date"])
            fields["pub_date"] = pub_date
            if parsed_timestamp != float("-inf"):
                fields["timestamp"] = parsed_timestamp

        fixed.append(replace(item, **fields) if fields else item)

    fixed.sort(key=lambda item: item.timestamp, reverse=True)
    return fixed
